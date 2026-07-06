import { adminDb as db } from "./src/lib/firebase";
import { collection, getDocs } from "firebase/firestore";

async function checkRoot() {
   const snap = await getDocs(collection(db, "transactions"));
   console.log("Root transactions count:", snap.size);
}
checkRoot();
