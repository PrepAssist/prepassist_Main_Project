const admin = require('firebase-admin');
const fs = require('fs');
const { Pinecone } = require('@pinecone-database/pinecone');

const serviceAccount = JSON.parse(fs.readFileSync('./gcp-key.json', 'utf8'));
if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();

const env = fs.readFileSync('.env.local', 'utf8');
const pcKey = env.match(/PINECONE_API_KEY=\"?(.*?)\"?$/m)[1].trim();
const pc = new Pinecone({ apiKey: pcKey });

async function run() {
   const d = await db.collection('cloud_notes').doc('test_master_note_123').get();
   const data = d.data();
   let vector = data.embedding;
   if (typeof vector === 'string') vector = JSON.parse(vector);
   
   if (!vector) { console.log('No vector found on test note'); return; }
   
   console.log('Vector length:', vector.length);
   
   const index = pc.index('cloud-vault');
   const res = await index.query({ vector, topK: 10, filter: { userId: data.userId }, includeMetadata: true });
   
   console.log('Pinecone matches:');
   res.matches.forEach(m => {
       console.log(m.id, m.metadata.title, 'Score:', m.score);
   });
}
run().catch(console.error);
