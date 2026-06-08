const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const admin = require('firebase-admin');
const { createClient } = require('@supabase/supabase-js');

dotenv.config({ path: path.resolve(__dirname, '../.env.local') });

// 1. Initialize Supabase
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!supabaseUrl || !supabaseKey) {
    console.error("FATAL: Supabase credentials missing from .env.local");
    process.exit(1);
}
const supabase = createClient(supabaseUrl, supabaseKey);

// 2. Initialize Firebase Admin
const serviceAccountPath = path.resolve(__dirname, '../gcp-key.json');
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
    const todayStr = "2026-06-04";
    console.log(`🚀 Starting migration of today's articles (${todayStr}) from Supabase to Firebase...`);

    // Fetch from Supabase current_affairs table
    const { data: supabaseData, error: supabaseErr } = await supabase
        .from('current_affairs')
        .select('*')
        .eq('publish_date', todayStr);

    if (supabaseErr) {
        console.error("Error fetching from Supabase:", supabaseErr.message);
        process.exit(1);
    }

    console.log(`Found ${supabaseData.length} articles for ${todayStr} in Supabase.`);

    // Fetch existing current_affairs for today from Firestore to check for duplicates
    const firestoreSnap = await db.collection("current_affairs")
        .where("publishDate", "==", todayStr)
        .get();

    const existingTitles = new Set();
    firestoreSnap.forEach(docSnap => {
        const title = docSnap.data().title;
        if (title) {
            existingTitles.add(title.trim().toLowerCase());
        }
    });

    console.log(`Found ${existingTitles.size} existing articles for ${todayStr} in Firestore.`);

    const batch = db.batch();
    let migratedCount = 0;

    for (const record of supabaseData) {
        const cleanTitle = record.title.trim().toLowerCase();
        if (!existingTitles.has(cleanTitle)) {
            const docRef = db.collection('current_affairs').doc();
            const payload = {
                title: record.title,
                content: record.content || "",
                source: record.source || "Unknown Publication",
                tags: (record.tags || []).map(t => t.replace(/^#/, '').toLowerCase().trim()).filter(Boolean),
                publishDate: record.publish_date,
                createdAt: admin.firestore.FieldValue.serverTimestamp()
            };
            batch.set(docRef, payload);
            migratedCount++;
            console.log(`Added to batch: "${record.title}"`);
        } else {
            console.log(`Skipped duplicate: "${record.title}"`);
        }
    }

    if (migratedCount > 0) {
        await batch.commit();
        console.log(`✅ Successfully migrated ${migratedCount} new articles to Firebase!`);
    } else {
        console.log(`✅ No new articles to migrate.`);
    }

    process.exit(0);
}

migrate();
