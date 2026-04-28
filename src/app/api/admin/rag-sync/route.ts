import { NextResponse } from "next/server";
import { db } from "@/lib/firebase";
import { collection, getDocs, doc, writeBatch, query, limit, orderBy } from "firebase/firestore";
import { checkTopicUpdates, CloudNote, UpdatePayload } from "@/lib/cloud_notes";

export async function POST() {
  try {
    console.log("[RAG Sync] Starting Global Pipeline Execution...");
    
    // 1. Fetch all cloud notes and the most recent current affairs for fuzzy matching
    // We also fetch Staged notes to act as Personal Vault updates
    const [notesSnap, affairsSnap, vaultSnap] = await Promise.all([
       getDocs(collection(db, "cloud_notes")),
       getDocs(query(collection(db, "current_affairs"), orderBy("publish_date", "desc"), limit(100))),
       getDocs(query(collection(db, "cloud_notes"), orderBy("createdAt", "desc"), limit(100)))
    ]);

    const allNotes = notesSnap.docs.map(d => ({ id: d.id, ...d.data() } as CloudNote));
    const recentAffairs = affairsSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    const stagedVault = vaultSnap.docs.map(d => ({ id: d.id, ...d.data() } as CloudNote)).filter(n => n.isStaged);
    
    console.log(`[RAG Sync] Evaluating ${allNotes.length} notes against ${recentAffairs.length} news nodes and ${stagedVault.length} vault entries.`);

    const batch = writeBatch(db);
    let updatedCount = 0;

    // 2. Iterate through each note and verify updates
    for (const note of allNotes) {
       if (note.disableUpdates || note.isStaged) continue;

       // A. Smart Keyword Extraction
       let searchTags = [...(note.tags || [])];
       if (searchTags.length === 0 && note.title) {
          searchTags = note.title.split(' ')
             .filter(w => w.length > 2)
             .map(w => w.replace(/[^a-zA-Z]/g, '').toLowerCase());
          
          // Semantic Expansion
          const title = note.title.toLowerCase();
          if (title.includes("artificial intelligence")) searchTags.push("ai");
          if (title.includes("tech")) searchTags.push("technology", "technological");
          if (title.includes("upsc")) searchTags.push("ias", "civil services");
          if (title.includes("monsoon")) searchTags.push("rainfall", "weather", "climate");
       }

       if (searchTags.length === 0) continue;

       // B. 75% Match Intelligence (Fuzzy Substring Check)
       const matchThreshold = 0.75; 
       
       // Standard API matching
       let latestUpdates = await checkTopicUpdates(searchTags);

       // C. Fuzzy Semantic Matching (In-Memory Fallback for both News and Vault)
       const fuzzyMatchesNews = recentAffairs.filter(affair => {
          const affairTitle = (affair.title || "").toLowerCase();
          const affairTags = (affair.tags || []).map((t: string) => t.toLowerCase());
          
          return searchTags.some(keyword => 
             affairTitle.includes(keyword) || 
             affairTags.some(t => t.includes(keyword) || keyword.includes(t))
          );
       });

       const fuzzyMatchesVault = stagedVault.filter(vaultNote => {
          if (vaultNote.id === note.id) return false;
          const vaultTitle = (vaultNote.title || "").toLowerCase();
          const vaultTags = (vaultNote.tags || []).map((t: string) => t.toLowerCase());
          
          return searchTags.some(keyword => 
             vaultTitle.includes(keyword) || 
             vaultTags.some(t => t.includes(keyword) || keyword.includes(t))
          );
       });

       // Combine and De-duplicate updates
       const combined = [...latestUpdates];
       
       fuzzyMatchesNews.forEach(m => {
          if (!combined.some(c => c.title === m.title)) {
             combined.push({
                title: m.title || "Fuzzy News Node",
                source: m.source || "Global DB",
                date: m.publish_date || new Date().toISOString().split('T')[0],
                excerpt: m.content ? m.content.substring(0, 110) + "..." : "Semantic news sync verified.",
                imageUrl: m.imageUrl || m.fileUrl
             });
          }
       });

       fuzzyMatchesVault.forEach(m => {
          if (!combined.some(c => c.title.includes(m.title))) {
             combined.push({
                title: `[Vault Data] ${m.title}`,
                source: "Personal Vault",
                date: m.createdAt ? new Date(m.createdAt).toISOString().split('T')[0] : "Staged",
                excerpt: m.content ? m.content.substring(0, 110) + "..." : "Personal vault data mapping.",
                imageUrl: m.fileUrl || m.imageUrl
             });
          }
       });

       const hasNewUpdates = combined.length > 0;
       
       // Deep-clean the payload to prevent Firestore "undefined" crashes
       const syncPayload = JSON.parse(JSON.stringify({
          hasUpdates: hasNewUpdates,
          updatesList: combined.slice(0, 10), // Limit to top 10 matches
          lastSyncDate: Date.now()
       }));

       const noteRef = doc(db, "cloud_notes", note.id!);
       batch.update(noteRef, syncPayload);
       updatedCount++;
    }

    if (updatedCount > 0) {
       await batch.commit();
    }

    return NextResponse.json({ 
       success: true, 
       processed: allNotes.length, 
       updated: updatedCount 
    });

  } catch (error: any) {
    console.error("[RAG Sync] Pipeline Crash:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
