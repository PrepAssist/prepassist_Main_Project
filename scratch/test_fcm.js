const admin = require('firebase-admin');
const serviceAccount = require('../gcp-key.json');

admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
});

async function sendFcm() {
    // The exact FCM tokens from the user profile
    const fcmTokens = [
        'eCEoYJTHQ6aGUdbo4Vv7JE:APA91bFhkHWMmndpSb9MB4cutgCgl_6K8IrK8dtz1ZiLaiMHL6_ty3t4427IUNYCOVpgmD_yK9f37ryzkO4Whkf_QyRRxFBU_rB4ZNO0W1PLaaVGMXL39VM'
    ];

    const message = {
        notification: {
            title: "Test FCM Push 🚀",
            body: "Did this appear on your simulator?"
        },
        android: {
            notification: {
                channelId: 'default'
            }
        },
        tokens: fcmTokens
    };

    try {
        const response = await admin.messaging().sendEachForMulticast(message);
        console.log(`Successfully sent message:`, response);
        if (response.failureCount > 0) {
            response.responses.forEach((resp, idx) => {
                if (!resp.success) {
                    console.error(`Error for token ${fcmTokens[idx]}:`, resp.error);
                }
            });
        }
    } catch (error) {
        console.error("Error sending message:", error);
    }
}

sendFcm();
