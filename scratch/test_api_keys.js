require("dotenv").config({ path: "Website/.env.local" });
require("dotenv").config({ path: "Website/.env" });
const { GoogleGenerativeAI } = require("@google/generative-ai");

async function testKeys() {
  const googleKey = process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  console.log("Testing Google Key prefix:", googleKey ? googleKey.substring(0, 8) + '...' : 'none');

  if (googleKey) {
    try {
      const genAI = new GoogleGenerativeAI(googleKey);
      const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
      const res = await model.generateContent("Hello! Reply with 'OK'.");
      console.log("Google Gemini SUCCESS:", res.response.text());
    } catch (e) {
      console.error("Google Gemini FAILED:", e.message);
    }
  }

  const openrouterKey = process.env.OPENROUTER_API_KEY;
  console.log("Testing OpenRouter Key prefix:", openrouterKey ? openrouterKey.substring(0, 10) + '...' : 'none');
  if (openrouterKey) {
    try {
      const resp = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${openrouterKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: "google/gemini-2.5-flash",
          messages: [{ role: "user", content: "Hello! Reply with 'OK'." }]
        })
      });
      const data = await resp.json();
      console.log("OpenRouter SUCCESS:", data.choices?.[0]?.message?.content || data);
    } catch (e) {
      console.error("OpenRouter FAILED:", e.message);
    }
  }
}

testKeys();
