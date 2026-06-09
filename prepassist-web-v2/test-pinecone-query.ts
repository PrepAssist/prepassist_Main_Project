import * as dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { adminDb } from './src/lib/firebase-admin';
import { pinecone } from './src/lib/pinecone';

async function run() {
    const doc = await adminDb.collection("cloud_notes").doc("local_mq6a6xa2").get();
    const vector = doc.data()?.embedding;
    const userId = doc.data()?.userId;
    
    if (!vector) {
        console.log("No embedding found");
        return;
    }

    const personalVaultIndex = pinecone.index('cloud-vault');
    const queryResponse = await personalVaultIndex.query({
        vector,
        topK: 5,
        filter: { userId },
        includeMetadata: true
    });
    
    console.log(`Query returned ${queryResponse.matches?.length || 0} matches`);
    queryResponse.matches?.forEach(m => {
        console.log(`- ID: ${m.id}, Score: ${m.score}, Title: ${m.metadata?.title}`);
    });
}
run().catch(console.error);
