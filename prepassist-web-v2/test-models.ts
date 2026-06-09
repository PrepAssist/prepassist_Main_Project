import * as dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { GoogleGenerativeAI } from "@google/generative-ai";

async function run() {
    const genAI = new GoogleGenerativeAI(process.env.GOOGLE_API_KEY || "");
    try {
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${process.env.GOOGLE_API_KEY}`);
        const data = await response.json();
        console.log("Models:", data.models?.filter((m: any) => m.name.includes("embed")).map((m: any) => m.name));
    } catch (e) {
        console.error(e);
    }
}
run();
