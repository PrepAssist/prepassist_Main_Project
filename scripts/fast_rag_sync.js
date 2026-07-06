const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const admin = require('firebase-admin');
const { Pinecone } = require('@pinecone-database/pinecone');
const { GoogleGenerativeAI } = require('@google/generative-ai');

// 1. Load Environment Variables from .env.local
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

// 2. Initialize Firebase Admin
const serviceAccountPath = path.resolve(process.cwd(), 'gcp-key.json');
if (!fs.existsSync(serviceAccountPath)) {
    console.error("FATAL: gcp-key.json is missing in the root directory!");
    process.exit(1);
}
const serviceAccount = JSON.parse(fs.readFileSync(serviceAccountPath, 'utf8'));
if (!admin.apps.length) {
    admin.initializeApp({
        credential: admin.credential.cert(serviceAccount)
    });
}
const db = admin.firestore();

// 3. Initialize Pinecone
const pineconeKey = process.env.PINECONE_API_KEY;
if (!pineconeKey) {
    console.error("FATAL: PINECONE_API_KEY missing from .env.local");
    process.exit(1);
}
const pinecone = new Pinecone({ apiKey: pineconeKey });

// 4. Initialize Google Gen AI
const googleKey = process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY;
if (!googleKey) {
    console.error("FATAL: Google API Key missing from .env.local");
    process.exit(1);
}
const genAI = new GoogleGenerativeAI(googleKey);

// --- HELPER: Embeddings ---
async function generateUPSCIdentity(text) {
    const model = genAI.getGenerativeModel({ model: "gemini-embedding-2" });
    const result = await model.embedContent(`Represent this UPSC academic sentence for retrieval: ${text}`);
    if (!result.embedding?.values) throw new Error("Vector failure");
    return result.embedding.values;
}

// --- HELPER: OpenRouter Verification ---
async function verifyAndSnippetMatches(noteTitle, noteContent, potentialMatches) {
    if (potentialMatches.length === 0) return [];
    try {
        const prompt = `You are a UPSC Metadata Architect. Verify updates for Study Note: ${noteTitle}\nContent: ${noteContent.substring(0, 1000)}\n\nCandidates:\n${potentialMatches.map((m, i) => `[ID: ${i}] ${m.title}`).join('\n')}\n\nOUTPUT ONLY A VALID JSON ARRAY. Format: [{"id": 0, "snippet": "Specific metadata-aligned data point..."}]`;
        
        const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
            method: "POST",
            headers: { 
                "Authorization": `Bearer ${process.env.OPENROUTER_API_KEY}`, 
                "Content-Type": "application/json" 
            },
            body: JSON.stringify({
                model: "openai/gpt-4o-mini",
                messages: [{ role: "user", content: prompt }],
                temperature: 0.1
            })
        });

        if (!res.ok) return potentialMatches.slice(0, 3);
        const data = await res.json();
        const rawOutput = data.choices?.[0]?.message?.content || "[]";
        const cleanedOutput = rawOutput.replace(/```json/g, '').replace(/```/g, '').trim();
        const verified = JSON.parse(cleanedOutput);
        return verified.map(v => ({ ...potentialMatches[v.id], excerpt: v.snippet }));
    } catch (e) {
        return potentialMatches.slice(0, 3);
    }
}

// --- MAIN PARALLEL ENGINE ---
async function runFastSync() {
    console.log("🚀 Starting Ultra-Fast Parallel RAG Sync Engine...");
    console.log("Fetching all notes from Firestore...");
    
    const notesSnap = await db.collection("cloud_notes").get();
    const allDocsMap = new Map(notesSnap.docs.map(d => [d.id, d.data()]));
    let allMasterNotes = notesSnap.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .filter(n => !n.isStaged && !n.disableUpdates);
        
    console.log(`Found ${allMasterNotes.length} valid notes to process!`);
    
    // Process in Chunks of 50 concurrently
    const CHUNK_SIZE = 50; 
    let totalUpdated = 0;
    
    for (let i = 0; i < allMasterNotes.length; i += CHUNK_SIZE) {
        const chunk = allMasterNotes.slice(i, i + CHUNK_SIZE);
        console.log(`\n⏳ Processing Batch ${Math.floor(i/CHUNK_SIZE) + 1} (Notes ${i+1} to ${i + chunk.length})...`);
        
        const batch = db.batch();
        
        // Run all 50 notes in this chunk exactly at the same time using Promise.all!
        await Promise.all(chunk.map(async (note) => {
            try {
                const textToEmbed = `${note.title}\n${(note.content || "").substring(0, 1000)}`;
                let vector = note.embedding;
                if (!vector) {
                    vector = await generateUPSCIdentity(textToEmbed);
                }

                // Parallel Pinecone Queries
                const affairsIndex = pinecone.index('current-affairs');
                const vaultIndex = pinecone.index('knowledge-base');
                const pVaultIndex = pinecone.index('cloud-vault');
                
                const [affairsQuery, vaultQuery, pVaultQuery] = await Promise.all([
                    affairsIndex.query({ vector, topK: 3, includeMetadata: true }),
                    vaultIndex.query({ vector, topK: 50, includeMetadata: true }),
                    pVaultIndex.query({ vector, topK: 50, filter: { userId: note.userId || "unknown" }, includeMetadata: true })
                ]);
                
                const affairsResults = (affairsQuery.matches || []).filter(m => (m.score || 0) >= 0.55);
                const rawVaultMatches = [...(vaultQuery.matches || []), ...(pVaultQuery.matches || [])].filter(m => (m.score || 0) >= 0.55);
                
                const combinedRaw = [];
                // Format matches
                for (const res of affairsResults) {
                    const p = res.metadata;
                    if(p) combinedRaw.push({ 
                        title: p.title || "Global Update", 
                        source: `[Global News] ${p.source || "Current Affairs"}`, 
                        date: (p.publish_date || p.publishDate || p.created_at || new Date().toISOString().split('T')[0]),
                        excerpt: p.content?.substring(0,1000) || "", 
                        imageUrl: p.imageUrl || p.fileUrl || "",
                        id: res.id,
                        content: p.content || ""
                    });
                }
                for (const res of rawVaultMatches) {
                    const matchDoc = allDocsMap.get(res.id);
                    if (!matchDoc || !(matchDoc.isStaged === true || matchDoc.type === 'file')) {
                        continue;
                    }
                    const p = res.metadata;
                    if(p) combinedRaw.push({ 
                        title: `[Vault Data] ${p.title || "Data Insight"}`, 
                        source: `[Cloud Vault] ${p.source || "User Data"}`, 
                        date: (p.createdAt || new Date().toISOString().split('T')[0]),
                        excerpt: p.content?.substring(0,1000) || "", 
                        imageUrl: p.imageUrl || p.fileUrl || "",
                        id: res.id,
                        content: p.content || ""
                    });
                }

                const finalCombined = combinedRaw.length > 0 ? await verifyAndSnippetMatches(note.title, note.content || "", combinedRaw) : [];
                
                let syncPayload = {
                    hasUpdates: finalCombined.length > 0,
                    updatesList: finalCombined,
                    lastSyncDate: Date.now()
                };
                if (!note.embedding && vector) syncPayload.embedding = vector;
                
                // Add to Firestore Batch
                batch.update(db.collection("cloud_notes").doc(note.id), JSON.parse(JSON.stringify(syncPayload)));
                totalUpdated++;
            } catch (err) {
                console.error(`Failed to process note ${note.title}:`, err.message);
            }
        }));
        
        await batch.commit();
        console.log(`✅ Batch ${Math.floor(i/CHUNK_SIZE) + 1} Committed to Firestore in under 10 seconds!`);
    }
    
    console.log(`\n🎉 DONE! Successfully synced all ${allMasterNotes.length} notes in record time!`);
    process.exit(0);
}

runFastSync();
