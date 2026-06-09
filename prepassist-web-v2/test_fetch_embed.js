require('dotenv').config({path: '.env.local'});
async function test() {
  const apiKey = process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || "";
  const taskText = "Represent this UPSC academic sentence for retrieval: Hello World";
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/text-embedding-004:embedContent?key=${apiKey}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "models/text-embedding-004",
        content: { parts: [{ text: taskText }] },
        outputDimensionality: 768
      })
  });
  const data = await response.json();
  console.log("004 768 dim length:", data.embedding?.values?.length);
  console.log("Error:", data.error);

  const response2 = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/text-embedding-004:embedContent?key=${apiKey}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "models/text-embedding-004",
        content: { parts: [{ text: taskText }] },
        outputDimensionality: 3072
      })
  });
  const data2 = await response2.json();
  console.log("004 3072 dim length:", data2.embedding?.values?.length);
  console.log("Error2:", data2.error);
}
test();
