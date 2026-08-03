import { NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebase-admin';
import crypto from 'crypto';

export async function POST(req: Request) {
  try {
    const authHeader = req.headers.get("Authorization");
    const token = authHeader?.split(" ")[1];
    if (!token) {
      return NextResponse.json({ error: "Missing authentication token" }, { status: 401 });
    }

    let decodedToken;
    try {
      decodedToken = await adminAuth.verifyIdToken(token);
    } catch (e) {
      return NextResponse.json({ error: "Invalid authentication token" }, { status: 401 });
    }

    const userId = decodedToken.uid;
    const email = decodedToken.email || "";
    const name = decodedToken.name || "";

    // Generate a secure random token (64 hex characters)
    const ssoToken = crypto.randomBytes(32).toString('hex');

    // Token expires in 1 hour (extended for developer testing)
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);


    // Save in firestore
    await adminDb.collection("sso_tokens").doc(ssoToken).set({
      userId,
      email,
      name,
      used: false,
      createdAt: new Date(), // Stored as timestamp
      expiresAt: expiresAt,  // Stored as timestamp
    });

    return NextResponse.json({ success: true, token: ssoToken });
  } catch (error: any) {
    console.error("SSO Create Route Error:", error);
    return NextResponse.json({ error: error.message || "Failed to create SSO token" }, { status: 500 });
  }
}
