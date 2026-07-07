// ============================================================================
// src/app/api/razorpay/verify/route.ts  (REPLACEMENT)
// ----------------------------------------------------------------------------
// Read-only payment status check, now with the secret pulled from env instead
// of hardcoded. NOTE: this is a convenience/status endpoint only — it must NOT
// be the thing that grants credits. The webhook is the source of truth. Keep
// this if the payment-success page wants to show a live status, but the actual
// credit grant happens server-side in the webhook.
// ============================================================================

import { NextResponse } from 'next/server';
import { adminAuth } from '@/lib/firebase-admin';

export async function POST(req: Request) {
  try {
    // Require auth so this can't be used to enumerate payment ids anonymously.
    const token = req.headers.get('authorization')?.split(' ')[1];
    if (!token) return NextResponse.json({ error: 'Missing auth token' }, { status: 401 });
    try {
      await adminAuth.verifyIdToken(token);
    } catch {
      return NextResponse.json({ error: 'Invalid auth token' }, { status: 401 });
    }

    const { paymentId } = await req.json();
    if (!paymentId) return NextResponse.json({ error: 'Missing paymentId' }, { status: 400 });

    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!keyId || !keySecret) {
      return NextResponse.json({ error: 'Payment gateway not configured' }, { status: 500 });
    }

    const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
    const response = await fetch(`https://api.razorpay.com/v1/payments/${paymentId}`, {
      headers: { Authorization: `Basic ${auth}` },
    });
    const data = await response.json();

    if (!response.ok) {
      return NextResponse.json(
        { error: data.error?.description || 'Failed to verify payment' },
        { status: response.status }
      );
    }

    return NextResponse.json({ verified: data.status === 'captured', status: data.status });
  } catch (err: any) {
    console.error('Razorpay Verification API Error:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
