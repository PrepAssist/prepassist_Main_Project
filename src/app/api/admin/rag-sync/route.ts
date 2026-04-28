import { NextResponse } from "next/server";
import { db } from "@/lib/firebase";
import { collection, getDocs, doc, writeBatch } from "firebase/firestore";
import { checkTopicUpdates, CloudNote } from "@/lib/cloud_notes";

export async function POST() {
  try {
    console.log("[RAG Sync] Starting Global Pipeline Execution...");
    
    // 1. Fetch all cloud notes across the entire ecosystem
    const notesSnap = await getDocs(collection(db, "cloud_notes"));
    const allNotes = notesSnap.docs.map(d => ({ id: d.id, ...d.data() } as CloudNote));
    
    console.log(`[RAG Sync] Found ${allNotes.length} nodes to evaluate.`);

    const batch = writeBatch(db);
    let updatedCount = 0;

    // 2. Iterate through each note and verify updates against current_affairs
    // Using a loop with a small delay or Promise.all if count is manageable
    for (const note of allNotes) {
       if (!note.tags || note.tags.length === 0 || note.disableUpdates) continue;

       const latestUpdates = await checkTopicUpdates(note.tags);
       
       const hasNewUpdates = latestUpdates.length > 0;
       
       // Only update if there's a state change or new content to map
       // We compare update counts or just force update the list to be fresh
       if (hasNewUpdates !== note.hasUpdates || latestUpdates.length !== (note.updatesList?.length || 0)) {
          const noteRef = doc(db, "cloud_notes", note.id!);
          batch.update(noteRef, {
             hasUpdates: hasNewUpdates,
             updatesList: latestUpdates,
             lastSyncDate: Date.now()
          });
          updatedCount++;
       }
    }

    // 3. Commit the batch if there are updates
    if (updatedCount > 0) {
       await batch.commit();
    }

    console.log(`[RAG Sync] Pipeline completed. Updated ${updatedCount} notes.`);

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
