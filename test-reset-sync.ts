import * as dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { adminDb } from './src/lib/firebase-admin';

async function run() {
    const docRef = adminDb.collection("cloud_notes").doc("local_mq6a6xa2");
    await docRef.update({
        hasUpdates: false,
        lastRAGSyncDate: 0,
        updatesList: []
    });
    console.log("Reset Repo rate india note!");

    console.log("Triggering RAG Sync for Repo Rate note...");
    const res = await fetch("http://localhost:3000/api/admin/rag-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trigger: "manual", sessionId: "test_run_" + Date.now() })
    });
    const data = await res.json();
    console.log("Result:", data);
}
run().catch(console.error);
