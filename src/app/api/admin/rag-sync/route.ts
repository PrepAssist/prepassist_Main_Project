import { NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebase-admin';
import { isAdminEmail } from '@/lib/rbac';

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

      console.log('--- Starting Global RAG Sync Protocol ---');
      
      // 1. Fetch all Cloud Notes
      const notesSnap = await adminDb.collection('cloud_notes').get();
      
      console.log(`Analyzing ${notesSnap.size} target nodes...`);

      let totalUpdated = 0;
      const batchSize = 100;
      let currentBatch = adminDb.batch();
      let batchCount = 0;

      for (const noteDoc of notesSnap.docs) {
         const note = noteDoc.data();
         
         // Skip only if explicitly disabled
         if (note.disableUpdates === true) continue;
         
         // Aggregate tags: Explicit Tags + Subject + Title Keywords
         let tags = note.tags || [];
         if (note.subject) tags.push(note.subject);
         
         // Intelligence: Extract meaningful keywords from title (length > 3)
         const titleKeywords = note.title ? note.title.split(/[\s,:-]+/).filter((w: string) => w.length > 3) : [];
         tags = [...new Set([...tags, ...titleKeywords])];

         if (tags.length === 0) continue;

         // Check for updates in current_affairs
         const lowerTags = tags.map((t: string) => t.toLowerCase().trim()).slice(0, 10);
         const affairsSnap = await adminDb.collection('current_affairs')
            .where('tags', 'array-contains-any', lowerTags)
            .get();

         if (!affairsSnap.empty) {
            const updates = affairsSnap.docs.map(doc => {
               const data = doc.data();
               return {
                  title: data.title || "Target Synchronization Node",
                  source: data.source || data.sourceType || "Daily Global DB",
                  date: data.publishDate || data.publishedDate || new Date().toISOString().split('T')[0],
                  excerpt: data.content ? data.content.substring(0, 110) + "..." : "Additional synchronization parameters mapped."
               };
            });

            // Update the note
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
