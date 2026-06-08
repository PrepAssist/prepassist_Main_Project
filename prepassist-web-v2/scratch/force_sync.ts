import { Pinecone } from '@pinecone-database/pinecone';
import * as admin from 'firebase-admin';
import * as dotenv from 'dotenv';
import { generateUPSCIdentity } from '../src/lib/ai/google-embeddings';

dotenv.config({ path: '.env.local' });
const serviceAccount = require('../gcp-key.json');
if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();
const pc = new Pinecone({ apiKey: process.env.PINECONE_API_KEY! });

async function syncUserNotes() {
  const notesSnap = await db.collection('cloud_notes').where('userId', '==', 'cae718e8-5fc5-454a-870e-ca884b878f16').get();
  for (const doc of notesSnap.docs) {
     const note = doc.data();
     console.log('Testing', note.title);
     const textToEmbed = note.title + '\n' + (note.content || '').substring(0, 1000);
     const vector = await generateUPSCIdentity(textToEmbed);
     
     const affairsQuery = await pc.index('current-affairs').query({ vector, topK: 3, includeMetadata: true });
     const affairsResults = affairsQuery.matches.filter(m => m.score >= 0.70);
     
     const vaultQuery = await pc.index('knowledge-base').query({ vector, topK: 2, includeMetadata: true });
     const personalVaultQuery = await pc.index('cloud-vault').query({ vector, topK: 2, filter: { userId: note.userId }, includeMetadata: true });
     const vaultResults = [...vaultQuery.matches, ...personalVaultQuery.matches].filter(m => m.score >= 0.70);
     
     const combined = [...affairsResults, ...vaultResults].slice(0, 3).map((m, i) => ({
        title: m.metadata?.title || 'Update',
        source: 'Pinecone Database',
        date: new Date().toISOString().split('T')[0],
        excerpt: (m.metadata?.content || '').substring(0, 150) + '...'
     }));
     
     if (combined.length > 0) {
        await db.collection('cloud_notes').doc(doc.id).update({
           hasUpdates: true,
           updatesList: combined,
           lastSyncDate: Date.now(),
           embedding: vector
        });
        console.log('Updated:', note.title, 'with', combined.length, 'matches');
     }
  }
}
syncUserNotes().catch(console.error);
