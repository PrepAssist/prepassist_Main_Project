import * as dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { generateUPSCIdentity } from './src/lib/ai/google-embeddings';
import { pinecone } from './src/lib/pinecone';

async function test() {
    try {
        console.log("Testing generateUPSCIdentity...");
        const text = "Democracy in India, governance structure and fundamental rights.";
        const vector = await generateUPSCIdentity(text);
        
        console.log("Vector generated successfully! Length:", vector?.length);
        if (!vector) {
            console.log("Vector is null!");
            return;
        }

        console.log("Testing Pinecone current-affairs...");
        const affairsIndex = pinecone.index('current-affairs');
        const affairsQuery = await affairsIndex.query({
            vector,
            topK: 3,
            includeMetadata: true
        });
        console.log("Pinecone matches:", affairsQuery.matches?.length);
        if (affairsQuery.matches && affairsQuery.matches.length > 0) {
            affairsQuery.matches.forEach((m, i) => {
                console.log(`Match ${i}: Score = ${m.score}, ID = ${m.id}`);
            });
        }
    } catch (e: any) {
        console.error("Test failed:", e.message || e);
    }
}

test();
