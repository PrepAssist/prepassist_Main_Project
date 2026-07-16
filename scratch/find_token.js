const admin = require('firebase-admin');
const serviceAccount = require('../gcp-key.json');
admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
});

const db = admin.firestore();

async function findToken() {
    console.log("Looking for token eCEoYJTHQ6aGUdbo4Vv7JE...");
    const usersSnap = await db.collection("users").get();
    
    let found = false;
    usersSnap.forEach(doc => {
        const data = doc.data();
        if (data.fcmTokens) {
            console.log(`User ${doc.id} HAS TOKENS:`, data.fcmTokens);
            found = true;
        }
    });
    
    if (!found) console.log("NO USER HAS ANY FCM TOKENS IN THE DATABASE");
}

findToken();
