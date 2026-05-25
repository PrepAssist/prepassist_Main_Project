import { NextResponse } from 'next/server';
import { generateUPSCIdentity } from '@/lib/ai/google-embeddings';
import { adminAuth, adminDb } from '@/lib/firebase-admin';
import { qdrant, ensureCollection } from '@/lib/qdrant';
import crypto from 'crypto';


export async function POST(req: Request) {
   try {
      const authHeader = req.headers.get("Authorization");
      const token = authHeader?.split(" ")[1];
      
      if (!token) return NextResponse.json({ error: "Missing Security Token" }, { status: 401 });

      const decodedToken = await adminAuth.verifyIdToken(token);
      if (!decodedToken) return NextResponse.json({ error: "Unauthenticated Node." }, { status: 401 });

      const userDoc = await adminDb.collection('users').doc(decodedToken.uid).get();
      if (!userDoc.exists || userDoc.data()?.role !== "admin") {
          return NextResponse.json({ error: "Insufficient Matrix Clearance." }, { status: 403 });
      }


      const { text, subject } = await req.json();

      if (!text || !subject || text.length < 20) {
         return NextResponse.json({ error: "Missing Target Text or Subject Array (Requires 20+ chars)." }, { status: 400 });
      }

      // Automatically construct the Native 3072-Dimensional Vector
      const vector = await generateUPSCIdentity(text);

      // PENDING: Qdrant Vector Integration for Admin X-Ray Ingestion
      const COLLECTION_NAME = "reference_materials";
      await ensureCollection(COLLECTION_NAME, 3072);

      await qdrant.upsert(COLLECTION_NAME, {
          wait: true,
          points: [
              {
                  id: crypto.randomUUID(),
                  vector: vector,
                  payload: {
                      content: text,
                      subject: subject.toLowerCase(),
                      timestamp: new Date().toISOString()
                  }
              }
          ]
      });

      return NextResponse.json({ success: true, message: "Text Matrix Successfully Appended to Qdrant Global Memory Array." });



   } catch (error: any) {
      console.error("Admin Vectorization System Error:", error);
      return NextResponse.json({ error: `Internal Vectorization Panic: ${error.message}` }, { status: 500 });
   }
}
