import { NextResponse } from "next/server";
import { db } from "@/lib/firebase";
import { collection, getDocs, doc, writeBatch, query, limit, orderBy, deleteDoc } from "firebase/firestore";
import { checkTopicUpdates, CloudNote, UpdatePayload } from "@/lib/cloud_notes";

export async function POST() {
  try {
    console.log("[RAG Sync] Initializing Database Exorcist Pipeline...");
    
    // FETCH ALL POOLS
    const [notesSnap, affairsSnap, vaultSnap] = await Promise.all([
       getDocs(collection(db, "cloud_notes")),
       getDocs(query(collection(db, "current_affairs"), orderBy("publish_date", "desc"), limit(200))),
       getDocs(query(collection(db, "cloud_notes"), orderBy("createdAt", "desc"), limit(300)))
    ]);

    const allMasterNotes = notesSnap.docs.map(d => ({ id: d.id, ...d.data() } as CloudNote)).filter(n => !n.isStaged);
    const recentAffairs = affairsSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    const stagedVaultRaw = vaultSnap.docs.map(d => ({ id: d.id, ...d.data() } as CloudNote)).filter(n => n.isStaged);
    
    let purgeCount = 0;
    const sanitizedVault: CloudNote[] = [];

    // --- PHASE 1: THE EXCORCIST (PURGE JUNK) ---
    for (const vNote of stagedVaultRaw) {
       // If the note is a "Zombie" (has the offline error), DELETE IT PERMANENTLY
       if (vNote.content?.includes("AI Extraction Offline") || vNote.content?.includes("Note: This vault resource")) {
          console.log(`[Exorcist] Deleting Zombie Note: ${vNote.title}`);
          await deleteDoc(doc(db, "cloud_notes", vNote.id!));
          purgeCount++;
       } else {
          sanitizedVault.push(vNote);
       }
    }

    // --- PHASE 2: DEDUPLICATION ---
    // Only keep the LATEST version of any note with the same title
    const uniqueVaultMap = new Map<string, CloudNote>();
    sanitizedVault.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    sanitizedVault.forEach(v => {
       const key = v.title.toLowerCase().trim();
       if (!uniqueVaultMap.has(key)) {
          uniqueVaultMap.set(key, v);
       }
    });
    const finalVault = Array.from(uniqueVaultMap.values());

    // --- PHASE 3: SYNCHRONIZED MAPPING ---
    const batch = writeBatch(db);
    let updatedCount = 0;

    for (const note of allMasterNotes) {
       if (note.disableUpdates) continue;

       let searchTags = [...(note.tags || [])];
       if (searchTags.length === 0 && note.title) {
          searchTags = note.title.toLowerCase().split(' ').filter(w => w.length > 2).map(w => w.replace(/[^a-z]/g, ''));
       }
       if (searchTags.length === 0) continue;

       const matchedNews = recentAffairs.filter(a => {
          const title = (a.title || "").toLowerCase();
          return searchTags.some(k => title.includes(k));
       });

       const matchedVault = finalVault.filter(v => {
          const title = (v.title || "").toLowerCase();
          return searchTags.some(k => title.includes(k));
       });

       const combined: UpdatePayload[] = [];
       
       matchedNews.forEach(m => {
          combined.push({
             title: m.title || "Target Node",
             source: m.source || "News",
             date: m.publish_date || new Date().toISOString().split('T')[0],
             excerpt: m.content ? m.content.substring(0, 5000) : "Context synchronized.",
             imageUrl: m.imageUrl || m.fileUrl
          });
       });

       matchedVault.forEach(m => {
          const fileUrl = m.fileUrl || m.imageUrl || "";
          const isImage = /\.(jpg|jpeg|png|webp|gif|svg)$/i.test(fileUrl);
          
          combined.push({
             title: `[Vault Data] ${m.title}`,
             source: "Personal Staging Vault",
             date: m.createdAt ? new Date(m.createdAt).toISOString().split('T')[0] : "Synced",
             excerpt: m.content || "[Empty Vault Record]",
             imageUrl: isImage ? fileUrl : undefined 
          });
       });

       const syncPayload = JSON.parse(JSON.stringify({
          hasUpdates: combined.length > 0,
          updatesList: combined.slice(0, 15), 
          lastSyncDate: Date.now()
       }));

       batch.update(doc(db, "cloud_notes", note.id!), syncPayload);
       updatedCount++;
    }

    if (updatedCount > 0) await batch.commit();

    return NextResponse.json({ 
       success: true, 
       purged: purgeCount,
       vaultSize: finalVault.length,
       synced: updatedCount 
    });

  } catch (error: any) {
    console.error("[RAG Sync] Pipeline Crash:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
