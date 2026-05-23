import { Pinecone } from '@pinecone-database/pinecone';
import * as admin from 'firebase-admin';
import * as dotenv from 'dotenv';
import { generateUPSCIdentity } from '../src/lib/ai/google-embeddings';

dotenv.config({ path: '.env.local' });

const serviceAccount = require('../gcp-key.json');
if (!admin.apps.length) {
    admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
}
const db = admin.firestore();

const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY! });

async function migrate() {
    console.log("Setting up cloud-vault Pinecone index...");
    try {
        await pinecone.createIndex({
            name: 'cloud-vault',
            dimension: 3072,
            metric: 'cosine',
            spec: {
                serverless: { cloud: 'aws', region: 'us-east-1' }
            }
        });
        console.log("Created cloud-vault index. Waiting 10s for initialization...");
        await new Promise(r => setTimeout(r, 10000));
    } catch (e: any) {
        if (!e.message.includes('ALREADY_EXISTS')) {
            console.log("Error creating index:", e.message);
        } else {
            console.log("cloud-vault index already exists.");
        }
    }

    const index = pinecone.index('cloud-vault');

    // 1. Migrate cloud_notes_vault
    console.log("Fetching cloud_notes_vault...");
    const vaultSnap = await db.collection('cloud_notes_vault').get();
    let records = [];
    
    for (const doc of vaultSnap.docs) {
        const data = doc.data();
        if (!data.content || data.content.length < 5) continue;
        
        try {
            const vector = await generateUPSCIdentity(data.content.substring(0, 5000));
            records.push({
                id: doc.id,
                values: vector,
                metadata: {
                    userId: data.userId || 'unknown',
                    title: data.title || '',
                    subject: data.subject || '',
                    type: data.type || 'vault',
                    sourceUrl: data.sourceUrl || '',
                    content: data.content.substring(0, 3000)
                }
            });
            console.log(`Embedded vault note: ${doc.id}`);
        } catch(e) {
            console.log(`Failed embedding ${doc.id}`);
        }
    }

    // 2. Migrate cloud_notes
    console.log("Fetching cloud_notes...");
    const notesSnap = await db.collection('cloud_notes').get();
    for (const doc of notesSnap.docs) {
        const data = doc.data();
        if (!data.content || data.content.length < 5 || data.content === 'Data Encrypted') continue;
        
        try {
            const vector = await generateUPSCIdentity(data.content.substring(0, 5000));
            records.push({
                id: doc.id,
                values: vector,
                metadata: {
                    userId: data.userId || 'unknown',
                    title: data.title || '',
                    subject: data.subject || '',
                    type: data.type || 'note',
                    tags: data.tags || [],
                    content: data.content.substring(0, 3000)
                }
            });
            console.log(`Embedded cloud note: ${doc.id}`);
        } catch(e) {
            console.log(`Failed embedding ${doc.id}`);
        }
    }

    // Upsert
    console.log(`Upserting ${records.length} total user records...`);
    for (let i = 0; i < records.length; i += 100) {
        const batch = records.slice(i, i + 100);
        await index.upsert({ records: batch });
    }
    console.log("✅ Cloud Vault Migration Complete.");
}

migrate().catch(console.error);
