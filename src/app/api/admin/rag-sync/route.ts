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
    for (const note of allNotes) {
       if (note.disableUpdates) continue;

       // Smart Search: If tags are missing, use Title keywords as temporary search vectors
       let searchTags = [...(note.tags || [])];
       if (searchTags.length === 0 && note.title) {
          // Split title by spaces and clean up common words
          searchTags = note.title.split(' ')
             .filter(w => w.length > 3)
             .map(w => w.replace(/[^a-zA-Z]/g, '').toLowerCase());
       }

       if (searchTags.length === 0) continue;

       // Trigger the normalization-aware matching engine
       const latestUpdates = await checkTopicUpdates(searchTags);
       const hasNewUpdates = latestUpdates.length > 0;
       
       // FORCE UPDATE: Ensure the latest content is always mapped even if count matches
       // This guarantees that "Today's news" replaces yesterday's news in the tracker.
       // Deep-clean the payload to prevent Firestore "undefined" crashes
       const syncPayload = JSON.parse(JSON.stringify({
          hasUpdates: hasNewUpdates,
          updatesList: latestUpdates,
          lastSyncDate: Date.now()
       }));

       const noteRef = doc(db, "cloud_notes", note.id!);
       batch.update(noteRef, syncPayload);
       updatedCount++;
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
