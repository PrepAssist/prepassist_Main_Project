import { NextResponse } from "next/server";
import { db } from "@/lib/firebase";
import { collection, getDocs, doc, writeBatch, query, limit, orderBy, deleteDoc } from "firebase/firestore";
import { checkTopicUpdates, CloudNote, UpdatePayload } from "@/lib/cloud_notes";

export async function POST() {
  try {
    console.log("[RAG Sync] Initializing Total Recall Pipeline...");
    
    // FETCH ALL POOLS (Expanded limits for maximum coverage)
    const [notesSnap, affairsSnap, vaultSnap] = await Promise.all([
       getDocs(collection(db, "cloud_notes")),
       getDocs(query(collection(db, "current_affairs"), orderBy("publish_date", "desc"), limit(300))),
       getDocs(query(collection(db, "cloud_notes"), orderBy("createdAt", "desc"), limit(500)))
    ]);

    const allMasterNotes = notesSnap.docs.map(d => ({ id: d.id, ...d.data() } as CloudNote)).filter(n => !n.isStaged);
    const recentAffairs = affairsSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    const stagedVaultRaw = vaultSnap.docs.map(d => ({ id: d.id, ...d.data() } as CloudNote)).filter(n => n.isStaged);
    
    let purgeCount = 0;
    const sanitizedVault: CloudNote[] = [];

    // --- PHASE 1: THE EXCORCIST (PURGE JUNK) ---
    for (const vNote of stagedVaultRaw) {
       if (vNote.content?.includes("AI Extraction Offline") || vNote.content?.includes("Note: This vault resource") || !vNote.content) {
          await deleteDoc(doc(db, "cloud_notes", vNote.id!));
          purgeCount++;
       } else {
          sanitizedVault.push(vNote);
       }
    }

    // --- PHASE 2: DEDUPLICATION ---
    const uniqueVaultMap = new Map<string, CloudNote>();
    sanitizedVault.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    sanitizedVault.forEach(v => {
       const key = v.title.toLowerCase().trim();
       if (!uniqueVaultMap.has(key)) uniqueVaultMap.set(key, v);
    });
    const finalVault = Array.from(uniqueVaultMap.values());

    // --- PHASE 3: TOTAL RECALL MAPPING ---
    const batch = writeBatch(db);
    let updatedCount = 0;

    for (const note of allMasterNotes) {
       if (note.disableUpdates) continue;

       // AGGRESSIVE SEARCH TAGS: Every word >= 2 letters
       let searchTags = [...(note.tags || [])];
       if (note.title) {
          const titleWords = note.title.toLowerCase().split(' ')
             .filter(w => w.length >= 2) // Lowered to 2 for things like "AI", "EU", "UN"
             .map(w => w.replace(/[^a-z0-9]/g, ''));
          searchTags = [...new Set([...searchTags, ...titleWords])];
       }

       if (searchTags.length === 0) continue;

       // AGGRESSIVE FUZZY MATCHING
       const matchedNews = recentAffairs.filter(a => {
          const searchSpace = `${a.title} ${a.tags?.join(' ') || ''} ${a.content || ''}`.toLowerCase();
          return searchTags.some(k => searchSpace.includes(k));
       });

       const matchedVault = finalVault.filter(v => {
          const searchSpace = `${v.title} ${v.tags?.join(' ') || ''} ${v.content || ''}`.toLowerCase();
          return searchTags.some(k => searchSpace.includes(k));
       });

       const combined: UpdatePayload[] = [];
       
       matchedNews.forEach(m => {
          if (!combined.some(c => c.title === m.title)) {
             combined.push({
                title: m.title || "News Update",
                source: m.source || "Current Affairs",
                date: m.publish_date || new Date().toISOString().split('T')[0],
                excerpt: m.content ? m.content.substring(0, 5000) : "Context synchronized.",
                imageUrl: m.imageUrl || m.fileUrl
             });
          }
       });

       matchedVault.forEach(m => {
          if (!combined.some(c => c.title.includes(m.title))) {
             const fileUrl = m.fileUrl || m.imageUrl || "";
             const isImage = /\.(jpg|jpeg|png|webp|gif|svg)$/i.test(fileUrl);
             
             combined.push({
                title: `[Vault Data] ${m.title}`,
                source: "Personal Staging Vault",
                date: m.createdAt ? new Date(m.createdAt).toISOString().split('T')[0] : "Synced",
                excerpt: m.content || "[Vault Record Content]",
                imageUrl: isImage ? fileUrl : undefined 
             });
          }
       });

       const syncPayload = JSON.parse(JSON.stringify({
          hasUpdates: combined.length > 0,
          updatesList: combined.slice(0, 20), // Increased limit
          lastSyncDate: Date.now()
       }));

       batch.update(doc(db, "cloud_notes", note.id!), syncPayload);
       if (combined.length > 0) updatedCount++;
    }

    if (updatedCount > 0 || purgeCount > 0) await batch.commit();

    return NextResponse.json({ 
       success: true, 
       processed: allMasterNotes.length, 
       healed: purgeCount,
       synced: updatedCount 
    });

  } catch (error: any) {
    console.error("[RAG Sync] Pipeline Crash:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
