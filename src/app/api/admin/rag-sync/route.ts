import { NextResponse } from "next/server";
import { db } from "@/lib/firebase";
import { collection, getDocs, doc, writeBatch, query, limit, orderBy } from "firebase/firestore";
import { checkTopicUpdates, CloudNote, UpdatePayload } from "@/lib/cloud_notes";

export async function POST() {
  try {
    console.log("[RAG Sync] Starting Global Pipeline Execution...");
    
    // 1. Fetch data pools for inclusive matching
    const [notesSnap, affairsSnap, vaultSnap] = await Promise.all([
       getDocs(collection(db, "cloud_notes")),
       getDocs(query(collection(db, "current_affairs"), orderBy("publish_date", "desc"), limit(150))),
       getDocs(query(collection(db, "cloud_notes"), orderBy("createdAt", "desc"), limit(150)))
    ]);

    const allNotes = notesSnap.docs.map(d => ({ id: d.id, ...d.data() } as CloudNote));
    const recentAffairs = affairsSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    const stagedVault = vaultSnap.docs.map(d => ({ id: d.id, ...d.data() } as CloudNote)).filter(n => n.isStaged);
    
    console.log(`[RAG Sync] Evaluating ${allNotes.length} notes against ${recentAffairs.length} news nodes and ${stagedVault.length} vault entries.`);

    const batch = writeBatch(db);
    let updatedCount = 0;

    for (const note of allNotes) {
       if (note.disableUpdates || note.isStaged) continue;

       // A. Smart Keyword Extraction (More Inclusive)
       let searchTags = [...(note.tags || [])];
       if (searchTags.length === 0 && note.title) {
          searchTags = note.title.split(' ')
             .filter(w => w.length > 2)
             .map(w => w.replace(/[^a-zA-Z]/g, '').toLowerCase());
          
          const title = note.title.toLowerCase();
          if (title.includes("artificial intelligence")) searchTags.push("ai", "machine learning");
          if (title.includes("tech")) searchTags.push("technology", "technological", "digital");
          if (title.includes("upsc")) searchTags.push("ias", "civil services", "exam");
          if (title.includes("monsoon")) searchTags.push("rainfall", "weather", "climate", "meteorology");
          if (title.includes("economy")) searchTags.push("finance", "gdp", "market", "budget");
          if (title.includes("polity")) searchTags.push("constitution", "law", "government", "bill");
       }

       if (searchTags.length === 0) continue;

       // B. 50% Match Intelligence (Deep Substring Matching)
       let latestUpdates = await checkTopicUpdates(searchTags);

       const fuzzyMatchesNews = recentAffairs.filter(affair => {
          const affairTitle = (affair.title || "").toLowerCase();
          const affairTags = (affair.tags || []).map((t: string) => t.toLowerCase());
          
          // Match threshold: If even one tag or significant title word matches, we trigger.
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

       // C. Deep Content Aggregation
       const combined: UpdatePayload[] = [...latestUpdates];
       
       fuzzyMatchesNews.forEach(m => {
          if (!combined.some(c => c.title === m.title)) {
             combined.push({
                title: m.title || "Target Update Node",
                source: m.source || "Current Affairs DB",
                date: m.publish_date || new Date().toISOString().split('T')[0],
                // Include more content for the merge engine
                excerpt: m.content ? m.content.substring(0, 1500) : "Additional context synchronized.",
                imageUrl: m.imageUrl || m.fileUrl
             });
          }
       });

       fuzzyMatchesVault.forEach(m => {
          if (!combined.some(c => c.title.includes(m.title))) {
             combined.push({
                title: `[Vault Data] ${m.title}`,
                source: "Personal Staging Vault",
                date: m.createdAt ? new Date(m.createdAt).toISOString().split('T')[0] : "Synced",
                // Pass the FULL content from the vault to ensure the AI merges EVERYTHING
                excerpt: m.content || "Personal resource mapped for synthesis.",
                imageUrl: m.fileUrl || m.imageUrl
             });
          }
       });

       const hasNewUpdates = combined.length > 0;
       
       const syncPayload = JSON.parse(JSON.stringify({
          hasUpdates: hasNewUpdates,
          updatesList: combined.slice(0, 10), 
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
