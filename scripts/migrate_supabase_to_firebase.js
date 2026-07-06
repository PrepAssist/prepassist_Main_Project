const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const admin = require('firebase-admin');
const { createClient } = require('@supabase/supabase-js');

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

// 1. Initialize Supabase
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!supabaseUrl || !supabaseKey) {
    console.error("FATAL: Supabase credentials missing from .env.local");
    process.exit(1);
}
const supabase = createClient(supabaseUrl, supabaseKey);

// 2. Initialize Firebase Admin
const serviceAccountPath = path.resolve(process.cwd(), 'gcp-key.json');
if (!fs.existsSync(serviceAccountPath)) {
    console.error("FATAL: gcp-key.json is missing!");
    process.exit(1);
}
const serviceAccount = JSON.parse(fs.readFileSync(serviceAccountPath, 'utf8'));
if (!admin.apps.length) {
    admin.initializeApp({
        credential: admin.credential.cert(serviceAccount)
    });
}
const db = admin.firestore();

async function migrate() {
    console.log("🚀 Starting Data Migration from Supabase to Firebase...");

    // Fetch from knowledge_base
    const { data: kbData, error: kbErr } = await supabase.from('knowledge_base').select('*');
    if (kbErr) {
        console.error("Error fetching knowledge_base:", kbErr.message);
    } else {
        console.log(`Found ${kbData.length} records in knowledge_base.`);
        const batch = db.batch();
        let migratedCount = 0;

        for (const record of kbData) {
            // Check if it already exists to prevent duplicates
            const docRef = db.collection('cloud_notes').doc(record.id.toString());
            const docSnap = await docRef.get();
            
            if (!docSnap.exists) {
                const payload = {
                    title: record.title || "Migrated Supabase Vault Data",
                    content: record.content || record.text || "",
                    subject: record.subject || "Migrated Data",
                    tags: record.tags || ["migrated", "supabase"],
                    userId: record.userId || record.user_id || "admin",
                    isStaged: false,
                    createdAt: record.created_at ? new Date(record.created_at).getTime() : Date.now(),
                    migratedFrom: 'supabase_knowledge_base'
                };
                
                // If it has an embedding vector, we can optionally transfer it to save AI costs!
                if (record.embedding) payload.embedding = record.embedding;

                batch.set(docRef, payload);
                migratedCount++;
            }
        }
        
        if (migratedCount > 0) {
            await batch.commit();
            console.log(`✅ Successfully migrated ${migratedCount} new notes from knowledge_base to Firebase!`);
        } else {
            console.log(`✅ All ${kbData.length} notes from knowledge_base are already in Firebase!`);
        }
    }

    // Fetch from reference_materials
    const { data: rmData, error: rmErr } = await supabase.from('reference_materials').select('*');
    if (!rmErr && rmData) {
        console.log(`Found ${rmData.length} records in reference_materials.`);
        let rmCount = 0;
        const rmBatch = db.batch();
        for (const record of rmData) {
            const docRef = db.collection('cloud_notes').doc(record.id.toString());
            const docSnap = await docRef.get();
            if (!docSnap.exists) {
                const payload = {
                    title: record.title || "Migrated Reference Material",
                    content: record.content || record.text || record.summary || "",
                    subject: record.subject || "Reference",
                    tags: record.tags || ["migrated", "supabase", "reference"],
                    userId: "admin",
                    isStaged: false,
                    createdAt: record.created_at ? new Date(record.created_at).getTime() : Date.now(),
                    migratedFrom: 'supabase_reference_materials'
                };
                if (record.embedding) payload.embedding = record.embedding;
                rmBatch.set(docRef, payload);
                rmCount++;
            }
        }
        if (rmCount > 0) {
            await rmBatch.commit();
            console.log(`✅ Successfully migrated ${rmCount} new notes from reference_materials to Firebase!`);
        }
    }

    console.log("Migration Complete! 🎉");
    process.exit(0);
}

migrate();
