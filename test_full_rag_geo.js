const admin = require('firebase-admin');
const fs = require('fs');

const serviceAccount = JSON.parse(fs.readFileSync('./gcp-key.json', 'utf8'));
if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const adminDb = admin.firestore();

const { Pinecone } = require('@pinecone-database/pinecone');
const env = fs.readFileSync('.env.local', 'utf8');
const pcKey = env.match(/PINECONE_API_KEY=\"?(.*?)\"?$/m)[1].trim();
const pinecone = new Pinecone({ apiKey: pcKey });

async function run() {
    const [notesSnap, vaultSnap] = await Promise.all([
         adminDb.collection("cloud_notes").get(),
         adminDb.collection("cloud_notes").orderBy("createdAt", "desc").limit(500).get()
    ]);
    const rawDocs = notesSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    
    const d = await adminDb.collection('cloud_notes').doc('local_mqrsi2et').get();
    const note = { id: d.id, ...d.data() };
    
    let vector = note.embedding;
    if (typeof vector === 'string') vector = JSON.parse(vector);
    
    const personalVaultIndex = pinecone.index('cloud-vault');
    const personalVaultQuery = await personalVaultIndex.query({
         vector,
         topK: 50,
         filter: { userId: note.userId || "unknown" },
         includeMetadata: true
    });
    
    const rawVaultMatches = personalVaultQuery.matches.map(m => ({ ...m, isGlobal: false }));
    const vaultResults = rawVaultMatches.filter(m => {
         if (!m.isGlobal) return (m.score || 0) >= 0.30;
         return (m.score || 0) >= 0.55;
    });
    
    const matchedVault = [];
    const noteSubject = (note.type || "").toLowerCase();
    
    for (const res of vaultResults) {
         const payload = res.metadata;
         if (!payload) continue;
         
         const vaultContent = payload.content || "";
         const cleanVault = vaultContent.replace(/<[^>]*>?/gm, '').replace(/\s+/g, '').substring(0, 100);
         const cleanNote = (note.content || "").replace(/<[^>]*>?/gm, '').replace(/\s+/g, '').substring(0, 100);
         if (cleanVault && cleanNote && cleanVault === cleanNote && cleanNote.length > 20) {
             continue;
         }
         
         const vaultSubject = (payload.type || "").toLowerCase();
         let isSubjectMismatch = noteSubject && vaultSubject && noteSubject !== vaultSubject && !noteSubject.includes("uncategorized") && !vaultSubject.includes("uncategorized");
         if (!res.isGlobal) isSubjectMismatch = false;
         
         if (!isSubjectMismatch) {
             if (!res.isGlobal) {
                 const matchDoc = rawDocs.find(d => d.id === res.id);
                 if (!matchDoc) {
                    continue;
                 }
                 if (matchDoc.isStaged !== true) {
                    continue;
                 }
             }
             
             matchedVault.push({
                 title: payload.title,
                 id: res.id
             });
         }
    }
    
    console.log("Matched Vault items:", matchedVault.map(m => m.title));
}
run().catch(console.error);
