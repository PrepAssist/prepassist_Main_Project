const admin = require('firebase-admin');
const { Pinecone } = require('@pinecone-database/pinecone');
const fs = require('fs');
require('dotenv').config({ path: '.env.local' });

const serviceAccount = JSON.parse(fs.readFileSync('./gcp-key.json', 'utf8'));
if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();

async function runDiagnosis() {
    console.log("🔍 Starting Repo Rate Match Inspection...\n");

    // 1. Fetch all cloud_notes
    const snap = await db.collection('cloud_notes').get();
    const docs = snap.docs.map(d => ({ id: d.id, ...d.data() }));

    // Find the master note containing "Repo Rate"
    const masterNotes = docs.filter(n => !n.isStaged && n.title.toLowerCase().includes("repo"));
    console.log(`=== MASTER NOTES (Notes Tracker) ===`);
    masterNotes.forEach(n => {
        console.log(`ID: ${n.id}`);
        console.log(`Title: "${n.title}"`);
        console.log(`Has Embedding: ${!!n.embedding}`);
        console.log(`Ignored IDs: ${JSON.stringify(n.ignoredUpdateIds || [])}`);
        console.log(`Updates List: ${JSON.stringify((n.updatesList || []).map(u => u.title))}`);
        console.log(`Last RAG Sync: ${n.lastRAGSyncDate ? new Date(n.lastRAGSyncDate).toISOString() : 'Never'}`);
        console.log(`Last Sync Date: ${n.lastSyncDate ? new Date(n.lastSyncDate).toISOString() : 'Never'}`);
        console.log(`-----------------------------------`);
    });

    // Find the raw upload note containing "Repo Rate"
    const rawNotes = docs.filter(n => n.isStaged && n.title.toLowerCase().includes("repo"));
    console.log(`\n=== RAW NOTES (Cloud Vault) ===`);
    rawNotes.forEach(n => {
        console.log(`ID: ${n.id}`);
        console.log(`Title: "${n.title}"`);
        console.log(`Type: "${n.type}"`);
        console.log(`Content Preview: "${n.content ? n.content.substring(0, 150) + '...' : 'None'}"`);
        console.log(`-----------------------------------`);
    });

    if (masterNotes.length === 0 || !masterNotes[0].embedding) {
        console.log("❌ Master note not found or has no cached embedding. Cannot perform Pinecone lookup.");
        return;
    }

    const masterNote = masterNotes[0];
    const pc = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });
    
    // Query personal cloud-vault
    console.log(`\n=== QUERYING PINECONE cloud-vault INDEX ===`);
    try {
        const index = pc.index('cloud-vault');
        let vector = masterNote.embedding;
        if (typeof vector === 'string') {
            vector = JSON.parse(vector);
        }
        
        const queryRes = await index.query({
            vector: vector,
            topK: 100,
            filter: { userId: masterNote.userId },
            includeMetadata: true
        });

        console.log(`Found ${queryRes.matches?.length || 0} matches in cloud-vault index:`);
        queryRes.matches?.forEach((m, idx) => {
            console.log(`[${idx+1}] Score: ${m.score.toFixed(4)} | ID: ${m.id}`);
            console.log(`    Title: "${m.metadata?.title}"`);
            console.log(`    Content Snippet: "${m.metadata?.content?.substring(0, 100) || ''}..."`);
            
            // Check if this matches a raw document in firestore
            const fsDoc = docs.find(d => d.id === m.id);
            if (fsDoc) {
                console.log(`    Firestore status: isStaged=${fsDoc.isStaged}, type=${fsDoc.type}, isIgnored=${masterNote.ignoredUpdateIds?.includes(fsDoc.id)}`);
            } else {
                console.log(`    Firestore status: NOT FOUND in Firestore cloud_notes!`);
            }
            console.log(`    -----------------------------------`);
        });
    } catch(e) {
        console.error("❌ Pinecone error:", e.message);
    }
}

runDiagnosis().catch(console.error);
