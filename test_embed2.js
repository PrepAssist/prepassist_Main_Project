require('dotenv').config({path: '.env.local'});
const { GoogleGenerativeAI } = require("@google/generative-ai");

async function test() {
  try {
    const apiKey = process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || "";
    const genAI = new GoogleGenerativeAI(apiKey);
    const model2 = genAI.getGenerativeModel({ model: "gemini-embedding-2" });
    const result2 = await model2.embedContent("Hello World");
    console.log("gemini-embedding-2 length:", result2.embedding.values.length);
  } catch(e) {
    console.log(e.message);
  }
}
test();
