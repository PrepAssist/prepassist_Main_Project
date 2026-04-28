import { NextResponse } from "next/server";
import { db } from "@/lib/firebase";
import { collection, getDocs, doc, writeBatch, query, limit, orderBy, deleteDoc } from "firebase/firestore";
import { CloudNote, UpdatePayload } from "@/lib/cloud_notes";

export async function POST() {
  try {
    console.log("[RAG Sync] Initializing Precision Ranking Pipeline...");
    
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
       if (vNote.content?.includes("AI Extraction Offline") || vNote.content?.includes("Note: This vault resource")) {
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
       if (!uniqueVaultMap.has(key)) {
          uniqueVaultMap.set(key, v);
       }
    });
    const finalVault = Array.from(uniqueVaultMap.values());

    // --- PHASE 3: PRECISION MAPPING & RANKING ---
    const batch = writeBatch(db);
    let updatedCount = 0;

    for (const note of allMasterNotes) {
       if (note.disableUpdates) continue;

       const noteSubject = (note.subject || "").toLowerCase();
       let searchTags = [...(note.tags || [])];
       if (searchTags.length === 0 && note.title) {
          searchTags = note.title.toLowerCase().split(' ').filter(w => w.length > 2).map(w => w.replace(/[^a-z]/g, ''));
       }

       const highPriorityUpdates: UpdatePayload[] = [];
       const lowPriorityUpdates: UpdatePayload[] = [];

       // 1. SCAN NEWS (AFFAIRS)
       recentAffairs.forEach(m => {
          const title = (m.title || "").toLowerCase();
          const tags = (m.tags || []).map((t: string) => t.toLowerCase());
          
          const isKeywordMatch = searchTags.length > 0 && searchTags.some(k => title.includes(k) || tags.some(t => t.includes(k)));
          const isSubjectMatch = noteSubject && (title.includes(noteSubject) || tags.some(t => t.includes(noteSubject)));

          const payload: UpdatePayload = {
             title: m.title || "Global Update",
             source: m.source || "Current Affairs",
             date: m.publish_date || new Date().toISOString().split('T')[0],
             excerpt: m.content ? m.content.substring(0, 5000) : "Synchronized Context.",
             imageUrl: m.imageUrl || m.fileUrl
          };

          if (isKeywordMatch) highPriorityUpdates.push(payload);
          else if (isSubjectMatch) lowPriorityUpdates.push({ ...payload, title: `[Related] ${payload.title}` });
       });

       // 2. SCAN VAULT
       finalVault.forEach(m => {
          const title = (m.title || "").toLowerCase();
          const content = (m.content || "").toLowerCase();
          const vaultSubject = (m.subject || "").toLowerCase();
          const isImage = /\.(jpg|jpeg|png|webp|gif|svg)$/i.test(m.fileUrl || "");

          const isKeywordMatch = searchTags.length > 0 && searchTags.some(k => title.includes(k) || content.includes(k));
          const isSubjectMatch = noteSubject && vaultSubject === noteSubject;

          const payload: UpdatePayload = {
             title: `[Vault Data] ${m.title}`,
             source: "Personal Staging Vault",
             date: m.createdAt ? new Date(m.createdAt).toISOString().split('T')[0] : "Synced",
             excerpt: m.content || "[Empty Record]",
             imageUrl: isImage ? m.fileUrl : undefined 
          };

          if (isKeywordMatch) highPriorityUpdates.push(payload);
          else if (isSubjectMatch) lowPriorityUpdates.push({ ...payload, title: `[Contextual] ${m.title}` });
       });

       const finalCombined = [...highPriorityUpdates, ...lowPriorityUpdates].slice(0, 15);

       const syncPayload = JSON.parse(JSON.stringify({
          hasUpdates: finalCombined.length > 0,
          updatesList: finalCombined, 
          lastSyncDate: Date.now()
       }));

       batch.update(doc(db, "cloud_notes", note.id!), syncPayload);
       updatedCount++;
    }

    if (updatedCount > 0) await batch.commit();

    return NextResponse.json({ 
       success: true, 
       processed: allMasterNotes.length, 
       updated: updatedCount,
       purged: purgeCount
    });

  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
