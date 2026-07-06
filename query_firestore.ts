import { db } from './src/lib/firebase';
import { collection, query, where, getDocs } from 'firebase/firestore';

async function run() {
    const q = query(collection(db, 'cloud_notes'), where('isStaged', '==', true));
    const snap = await getDocs(q);
    console.log(`Found ${snap.size} staged notes`);
    snap.docs.forEach(doc => {
        console.log(doc.id, doc.data().title);
    });
}
run();
