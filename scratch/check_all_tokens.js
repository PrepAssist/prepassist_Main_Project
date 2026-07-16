const admin = require('firebase-admin');
const serviceAccount = require('../gcp-key.json');
admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
});

const db = admin.firestore();

async function checkAll() {
    const usersSnap = await db.collection("users").get();
    console.log(`Found ${usersSnap.size} total users.`);
    
    usersSnap.forEach(doc => {
        const data = doc.data();
        if (data.fcmTokens && data.fcmTokens.length > 0) {
            console.log(`User ${doc.id} (${data.email}) has FCM tokens:`, data.fcmTokens);
        }
    });
}

checkAll();
