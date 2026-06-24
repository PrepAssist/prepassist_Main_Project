const http = require('http');

async function sync() {
    let eligible = 100;
    while (eligible > 0) {
        try {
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
                req.write(JSON.stringify({ sessionId: "loop-sync-safe", trigger: "manual" }));
                req.end();
            });
            
            console.log("Batch synced:", result.processed, "Updated:", result.updated, "Remaining:", result.totalEligible);
            eligible = result.totalEligible;
            if (!result.hasMore || result.processed === 0) {
                console.log("Sync complete!");
                break;
            }
        } catch (e) {
            console.log("Error in loop, retrying...", e.message);
        }
    }
}
sync().catch(console.error);
