import { NextResponse } from "next/server";
import { 
  generateReceiptHtml, 
  generateWelcomeHtml, 
  generateExpiryReminderHtml, 
  generateCreditsDepletedHtml,
  generateAccountUpdateHtml,
  generateSubscriptionExpiredHtml
} from "@/lib/email";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const template = body.template || body.itemType;

    if (template === "welcome") {
      const html = generateWelcomeHtml({
        to: body.to || "aspirant@prepassist.in",
        userName: body.userName || "Scholar",
      });
      return NextResponse.json({ html });
    }

    if (template === "expiry_reminder") {
      const html = generateExpiryReminderHtml({
        to: body.to || "aspirant@prepassist.in",
        userName: body.userName || "Scholar",
        planName: body.planName || "UPSC Pro Plan",
        daysRemaining: body.daysRemaining || 3,
        expiryDate: body.expiryDate,
        tier: body.tier || "pro",
      });
      return NextResponse.json({ html });
    }

    if (template === "subscription_expired") {
      const html = generateSubscriptionExpiredHtml({
        to: body.to || "aspirant@prepassist.in",
        userName: body.userName || "Scholar",
        planName: body.planName || "UPSC Pro Plan",
        expiredDate: body.expiredDate || body.expiryDate,
        tier: body.tier || "pro",
      });
      return NextResponse.json({ html });
    }

    if (template === "credits_depleted") {
      const html = generateCreditsDepletedHtml({
        to: body.to || "aspirant@prepassist.in",
        userName: body.userName || "Scholar",
        lastFeatureUsed: body.lastFeatureUsed || "Sentence X-Ray Engine",
      });
      return NextResponse.json({ html });
    }

    if (template === "account_update") {
      const html = generateAccountUpdateHtml({
        to: body.to || "aspirant@prepassist.in",
        userName: body.userName || "Scholar",
        tierChange: body.tierChange,
        creditsChange: body.creditsChange,
        cloudVaultChange: body.cloudVaultChange,
        roleChange: body.roleChange,
        adminNote: body.adminNote,
      });
      return NextResponse.json({ html });
    }

    const html = generateReceiptHtml(body);
    return NextResponse.json({ html });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Failed to generate preview" }, { status: 500 });
  }
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const template = searchParams.get("template") || searchParams.get("type");
  const userName = searchParams.get("name") || "Rayulu";
  const to = searchParams.get("email") || "rayulumukku@gmail.com";

  if (template === "welcome") {
    const html = generateWelcomeHtml({
      to,
      userName,
    });
    return new Response(html, {
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }

  if (template === "expiry_reminder") {
    const planName = searchParams.get("plan") || "UPSC Pro Plan";
    const daysRemaining = parseInt(searchParams.get("days") || "3", 10);
    const html = generateExpiryReminderHtml({
      to,
      userName,
      planName,
      daysRemaining,
    });
    return new Response(html, {
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }

  if (template === "subscription_expired") {
    const planName = searchParams.get("plan") || "UPSC Pro Plan";
    const html = generateSubscriptionExpiredHtml({
      to,
      userName,
      planName,
      expiredDate: new Date().toISOString(),
    });
    return new Response(html, {
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }

  if (template === "credits_depleted") {
    const html = generateCreditsDepletedHtml({
      to,
      userName,
    });
    return new Response(html, {
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }

  const planName = searchParams.get("plan") || "UPSC Pro Plan";
  const amount = searchParams.get("amount") || "399";
  const paymentId = searchParams.get("payId") || "pay_mock_982XLA0";
  const itemType = (template || "plan") as any;

  const html = generateReceiptHtml({
    to,
    userName,
    planName,
    amount,
    paymentId,
    itemType,
  });

  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
    },
  });
}

