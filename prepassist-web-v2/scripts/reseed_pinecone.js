const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const admin = require('firebase-admin');
const { Pinecone } = require('@pinecone-database/pinecone');
const { GoogleGenerativeAI } = require('@google/generative-ai');

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

// 1. Init Firebase
const serviceAccount = JSON.parse(fs.readFileSync('./gcp-key.json', 'utf8'));
if (!admin.apps.length) {
    admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
}
const db = admin.firestore();

// 2. Init Pinecone
const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });

// 3. Init Gemini
const genAI = new GoogleGenerativeAI(process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY);

async function embed(text) {
    const model = genAI.getGenerativeModel({ model: "gemini-embedding-2" });
    const result = await model.embedContent(`Represent this UPSC academic sentence for retrieval: ${text}`);
    return result.embedding.values;
}

function chunkArray(array, size) {
    const chunked = [];
    for (let i = 0; i < array.length; i += size) {
        chunked.push(array.slice(i, i + size));
    }
    return chunked;
}

async function run() {
    console.log("🚀 Starting Reseed from Firebase to Pinecone...");

    // 1. Current Affairs
    console.log("Fetching Current Affairs...");
    const caSnap = await db.collection('current_affairs').limit(20).get();
    const caDocs = caSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    console.log(`Found ${caDocs.length} current affairs.`);
    
    const caIndex = pinecone.index('current-affairs');
    let processedCa = 0;
    
    const caChunks = chunkArray(caDocs, 5); // Smaller chunks for rate limits
    for (const chunk of caChunks) {
        const vectors = [];
        for (const doc of chunk) {
            try {
                const text = `${doc.title}\n${(doc.content || "").substring(0, 5000)}`;
                const vector = await embed(text);
                if (vector && vector.length === 3072) {
                    vectors.push({
                        id: doc.id,
                        values: vector,
                        metadata: {
                            title: doc.title || "News",
                            source: doc.source || "Current Affairs",
                            content: (doc.content || "").substring(0, 5000),
                            publish_date: doc.publish_date || doc.date || new Date().toISOString()
                        }
                    });
                }
                await new Promise(r => setTimeout(r, 1000)); // 1s delay per embedding
            } catch(e) {
                console.log('Error embedding', doc.id, e.message);
            }
        }
        if (vectors.length > 0) {
            try {
                await caIndex.upsert({ records: vectors });
                processedCa += vectors.length;
                console.log(`Upserted ${processedCa}/${caDocs.length} into current-affairs`);
            } catch(e) { console.log('Upsert error:', e.message); }
        }
    }

    // 2. Cloud Notes (knowledge-base and cloud-vault)
    console.log("Fetching Cloud Notes...");
    const cnSnap = await db.collection('cloud_notes').get();
    const cnDocs = cnSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    
    const adminNotes = cnDocs.filter(n => n.userId === 'admin');
    const userNotes = cnDocs.filter(n => n.userId !== 'admin');
    
    console.log(`Found ${adminNotes.length} admin notes (knowledge-base) and ${userNotes.length} user notes (cloud-vault).`);
    
    const kbIndex = pinecone.index('knowledge-base');
    const adminChunks = chunkArray(adminNotes, 5);
    for (const chunk of adminChunks) {
        const vectors = [];
        for (const doc of chunk) {
            try {
                const text = `${doc.title}\n${(doc.content || "").substring(0, 5000)}`;
                const vector = await embed(text);
                if (vector && vector.length === 3072) {
                    vectors.push({
                        id: doc.id,
                        values: vector,
                        metadata: {
                            title: doc.title || "Vault Data",
                            subject: doc.subject || "General",
                            content: (doc.content || "").substring(0, 5000),
                            createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : new Date().toISOString()
                        }
                    });
                }
                await new Promise(r => setTimeout(r, 1000));
            } catch(e) { console.log('Error embedding admin', doc.id, e.message); }
        }
        if (vectors.length > 0) {
            try { await kbIndex.upsert({ records: vectors }); console.log(`Upserted ${vectors.length} into knowledge-base`); } catch(e) { console.log('Upsert err kb', e.message); }
        }
    }

    const cvIndex = pinecone.index('cloud-vault');
    const userChunks = chunkArray(userNotes, 5);
    for (const chunk of userChunks) {
        const vectors = [];
        for (const doc of chunk) {
            try {
                const text = `${doc.title}\n${(doc.content || "").substring(0, 5000)}`;
                const vector = await embed(text);
                if (vector && vector.length === 3072) {
                    vectors.push({
                        id: doc.id,
                        values: vector,
                        metadata: {
                            title: doc.title || "Personal Note",
                            subject: doc.subject || "General",
                            content: (doc.content || "").substring(0, 5000),
                            userId: doc.userId,
                            createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : new Date().toISOString()
                        }
                    });
                }
                await new Promise(r => setTimeout(r, 1000));
            } catch(e) { console.log('Error embedding cv', doc.id, e.message); }
        }
        if (vectors.length > 0) {
            try { await cvIndex.upsert({ records: vectors }); console.log(`Upserted ${vectors.length} into cloud-vault`); } catch(e) { console.log('Upsert err cv', e.message); }
        }
    }

    console.log("✅ DONE! Successfully reseeded all Pinecone indexes!");
}

run();
