const admin = require('firebase-admin');
const serviceAccount = require('../gcp-key.json');
admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
});

const db = admin.firestore();

async function injectTokens() {
    const userId = "cae718e8-5fc5-454a-870e-ca884b878f16";
    const userRef = db.collection("users").doc(userId);
    
    // These 2 tokens were successfully accepted by FCM earlier
    const validTokens = [
      'dogJYbUJdpNZ23QGmwrBpk:APA91bEaSA2S1Q4C5L4CziW85cgmkH-0QXDulzxbm9PlnNCgJvtMy2Tqbyalw6AjN7ZHD3zOLWqR_c1gMPnfcOLkIOH3FiX7j0c7SaQwDl39RIosRqFM680',
      'dRzQwdt96iieBPNp520bM_:APA91bE5pZ8whWgXVzBXdN11KgwUteQxH27UyVnSNnqIc8dG_tIa4lp1aMtUOBSGMgP6GMFvp_NZogUChQ6NbaSS1Zrr5IgoMScw6yZJPKqby7Ng_M0dadU'
    ];

    await userRef.set({ fcmTokens: validTokens }, { merge: true });
    console.log(`Injected 2 valid FCM tokens into user ${userId}`);
}

injectTokens();
