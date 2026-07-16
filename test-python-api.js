async function run() {
  const res = await fetch("https://prepassist-extractor-848376794933.europe-west1.run.app/api/notes/merge-updates", {
    method: "POST",
    headers: { 
      "Content-Type": "application/json",
      "Authorization": "Bearer fake-token" // Wait, we might need a real token or it might bypass?
    },
    body: JSON.stringify({
      existingContent: "This is a test existing note.",
      updates: [{ title: "Update 1", content: "This is a test update." }]
    })
  });
  const text = await res.text();
  console.log("RESPONSE:", text);
}
run();
