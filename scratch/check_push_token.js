const admin = require('firebase-admin');
const serviceAccount = require('../gcp-key.json');
admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
});

const db = admin.firestore();

async function checkToken() {
    // The user id from the previous log
    const userId = "cae718e8-5fc5-454a-870e-ca884b878f16";
    const userDoc = await db.collection("users").doc(userId).get();
    
    if (!userDoc.exists) {
        console.log(`User ${userId} does not exist in Firestore!`);
        return;
    }
    
    const data = userDoc.data();
    console.log("User data:");
    console.log(`Email: ${data.email || 'N/A'}`);
    console.log(`expoPushTokens:`, data.expoPushTokens);
    console.log(`fcmTokens:`, data.fcmTokens);
}

checkToken();
