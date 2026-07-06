import { Pinecone } from '@pinecone-database/pinecone';
import * as dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY as string });

async function run() {
    const personalVaultIndex = pinecone.index('cloud-vault');
    const personalVaultQuery = await personalVaultIndex.query({
        vector: Array(3072).fill(0.1), // dummy vector
        topK: 10,
        filter: { userId: '1' }, // User ID '1' has notes based on my previous pinecone test
        includeMetadata: true
    });
    console.log(JSON.stringify(personalVaultQuery.matches, null, 2));
}
run();
