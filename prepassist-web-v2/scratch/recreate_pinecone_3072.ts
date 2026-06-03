import { Pinecone } from '@pinecone-database/pinecone';
import * as dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY! });

async function recreate() {
    const indexes = ['current-affairs', 'knowledge-base', 'reference-materials'];
    
    for (const name of indexes) {
        console.log(`Deleting index ${name}...`);
        try {
            await pinecone.deleteIndex(name);
            console.log(`Deleted ${name}`);
        } catch (e: any) {
            console.log(`Failed to delete ${name} (might not exist): ${e.message}`);
        }
    }

    // Wait a few seconds for Pinecone to register deletion
    console.log("Waiting 10 seconds for Pinecone to finalize deletions...");
    await new Promise(r => setTimeout(r, 10000));

    for (const name of indexes) {
        console.log(`Creating index ${name} with dimension 3072...`);
        await pinecone.createIndex({
            name,
            dimension: 3072,
            metric: 'cosine',
            spec: {
                serverless: {
                    cloud: 'aws',
                    region: 'us-east-1'
                }
            }
        });
        console.log(`Created ${name}`);
    }
}

recreate().catch(console.error);
