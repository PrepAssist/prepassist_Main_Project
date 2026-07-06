const admin = require('firebase-admin');
const { Pinecone } = require('@pinecone-database/pinecone');
const fs = require('fs');
require('dotenv').config({ path: '.env.local' });

const serviceAccount = JSON.parse(fs.readFileSync('./gcp-key.json', 'utf8'));
if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();

async function diagnose() {
    console.log("🔍 Diagnosing RAG Pipeline...\n");

    // 1. Check Firebase cloud_notes
    const snap = await db.collection('cloud_notes').get();
    const docs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    
    const staged = docs.filter(n => n.isStaged);
    const disabled = docs.filter(n => n.disableUpdates);
    const hasUpdates = docs.filter(n => n.hasUpdates);
    const eligible = docs.filter(n => !n.isStaged && !n.disableUpdates);

    console.log(`=== FIREBASE cloud_notes ===`);
    console.log(`Total docs:            ${docs.length}`);
    console.log(`isStaged=true:         ${staged.length}`);
    console.log(`disableUpdates=true:   ${disabled.length}`);
    console.log(`hasUpdates=true:       ${hasUpdates.length}`);
    console.log(`ELIGIBLE for sync:     ${eligible.length}`);
    console.log(``);

    // Sample a few eligible to show what they look like
    console.log(`=== SAMPLE of eligible notes ===`);
    eligible.slice(0, 5).forEach((n, i) => {
        console.log(`[${i+1}] title: "${n.title}" | userId: ${n.userId} | isStaged: ${n.isStaged} | disableUpdates: ${n.disableUpdates} | hasUpdates: ${n.hasUpdates}`);
    });

    // 2. Check Pinecone indexes
    const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });
    console.log(`\n=== PINECONE INDEX STATS ===`);
    const indexNames = ['current-affairs', 'knowledge-base', 'cloud-vault', 'reference-materials'];
    for (const name of indexNames) {
        try {
            const idx = pinecone.index(name);
            const stats = await idx.describeIndexStats();
            console.log(`${name}: ${stats.totalRecordCount} records, dimension: ${stats.dimension}`);
        } catch(e) {
            console.log(`${name}: ERROR - ${e.message}`);
        }
    }
}

diagnose().catch(console.error);
