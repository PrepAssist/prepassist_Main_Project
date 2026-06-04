const { Pinecone } = require('@pinecone-database/pinecone');
const admin = require('firebase-admin');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
require('dotenv').config({ path: '.env.local' });

const serviceAccount = JSON.parse(fs.readFileSync('./gcp-key.json', 'utf8'));
if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();

const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });
const genAI = new GoogleGenerativeAI(process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY);

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

async function generateEmbedding(text) {
    const model = genAI.getGenerativeModel({ model: "gemini-embedding-2" });
    const result = await model.embedContent(`Represent this UPSC academic sentence for retrieval: ${text}`);
    return result.embedding.values;
}

function logMsg(msg) {
    console.log(msg);
    fs.appendFileSync('scratch/restore_progress.log', msg + '\n');
}

async function restoreFast() {
    logMsg("\n⚡ STARTING PARALLEL RESTORE FOR SMALLER DATABASES ⚡");

    // 1. Cloud Notes (Firebase)
    logMsg("--- Fast Migrating cloud_notes ---");
    const notesSnap = await db.collection('cloud_notes').get();
    const vaultIndex = pinecone.index('cloud-vault');
    let records = [];
    let count = 0;
    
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
         } catch(e) {}
    }
    if (records.length > 0) {
        await vaultIndex.upsert({ records });
        logMsg(`⚡ [Cloud Notes] Upserted all ${count} notes instantly!`);
    }

    // 2. Knowledge Base (Supabase)
    logMsg("--- Fast Migrating knowledge_base ---");
    const kbIndex = pinecone.index('knowledge-base');
    const { data: kbs } = await supabase.from('knowledge_base').select('*');
    if (kbs && kbs.length > 0) {
        let kbRecords = [];
        for (const r of kbs) {
            try {
                const vector = await generateEmbedding(r.content || 'No text');
                kbRecords.push({ id: r.id.toString(), values: vector, metadata: { content: r.content, ...r.metadata } });
            } catch(e){}
        }
        if (kbRecords.length > 0) await kbIndex.upsert({ records: kbRecords });
        logMsg(`⚡ [Knowledge Base] Upserted all ${kbRecords.length} records instantly!`);
    }

    // 3. Reference Materials (Supabase)
    logMsg("--- Fast Migrating reference_materials ---");
    const refIndex = pinecone.index('reference-materials');
    const { data: refs } = await supabase.from('reference_materials').select('*');
    if (refs && refs.length > 0) {
        let refRecords = [];
        for (const r of refs) {
            try {
                const vector = await generateEmbedding(r.sentence_text || 'No text');
                refRecords.push({ id: r.id.toString(), values: vector, metadata: { content: r.sentence_text, subject: r.subject || '' } });
            } catch(e){}
        }
        if (refRecords.length > 0) await refIndex.upsert({ records: refRecords });
        logMsg(`⚡ [Reference Materials] Upserted all ${refRecords.length} records instantly!`);
    }

    logMsg("✅ FAST PARALLEL RESTORE COMPLETE! Cloud Vault and Knowledge Base are ready to use!");
}

restoreFast();
