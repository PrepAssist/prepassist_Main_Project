import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';

// Support GET/POST/OPTIONS for SSO Token verification by learn.prepassist.in
export async function GET(req: Request) {
  return handleVerification(req);
}

export async function POST(req: Request) {
  return handleVerification(req);
}

async function handleVerification(req: Request) {
  try {
    let token = "";

    if (req.method === "GET") {
      const { searchParams } = new URL(req.url);
      token = searchParams.get("token") || searchParams.get("firebase_token") || "";
    } else if (req.method === "POST") {
      try {
        const body = await req.json();
        token = body.token || body.firebase_token || "";
      } catch (e) {
        // Fallback if body parsing fails
        const { searchParams } = new URL(req.url);
        token = searchParams.get("token") || searchParams.get("firebase_token") || "";
      }
    }


    if (!token) {
      return corsResponse(
        NextResponse.json({ success: false, error: "Missing token parameter" }, { status: 400 })
      );
    }

    const tokenRef = adminDb.collection("sso_tokens").doc(token);
    const tokenSnap = await tokenRef.get();

    if (!tokenSnap.exists) {
      return corsResponse(
        NextResponse.json({ success: false, error: "Invalid token" }, { status: 404 })
      );
    }

    const tokenData = tokenSnap.data();

    // Check if token has been used
    if (tokenData.used) {
      return corsResponse(
        NextResponse.json({ success: false, error: "Token has already been used" }, { status: 410 })
      );
    }

    // Check expiration (1 hour / 3600000 ms)
    const createdAt = tokenData.createdAt.toDate();
    const now = new Date();
    const diffMs = now.getTime() - createdAt.getTime();

    if (diffMs > 3600000) {

      return corsResponse(
        NextResponse.json({ success: false, error: "Token has expired" }, { status: 410 })
      );
    }

    // Mark the token as used to prevent replay attacks
    await tokenRef.update({
      used: true,
      usedAt: new Date()
    });

    return corsResponse(
      NextResponse.json({
        success: true,
        user: {
          uid: tokenData.userId,
          email: tokenData.email,
          name: tokenData.name
        }
      })
    );
  } catch (error: any) {
    console.error("SSO Verify Route Error:", error);
    return corsResponse(
      NextResponse.json({ success: false, error: error.message || "Internal server error" }, { status: 500 })
    );
  }
}

// Add CORS headers to support cross-origin verification from learn.prepassist.in
function corsResponse(res: NextResponse) {
  res.headers.set("Access-Control-Allow-Origin", "*");
  res.headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.headers.set("Access-Control-Allow-Headers", "Content-Type");
  return res;
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    },
  });
}
