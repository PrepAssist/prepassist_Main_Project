require('dotenv').config({path: '.env.local'});
import * as admin from 'firebase-admin';
import path from 'path';
import fs from 'fs';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { generateUPSCIdentity } from '../src/lib/ai/google-embeddings';
import { Pinecone } from '@pinecone-database/pinecone';

// Init Firebase
const serviceAccountPath = path.resolve(process.cwd(), 'gcp-key.json');
if (!admin.apps.length) {
    let credential;
    if (fs.existsSync(serviceAccountPath)) {
        credential = admin.credential.cert(JSON.parse(fs.readFileSync(serviceAccountPath, 'utf8')));
    } else if (process.env.FIREBASE_SERVICE_ACCOUNT_KEY) {
        credential = admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_KEY));
    }
    admin.initializeApp({ credential });
}
const db = admin.firestore();

// Init Pinecone
const pc = new Pinecone({ apiKey: process.env.PINECONE_API_KEY! });
const affairsIndex = pc.index('current-affairs');

const googleApiKey = process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || "";
const genAI = new GoogleGenerativeAI(googleApiKey);
const model = genAI.getGenerativeModel({ 
    model: "gemini-2.5-flash", 
    generationConfig: { responseMimeType: "application/json" }
});

const datesToBackfill = ["2026-06-05", "2026-06-06", "2026-06-07", "2026-06-08"];

async function runBackfill() {
    console.log("🚀 Starting Automated Backfill for Dates:", datesToBackfill);
    
    for (const date of datesToBackfill) {
        console.log(`\n========================================`);
        console.log(`Generating synthetic news for ${date}...`);
        
        const prompt = `You are a top-tier UPSC Civil Services Examiner.
        Generate 3 highly realistic, critical high-yield UPSC current affairs articles that would have appeared in the Hindu or Times of India on ${date}.
        
        You MUST output your ENTIRE response as a RAW JSON array of objects.
        Each object MUST have:
        - title (String): The exact UPSC Syllabus topic name.
        - source (String): "The Hindu" or "Times of India".
        - tags (Array of Strings): e.g. ["gs2", "international relations"]. Lowercase.
        - content (String): A detailed UPSC Mains analysis. Use ## and ** for structural formatting.`;
        
        try {
            const genResult = await model.generateContent([prompt]);
            let text = genResult.response.text().trim();
            let parsed = [];
            try {
                parsed = JSON.parse(text.replace(/```json/g, '').replace(/```/g, '').trim());
            } catch (e) {
                console.log("JSON parse failed, skipping date.");
                continue;
            }
            
            console.log(`Generated ${parsed.length} articles. Injecting to Firebase & Pinecone...`);
            
            const records = [];
            const batch = db.batch();
            
            for (const article of parsed) {
                const docRef = db.collection('current_affairs').doc();
                
                // Add to Firebase batch
                batch.set(docRef, {
                    title: article.title,
                    source: article.source,
                    content: article.content,
                    tags: article.tags || [],
                    publishDate: date,
                    createdAt: admin.firestore.Timestamp.fromDate(new Date(date + "T10:00:00Z"))
                });
                
                // Vectorize for Pinecone
                const textToEmbed = `${article.title}\n${article.content}`.substring(0, 1500);
                const vector = await generateUPSCIdentity(textToEmbed);
                
                records.push({
                    id: docRef.id,
                    values: vector,
                    metadata: {
                        title: article.title,
                        content: article.content,
                        source: article.source,
                        tags: article.tags || [],
                        publish_date: date
                    }
                });
            }
            
            await batch.commit();
            if (records.length > 0) {
                await affairsIndex.upsert({ records });
            }
            console.log(`✅ Success for ${date}!`);
            
        } catch (err: any) {
            console.error(`Error generating for ${date}:`, err.message);
        }
    }
    console.log("\n🎉 ALL BACKFILLS COMPLETE!");
}

runBackfill().catch(console.error);
