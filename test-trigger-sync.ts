import * as dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

async function run() {
    console.log("Triggering RAG Sync for Repo Rate note...");
    const res = await fetch("http://localhost:3000/api/admin/rag-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trigger: "manual", sessionId: "test_run_" + Date.now() })
    });
    console.log("Status:", res.status);
    const data = await res.json();
    console.log("Result:", data);
}
run().catch(console.error);
