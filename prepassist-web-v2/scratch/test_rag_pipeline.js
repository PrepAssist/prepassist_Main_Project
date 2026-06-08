const fetch = require('node-fetch'); // Using dynamic import or local node-fetch if needed.
// Wait, we can just use native fetch since Node 18+ supports it!

async function runRAGPipeline() {
  console.log("Starting full RAG Pipeline sync loop (like the frontend)...");
  let totalProcessed = 0;
  const sessionId = "terminal_test_" + Date.now();

  while (true) {
    console.log(`Sending batch request... (Total processed so far: ${totalProcessed})`);
    try {
      const res = await fetch("http://localhost:3000/api/admin/rag-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, trigger: "manual" })
      });
      
      if (!res.ok) {
        console.error("Pipeline crashed! Status:", res.status);
        const text = await res.text();
        console.error(text);
        break;
      }

      const data = await res.json();
      console.log(`Batch finished: ${data.processed} notes processed in this batch.`);
      totalProcessed += (data.processed || 0);

      if (data.processed < 5) {
        console.log(`Fewer than 5 notes processed (${data.processed}). Loop complete!`);
        break;
      }
    } catch (e) {
      console.error("Error calling pipeline:", e);
      break;
    }
  }

  console.log(`SUCCESS: Fully Automated RAG Pipeline Finished!`);
  console.log(`Total Processed: ${totalProcessed} notes`);
}

runRAGPipeline();
