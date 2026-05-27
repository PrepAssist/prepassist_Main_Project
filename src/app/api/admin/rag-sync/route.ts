import { NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebase-admin';
import { isAdminEmail } from '@/lib/rbac';
import { generateUPSCIdentity } from '@/lib/ai/google-embeddings';

// Calculates Cosine Similarity between two embedding vectors
function cosineSimilarity(v1: number[], v2: number[]): number {
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < v1.length; i++) {
    dotProduct += v1[i] * v2[i];
    normA += v1[i] * v1[i];
    normB += v2[i] * v2[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

export async function POST(req: Request) {
   try {
      const authHeader = req.headers.get("Authorization");
      const token = authHeader?.split(" ")[1];
      
      if (!token) return NextResponse.json({ error: "Missing Security Token" }, { status: 401 });

      const decodedToken = await adminAuth.verifyIdToken(token);
      if (!decodedToken) return NextResponse.json({ error: "Unauthenticated Node." }, { status: 401 });

      const userDoc = await adminDb.collection('users').doc(decodedToken.uid).get();
      const userData = userDoc.exists ? userDoc.data() : null;
      const isAssignedAdmin = userData?.role === "admin";
      const isStaticAdmin = isAdminEmail(decodedToken.email);

      if (!isAssignedAdmin && !isStaticAdmin) {
          return NextResponse.json({ error: "Insufficient Matrix Clearance." }, { status: 403 });
      }

      console.log('--- Starting Global Multi-Source RAG Sync Protocol ---');
      
      // 1. Fetch all Cloud Notes (both users' notes and raw uploaded notes in the cloud)
      const notesSnap = await adminDb.collection('cloud_notes').get();
      console.log(`Analyzing ${notesSnap.size} target nodes...`);

      // Local cache for embeddings to prevent redundant Google API calls during loop
      const embeddingCache = new Map<string, number[]>();
      async function getEmbedding(text: string): Promise<number[]> {
         const cleanText = text.trim().substring(0, 1500); // chunk to keep embedding calls swift and clean
         if (!cleanText) return new Array(3072).fill(0);
         if (embeddingCache.has(cleanText)) {
            return embeddingCache.get(cleanText)!;
         }
         const vector = await generateUPSCIdentity(cleanText);
         embeddingCache.set(cleanText, vector);
         return vector;
      }

      let totalUpdated = 0;
      const batchSize = 100;
      let currentBatch = adminDb.batch();
      let batchCount = 0;

      for (const noteDoc of notesSnap.docs) {
         const noteId = noteDoc.id;
         const note = noteDoc.data();
         const processedIds = note.processedUpdateIds || [];
         
         // Skip only if explicitly disabled
         if (note.disableUpdates === true) continue;
         
         // Aggregate tags: Explicit Tags + Subject + Title Keywords
         let tags = note.tags || [];
         if (note.subject) tags.push(note.subject);
         
         // Extract title keywords (length > 3)
         const titleKeywords = note.title ? note.title.split(/[\s,:-]+/).filter((w: string) => w.length > 3) : [];
         tags = [...new Set([...tags, ...titleKeywords])];

         if (tags.length === 0) continue;

         const lowerTags = tags.map((t: string) => t.toLowerCase().trim()).slice(0, 10);

         // A. Fetch current_affairs matching any of these tags
         const affairsSnap = await adminDb.collection('current_affairs')
            .where('tags', 'array-contains-any', lowerTags)
            .get();

         // B. Fetch other cloud_notes matching any of these tags
         const otherNotesSnap = await adminDb.collection('cloud_notes')
            .where('tags', 'array-contains-any', lowerTags)
            .get();

         interface Candidate {
            id: string;
            title: string;
            content: string;
            tags: string[];
            subject?: string;
            source: string;
            date: string;
         }
         
         const candidates: Candidate[] = [];

         // Map current affairs candidates
         affairsSnap.docs.forEach(doc => {
            if (processedIds.includes(doc.id)) return;
            const data = doc.data();
            candidates.push({
               id: doc.id,
               title: data.title || "Target Synchronization Node",
               content: data.content || "",
               tags: (data.tags || []).map((t: string) => t.toLowerCase().trim()),
               source: data.source || data.sourceType || "Daily Global DB",
               date: data.publishDate || data.publishedDate || new Date().toISOString().split('T')[0]
            });
         });

         // Map other cloud notes / raw notes in the cloud candidates
         otherNotesSnap.docs.forEach(doc => {
            if (doc.id === noteId) return; // Exclude current note
            if (processedIds.includes(doc.id)) return;
            const data = doc.data();
            candidates.push({
               id: doc.id,
               title: `[Community Insight] ${data.title || "Raw Note"}`,
               content: data.content || "",
               tags: (data.tags || []).map((t: string) => t.toLowerCase().trim()),
               subject: data.subject,
               source: "Global Cloud Vault",
               date: data.createdAt ? new Date(data.createdAt).toISOString().split('T')[0] : new Date().toISOString().split('T')[0]
            });
         });

         if (candidates.length === 0) continue;

         // Rank candidates by tag overlap + metadata to limit embedding API calls to top 5
         const rankedCandidates = candidates.map(c => {
            const matchingTags = c.tags.filter(t => lowerTags.includes(t));
            const tagScore = lowerTags.length > 0 ? matchingTags.length / lowerTags.length : 0;
            const subjectScore = (c.subject && note.subject && c.subject.toLowerCase().trim() === note.subject.toLowerCase().trim()) ? 0.3 : 0;
            return { candidate: c, initialScore: tagScore + subjectScore, tagRatio: tagScore };
         })
         .sort((a, b) => b.initialScore - a.initialScore)
         .slice(0, 5); // Limit to top 5 candidates

         const updates = [];

         for (const item of rankedCandidates) {
            const c = item.candidate;
            const tagRatio = item.tagRatio;
            
            try {
               // Generate embedding for target note and candidate note
               const targetText = `${note.title || ""} ${note.content || ""}`;
               const candidateText = `${c.title || ""} ${c.content || ""}`;

               const targetVector = await getEmbedding(targetText);
               const candidateVector = await getEmbedding(candidateText);

               const vectorScore = cosineSimilarity(targetVector, candidateVector);

               // Match threshold of 70% (0.70) for either vector similarity OR tag overlap
               if (vectorScore >= 0.70 || tagRatio >= 0.70) {
                  const matchPercentage = Math.round(Math.max(vectorScore, tagRatio) * 100);
                  updates.push({
                     id: c.id,
                     title: c.title,
                     source: `${c.source} (${matchPercentage}% Match)`,
                     date: c.date,
                     excerpt: c.content ? c.content.substring(0, 110) + "..." : "Additional synchronization parameters mapped.",
                     content: c.content || ""
                  });
               }
            } catch (err: any) {
               console.warn(`Vector matching failed for candidate ${c.id}:`, err);
               // Fallback: If tag overlap is >= 70%
               if (tagRatio >= 0.70) {
                  updates.push({
                     id: c.id,
                     title: c.title,
                     source: `${c.source} (${Math.round(tagRatio * 100)}% Tag Match)`,
                     date: c.date,
                     excerpt: c.content ? c.content.substring(0, 110) + "..." : "Additional synchronization parameters mapped.",
                     content: c.content || ""
                  });
               }
            }
         }

         if (updates.length > 0) {
            currentBatch.update(noteDoc.ref, {
               hasUpdates: true,
               updatesList: updates,
               lastSyncDate: Date.now()
            });

            batchCount++;
            totalUpdated++;

            if (batchCount >= batchSize) {
               await currentBatch.commit();
               currentBatch = adminDb.batch();
               batchCount = 0;
            }
         }
      }

      if (batchCount > 0) {
         await currentBatch.commit();
      }

      console.log(`--- RAG Sync Complete: ${totalUpdated} nodes updated ---`);
      
      // Persist absolute execution telemetry for the 9:00 AM Protocol Audit Matrix
      await adminDb.collection('system_logs').add({
         type: 'rag_sync',
         timestamp: Date.now(),
         updatedCount: totalUpdated,
         processedCount: notesSnap.size,
         executedBy: decodedToken.email || decodedToken.uid
      });

      return NextResponse.json({ 
         success: true, 
         message: `RAG Sync Protocol Executed. ${totalUpdated} user notes synchronized with global intelligence.`,
         processedCount: notesSnap.size,
         updatedCount: totalUpdated
      });

   } catch (error: any) {
      console.error("Global RAG Sync Panic:", error);
      return NextResponse.json({ error: `Sync System Crash: ${error.message}` }, { status: 500 });
   }
}
