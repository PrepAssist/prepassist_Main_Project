require('dotenv').config({path: '.env.local'});
import { createClient } from '@supabase/supabase-js';
import * as admin from 'firebase-admin';
import path from 'path';
import fs from 'fs';

// Initialize Firebase Admin explicitly for the script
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

// Initialize Supabase
const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

async function migrate() {
    console.log("Starting Migration: Supabase -> Firebase (Current Affairs)");
    
    let page = 0;
    const pageSize = 500;
    let totalMigrated = 0;

    while (true) {
        const { data: affairs, error } = await supabase
            .from('current_affairs')
            .select('*')
            .range(page * pageSize, (page + 1) * pageSize - 1);

        if (error) {
            console.error("Error fetching from Supabase:", error);
            break;
        }
        
        if (!affairs || affairs.length === 0) {
            console.log("No more records found. Finishing.");
            break;
        }

        const batch = db.batch();
        let batchCount = 0;

        for (const affair of affairs) {
            // Map Supabase ID to Firebase Document ID to prevent duplicates
            const docRef = db.collection('current_affairs').doc(affair.id.toString());
            
            // Format Tags
            const formattedTags = Array.isArray(affair.tags) 
                ? affair.tags.map((t: string) => t.replace(/^#/, '').toLowerCase().trim()).filter(Boolean)
                : [];

            // Preserve timestamp
            let createdAt = admin.firestore.FieldValue.serverTimestamp();
            if (affair.created_at) {
                const dateObj = new Date(affair.created_at);
                if (!isNaN(dateObj.getTime())) {
                    createdAt = admin.firestore.Timestamp.fromDate(dateObj) as any;
                }
            }

            batch.set(docRef, {
                title: affair.title || "Untitled Extraction",
                source: affair.source || "Unknown Publication",
                content: affair.content || "",
                tags: formattedTags,
                publishDate: affair.publish_date || new Date().toISOString().split('T')[0],
                createdAt: createdAt
            }, { merge: true }); // Merge ensures we don't overwrite if it already exists partially

            batchCount++;
            totalMigrated++;
        }

        if (batchCount > 0) {
            await batch.commit();
            console.log(`Migrated batch of ${batchCount}... (Total: ${totalMigrated})`);
        }
        
        page++;
    }

    console.log(`\n✅ MIGRATION COMPLETE! Total migrated to Firebase: ${totalMigrated}`);
}

migrate().catch(console.error);
