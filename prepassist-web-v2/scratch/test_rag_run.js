const admin = require('firebase-admin');
const fs = require('fs');
require('dotenv').config({ path: '.env.local' });

const serviceAccount = JSON.parse(fs.readFileSync('./gcp-key.json', 'utf8'));
if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();

async function testRun() {
    console.log("Simulating RAG matching logic for note local_mpzepuqk (staged)...");
    const docRef = db.collection('cloud_notes').doc('local_mpzepuqk');
    const docSnap = await docRef.get();
    if (!docSnap.exists) {
        console.log("Note not found!");
        return;
    }

    const note = docSnap.data();
    console.log("Note Subject:", note.subject);
    
    // Let's run the actual Pinecone query using note.embedding
    const { Pinecone } = require('@pinecone-database/pinecone');
    const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });

    const affairsIndex = pinecone.index('current-affairs');
    const affairsQuery = await affairsIndex.query({
        vector: note.embedding,
        topK: 5,
        includeMetadata: true
    });
    console.log("\nMatches in current-affairs:");
    (affairsQuery.matches || []).forEach(m => {
        console.log(`Score: ${m.score.toFixed(4)} | Title: "${m.metadata.title || m.metadata.metadata?.title}"`);
    });
}

testRun().catch(console.error);
