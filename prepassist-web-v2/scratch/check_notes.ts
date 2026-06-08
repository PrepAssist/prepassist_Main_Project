import { db } from './src/lib/firebase';
import { collection, getDocs } from 'firebase/firestore';

async function check() {
  console.log("Checking cloud_notes...");
  const snap = await getDocs(collection(db, "cloud_notes"));
  console.log("Total docs:", snap.docs.length);
  let master = 0;
  let staged = 0;
  snap.docs.forEach(d => {
    const data = d.data();
    if (data.isStaged) staged++;
    else master++;
  });
  console.log("Master notes:", master);
  console.log("Staged notes:", staged);
}
check().catch(console.error);
