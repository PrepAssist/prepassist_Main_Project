import { NextResponse } from "next/server";
import { db } from "@/lib/firebase";
import { collection, getDocs, doc, writeBatch, query, limit, orderBy, updateDoc } from "firebase/firestore";
import { checkTopicUpdates, CloudNote, UpdatePayload } from "@/lib/cloud_notes";

export async function POST() {
  try {
    console.log("[RAG Sync] Initializing Two-Phase Healing Pipeline...");
    
    // FETCH ALL POOLS
    const [notesSnap, affairsSnap, vaultSnap] = await Promise.all([
       getDocs(collection(db, "cloud_notes")),
       getDocs(query(collection(db, "current_affairs"), orderBy("publish_date", "desc"), limit(200))),
       getDocs(query(collection(db, "cloud_notes"), orderBy("createdAt", "desc"), limit(200)))
    ]);

    const allMasterNotes = notesSnap.docs.map(d => ({ id: d.id, ...d.data() } as CloudNote)).filter(n => !n.isStaged);
    const recentAffairs = affairsSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    const stagedVault = vaultSnap.docs.map(d => ({ id: d.id, ...d.data() } as CloudNote)).filter(n => n.isStaged);
    
    let repairCount = 0;

    // --- PHASE 1: AGGRESSIVE HEALING ---
    // Fix all broken vault nodes BEFORE matching them to master notes
    for (const vNote of stagedVault) {
       if ((vNote.content?.includes("AI Extraction Offline") || !vNote.content || vNote.content.length < 50) && vNote.fileUrl?.startsWith('http')) {
          console.log(`[RAG Sync] Healing Staged Resource: ${vNote.title}`);
          try {
             const repairRes = await fetch("https://openrouter.ai/api/v1/chat/completions", {
                method: "POST",
                headers: {
                   "Authorization": `Bearer ${process.env.OPENROUTER_API_KEY}`,
                   "Content-Type": "application/json"
                },
                body: JSON.stringify({
                   model: "openai/gpt-4o-mini",
                   messages: [
                      { role: "system", content: "You are an Elite UPSC OCR Agent. Extract every word from this document perfectly into clean markdown. If it's a diagram, describe it academically." },
                      { role: "user", content: [{ type: "image_url", image_url: { url: vNote.fileUrl } }] }
                   ]
                })
             });
             const repairData = await repairRes.json();
             if (repairData.choices?.[0]?.message?.content) {
                const repairedText = repairData.choices[0].message.content;
                vNote.content = repairedText; // Update local object for Phase 2
                await updateDoc(doc(db, "cloud_notes", vNote.id!), { content: repairedText });
                repairCount++;
             }
          } catch (e) {
             console.error(`[RAG Sync] Healing Fault for ${vNote.title}:`, e);
          }
       }
    }

    // --- PHASE 2: SYNCHRONIZED MAPPING ---
    const batch = writeBatch(db);
    let updatedCount = 0;

    for (const note of allMasterNotes) {
       if (note.disableUpdates) continue;

       // Smart Tag Extraction
       let searchTags = [...(note.tags || [])];
       if (searchTags.length === 0 && note.title) {
          searchTags = note.title.toLowerCase().split(' ').filter(w => w.length > 2).map(w => w.replace(/[^a-z]/g, ''));
       }

       if (searchTags.length === 0) continue;

       // Match against HEALED vault and fresh news
       const matchedNews = recentAffairs.filter(a => {
          const title = (a.title || "").toLowerCase();
          return searchTags.some(k => title.includes(k));
       });

       const matchedVault = stagedVault.filter(v => {
          const title = (v.title || "").toLowerCase();
          return searchTags.some(k => title.includes(k));
       });

       const combined: UpdatePayload[] = [];
       
       matchedNews.forEach(m => {
          combined.push({
             title: m.title || "Target Node",
             source: m.source || "Current Affairs",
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
             // USE REPAIRED CONTENT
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
       processed: allMasterNotes.length, 
       healed: repairCount,
       synced: updatedCount 
    });

  } catch (error: any) {
    console.error("[RAG Sync] Pipeline Crash:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
