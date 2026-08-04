import { adminDb } from '../src/lib/firebase-admin';
import { cleanPythonDictOrJsonToMarkdown } from '../src/lib/normalize-content';

async function sanitizeAllLegacyNotes() {
  console.log("=== STARTING LEGACY FIRESTORE NOTE SANITIZATION FOR ALL STUDENTS ===");

  try {
    const snapshot = await adminDb.collection("cloud_notes").get();
    console.log(`Found ${snapshot.docs.length} total notes across all students.`);

    let sanitizedCount = 0;
    let skippedCount = 0;

    const batchSize = 500;
    let batch = adminDb.batch();
    let currentBatchOps = 0;

    for (const docSnap of snapshot.docs) {
      const data = docSnap.data();
      const rawContent = data.content || "";

      if (!rawContent || typeof rawContent !== 'string') {
        skippedCount++;
        continue;
      }

      const cleanedContent = cleanPythonDictOrJsonToMarkdown(rawContent);

      if (cleanedContent !== rawContent) {
        batch.update(docSnap.ref, {
          content: cleanedContent,
          updatedAt: Date.now()
        });
        sanitizedCount++;
        currentBatchOps++;

        if (currentBatchOps >= batchSize) {
          await batch.commit();
          console.log(`Committed batch of ${currentBatchOps} sanitized notes.`);
          batch = adminDb.batch();
          currentBatchOps = 0;
        }
      } else {
        skippedCount++;
      }
    }

    if (currentBatchOps > 0) {
      await batch.commit();
      console.log(`Committed final batch of ${currentBatchOps} sanitized notes.`);
    }

    console.log(`\n=== SANITIZATION COMPLETE ===`);
    console.log(`Total Notes Processed: ${snapshot.docs.length}`);
    console.log(`Notes Cleaned & Sanitized: ${sanitizedCount}`);
    console.log(`Notes Already Clean: ${skippedCount}`);

  } catch (error) {
    console.error("Migration Script Error:", error);
  }
}

sanitizeAllLegacyNotes();
