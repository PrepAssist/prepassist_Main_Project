const admin = require('firebase-admin');
const serviceAccount = require('../gcp-key.json');

if (!admin.apps.length) {
    admin.initializeApp({
        credential: admin.credential.cert(serviceAccount)
    });
}

async function triggerTestPush() {
    const db = admin.firestore();
    const usersSnap = await db.collection('users').get();
    
    let allTokens = [];
    usersSnap.forEach(doc => {
        const data = doc.data();
        if (data.fcmTokens && Array.isArray(data.fcmTokens)) {
            allTokens.push(...data.fcmTokens.filter(t => typeof t === 'string' && t.length > 20));
        }
    });

    allTokens = [...new Set(allTokens)];
    console.log(`Found ${allTokens.length} valid FCM tokens to trigger test push.`);

    if (allTokens.length === 0) {
        console.log("No valid FCM tokens found.");
        process.exit(0);
    }

    const message = {
        notification: {
            title: "PrepAssist Native 🚀",
            body: "Testing new transparent vector notification icon!"
        },
        android: {
            notification: {
                channelId: 'prepassist_v2',
                icon: 'ic_notification'
            }
        },
        data: {
            route: "Index"
        },
        tokens: allTokens
    };

    try {
        const response = await admin.messaging().sendEachForMulticast(message);
        console.log(`Successfully dispatched test notification! Success count: ${response.successCount}, Failure count: ${response.failureCount}`);
        process.exit(0);
    } catch (err) {
        console.error("Error dispatching test notification:", err);
        process.exit(1);
    }
}

triggerTestPush();
