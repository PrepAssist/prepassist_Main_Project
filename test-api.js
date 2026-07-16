async function run() {
  const res = await fetch("http://localhost:3000/api/notes/merge-updates", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      existingContent: "This is a test existing note.",
      updates: [{ title: "Update 1", content: "This is a test update." }]
    })
  });
  const text = await res.text();
  console.log("RESPONSE:", text);
}
run();
