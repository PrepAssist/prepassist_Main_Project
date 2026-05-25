
import { GoogleGenerativeAI } from "@google/generative-ai";
import dotenv from 'dotenv';
import fs from 'fs';

const rootEnv = dotenv.parse(fs.readFileSync('.env.local'));
const googleApiKey = rootEnv.GOOGLE_API_KEY || rootEnv.GOOGLE_GENERATIVE_AI_API_KEY;

async function testSingle() {
    const genAI = new GoogleGenerativeAI(googleApiKey);
    const model = genAI.getGenerativeModel({ model: "gemini-embedding-2" });
    
    const text = "The Pardoning Power of the President is stipulated under Article 72.";
    const taskText = `Represent this UPSC academic sentence for retrieval: ${text}`;

    try {
        const result = await model.embedContent(taskText);
        console.log("Success! Vector length:", result.embedding.values.length);
    } catch (e: any) {
        console.error("Failed:", e.message);
        if (e.stack) console.error(e.stack);
    }
}

testSingle();
