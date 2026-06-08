
import { GoogleGenerativeAI } from "@google/generative-ai";
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';

const rootEnv = dotenv.parse(fs.readFileSync('.env.local'));
const googleApiKey = rootEnv.GOOGLE_API_KEY || rootEnv.GOOGLE_GENERATIVE_AI_API_KEY;

async function testBatch() {
    const genAI = new GoogleGenerativeAI(googleApiKey);
    const model = genAI.getGenerativeModel({ model: "gemini-embedding-2" });
    
    const texts = ["Hello world", "UPSC preparation is hard", "Constitution of India"];
    const requests = texts.map(text => ({
        content: { parts: [{ text }] }
    }));

    try {
        const result = await model.batchEmbedContents({ requests });
        console.log("Success! Count:", result.embeddings.length);
    } catch (e: any) {
        console.error("Batch failed:", e.message);
    }
}

testBatch();
