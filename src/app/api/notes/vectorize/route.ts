import { NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebase-admin';
import { generateUPSCIdentity } from '@/lib/ai/google-embeddings';
import { pinecone } from '@/lib/pinecone';
import { cleanPythonDictOrJsonToMarkdown } from '@/lib/normalize-content';

export async function POST(req: Request) {
  try {
    const authHeader = req.headers.get("Authorization");
    const token = authHeader?.split(" ")[1];
    if (!token) return NextResponse.json({ error: "Missing Security Token" }, { status: 401 });

    let authenticatedUserId: string;
    try {
      const decodedToken = await adminAuth.verifyIdToken(token);
      authenticatedUserId = decodedToken.uid;
    } catch (e) {
      return NextResponse.json({ error: "Unauthenticated Node." }, { status: 401 });
    }

    const { noteId } = await req.json();
    if (!noteId) return NextResponse.json({ error: "Missing Target Note Identifier." }, { status: 400 });

    // Fetch note from Firestore
    const noteRef = adminDb.collection("cloud_notes").doc(noteId);
    const noteSnap = await noteRef.get();

    if (!noteSnap.exists) {
      return NextResponse.json({ error: "Note not found." }, { status: 404 });
    }

    const noteData = noteSnap.data();

    // Structural Security: strictly enforce user matches owner of note
    if (noteData.userId !== authenticatedUserId) {
      return NextResponse.json({ error: "Security Mismatch: Insufficient Clearance." }, { status: 403 });
    }

    const rawContent = noteData.content || "";
    const textToEmbed = cleanPythonDictOrJsonToMarkdown(rawContent);
    if (textToEmbed.length < 5 || textToEmbed === 'Data Encrypted') {
      return NextResponse.json({ success: true, message: "Empty/Encrypted note skipped." });
    }

    const CHUNK_SIZE = 3000;
    const OVERLAP = 500;
    const chunks: string[] = [];
    
    let start = 0;
    while (start < textToEmbed.length) {
      const end = Math.min(start + CHUNK_SIZE, textToEmbed.length);
      chunks.push(textToEmbed.substring(start, end));
      if (end === textToEmbed.length) break;
      start = end - OVERLAP;
    }
    
    // Limit chunks for realtime API (max ~90k chars)
    const processableChunks = chunks.slice(0, 30);
    
    const records = [];
    let primaryVector = null;
    
    for (let i = 0; i < processableChunks.length; i++) {
        const chunkVector = await generateUPSCIdentity(processableChunks[i]);
        if (i === 0) primaryVector = chunkVector;
        
        records.push({
            id: processableChunks.length === 1 ? noteId : `${noteId}_chunk_${i}`,
            values: chunkVector,
            metadata: {
              userId: noteData.userId || 'unknown',
              title: noteData.title || '',
              subject: noteData.subject || '',
              type: noteData.type || 'note',
              tags: noteData.tags || [],
              content: processableChunks[i],
              chunk_index: i,
              isStaged: noteData.isStaged === true
            }
        });

        // Pace requests by 250ms to prevent triggering Google's burst concurrency limit
        if (i < processableChunks.length - 1) {
            await new Promise(resolve => setTimeout(resolve, 250));
        }
    }

    const index = pinecone.index('cloud-vault');
    if (records.length > 0) {
        await index.upsert({ records });
    }
    
    const vector = primaryVector || [];

    // Cache the generated embedding back to Firestore to save costs/prevent redundant runs
    const updatePayload: any = {
      embedding: vector,
      lastSyncDate: Date.now()
    };
    if (noteData.lastRAGSyncDate) {
      updatePayload.lastRAGSyncDate = updatePayload.lastSyncDate;
    }
    await noteRef.update(updatePayload);

    const sessionId = "realtime_" + Date.now().toString();
    await adminDb.collection("rag_logs").doc(sessionId).set({
        id: sessionId,
        startTime: Date.now() - 500, // Approximate start time for single fast syncs
        endTime: Date.now(),
        durationMs: 500,
        trigger: 'realtime',
        status: 'success',
        processedCount: 1,
        syncedCount: 1,
        purgedCount: 0
    });

    return NextResponse.json({ success: true, message: "Note vectorized successfully." });

  } catch (error: any) {
    console.warn("Vectorization API background warning:", error);
    return NextResponse.json({ success: false, message: error.message || "RAG background sync deferred." }, { status: 200 });
  }
}
