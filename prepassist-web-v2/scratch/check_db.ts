import { db } from "../src/lib/firebase";
import { collection, getDocs, limit, query } from "firebase/firestore";

async function checkData() {
  try {
    const q = query(collection(db, "current_affairs"), limit(10));
    const snap = await getDocs(q);
    if (snap.empty) {
      console.log("No documents found in current_affairs");
      return;
    }
    snap.forEach(doc => {
      const data = doc.data();
      console.log(doc.id, " => publishDate:", data.publishDate, "type:", typeof data.publishDate);
    });
  } catch (e) {
    console.error(e);
  }
}

checkData();
