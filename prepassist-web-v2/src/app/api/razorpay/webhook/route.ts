// ============================================================================
// src/app/api/razorpay/webhook/route.ts  (NEW — authoritative fulfillment)
// ----------------------------------------------------------------------------
// This is where credits actually get granted. Razorpay calls this URL directly
// (server-to-server) when a payment is captured. We:
//   1. Verify the HMAC signature against the raw body using the webhook secret.
//      → A forged request can't pass this, so credits can't be faked.
//   2. Read userId + packId from the order/payment `notes` we stamped earlier.
//   3. Grant the purchase idempotently via the Admin SDK.
//
// Set this URL in the Razorpay Dashboard → Webhooks, subscribe to
// "payment.captured", and put the webhook secret in RAZORPAY_WEBHOOK_SECRET.
//
// IMPORTANT: this route must read the RAW body for signature verification.
// Do not add body parsing middleware in front of it.
// ============================================================================

import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { grantPurchaseAdmin } from '@/lib/firebase-admin'; // grantPurchaseAdmin merged in

export async function POST(req: Request) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) {
    console.error('[Razorpay Webhook] RAZORPAY_WEBHOOK_SECRET not set');
    return NextResponse.json({ error: 'Not configured' }, { status: 500 });
  }

  // 1. Raw body + signature.
  const rawBody = await req.text();
  const signature = req.headers.get('x-razorpay-signature') || '';

  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const valid =
    signature.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));

  if (!valid) {
    console.warn('[Razorpay Webhook] Invalid signature — rejecting.');
    return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });
  }

  // 2. Parse the verified payload.
  let event: any;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: 'Bad JSON' }, { status: 400 });
  }

  try {
    if (event.event === 'payment.captured') {
      const payment = event.payload?.payment?.entity;
      const notes = payment?.notes || {};
      const userId = notes.userId;
      const packId = notes.packId;

      if (!userId || !packId) {
        // Nothing we can fulfill — ack so Razorpay stops retrying.
        console.warn('[Razorpay Webhook] Missing notes.userId/packId', payment?.id);
        return NextResponse.json({ received: true, skipped: true });
      }

      const result = await grantPurchaseAdmin({
        userId,
        packId,
        paymentId: payment.id,
        amountPaise: payment.amount,
      });

      console.log(
        `[Razorpay Webhook] payment ${payment.id} for ${userId}: ` +
          (result.applied ? `granted ${result.credits} credits` : 'already processed')
      );
    }

    // Always 200 on a verified event so Razorpay doesn't keep retrying.
    return NextResponse.json({ received: true });
  } catch (err: any) {
    console.error('[Razorpay Webhook] Fulfillment error:', err?.message);
    // 500 → Razorpay will retry, which is what we want on transient failures.
    return NextResponse.json({ error: 'Fulfillment error' }, { status: 500 });
  }
}
