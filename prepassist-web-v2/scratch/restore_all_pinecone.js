const { Pinecone } = require('@pinecone-database/pinecone');
const admin = require('firebase-admin');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
require('dotenv').config({ path: '.env.local' });

// 1. Init Firebase
const serviceAccount = JSON.parse(fs.readFileSync('./gcp-key.json', 'utf8'));
if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();

// 2. Init Pinecone
const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });

// 3. Init Gemini
const genAI = new GoogleGenerativeAI(process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY);

// 4. Init Supabase (for knowledge_base and reference_materials if needed)
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
let supabase = null;
if (supabaseUrl && supabaseKey) {
    supabase = createClient(supabaseUrl, supabaseKey);
}

async function generateEmbedding(text) {
    const model = genAI.getGenerativeModel({ model: "gemini-embedding-2" });
    const taskText = `Represent this UPSC academic sentence for retrieval: ${text}`;
    const result = await model.embedContent(taskText);
    return result.embedding.values;
}

// Custom log function that writes to console AND to a file
function logMsg(msg) {
    console.log(msg);
    fs.appendFileSync('scratch/restore_progress.log', msg + '\n');
}

async function restore() {
    logMsg("🚀 Starting Ultimate Pinecone Restore (3072 Dimensions) 🚀");
    const indexes = ['current-affairs', 'knowledge-base', 'cloud-vault', 'reference-materials'];
    
    // A. Wipe and Recreate Indexes
    logMsg("Wiping existing 768 indexes...");
    for (const name of indexes) {
        try { await pinecone.deleteIndex(name); logMsg("Deleted " + name); } catch(e) {}
    }
    
    logMsg("Waiting 15 seconds for Pinecone to finalize cleanup...");
    await new Promise(r => setTimeout(r, 15000));
    
    logMsg("Recreating indexes at 3072 dimensions...");
    for (const name of indexes) {
        await pinecone.createIndex({ name, dimension: 3072, metric: 'cosine', spec: { serverless: { cloud: 'aws', region: 'us-east-1' } } });
        logMsg("Created " + name);
    }
    
    logMsg("\n--- Migrating current_affairs from Firebase ---");
    const affairsSnap = await db.collection('current_affairs').get();
    const affairsIndex = pinecone.index('current-affairs');
    let records = [];
    let count = 0;
    let errors = 0;
    
    for (const doc of affairsSnap.docs) {
        const data = doc.data();
        try {
            const textToEmbed = `${data.title || ''}\n${data.content || ''}`.substring(0, 1500);
            if (textToEmbed.trim().length < 10) continue;
            
            const vector = await generateEmbedding(textToEmbed);
            records.push({
                id: doc.id,
                values: vector,
                metadata: {
                    title: data.title || '',
                    content: data.content || '',
                    source: data.source || '',
                    tags: Array.isArray(data.tags) ? data.tags : [],
                    publishDate: data.publishDate || ''
                }
            });
            count++;
            
            if (records.length >= 50) {
                await affairsIndex.upsert({ records });
                logMsg(`[Current Affairs] Upserted ${count} / ${affairsSnap.size} ...`);
                records = [];
                // wait 1.5s to prevent rate limits!
                await new Promise(r => setTimeout(r, 1500));
            }
        } catch(e) {
            errors++;
            if (errors % 50 === 0) logMsg(`Rate limit / Error hit: ${e.message}`);
            await new Promise(r => setTimeout(r, 5000)); // sleep on error
        }
    }
    if (records.length > 0) await affairsIndex.upsert({ records });
    logMsg(`✅ Finished Current Affairs: ${count} total records. Errors: ${errors}`);

    logMsg("\n--- Migrating cloud_notes from Firebase ---");
    const notesSnap = await db.collection('cloud_notes').get();
    const vaultIndex = pinecone.index('cloud-vault');
    records = [];
    count = 0;
    
    for (const doc of notesSnap.docs) {
         const data = doc.data();
         try {
             const textToEmbed = data.content || "";
             if (textToEmbed.trim().length < 5) continue;
             
             const vector = await generateEmbedding(textToEmbed.substring(0, 5000));
             records.push({
                id: doc.id,
                values: vector,
                metadata: {
                    userId: data.userId || 'unknown',
                    title: data.title || '',
                    subject: data.subject || '',
                    type: data.type || 'note',
                    tags: data.tags || [],
                    content: textToEmbed.substring(0, 3000)
                }
             });
             await db.collection('cloud_notes').doc(doc.id).update({ embedding: vector });
             count++;
             
             if (records.length >= 50) {
                 await vaultIndex.upsert({ records });
                 logMsg(`[Cloud Notes] Upserted ${count} / ${notesSnap.size} ...`);
                 records = [];
                 await new Promise(r => setTimeout(r, 1500));
             }
         } catch(e) {
             errors++;
             await new Promise(r => setTimeout(r, 5000));
         }
    }
    if (records.length > 0) await vaultIndex.upsert({ records });
    logMsg(`✅ Finished Cloud Notes: ${count} total records.`);

    if (supabase) {
        logMsg("\n--- Migrating knowledge_base from Supabase ---");
        const kbIndex = pinecone.index('knowledge-base');
        const { data: kbs } = await supabase.from('knowledge_base').select('*');
        if (kbs && kbs.length > 0) {
            const kbRecords = [];
            for (const r of kbs) {
                try {
                    const text = r.content || 'No text';
                    const vector = await generateEmbedding(text);
                    kbRecords.push({ id: r.id.toString(), values: vector, metadata: { content: text, ...r.metadata } });
                    await new Promise(r => setTimeout(r, 500)); // avoid rate limits
                } catch(e){}
            }
            if (kbRecords.length > 0) await kbIndex.upsert({ records: kbRecords });
            logMsg(`✅ Finished Knowledge Base: ${kbRecords.length} records.`);
        }

        logMsg("\n--- Migrating reference_materials from Supabase ---");
        const refIndex = pinecone.index('reference-materials');
        const { data: refs } = await supabase.from('reference_materials').select('*');
        if (refs && refs.length > 0) {
            const refRecords = [];
            for (const r of refs) {
                try {
                    const text = r.sentence_text || 'No text';
                    const vector = await generateEmbedding(text);
                    refRecords.push({ id: r.id.toString(), values: vector, metadata: { content: text, subject: r.subject || '' } });
                    await new Promise(r => setTimeout(r, 500));
                } catch(e){}
            }
            if (refRecords.length > 0) await refIndex.upsert({ records: refRecords });
            logMsg(`✅ Finished Reference Materials: ${refRecords.length} records.`);
        }
    }

    logMsg("\n🎉 FULL PINECONE RESTORE COMPLETE!");
    process.exit(0);
}

fs.writeFileSync('scratch/restore_progress.log', 'Log Initialized\n');
restore().catch(e => logMsg("FATAL: " + e.message));
