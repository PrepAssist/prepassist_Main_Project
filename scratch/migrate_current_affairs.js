const { createClient } = require('@supabase/supabase-js');
const admin = require('firebase-admin');
require('dotenv').config({ path: '../.env.local' });

// Supabase Init
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(supabaseUrl, supabaseKey);

// Firebase Init
const serviceAccount = require('../gcp-key.json');
if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
}
const db = admin.firestore();

async function migrateData() {
  console.log("Starting Migration: Supabase -> Firebase (current_affairs)");
  
  // 1. Fetch all records from Supabase
  let allAffairs = [];
  let page = 0;
  let pageSize = 1000;
  let fetchMore = true;

  while (fetchMore) {
    const { data: affairs, error } = await supabase
      .from('current_affairs')
      .select('*')
      .range(page * pageSize, (page + 1) * pageSize - 1);

    if (error) {
      console.error("Supabase Error:", error);
      return;
    }

    if (affairs.length > 0) {
      allAffairs = allAffairs.concat(affairs);
      page++;
    }
    
    if (affairs.length < pageSize) {
      fetchMore = false;
    }
  }
  
  console.log(`Fetched ${allAffairs.length} records from Supabase.`);

  let successCount = 0;

  // 2. Insert into Firebase in batches
  let batch = db.batch();
  let operationCount = 0;
  let totalBatches = 0;

  for (const affair of allAffairs) {
    const docRef = db.collection('current_affairs').doc();
    
    // Map Supabase fields to Firebase schema
    const firebaseAffair = {
      title: affair.title,
      content: affair.content,
      source: affair.source || 'Unknown',
      tags: affair.tags || [],
      publishDate: affair.publish_date || affair.publishDate, 
      createdAt: admin.firestore.FieldValue.serverTimestamp()
    };
    
    if (affair.created_at) {
        firebaseAffair.createdAt = admin.firestore.Timestamp.fromDate(new Date(affair.created_at));
    }

    batch.set(docRef, firebaseAffair);
    successCount++;
    operationCount++;

    if (operationCount === 400) {
      await batch.commit();
      totalBatches++;
      console.log(`Committed batch ${totalBatches}`);
      batch = db.batch(); // Re-initialize the batch
      operationCount = 0;
    }
  }

  if (operationCount > 0) {
    await batch.commit();
    totalBatches++;
    console.log(`Committed final batch ${totalBatches}`);
  }

  console.log(`Migration complete! Successfully migrated ${successCount} records.`);
}

migrateData().catch(console.error);
