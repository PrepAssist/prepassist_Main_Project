const admin = require('firebase-admin');
const { Pinecone } = require('@pinecone-database/pinecone');
const fs = require('fs');
require('dotenv').config({ path: '.env.local' });

const serviceAccount = JSON.parse(fs.readFileSync('./gcp-key.json', 'utf8'));
if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();

async function testMatches() {
    const docRef = db.collection('cloud_notes').doc('local_mpzeoozp');
    const docSnap = await docRef.get();
    if (!docSnap.exists) {
        console.log("Note local_mpzeoozp not found!");
        return;
    }

    const note = docSnap.data();
    console.log("=== Querying Pinecone for:", note.title);

    const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });
    
    // Query current-affairs
    try {
        const idx = pinecone.index('current-affairs');
        const queryRes = await idx.query({
            vector: note.embedding,
            topK: 5,
            includeMetadata: true
        });
        console.log("\n--- current-affairs matches ---");
        (queryRes.matches || []).forEach(m => {
            console.log(`Score: ${m.score.toFixed(4)} | ID: ${m.id} | Title: "${m.metadata.title || m.metadata.metadata?.title}"`);
        });
    } catch (e) {
        console.log("Error querying current-affairs:", e.message);
    }

    // Query knowledge-base
    try {
        const idx = pinecone.index('knowledge-base');
        const queryRes = await idx.query({
            vector: note.embedding,
            topK: 5,
            includeMetadata: true
        });
        console.log("\n--- knowledge-base matches ---");
        (queryRes.matches || []).forEach(m => {
            console.log(`Score: ${m.score.toFixed(4)} | ID: ${m.id} | Title: "${m.metadata.title || m.metadata.metadata?.title}"`);
        });
    } catch (e) {
        console.log("Error querying knowledge-base:", e.message);
    }
}

testMatches().catch(console.error);
