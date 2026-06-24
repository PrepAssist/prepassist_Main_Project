/**
 * Test seed script — inserts a raw polity note (isStaged:true) and a study note (isStaged:false)
 * for business8281@gmail.com then vectorizes them via the local API.
 * Run: node scripts/seed-test-notes.mjs
 */
import admin from 'firebase-admin';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const __dirname = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

// Load env manually
const envPath = resolve(__dirname, '../.env.local');
const envContent = readFileSync(envPath, 'utf8');
const env = {};
for (const line of envContent.split('\n')) {
  const [key, ...val] = line.split('=');
  if (key && val.length) {
    env[key.trim()] = val.join('=').replace(/^"|"$/g, '').trim();
  }
}

// Init Firebase Admin
const gcpKey = resolve(__dirname, '../gcp-key.json');
admin.initializeApp({
  credential: admin.credential.cert(JSON.parse(readFileSync(gcpKey, 'utf8'))),
});

const db = admin.firestore();

// ── Look up the user by email ──────────────────────────────────────────────
const email = 'business8281@gmail.com';
console.log(`\n🔍 Looking up UID for ${email}...`);
const userRecord = await admin.auth().getUserByEmail(email);
const userId = userRecord.uid;
console.log(`✅ Found userId: ${userId}`);

const now = Date.now();

// ── 1. RAW NOTE (goes to Raw Notes Vault — isStaged: true) ────────────────
const rawNoteId = `test_raw_polity_${now}`;
const rawNoteData = {
  id: rawNoteId,
  userId,
  title: 'UPSC Polity Raw Notes — Fundamental Rights & Directive Principles',
  subject: 'polity',
  categoryType: 'core',
  type: 'text',
  content: `Fundamental Rights (Articles 12–35): These are justiciable rights guaranteed to every citizen.
Right to Equality (Art 14–18): Prohibits discrimination on grounds of religion, race, caste, sex, place of birth.
Right to Freedom (Art 19–22): Includes freedom of speech, expression, assembly, movement, profession.
Right against Exploitation (Art 23–24): Prohibits trafficking and child labour.
Right to Freedom of Religion (Art 25–28): Freedom of conscience and free profession of religion.
Cultural & Educational Rights (Art 29–30): Protection of language/culture of minorities.
Right to Constitutional Remedies (Art 32): Dr. Ambedkar called it the 'heart and soul' of the Constitution.

Directive Principles of State Policy (Art 36–51): Non-justiciable but fundamental in governance.
Article 39A: Equal justice and free legal aid.
Article 44: Uniform Civil Code.
Article 45: Free and compulsory education for children.
Article 48A: Protection of environment and wildlife.`,
  tags: ['polity', 'fundamental-rights', 'dpsp', 'constitution', 'upsc'],
  isStaged: true,
  isStarred: false,
  disableUpdates: false,
  createdAt: now,
  lastSyncDate: now,
};

console.log('\n📝 Saving raw note (isStaged: true) to Firestore...');
await db.collection('cloud_notes').doc(rawNoteId).set(rawNoteData);
console.log(`✅ Raw note saved: ${rawNoteId}`);

// ── 2. STUDY NOTE (goes to Notes Tracker — isStaged: false) ───────────────
const studyNoteId = `test_study_polity_${now}`;
const studyNoteData = {
  id: studyNoteId,
  userId,
  title: 'Foundations Core — Indian Polity & Constitution',
  subject: 'polity',
  categoryType: 'core',
  type: 'text',
  content: `Indian Constitution Overview:
The Constitution of India came into force on 26 January 1950. It is the longest written constitution in the world.
Key Features: Federal structure with unitary bias, Parliamentary form of government, Fundamental Rights, DPSP, Fundamental Duties.

Preamble: Declares India as Sovereign, Socialist, Secular, Democratic Republic.
— Justice: Social, Economic, Political
— Liberty of thought, expression, belief, faith, worship
— Equality of status and opportunity
— Fraternity assuring dignity of the individual

Parliament: Consists of President, Lok Sabha, Rajya Sabha.
Constitutional Amendments: Article 368 — Parliament can amend the Constitution.`,
  tags: ['polity', 'constitution', 'parliament', 'preamble', 'upsc'],
  isStaged: false,
  isStarred: false,
  disableUpdates: false,
  hasUpdates: false,
  updatesList: [],
  createdAt: now,
};

console.log('\n📝 Saving study note (isStaged: false) to Firestore...');
await db.collection('cloud_notes').doc(studyNoteId).set(studyNoteData);
console.log(`✅ Study note saved: ${studyNoteId}`);

// ── 3. Vectorize both via the running local API ────────────────────────────
// Get a Firebase ID token for the user to call authenticated APIs
// We use a custom token since we're in admin context
const customToken = await admin.auth().createCustomToken(userId);
console.log('\n🔑 Custom token created. Exchanging for ID token via Firebase REST API...');

// Exchange custom token for ID token using Firebase Auth REST API
const firebaseApiKey = env['NEXT_PUBLIC_FIREBASE_API_KEY'];
const tokenRes = await fetch(
  `https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${firebaseApiKey}`,
  {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: customToken, returnSecureToken: true }),
  }
);
const tokenData = await tokenRes.json();
if (!tokenData.idToken) {
  console.error('❌ Failed to get ID token:', tokenData);
  process.exit(1);
}
const idToken = tokenData.idToken;
console.log('✅ Got ID token');

// Vectorize raw note
console.log('\n🔢 Vectorizing raw note into Pinecone cloud-vault (isStaged: true)...');
const v1 = await fetch('http://localhost:3000/api/notes/vectorize', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${idToken}` },
  body: JSON.stringify({ noteId: rawNoteId }),
});
const v1Data = await v1.json();
console.log('Raw note vectorize result:', v1Data);

// Vectorize study note
console.log('\n🔢 Vectorizing study note into Pinecone cloud-vault (isStaged: false)...');
const v2 = await fetch('http://localhost:3000/api/notes/vectorize', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${idToken}` },
  body: JSON.stringify({ noteId: studyNoteId }),
});
const v2Data = await v2.json();
console.log('Study note vectorize result:', v2Data);

console.log(`
✅ DONE! Both notes created and vectorized.

Raw note ID  : ${rawNoteId}  (isStaged: true  → appears in Raw Notes Vault)
Study note ID: ${studyNoteId} (isStaged: false → appears in Notes Tracker)

Now go to: http://localhost:3000/admin/current-affairs
Click "Sync Global Vault" to run the RAG pipeline.
Then open the study note in Notes Tracker and click "See Updates".
You should see the raw note appear as CLOUD VAULT.
`);

process.exit(0);
