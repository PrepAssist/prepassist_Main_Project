const admin = require('firebase-admin');
const serviceAccount = require('./gcp-key.json');

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount)
});

const db = admin.firestore();
const auth = admin.auth();

async function checkUser() {
  const email = 'rayuluroyals@gmail.com';
  console.log(`Checking user: ${email}...`);
  
  try {
    const userRecord = await auth.getUserByEmail(email);
    console.log(`[AUTH] User found! UID: ${userRecord.uid}`);
    console.log(`[AUTH] Creation Time: ${userRecord.metadata.creationTime}`);
    
    // Check Firestore Profile
    const docRef = db.collection('users').doc(userRecord.uid);
    const docSnap = await docRef.get();
    
    if (docSnap.exists) {
      console.log(`[FIRESTORE] Profile exists! Data:`, docSnap.data());
    } else {
      console.log(`[FIRESTORE] PROFILE IS MISSING for UID: ${userRecord.uid}!!!`);
    }
    
    // Check Web Transactions
    const txSnap = await db.collection('users').doc(userRecord.uid).collection('transactions').get();
    console.log(`[FIRESTORE] Web Transactions count: ${txSnap.size}`);
    txSnap.forEach(doc => {
      console.log(` - Web TX: ${doc.id}`, doc.data());
    });
    
    // Check Mobile Transactions
    const mobileSnap = await db.collection('payments').where('userId', '==', userRecord.uid).get();
    console.log(`[FIRESTORE] Mobile Transactions count: ${mobileSnap.size}`);
    mobileSnap.forEach(doc => {
      console.log(` - Mobile TX: ${doc.id}`, doc.data());
    });
    
  } catch (error) {
    if (error.code === 'auth/user-not-found') {
      console.log(`[AUTH] User ${email} DOES NOT EXIST in Firebase Auth!`);
    } else {
      console.error('Error:', error);
    }
  }
}

checkUser();
