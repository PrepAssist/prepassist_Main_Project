require('dotenv').config({path: '.env.local'});
async function test() {
  const apiKey = process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || "";
  const taskText = "Hello World";
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-2:embedContent?key=${apiKey}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "models/gemini-embedding-2",
        content: { parts: [{ text: taskText }] },
        outputDimensionality: 3072
      })
  });
  const data = await response.json();
  console.log("gemini-embedding-2 3072 dim length:", data.embedding?.values?.length);
  console.log("Error:", data.error);
}
test();
