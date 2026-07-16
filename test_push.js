require('dotenv').config();
const admin = require('firebase-admin');

// Ensure we don't initialize multiple times
if (!admin.apps.length) {
  // If FIREBASE_SERVICE_ACCOUNT_KEY is in .env, use it, otherwise use application default credentials
  admin.initializeApp({
    credential: admin.credential.applicationDefault()
  });
}

async function sendTestPush(token) {
  if (!token) {
    console.error('Please provide an FCM token as an argument.');
    console.log('Usage: node test_push.js <YOUR_FCM_TOKEN>');
    process.exit(1);
  }

  const message = {
    notification: {
      title: 'Test Notification',
      body: 'If you see this, push notifications are working perfectly!'
    },
    data: {
      route: '/(tabs)/profile', // Example deep link route
    },
    token: token
  };

  try {
    const response = await admin.messaging().send(message);
    console.log('Successfully sent test message:', response);
  } catch (error) {
    console.error('Error sending test message:', error);
  }
}

// Get the token from command line arguments
const tokenArg = process.argv[2];
sendTestPush(tokenArg);
