require("dotenv").config();
const admin = require("firebase-admin");

if (!admin.apps.length) {
    const serviceAccount = require("./gcp-key.json");
    admin.initializeApp({
        credential: admin.credential.cert(serviceAccount)
    });
}

const LEADNEST_API_KEY = process.env.LEADNEST_API_KEY;
const LEADNEST_API_URL = "https://api.leadnest.ai/v1/subscribers";

async function testSingleUser() {
    console.log("🚀 Testing sync for ONE user...");

    // Fetch exactly 1 user
    const listUsersResult = await admin.auth().listUsers(1);
    
    if (listUsersResult.users.length === 0) {
        console.log("No users found in Firebase.");
        process.exit(0);
    }

    const user = listUsersResult.users[0];
    console.log(`Found user: ${user.email || user.uid}`);

    const payload = {
        email: user.email || undefined,
        phone: user.phoneNumber || undefined,
        first_name: user.displayName || "Existing User",
        tags: ["prepassist", "test-user"]
    };

    console.log("Sending payload:", payload);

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
            console.error(`❌ Failed: ${response.status} ${response.statusText}`);
            const err = await response.text();
            console.error(err);
        } else {
            console.log(`✅ Success! User successfully pushed to Leadnest.`);
            console.log(`Go to your LeadNest dashboard -> 'Audience' and verify they are there!`);
        }
    } catch (error) {
        console.error(`❌ Error:`, error.message);
    }
    
    process.exit(0);
}

testSingleUser();
