export const dynamic = 'force-dynamic';
import { NextResponse } from "next/server";
import { db } from "@/lib/firebase";
import { collection, getDocs } from "firebase/firestore";

export async function GET() {
    const output: any = { users: [] };
    
    try {
       const usersSnap = await getDocs(collection(db, "users"));
       for (const u of usersSnap.docs) {
          output.users.push({id: u.id, ...u.data()});
       }
    } catch(e: any) { output.error = e.message; }

    return NextResponse.json(output);
}
