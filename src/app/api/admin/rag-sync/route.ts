import { NextResponse } from "next/server";
import { db } from "@/lib/firebase";
import { collection, getDocs, doc, writeBatch, query, limit, orderBy } from "firebase/firestore";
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

    for (const note of allNotes) {
       if (note.disableUpdates || note.isStaged) continue;

       let searchTags = [...(note.tags || [])];
       if (searchTags.length === 0 && note.title) {
          searchTags = note.title.split(' ')
             .filter(w => w.length > 2)
             .map(w => w.replace(/[^a-zA-Z]/g, '').toLowerCase());
          
          const title = note.title.toLowerCase();
          if (title.includes("artificial intelligence")) searchTags.push("ai", "ml");
          if (title.includes("tech")) searchTags.push("technology", "digital");
          if (title.includes("upsc")) searchTags.push("ias", "exam");
          if (title.includes("monsoon")) searchTags.push("rainfall", "climate");
       }

       if (searchTags.length === 0) continue;

       let latestUpdates = await checkTopicUpdates(searchTags);

       const fuzzyMatchesNews = recentAffairs.filter(affair => {
          const affairTitle = (affair.title || "").toLowerCase();
          const affairTags = (affair.tags || []).map((t: string) => t.toLowerCase());
          return searchTags.some(keyword => affairTitle.includes(keyword) || affairTags.some(t => t.includes(keyword)));
       });

       const fuzzyMatchesVault = stagedVault.filter(vaultNote => {
          if (vaultNote.id === note.id) return false;
          const vaultTitle = (vaultNote.title || "").toLowerCase();
          return searchTags.some(keyword => vaultTitle.includes(keyword));
       });

       const combined: UpdatePayload[] = [...latestUpdates];
       
       fuzzyMatchesNews.forEach(m => {
          if (!combined.some(c => c.title === m.title)) {
             combined.push({
                title: m.title || "Target Update Node",
                source: m.source || "Current Affairs DB",
                date: m.publish_date || new Date().toISOString().split('T')[0],
                excerpt: m.content ? m.content.substring(0, 3000) : "Context synchronized.",
                imageUrl: m.imageUrl || m.fileUrl
             });
          }
       });

       fuzzyMatchesVault.forEach(m => {
          if (!combined.some(c => c.title.includes(m.title))) {
             const fileUrl = m.fileUrl || m.imageUrl || "";
             const isImage = /\.(jpg|jpeg|png|webp|gif|svg)$/i.test(fileUrl);
             
             // AGGRESSIVE DATA RECOVERY: 
             // We must filter out our own previous warning messages to find real data.
             const isLegacyWarning = m.content && (
                m.content.includes("Note: This vault resource") || 
                m.content.includes("AI Extraction Offline") ||
                m.content.includes("[Raw Vault Resource]")
             );

             const contentToShow = m.content && m.content.length > 20 && !isLegacyWarning
                ? m.content
                : `[Raw Vault Resource]: ${m.title}. Ready for AI synthesis.`;

             combined.push({
                title: `[Vault Data] ${m.title}`,
                source: "Personal Staging Vault",
                date: m.createdAt ? new Date(m.createdAt).toISOString().split('T')[0] : "Synced",
                excerpt: contentToShow,
                imageUrl: isImage ? fileUrl : undefined 
             });
          }
       });

       const syncPayload = JSON.parse(JSON.stringify({
          hasUpdates: combined.length > 0,
          updatesList: combined.slice(0, 15), 
          lastSyncDate: Date.now()
       }));

       const noteRef = doc(db, "cloud_notes", note.id!);
       batch.update(noteRef, syncPayload);
       updatedCount++;
    }

    if (updatedCount > 0) await batch.commit();

    return NextResponse.json({ success: true, processed: allNotes.length, updated: updatedCount });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
