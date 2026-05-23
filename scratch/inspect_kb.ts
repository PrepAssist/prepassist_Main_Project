import { QdrantClient } from '@qdrant/js-client-rest';
import * as dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';

async function checkQdrantStatus() {
    const webEnvPath = path.resolve(process.cwd(), '.env.local');
    const webEnv = fs.existsSync(webEnvPath) ? dotenv.parse(fs.readFileSync(webEnvPath)) : {};
    
    const qdrantUrl = webEnv.QDRANT_URL;
    const qdrantKey = webEnv.QDRANT_API_KEY;

    const client = new QdrantClient({ url: qdrantUrl, apiKey: qdrantKey });

    const res1 = await client.scroll('knowledge_base', { limit: 1 });
    console.log("knowledge_base:", res1.points[0].payload);
}

checkQdrantStatus();
