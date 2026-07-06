import { Pinecone } from '@pinecone-database/pinecone';
import * as admin from 'firebase-admin';
import * as dotenv from 'dotenv';
import { generateUPSCIdentity } from '../src/lib/ai/google-embeddings';

dotenv.config({ path: '.env.local' });

const serviceAccount = require('../gcp-key.json');
if (!admin.apps.length) {
    admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
}
const db = admin.firestore();

const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY! });

async function test() {
    const notesSnap = await db.collection('cloud_notes').limit(3).get();
    for (const doc of notesSnap.docs) {
        const note = doc.data();
        console.log('\n=============================');
        console.log('Testing Note:', note.title);
        const textToEmbed = `${note.title}\n${(note.content || "").substring(0, 1000)}`;
        
        let vector = note.embedding;
        if (!vector) {
           vector = await generateUPSCIdentity(textToEmbed);
        }
        
        const affairsIndex = pinecone.index('current-affairs');
        const affairsQuery = await affairsIndex.query({
            vector,
            topK: 3,
            includeMetadata: true
        });
        
        console.log('Top Match Score:', affairsQuery.matches[0]?.score);
        console.log('Top Match Title:', affairsQuery.matches[0]?.metadata?.title);
        
        console.log('Second Match Score:', affairsQuery.matches[1]?.score);
        console.log('Second Match Title:', affairsQuery.matches[1]?.metadata?.title);
    }
}

test().catch(console.error);
