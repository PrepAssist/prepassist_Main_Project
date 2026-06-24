const admin = require('firebase-admin');
const fs = require('fs');
const env = fs.readFileSync('.env.local', 'utf8');

const m1 = env.match(/FIREBASE_PROJECT_ID=(.*)/)[1].trim();
const m2 = env.match(/FIREBASE_CLIENT_EMAIL=(.*)/)[1].trim();
const m3 = env.match(/FIREBASE_PRIVATE_KEY=\"?(.*?)\"?$/m)[1].replace(/\\\\n/g, '\n');

admin.initializeApp({
  credential: admin.credential.cert({
    projectId: m1,
    clientEmail: m2,
    privateKey: m3
  })
});

const db = admin.firestore();
db.collection('cloud_notes').get().then(snap => {
  snap.forEach(d => {
    if(d.data().title.includes('upsc')) {
      console.log(d.id, d.data().title, 'isStaged:', d.data().isStaged);
    }
  });
});
