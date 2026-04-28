import { NextResponse } from "next/server";
import { db } from "@/lib/firebase";
import { collection, getDocs, doc, writeBatch, query, limit, orderBy } from "firebase/firestore";
import { checkTopicUpdates, CloudNote, UpdatePayload } from "@/lib/cloud_notes";

export async function POST() {
  try {
    console.log("[RAG Sync] Starting Global Pipeline Execution...");
    
    // 1. Fetch all cloud notes and the most recent current affairs for fuzzy matching
    const [notesSnap, affairsSnap] = await Promise.all([
       getDocs(collection(db, "cloud_notes")),
       getDocs(query(collection(db, "current_affairs"), orderBy("publish_date", "desc"), limit(100)))
    ]);

    const allNotes = notesSnap.docs.map(d => ({ id: d.id, ...d.data() } as CloudNote));
    const recentAffairs = affairsSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    
    console.log(`[RAG Sync] Evaluating ${allNotes.length} notes against ${recentAffairs.length} recent news nodes.`);

    const batch = writeBatch(db);
    let updatedCount = 0;

    // 2. Iterate through each note and verify updates
    for (const note of allNotes) {
       if (note.disableUpdates) continue;

       // A. Tag-Based Matching (Standard Firestore Pipeline)
       let searchTags = [...(note.tags || [])];
       if (searchTags.length === 0 && note.title) {
          searchTags = note.title.split(' ')
             .filter(w => w.length > 2)
             .map(w => w.replace(/[^a-zA-Z]/g, '').toLowerCase());
          
          // Smart Acronym Mapper
          if (note.title.toLowerCase().includes("artificial intelligence")) searchTags.push("ai");
          if (note.title.toLowerCase().includes("upsc")) searchTags.push("ias", "civil services");
       }

       let latestUpdates: UpdatePayload[] = [];
       if (searchTags.length > 0) {
          latestUpdates = await checkTopicUpdates(searchTags);
       }

       // B. Fuzzy Semantic Matching (In-Memory Fallback)
       // If no updates found via tags, we check if title keywords exist in news titles/tags
       if (latestUpdates.length === 0 && note.title) {
          const titleLower = note.title.toLowerCase();
          const fuzzyMatches = recentAffairs.filter(affair => {
             const affairTitle = (affair.title || "").toLowerCase();
             const affairTags = (affair.tags || []).map((t: string) => t.toLowerCase());
             
             // Check if any keyword from note title is in affair title/tags
             return searchTags.some(keyword => 
                affairTitle.includes(keyword) || affairTags.includes(keyword)
             );
          });

          if (fuzzyMatches.length > 0) {
             latestUpdates = fuzzyMatches.slice(0, 5).map(m => ({
                title: m.title || "Fuzzy Match Node",
                source: m.source || "Global DB",
                date: m.publish_date || new Date().toISOString().split('T')[0],
                excerpt: m.content ? m.content.substring(0, 110) + "..." : "Semantic sync verified.",
                imageUrl: m.imageUrl || m.fileUrl
             }));
          }
       }

       const hasNewUpdates = latestUpdates.length > 0;
       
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
