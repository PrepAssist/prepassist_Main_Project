import { NextResponse } from "next/server";
import type * as adminType from 'firebase-admin';

export async function GET() {
  try {
    const admin = eval("require('firebase-admin')") as typeof adminType;
    let appsLength = admin.apps.length;
    let initError = null;

    try {
        if (!appsLength) {
            admin.initializeApp({
                storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET
            });
            appsLength = admin.apps.length;
        }
    } catch (e: any) {
        initError = e.message;
    }

    let firestoreSuccess = false;
    let firestoreError = null;

    try {
        const db = admin.firestore();
        await db.listCollections();
        firestoreSuccess = true;
    } catch (e: any) {
        firestoreError = e.message;
    }
    
    return NextResponse.json({ 
        appsLength,
        initError,
        firestoreSuccess,
        firestoreError
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message, name: e.name });
  }
}
