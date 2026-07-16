const admin = require('firebase-admin');
const serviceAccount = require('../gcp-key.json');
admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
});

const db = admin.firestore();

async function checkUser() {
    const userId = "cae718e8-5fc5-454a-870e-ca884b878f16";
    const userDoc = await db.collection("users").doc(userId).get();
    
    if (userDoc.exists) {
        console.log(`User ${userId} EXACT DATA:`);
        console.log(JSON.stringify(userDoc.data(), null, 2));
    } else {
        console.log(`User ${userId} DOES NOT EXIST ANYMORE!`);
    }
}

checkUser();
