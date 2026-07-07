// ============================================================================
// src/app/api/razorpay/order/route.ts  (REPLACEMENT)
// ----------------------------------------------------------------------------
// Changes vs the old version:
//   - Secret comes from env (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET), never hardcoded.
//   - Client sends a `packId`, not an arbitrary amount. Price is looked up
//     server-side from the pricing catalog.
//   - The authenticated user id + packId are stamped into Razorpay `notes`,
//     so the webhook can grant exactly the right thing to the right user.
// ============================================================================

import { NextResponse } from 'next/server';
import { adminAuth } from '@/lib/firebase-admin';
import { getPack } from '@/lib/pricing-catalog';

export async function POST(req: Request) {
  try {
    // 1. Authenticate the caller.
    const token = req.headers.get('authorization')?.split(' ')[1];
    if (!token) {
      return NextResponse.json({ error: 'Missing auth token' }, { status: 401 });
    }
    let uid: string;
    try {
      const decoded = await adminAuth.verifyIdToken(token);
      uid = decoded.uid;
    } catch {
      return NextResponse.json({ error: 'Invalid auth token' }, { status: 401 });
    }

    // 2. Resolve price server-side — do NOT trust a client-sent amount.
    const { packId } = await req.json();
    const pack = getPack(packId);
    if (!pack) {
      return NextResponse.json({ error: 'Unknown pack' }, { status: 400 });
    }

    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!keyId || !keySecret) {
      return NextResponse.json({ error: 'Payment gateway not configured' }, { status: 500 });
    }

    const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');

    const response = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Basic ${auth}`,
      },
      body: JSON.stringify({
        amount: pack.amountPaise,
        currency: 'INR',
        receipt: `rcpt_${uid}_${Date.now()}`,
        notes: { userId: uid, packId: pack.id },
      }),
    });

    const data = await response.json();
    if (!response.ok) {
      return NextResponse.json(
        { error: data.error?.description || 'Failed to create order' },
        { status: response.status }
      );
    }

    // Return only what the checkout widget needs (plus the public key id).
    return NextResponse.json({
      orderId: data.id,
      amount: data.amount,
      currency: data.currency,
      keyId, // publishable — safe to expose
    });
  } catch (err: any) {
    console.error('Razorpay Order API Error:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
