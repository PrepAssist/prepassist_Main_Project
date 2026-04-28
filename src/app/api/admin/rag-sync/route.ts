import { NextResponse } from "next/server";
import { db } from "@/lib/firebase";
import { collection, getDocs, doc, writeBatch, query, limit, orderBy, updateDoc } from "firebase/firestore";
import { checkTopicUpdates, CloudNote, UpdatePayload } from "@/lib/cloud_notes";

export async function POST() {
  try {
    console.log("[RAG Sync] Starting Global Pipeline Execution...");
    
    const [notesSnap, affairsSnap, vaultSnap] = await Promise.all([
       getDocs(collection(db, "cloud_notes")),
       getDocs(query(collection(db, "current_affairs"), orderBy("publish_date", "desc"), limit(150))),
       getDocs(query(collection(db, "cloud_notes"), orderBy("createdAt", "desc"), limit(150)))
    ]);

    const allNotes = notesSnap.docs.map(d => ({ id: d.id, ...d.data() } as CloudNote));
    const recentAffairs = affairsSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    const stagedVault = vaultSnap.docs.map(d => ({ id: d.id, ...d.data() } as CloudNote)).filter(n => n.isStaged);
    
    const batch = writeBatch(db);
    let updatedCount = 0;
    let repairCount = 0;

    for (const note of allNotes) {
       if (note.disableUpdates || note.isStaged) continue;

       let searchTags = [...(note.tags || [])];
       if (searchTags.length === 0 && note.title) {
          searchTags = note.title.split(' ').filter(w => w.length > 2).map(w => w.replace(/[^a-zA-Z]/g, '').toLowerCase());
       }

       if (searchTags.length === 0) continue;

       let latestUpdates = await checkTopicUpdates(searchTags);

       const fuzzyMatchesNews = recentAffairs.filter(affair => {
          const affairTitle = (affair.title || "").toLowerCase();
          return searchTags.some(keyword => affairTitle.includes(keyword));
       });

       const fuzzyMatchesVault = stagedVault.filter(vaultNote => {
          if (vaultNote.id === note.id) return false;
          const vaultTitle = (vaultNote.title || "").toLowerCase();
          return searchTags.some(keyword => vaultTitle.includes(keyword));
       });

       // AGGRESSIVE REPAIR: Force re-extraction for ALL matches showing "Offline"
       for (const vNote of fuzzyMatchesVault) {
          if ((vNote.content?.includes("AI Extraction") || !vNote.content) && vNote.fileUrl && vNote.fileUrl.startsWith('http')) {
             console.log(`[RAG Sync] Repairing: ${vNote.title}`);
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
                         { role: "system", content: "Extract all text from this UPSC document. Format cleanly." },
                         { role: "user", content: [{ type: "image_url", image_url: { url: vNote.fileUrl } }] }
                      ]
                   })
                });
                const repairData = await repairRes.json();
                if (repairData.choices?.[0]?.message?.content) {
                   const repairedText = repairData.choices[0].message.content;
                   vNote.content = repairedText;
                   await updateDoc(doc(db, "cloud_notes", vNote.id!), { content: repairedText });
                   repairCount++;
                }
             } catch (e) {
                console.error(`Repair Fault:`, e);
             }
          }
       }

       const combined: UpdatePayload[] = [...latestUpdates];
       
       fuzzyMatchesNews.forEach(m => {
          if (!combined.some(c => c.title === m.title)) {
             combined.push({
                title: m.title || "Target Node",
                source: m.source || "News",
                date: m.publish_date || new Date().toISOString().split('T')[0],
                excerpt: m.content ? m.content.substring(0, 5000) : "Context synchronized.",
                imageUrl: m.imageUrl || m.fileUrl
             });
          }
       });

       fuzzyMatchesVault.forEach(m => {
          if (!combined.some(c => c.title.includes(m.title))) {
             const fileUrl = m.fileUrl || m.imageUrl || "";
             const isImage = /\.(jpg|jpeg|png|webp|gif|svg)$/i.test(fileUrl);
             
             combined.push({
                title: `[Vault Data] ${m.title}`,
                source: "Personal Staging Vault",
                date: m.createdAt ? new Date(m.createdAt).toISOString().split('T')[0] : "Synced",
                excerpt: m.content || "[Empty Vault Record]",
                imageUrl: isImage ? fileUrl : undefined 
             });
          }
       });

       // FORCED PURGE: We update every note to ensure the UI cache is cleared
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
       processed: allNotes.length, 
       repaired: repairCount,
       updated: updatedCount 
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
