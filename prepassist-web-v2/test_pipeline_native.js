const admin = require('firebase-admin');
const fs = require('fs');
const http = require('http');

const serviceAccount = JSON.parse(fs.readFileSync('./gcp-key.json', 'utf8'));
if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();

async function run() {
    console.log("1. Wiping updates list and resetting sync date for upsc_core_foundations_guide...");
    await db.collection('cloud_notes').doc('local_mqrrerfg').update({
        hasUpdates: false,
        updatesList: [],
        lastRAGSyncDate: 0,
        isStaged: false // Just to be 100% sure
    });
    
    console.log("2. Running native RAG Sync Pipeline via Next.js API...");
    while (true) {
        const result = await new Promise((resolve, reject) => {
            const req = http.request({
                hostname: 'localhost',
                port: 3000,
                path: '/api/admin/rag-sync',
                method: 'POST',
                headers: { 'Content-Type': 'application/json' }
            }, (res) => {
                let data = '';
                res.on('data', chunk => data += chunk);
                res.on('end', () => resolve(JSON.parse(data)));
            });
            req.on('error', reject);
            req.write(JSON.stringify({ sessionId: "test-pipeline-native", trigger: "manual" }));
            req.end();
        });
        
        console.log("   Batch synced:", result.processed, "Updated:", result.updated);
        if (!result.hasMore || result.processed === 0) {
            console.log("   Sync complete!");
            break;
        }
    }
    
    console.log("3. Fetching final Database Output...");
    const d = await db.collection('cloud_notes').doc('local_mqrrerfg').get();
    const data = d.data();
    console.log('\n--- FINAL RESULTS ---');
    console.log('Title:', data.title);
    console.log('Updates List:');
    (data.updatesList || []).forEach((u, i) => {
        console.log(`[${i+1}] ${u.title} (Source: ${u.source})`);
    });
}
run().catch(console.error);
