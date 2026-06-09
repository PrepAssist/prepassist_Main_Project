import * as dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

async function run() {
    const apiKey = process.env.GOOGLE_API_KEY || "";
    const taskText = "Represent this UPSC academic sentence for retrieval: test";
    try {
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-2:embedContent?key=${apiKey}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                model: "models/gemini-embedding-2",
                content: { parts: [{ text: taskText }] },
                output_dimensionality: 3072
            })
        });
        const data = await response.json();
        if (!response.ok) {
            console.error("Error:", data);
        } else {
            console.log("Vector length:", data.embedding?.values?.length);
        }
    } catch (e) {
        console.error(e);
    }
}
run();
