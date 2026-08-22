require("dotenv").config();
const admin = require("firebase-admin");

// Initialize Firebase Admin using the explicit service account file
if (!admin.apps.length) {
    const serviceAccount = require("./gcp-key.json");
    admin.initializeApp({
        credential: admin.credential.cert(serviceAccount)
    });
}

const LEADNEST_API_KEY = process.env.LEADNEST_API_KEY;
const LEADNEST_API_URL = "https://api.leadnest.ai/v1/subscribers";

// Simple delay function to prevent hitting API rate limits
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function syncUserToLeadnest(user) {
    const payload = {
        email: user.email || undefined,
        phone: user.phoneNumber || undefined,
        first_name: user.displayName || "Existing User",
        tags: ["prepassist", "existing-user"]
    };

    try {
        const response = await fetch(LEADNEST_API_URL, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${LEADNEST_API_KEY}`
            },
            body: JSON.stringify(payload)
        });

        if (!response.ok) {
            console.error(`❌ Failed to sync ${user.email || user.uid}: ${response.statusText}`);
            return false;
        } else {
            console.log(`✅ Successfully synced: ${user.email || user.uid}`);
            return true;
        }
    } catch (error) {
        console.error(`❌ Error syncing ${user.email || user.uid}:`, error.message);
        return false;
    }
}

async function startSync() {
    console.log("🚀 Starting PrePassist → LeadNest sync...");

    if (!LEADNEST_API_KEY) {
        console.error("❌ Missing LEADNEST_API_KEY in .env");
        process.exit(1);
    }

    let nextPageToken;
    let totalProcessed = 0;
    let totalSynced = 0;
    let totalFailed = 0;

    do {
        // Fetch users in batches of 100
        const listUsersResult = await admin.auth().listUsers(100, nextPageToken);
        console.log(`Processing ${listUsersResult.users.length} users...`);

        for (const userRecord of listUsersResult.users) {
            totalProcessed++;
            const success = await syncUserToLeadnest(userRecord);

            if (success) {
                totalSynced++;
            } else {
                totalFailed++;
            }

            // Stay safely below LeadNest Starter rate limit
            await delay(700);
        }

        nextPageToken = listUsersResult.pageToken;
    } while (nextPageToken);

    console.log("\n==============================");
    console.log("🎉 SYNC COMPLETE");
    console.log(`Processed: ${totalProcessed}`);
    console.log(`Successfully synced: ${totalSynced}`);
    console.log(`Failed: ${totalFailed}`);
    console.log("==============================");
}

startSync().catch(error => {
    console.error("❌ Fatal error:", error);
    process.exit(1);
});
