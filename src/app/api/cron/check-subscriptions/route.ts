import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase-admin";
import { sendSubscriptionExpiryEmail, sendCreditsDepletedEmail, sendSubscriptionExpiredEmail } from "@/lib/email";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return handleCronJob(req);
}

export async function POST(req: Request) {
  return handleCronJob(req);
}

async function handleCronJob(req: Request) {
  try {
    if (!adminDb) {
      return NextResponse.json({ error: "Firebase Admin DB is not initialized" }, { status: 500 });
    }

    const { searchParams } = new URL(req.url);
    const secret = searchParams.get("secret");
    const authHeader = req.headers.get("authorization");
    
    // Optional secret / bearer authorization verification if CRON_SECRET is configured
    const expectedSecret = process.env.CRON_SECRET;
    if (expectedSecret) {
      const isAuthorized = secret === expectedSecret || authHeader === `Bearer ${expectedSecret}`;
      if (!isAuthorized) {
        return NextResponse.json({ error: "Unauthorized cron execution" }, { status: 401 });
      }
    }

    const results = {
      timestamp: new Date().toISOString(),
      expiryRemindersSent: 0,
      expiredNoticesSent: 0,
      zeroCreditsAlertsSent: 0,
      scannedUsersCount: 0,
      errors: [] as string[],
    };

    const usersSnapshot = await adminDb.collection("users").get();
    results.scannedUsersCount = usersSnapshot.size;

    const now = Date.now();

    // 1. Efficiently query users with active subscription tiers (starter, pro, ultimate)
    try {
      const subscribedSnapshot = await adminDb.collection("users")
        .where("tier", "in", ["starter", "pro", "ultimate"])
        .get();

      results.scannedUsersCount += subscribedSnapshot.size;

      for (const doc of subscribedSnapshot.docs) {
        const data = doc.data();
        const userId = doc.id;
        const email = data.email;
        const userName = data.fullName || data.displayName || "";

        if (!email || !data.subscriptionExpiresAt) continue;

        try {
          let expiresAtTime: number | null = null;
          if (typeof data.subscriptionExpiresAt === "number") {
            expiresAtTime = data.subscriptionExpiresAt;
          } else if (typeof data.subscriptionExpiresAt === "string") {
            const parsed = new Date(data.subscriptionExpiresAt).getTime();
            if (!isNaN(parsed)) expiresAtTime = parsed;
          } else if (data.subscriptionExpiresAt && typeof data.subscriptionExpiresAt.toDate === "function") {
            expiresAtTime = data.subscriptionExpiresAt.toDate().getTime();
          } else if (data.subscriptionExpiresAt && typeof data.subscriptionExpiresAt.seconds === "number") {
            expiresAtTime = data.subscriptionExpiresAt.seconds * 1000;
          }

          if (!expiresAtTime) continue;

          const diffMs = expiresAtTime - now;
          const diffDays = diffMs / (1000 * 60 * 60 * 24);
          const expiryDateStr = typeof data.subscriptionExpiresAt === "string" ? data.subscriptionExpiresAt : new Date(expiresAtTime).toISOString();
          const planName = data.tier === "ultimate" 
            ? "UPSC Ultimate Plan" 
            : (data.tier === "pro" ? "UPSC Pro Plan" : "UPSC Starter Plan");

          // Case A: If within 3 days (0 < diffDays <= 3) and reminder not sent yet
          if (diffDays > 0 && diffDays <= 3 && data.subscriptionExpiryReminderSentFor !== expiryDateStr) {
            const daysRemaining = Math.max(1, Math.ceil(diffDays));

            const sendRes = await sendSubscriptionExpiryEmail({
              to: email,
              userName,
              planName,
              daysRemaining,
              expiryDate: expiryDateStr,
              tier: data.tier,
            });

            if (sendRes.success) {
              await doc.ref.set(
                {
                  subscriptionExpiryReminderSentFor: expiryDateStr,
                  subscriptionExpiryReminderSentAt: new Date().toISOString(),
                },
                { merge: true }
              );
              results.expiryRemindersSent += 1;
              console.log(`[Cron] Expiry reminder dispatched to ${email} (Plan: ${planName}, ${daysRemaining} days left).`);
            } else {
              results.errors.push(`Failed expiry reminder for ${email}: ${sendRes.error}`);
            }
          }
          // Case B: If plan has completely expired (diffDays <= 0) and expired notice not sent yet
          else if (diffDays <= 0 && data.subscriptionExpiredEmailSentFor !== expiryDateStr) {
            const sendExpRes = await sendSubscriptionExpiredEmail({
              to: email,
              userName,
              planName,
              expiredDate: expiryDateStr,
              tier: data.tier,
            });

            if (sendExpRes.success) {
              await doc.ref.set(
                {
                  tier: "free",
                  subscriptionExpiredEmailSentFor: expiryDateStr,
                  subscriptionExpiredEmailSentAt: new Date().toISOString(),
                },
                { merge: true }
              );
              results.expiredNoticesSent += 1;
              console.log(`[Cron] Expired notice dispatched to ${email} (Plan: ${planName} ended).`);
            } else {
              results.errors.push(`Failed expired notice for ${email}: ${sendExpRes.error}`);
            }
          }
        } catch (err: any) {
          results.errors.push(`Error checking expiry for ${userId}: ${err?.message}`);
        }
      }
    } catch (subErr: any) {
      console.warn("[Cron] Subscribed users query notice:", subErr?.message);
    }

    // 2. Query users with 0 credits who haven't been notified yet (limit batch to 10 per run)
    try {
      const zeroCreditsSnapshot = await adminDb.collection("users")
        .where("credits", "==", 0)
        .where("zeroCreditsEmailSent", "==", false)
        .limit(10)
        .get();

      for (const doc of zeroCreditsSnapshot.docs) {
        const data = doc.data();
        const userId = doc.id;
        const email = data.email;
        const userName = data.fullName || data.displayName || "";

        if (!email) continue;

        try {
          const sendRes = await sendCreditsDepletedEmail({
            to: email,
            userName,
            lastFeatureUsed: "AI Generation",
          });

          if (sendRes.success) {
            await doc.ref.set(
              {
                zeroCreditsEmailSent: true,
                zeroCreditsEmailSentAt: new Date().toISOString(),
              },
              { merge: true }
            );
            results.zeroCreditsAlertsSent += 1;
            console.log(`[Cron] 0-credits alert dispatched to ${email}.`);
          } else {
            results.errors.push(`Failed zero credits email for ${email}: ${sendRes.error}`);
          }
        } catch (err: any) {
          results.errors.push(`Error checking zero credits for ${userId}: ${err?.message}`);
        }
      }
    } catch (zcErr: any) {
      console.warn("[Cron] Zero credits query notice:", zcErr?.message);
    }

    return NextResponse.json({ success: true, results });
  } catch (error: any) {
    console.error("[Cron /api/cron/check-subscriptions Error]:", error);
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
