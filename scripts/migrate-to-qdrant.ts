
import { QdrantClient } from '@qdrant/js-client-rest';
import { createClient } from '@supabase/supabase-js';
import { GoogleGenerativeAI } from "@google/generative-ai";
import * as dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

// Load environment variables
const rootEnvPath = path.resolve(process.cwd(), '.env.local');
const webEnvPath = path.resolve(process.cwd(), 'prepassist-web-v2/.env.local');

const rootEnv = fs.existsSync(rootEnvPath) ? dotenv.parse(fs.readFileSync(rootEnvPath)) : {};
const webEnv = fs.existsSync(webEnvPath) ? dotenv.parse(fs.readFileSync(webEnvPath)) : {};

const qdrantUrl = rootEnv.QDRANT_URL || webEnv.QDRANT_URL;
const qdrantKey = rootEnv.QDRANT_API_KEY || webEnv.QDRANT_API_KEY;
const supabaseUrl = webEnv.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = webEnv.SUPABASE_SERVICE_ROLE_KEY;
const googleApiKey = rootEnv.GOOGLE_API_KEY || rootEnv.GOOGLE_GENERATIVE_AI_API_KEY || webEnv.GOOGLE_API_KEY;

if (!qdrantUrl || !qdrantKey || !supabaseUrl || !supabaseKey || !googleApiKey) {
    console.error("Missing critical environment variables (Qdrant, Supabase, or Google API Key)");
    process.exit(1);
}

console.log(`Using Google API Key: ${googleApiKey.substring(0, 10)}...`);

const qdrant = new QdrantClient({ url: qdrantUrl, apiKey: qdrantKey });
const supabase = createClient(supabaseUrl, supabaseKey);
const genAI = new GoogleGenerativeAI(googleApiKey);
const embeddingModel = genAI.getGenerativeModel({ model: "gemini-embedding-2" });

async function ensureCollection(name: string, size: number = 3072) {
    const collections = await qdrant.getCollections();
    const exists = collections.collections.some(c => c.name === name);
    
    if (exists) {
        const info = await qdrant.getCollection(name);
        if (info.config.params.vectors.size !== size) {
            console.log(`Recreating collection ${name} because size changed (${info.config.params.vectors.size} -> ${size})`);
            await qdrant.deleteCollection(name);
            await qdrant.createCollection(name, {
                vectors: { size: size, distance: 'Cosine' }
            });
        } else {
            console.log(`Collection ${name} already exists with correct size.`);
        }
    } else {
        console.log(`Creating collection: ${name}`);
        await qdrant.createCollection(name, {
            vectors: { size: size, distance: 'Cosine' }
        });
    }
}

async function migrateTable(tableName: string, collectionName: string, textColumn: string) {
    console.log(`\n--- Migrating ${tableName} to Qdrant collection ${collectionName} ---`);
    await ensureCollection(collectionName, 3072);

    let allRows: any[] = [];
    let start = 0;
    const pageSize = 1000;
    let hasMore = true;

    while (hasMore) {
        console.log(`Fetching rows ${start} to ${start + pageSize - 1} from ${tableName}...`);
        const { data, error } = await supabase
            .from(tableName)
            .select('*')
            .range(start, start + pageSize - 1);

        if (error) {
            console.error(`Error fetching from Supabase ${tableName}:`, error.message);
            break;
        }

        if (!data || data.length === 0) {
            hasMore = false;
        } else {
            allRows = allRows.concat(data);
            start += pageSize;
            if (data.length < pageSize) hasMore = false;
        }
    }

    const rows = allRows;

    console.log(`Found ${rows.length} rows. Starting migration...`);

    const batchSize = 10;
    for (let i = 0; i < rows.length; i += batchSize) {
        const batch = rows.slice(i, i + batchSize);
        const validRows = batch.filter(row => {
            const text = row[textColumn] || row.content || row.sentence_text || "";
            return text && text.length >= 5;
        });

        if (validRows.length === 0) continue;

        try {
            // First, generate embeddings for the batch
            const requests = validRows.map(row => {
                let text = row[textColumn] || row.content || row.sentence_text || "";
                // Truncate if too long (Gemini has limits, though 100k is huge)
                if (text.length > 30000) text = text.substring(0, 30000);
                return { 
                    content: { parts: [{ text: `Represent this UPSC academic sentence for retrieval: ${text}` }] } 
                };
            });

            const result = await embeddingModel.batchEmbedContents({ requests });
            const embeddings = result.embeddings;

            if (embeddings.length !== validRows.length) {
                console.error(`Mismatch in embeddings count: expected ${validRows.length}, got ${embeddings.length}`);
                continue;
            }

            const points = validRows.map((row, index) => ({
                id: crypto.randomUUID(),
                vector: embeddings[index].values,
                payload: {
                    ...row,
                    source_id: row.id,
                    migrated_at: new Date().toISOString()
                }
            }));

            await qdrant.upsert(collectionName, {
                wait: true,
                points: points
            });
            console.log(`Progress: ${Math.min(i + batchSize, rows.length)}/${rows.length} migrated.`);
        } catch (err: any) {
            console.error(`Batch processing failed at index ${i}:`, err.message);
            if (err.response) {
                try {
                    const errorText = await err.response.text();
                    console.error("Error details:", errorText);
                } catch(e) {}
            }
            
            // Fallback: try one by one for this batch to skip the problematic row
            console.log(`Retrying batch ${i} item by item...`);
            for (const row of validRows) {
                try {
                    const text = row[textColumn] || row.content || row.sentence_text || "";
                    const vectorResult = await embeddingModel.embedContent(`Represent this UPSC academic sentence for retrieval: ${text}`);
                    await qdrant.upsert(collectionName, {
                        wait: true,
                        points: [{
                            id: crypto.randomUUID(),
                            vector: vectorResult.embedding.values,
                            payload: {
                                ...row,
                                source_id: row.id,
                                migrated_at: new Date().toISOString()
                            }
                        }]
                    });
                } catch (singleErr: any) {
                    console.error(`Failed to migrate single row ${row.id}:`, singleErr.message);
                }
            }
        }
    }
    console.log(`Completed migration for ${tableName}.`);
}

async function startMigration() {
    try {
        await migrateTable('reference_materials', 'reference_materials', 'sentence_text');
        await migrateTable('knowledge_base', 'knowledge_base', 'content');
        await migrateTable('current_affairs', 'current_affairs', 'content');
        console.log("\nALL MIGRATIONS COMPLETED.");
    } catch (err: any) {
        console.error("Migration fatal error:", err.message);
    }
}

startMigration();
