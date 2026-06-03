import * as admin from 'firebase-admin';
import { Pinecone } from '@pinecone-database/pinecone';
import * as dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

// Initialize Firebase
const serviceAccount = require('../gcp-key.json');
if (!admin.apps.length) {
    admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
}
const db = admin.firestore();

// Initialize Pinecone
const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY! });

async function checkStats() {
    console.log("=== FIREBASE STATS ===");
    const fbCollections = ['current_affairs', 'cloud_notes', 'cloud_notes_vault'];
    for (const col of fbCollections) {
        try {
            const snapshot = await db.collection(col).count().get();
            console.log(`- ${col}: ${snapshot.data().count} documents`);
        } catch (e: any) {
            console.log(`- ${col}: Error fetching count`);
        }
    }

    console.log("\n=== PINECONE STATS ===");
    const pcIndexes = ['current-affairs', 'knowledge-base', 'reference-materials'];
    for (const idx of pcIndexes) {
        try {
            const stats = await pinecone.index(idx).describeIndexStats();
            console.log(`- ${idx}: ${stats.totalRecordCount} vectors (Dimension: ${stats.dimension})`);
        } catch (e: any) {
            console.log(`- ${idx}: Error fetching stats`);
        }
    }
}

checkStats().catch(console.error);
