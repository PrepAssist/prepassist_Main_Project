import { Pinecone } from '@pinecone-database/pinecone';

async function setup() {
    const pc = new Pinecone({ apiKey: 'pcsk_3VknJn_BM8viQ5tnXtiLRryzdaBoLZk6oJSezJWPrWwA9SUeWKugZ5YMfF318NKnJZbrmP' });
    
    const indexesToCreate = ['current-affairs', 'knowledge-base', 'reference-materials'];
    
    console.log("Fetching existing indexes...");
    const existingIndexes = await pc.listIndexes();
    const existingNames = existingIndexes.indexes?.map(i => i.name) || [];

    for (const indexName of indexesToCreate) {
        if (!existingNames.includes(indexName)) {
            console.log(`Creating index: ${indexName}... (This might take a minute)`);
            await pc.createIndex({
                name: indexName,
                dimension: 768,
                metric: 'cosine',
                spec: {
                    serverless: {
                        cloud: 'aws',
                        region: 'us-east-1'
                    }
                }
            });
            console.log(`✅ Index ${indexName} created successfully.`);
        } else {
            console.log(`✅ Index ${indexName} already exists.`);
        }
    }
    
    console.log("All indexes are ready!");
}

setup().catch(console.error);
