import { NextResponse } from "next/server";
import { db } from "@/lib/firebase";
import { collection, getDocs, doc, writeBatch, query, limit, orderBy, deleteDoc } from "firebase/firestore";
import { CloudNote, UpdatePayload } from "@/lib/cloud_notes";

// UPSC Stop-words to prevent junk matches
const STOP_WORDS = new Set(["the", "this", "that", "with", "from", "for", "and", "but", "not", "study", "notes", "upsc", "ias", "exam", "preparation", "test", "topic", "current", "affairs"]);

export async function POST() {
  try {
    console.log("[RAG Sync] Initializing Ironclad Relevance Pipeline...");
    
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
       if (!uniqueVaultMap.has(key)) uniqueVaultMap.set(key, v);
    });
    const finalVault = Array.from(uniqueVaultMap.values());

    // --- PHASE 3: IRONCLAD MATCHING ---
    const batch = writeBatch(db);
    let updatedCount = 0;

    for (const note of allMasterNotes) {
       if (note.disableUpdates) continue;

       const noteSubject = (note.subject || "").toLowerCase();
       let searchTags = [...(note.tags || [])];
       
       // Build high-quality keyword array
       const titleKeywords = note.title.toLowerCase().split(/\s+/)
          .filter(w => w.length > 3 && !STOP_WORDS.has(w)) // ONLY WORDS > 3 CHARS
          .map(w => w.replace(/[^a-z]/g, ''))
          .filter(Boolean);
       
       searchTags = Array.from(new Set([...searchTags, ...titleKeywords]));

       if (searchTags.length === 0 && !noteSubject) continue;

       const matchedNews: UpdatePayload[] = [];
       const matchedVault: UpdatePayload[] = [];

       // 1. SCAN NEWS (STRICTER)
       recentAffairs.forEach(m => {
          const title = (m.title || "").toLowerCase();
          const tags = (m.tags || []).map((t: string) => t.toLowerCase());
          
          const isKeywordMatch = searchTags.some(k => title.includes(k) || tags.some(t => t.includes(k)));
          // Subject match ONLY if title is relevant
          const isSubjectMatch = noteSubject && title.includes(noteSubject);

          if (isKeywordMatch || isSubjectMatch) {
             matchedNews.push({
                title: m.title || "Global Update",
                source: m.source || "News",
                date: m.publish_date || new Date().toISOString().split('T')[0],
                excerpt: m.content ? m.content.substring(0, 5000) : "Context synchronized.",
                imageUrl: m.imageUrl || m.fileUrl
             });
          }
       });

       // 2. SCAN VAULT (STRICTEST - NO GENERIC SUBJECT MATCH)
       finalVault.forEach(m => {
          const title = (m.title || "").toLowerCase();
          const content = (m.content || "").toLowerCase();
          const isImage = /\.(jpg|jpeg|png|webp|gif|svg)$/i.test(m.fileUrl || "");

          // VAULT MUST HAVE KEYWORD MATCH
          const isKeywordMatch = searchTags.some(k => title.includes(k) || content.includes(k));

          if (isKeywordMatch) {
             matchedVault.push({
                title: `[Vault Data] ${m.title}`,
                source: "Personal Staging Vault",
                date: m.createdAt ? new Date(m.createdAt).toISOString().split('T')[0] : "Synced",
                excerpt: m.content || "[Empty Record]",
                imageUrl: isImage ? m.fileUrl : undefined 
             });
          }
       });

       // Prioritize Keyword matches from Vault first, then News
       const finalCombined = [...matchedVault, ...matchedNews].slice(0, 15);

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
    console.error("[RAG Sync] Pipeline Crash:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
