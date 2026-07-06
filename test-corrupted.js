const admin = require('firebase-admin');
const serviceAccount = require('./gcp-key.json');

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount)
});

const db = admin.firestore();

async function checkCorrupted() {
  const usersSnap = await db.collection('users').get();
  console.log(`Total users: ${usersSnap.size}`);
  
  for (const u of usersSnap.docs) {
    const txSnap = await db.collection('users').doc(u.id).collection('transactions').get();
    txSnap.forEach(d => {
      const data = d.data();
      if (!data.createdAt) {
        console.log(`CORRUPTED WEB TX: User ${u.id}, TX ${d.id} has no createdAt!`);
      }
    });
  }
  
  const mSnap = await db.collection('payments').get();
  console.log(`Total mobile payments: ${mSnap.size}`);
  mSnap.forEach(d => {
    const data = d.data();
    if (!data.date && !data.createdAt) {
      console.log(`CORRUPTED MOBILE TX: TX ${d.id} has no date or createdAt!`);
    }
  });
}

checkCorrupted();
