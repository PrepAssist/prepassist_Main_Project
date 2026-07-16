async function run() {
  const res = await fetch("http://localhost:3000/api/notes/merge-updates", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      existingContent: "<h3>Existing Core Notes:</h3><p>This is a test existing note.</p>",
      updates: [{
        title: "Climate Change and Inter-State River Water Disputes: The Cauvery Case",
        source: "The Hindu",
        date: "2026-07-15",
        excerpt: "### Climate Change Impact on River Flows\nA recent study by IIT Gandhinagar indicates a potential 'near-term decline' of approximately 3.5% in Cauvery basin waters between 2026 and 2050, contrasting with projected increases in most northern Indian rivers. This highlights a critical and often overlooked aspect of climate change: its differentiated impact on regional water resources. While global warming might increase overall rainfall in some parts, specific river basins like the Cauvery could experience reduced flows due to altered monsoon patterns, increased evaporation, or changed hydrological cycles."
      }]
    })
  });
  const text = await res.text();
  console.log("RESPONSE:", text);
}
run();
