fetch("http://localhost:3000/api/agent", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ messages: [{ role: "user", parts: [{ text: "Hello" }] }] })
})
.then(async r => console.log(r.status, await r.text()))
.catch(console.error);
