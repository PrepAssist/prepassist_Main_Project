export const dynamic = 'force-dynamic';
import { NextResponse } from "next/server";
import { db } from "@/lib/firebase";
import { collection, getDocs } from "firebase/firestore";

export async function GET() {
    const output: any = { webTx: [], mobileTx: [], users: [] };
    
    try {
       const usersSnap = await getDocs(collection(db, "users"));
       for (const u of usersSnap.docs) {
          output.users.push(u.data().email);
          const tSnap = await getDocs(collection(db, "users", u.id, "transactions"));
          tSnap.forEach(d => output.webTx.push({email: u.data().email, ...d.data()}));
       }
    } catch(e: any) { output.webError = e.message; }

    try {
       const mSnap = await getDocs(collection(db, "payments"));
       mSnap.forEach(d => output.mobileTx.push(d.data()));
    } catch(e: any) { output.mobileError = e.message; }

    return NextResponse.json(output);
}
