const admin = require('firebase-admin');
const serviceAccount = require('../gcp-key.json');
admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
});

const db = admin.firestore();

async function triggerNote() {
    const userId = "cae718e8-5fc5-454a-870e-ca884b878f16";
    
    // Find any note for this user
    const notesSnap = await db.collection("cloud_notes").where("userId", "==", userId).limit(1).get();
    
    if (notesSnap.empty) {
        // Create a dummy note if they have none
        const newRef = db.collection("cloud_notes").doc();
        await newRef.set({
            userId,
            title: "Test Note for Notification",
            hasUpdates: false
        });
        console.log(`Created dummy note ${newRef.id}`);
        
        // Now trigger it
        await newRef.update({ hasUpdates: true });
        console.log(`Triggered hasUpdates: true on ${newRef.id}`);
    } else {
        const noteDoc = notesSnap.docs[0];
        
        // Force it to false first
        await noteDoc.ref.update({ hasUpdates: false });
        
        // Wait 1 sec
        await new Promise(r => setTimeout(r, 1000));
        
        // Now trigger it to true
        await noteDoc.ref.update({ hasUpdates: true });
        console.log(`Triggered hasUpdates: true on existing note: ${noteDoc.data().title}`);
    }
}

triggerNote();
