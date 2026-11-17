import nodemailer, { Transporter, SendMailOptions } from "nodemailer";

// Serverless-resilient SMTP transporter factory
// In serverless / Cloud Run environments, pooled connections (pool: true) are severed across
// container freeze/thaw cycles, leading to "Connection closed unexpectedly".
// We use unpooled, fresh connections with automatic fallback (Port 465 SSL -> Port 587 STARTTLS).

export function createTransporter(options?: { port?: number; secure?: boolean }) {
  const host = process.env.SMTP_HOST || "smtp.hostinger.com";
  const port = options?.port ?? parseInt(process.env.SMTP_PORT || "465", 10);
  const secure = options?.secure ?? (process.env.SMTP_SECURE === "true" || port === 465);
  const user = process.env.SMTP_USER || "support@prepassist.in";
  const pass = process.env.SMTP_PASS || "";

  if (!pass) {
    console.warn("[SMTP WARNING] SMTP_PASS is not configured. Outgoing emails will fail.");
  }

  return nodemailer.createTransport({
    pool: false, // Critical for Cloud Run / serverless to prevent stale socket reuse
    host,
    port,
    secure,
    auth: {
      user,
      pass,
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    tls: {
      rejectUnauthorized: process.env.SMTP_IGNORE_TLS === "true" ? false : true,
      minVersion: "TLSv1.2",
    },
  });
}

function getTransporter() {
  return createTransporter();
}

/**
 * Resilient SMTP dispatch with automatic port fallback (465 SSL <-> 587 STARTTLS)
 * to guard against transient Cloud Run network drops or Hostinger socket resets.
 */
export async function sendMailWithResilience(
  mailOptions: SendMailOptions
): Promise<{ success: boolean; messageId?: string; error?: string }> {
  const defaultPort = parseInt(process.env.SMTP_PORT || "465", 10);
  const isDefault465 = defaultPort === 465;

  // Primary attempt
  try {
    const primaryTransporter = createTransporter({
      port: defaultPort,
      secure: isDefault465,
    });
    const info = await primaryTransporter.sendMail(mailOptions);
    return { success: true, messageId: info.messageId };
  } catch (primaryErr: any) {
    console.warn(
      `[SMTP Primary Port ${defaultPort} Notice]: ${primaryErr?.message || primaryErr}. Retrying via fallback...`
    );

    // Fallback attempt: alternate port (587 STARTTLS if 465 was primary, or 465 SSL if 587 was primary)
    try {
      const fallbackPort = isDefault465 ? 587 : 465;
      const fallbackSecure = fallbackPort === 465;
      const fallbackTransporter = createTransporter({
        port: fallbackPort,
        secure: fallbackSecure,
      });

      const info = await fallbackTransporter.sendMail(mailOptions);
      console.log(
        `[SMTP Fallback Succeeded on Port ${fallbackPort}] Message ID: ${info.messageId}`
      );
      return { success: true, messageId: info.messageId };
    } catch (fallbackErr: any) {
      console.error("[SMTP ERROR] Both primary and fallback dispatch failed:", {
        primary: primaryErr?.message,
        fallback: fallbackErr?.message,
      });
      return {
        success: false,
        error: fallbackErr?.message || primaryErr?.message || "Failed to dispatch email",
      };
    }
  }
}

export interface ReceiptPayload {
  to: string;
  userName?: string;
  planName: string;
  amount: string | number;
  paymentId?: string;
  orderId?: string;
  date?: string;
  itemType?: "plan" | "credits" | "storage" | "general";
}

/**
 * Resolves accurate plan features & descriptions directly from PrepAssist's active product catalog
 */
function resolveItemDetails(planName: string, itemType?: string): { subtitle: string; bullets: string[] } {
  const lower = (planName || "").toLowerCase();

  // 1. Subscription Tiers
  if (lower.includes("ultimate")) {
    return {
      subtitle: "UPSC Ultimate Plan Subscription (Monthly Compute Access)",
      bullets: [
        "200 AI Credits natively injected",
        "2 GB AI Vector Database Storage assigned",
        "Unlimited Recording courses & Library access",
        "Full Mains Evaluation & Priority X-Ray Engine",
      ],
    };
  }

  if (lower.includes("pro")) {
    return {
      subtitle: "UPSC Pro Plan Subscription (Monthly Compute Access)",
      bullets: [
        "100 AI Credits natively injected",
        "1 GB AI Vector Database Storage unlocked",
        "Limited Recordings courses access",
        "Mains Evaluator & Priority Extraction",
      ],
    };
  }

  if (lower.includes("starter")) {
    return {
      subtitle: "UPSC Starter Plan Subscription",
      bullets: [
        "1 AI Credit natively injected",
        "Trial Pipeline Execution",
        "Entry-level UPSC Analytics",
      ],
    };
  }

  // 2. Cloud Storage Vault
  if (lower.includes("vault") || lower.includes("storage")) {
    return {
      subtitle: "PrepAssist Cloud Vault Storage Expansion (+1 GB)",
      bullets: [
        "+1 GB Dedicated Encrypted Document Vault",
        "Permanent File Lifetime & Zero Archiving",
        "Instant High-Speed Sync Across Web & Mobile",
        "Memory-Weight Analytics Integration",
      ],
    };
  }

  // 3. Top-Up Credit Packs
  if (lower.includes("ultra") || lower.includes("399")) {
    return {
      subtitle: "Instant AI Credits Bundle (Non-Expiring)",
      bullets: [
        "399 AI Generation Credits Added to Wallet",
        "Non-expiring Lifetime Validity",
        "Instant Access across X-Ray Reader & Mentorship",
      ],
    };
  }

  if (lower.includes("mega") || lower.includes("280")) {
    return {
      subtitle: "Instant AI Credits Bundle (Non-Expiring)",
      bullets: [
        "280 AI Generation Credits Added to Wallet",
        "Non-expiring Lifetime Validity",
        "Instant Access across X-Ray Reader & Mentorship",
      ],
    };
  }

  if (lower.includes("standard") || lower.includes("170")) {
    return {
      subtitle: "Instant AI Credits Bundle (Non-Expiring)",
      bullets: [
        "170 AI Generation Credits Added to Wallet",
        "Non-expiring Lifetime Validity",
        "Instant Access across X-Ray Reader & Mentorship",
      ],
    };
  }

  if (lower.includes("micro") || lower.includes("80") || lower.includes("99")) {
    return {
      subtitle: "Instant AI Credits Bundle (Non-Expiring)",
      bullets: [
        "80 AI Generation Credits Added to Wallet",
        "Non-expiring Lifetime Validity",
        "Instant Access across X-Ray Reader & Mentorship",
      ],
    };
  }

  if (lower.includes("single") || lower.includes("1 credit")) {
    return {
      subtitle: "Instant AI Credit (Non-Expiring)",
      bullets: [
        "1 AI Generation Credit Added to Wallet",
        "Non-expiring Lifetime Validity",
      ],
    };
  }

  // Default fallback based on type
  if (itemType === "credits") {
    return {
      subtitle: "AI Generation Credits Top-Up Bundle",
      bullets: [
        "Instant Wallet Balance Top-up",
        "Non-expiring Lifetime Validity",
        "Usable for X-Ray Reader, AI Mentor & Evaluation",
      ],
    };
  }

  return {
    subtitle: "Comprehensive UPSC Preparation & Analytics Ecosystem",
    bullets: [
      "AI Mentorship & Guidance Suite",
      "X-Ray Document Analysis Engine",
      "Instant Plan Activation",
    ],
  };
}

/**
 * Generates an exact A4 Invoice & Payment Receipt with clean, authentic PrepAssist content.
 */
export function generateReceiptHtml(payload: ReceiptPayload): string {
  const { to, userName, planName, amount, paymentId, date, itemType = "plan" } = payload;
  
  const numericAmount = typeof amount === "number" ? amount : parseFloat(String(amount).replace(/[^0-9.]/g, "")) || 0;
  const formattedPrice = `₹${numericAmount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  
  const displayDate = date || new Date().toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).replace(/\//g, "/");

  const displayName = userName && userName.trim() ? userName.trim() : "Scholar";
  const invoiceCode = paymentId ? `#${paymentId.replace(/^pay_/, "").toUpperCase().slice(0, 10)}` : `#INV-${Date.now().toString().slice(-6)}`;
  
  const { subtitle, bullets } = resolveItemDetails(planName, itemType);

  const now = new Date();
  const activationTimeStr = now.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  });

  const lower = (planName || "").toLowerCase();
  const isSubscription = lower.includes("pro") || lower.includes("ultimate") || lower.includes("starter") || itemType === "plan";
  const isVault = lower.includes("vault") || lower.includes("storage") || itemType === "storage";
  const isCredits = lower.includes("pack") || lower.includes("credit") || itemType === "credits";

  const expiryDate = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const expiryTimeStr = expiryDate.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  });

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <title>Invoice ${invoiceCode} - PrepAssist</title>
  <style type="text/css">
    body, table, td, p, a {
      -webkit-text-size-adjust: 100%;
      -ms-text-size-adjust: 100%;
    }
    @media screen and (max-width: 600px) {
      .email-wrapper { padding: 12px 6px !important; }
      .sheet-container { padding: 24px 18px !important; }
      .header-stack { display: block !important; width: 100% !important; }
      .header-right { text-align: left !important; margin-top: 18px !important; padding-top: 14px !important; border-top: 1px dashed #e5e7eb !important; }
      .col-stack { display: block !important; width: 100% !important; text-align: left !important; }
      .date-col-mobile { text-align: left !important; margin-top: 16px !important; padding-top: 12px !important; border-top: 1px dashed #f1f3f5 !important; }
      .totals-container-mobile { width: 100% !important; max-width: 100% !important; margin-left: 0 !important; }
      .hide-mobile { display: none !important; }
    }
  </style>
</head>
<body style="margin: 0; padding: 0; background-color: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased; color: #09090b;">
  
  <table width="100%" border="0" cellspacing="0" cellpadding="0" class="email-wrapper" style="background-color: #f8fafc; padding: 36px 12px;">
    <tr>
      <td align="center">
        
        <!-- Main Document Sheet -->
        <table width="100%" border="0" cellspacing="0" cellpadding="0" class="sheet-container" style="max-width: 600px; background-color: #ffffff; border: 1px solid #e5e7eb; border-radius: 8px; box-shadow: 0 4px 16px rgba(0, 0, 0, 0.04); padding: 40px 44px; text-align: left;">
          
          <!-- Header Section -->
          <tr>
            <td style="padding-bottom: 32px;">
              <table width="100%" border="0" cellspacing="0" cellpadding="0">
                <tr>
                  
                  <!-- Left: Logo & Company Info -->
                  <td valign="top" class="header-stack">
                    <table border="0" cellspacing="0" cellpadding="0">
                      <tr>
                        <td valign="top" style="padding-right: 14px;">
                          <img src="https://prepassist.in/1024x1024.png" alt="PrepAssist Logo" width="46" height="46" style="display: block; border-radius: 8px;" />
                        </td>
                        <td valign="top">
                          <div style="font-size: 22px; font-weight: 800; color: #09090b; letter-spacing: -0.5px; line-height: 1.1;">
                            PrepAssist
                          </div>
                          <div style="font-size: 12px; color: #64748b; margin-top: 4px; line-height: 1.4;">
                            Hyderabad, India<br />
                            support@prepassist.in<br />
                            https://prepassist.in
                          </div>
                        </td>
                      </tr>
                    </table>
                  </td>

                  <!-- Right: INVOICE Title & Status -->
                  <td valign="top" align="right" class="header-stack header-right">
                    <div style="font-size: 30px; font-weight: 900; color: #09090b; letter-spacing: -0.5px; line-height: 1;">
                      INVOICE
                    </div>
                    <div style="font-size: 12px; font-weight: 600; color: #64748b; margin-top: 5px; font-family: ui-monospace, monospace;">
                      ${invoiceCode}
                    </div>
                    <div style="margin-top: 6px;">
                      <span style="display: inline-block; background-color: #f0fdf4; border: 1px solid #bbf7d0; color: #15803d; font-size: 11px; font-weight: 800; padding: 2px 8px; border-radius: 4px; letter-spacing: 0.5px;">
                        PAID
                      </span>
                    </div>
                  </td>

                </tr>
              </table>
            </td>
          </tr>

          <!-- Bill To & Dates Section -->
          <tr>
            <td style="padding-bottom: 28px;">
              <table width="100%" border="0" cellspacing="0" cellpadding="0">
                <tr>
                  
                  <!-- Left: BILL TO -->
                  <td width="55%" valign="top" class="col-stack">
                    <div style="font-size: 10px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.8px;">
                      BILL TO
                    </div>
                    <div style="font-size: 15px; font-weight: 800; color: #09090b; margin-top: 4px;">
                      ${displayName}
                    </div>
                    <div style="font-size: 13px; color: #64748b; margin-top: 2px;">
                      ${to}
                    </div>
                  </td>

                  <!-- Right: INVOICE DATE / PAID DATE -->
                  <td width="45%" valign="top" align="right" class="col-stack date-col-mobile">
                    <table border="0" cellspacing="0" cellpadding="0" style="text-align: right; width: 100%;">
                      <tr>
                        <td style="font-size: 10px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.8px;">
                          INVOICE DATE
                        </td>
                      </tr>
                      <tr>
                        <td style="font-size: 13px; font-weight: 700; color: #09090b; padding-bottom: 8px;">
                          ${displayDate}
                        </td>
                      </tr>
                      <tr>
                        <td style="font-size: 10px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.8px;">
                          ACTIVATED AT
                        </td>
                      </tr>
                      <tr>
                        <td style="font-size: 12px; font-weight: 700; color: #09090b; padding-bottom: 8px;">
                          ${activationTimeStr} IST
                        </td>
                      </tr>
                      <tr>
                        <td style="font-size: 10px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.8px;">
                          PAYMENT STATUS
                        </td>
                      </tr>
                      <tr>
                        <td style="font-size: 13px; font-weight: 700; color: #15803d;">
                          Paid (Razorpay)
                        </td>
                      </tr>
                    </table>
                  </td>

                </tr>
              </table>
            </td>
          </tr>

          <!-- Itemized Table -->
          <tr>
            <td>
              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="border-collapse: collapse;">
                
                <!-- Table Header (Grey Bar) -->
                <thead>
                  <tr style="background-color: #f8fafc; border-top: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0;">
                    <th align="left" style="padding: 10px 12px; font-size: 11px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px;">Item Description</th>
                    <th align="center" class="hide-mobile" style="padding: 10px 12px; font-size: 11px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px;">Qty</th>
                    <th align="right" class="hide-mobile" style="padding: 10px 12px; font-size: 11px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px;">Price</th>
                    <th align="right" style="padding: 10px 12px; font-size: 11px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px;">Amount</th>
                  </tr>
                </thead>

                <!-- Table Body -->
                <tbody>
                  <tr style="border-bottom: 1px solid #e2e8f0;">
                    <td align="left" style="padding: 16px 12px; vertical-align: top;">
                      <div style="font-size: 14px; font-weight: 800; color: #09090b;">
                        ${planName}
                      </div>
                      <div style="font-size: 12px; color: #4b5563; margin-top: 4px; line-height: 1.4;">
                        ${subtitle}
                      </div>
                      <div style="font-size: 11px; color: #64748b; margin-top: 6px; line-height: 1.5;">
                        ${bullets.map(b => `<div>&bull; ${b}</div>`).join("")}
                      </div>

                      <!-- Activation & Validity Period Details Box -->
                      <table width="100%" border="0" cellspacing="0" cellpadding="0" style="margin-top: 12px; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 12px;">
                        <tr>
                          <td width="50%" valign="top" class="col-stack">
                            <div style="font-size: 9px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px;">Plan Activation Time</div>
                            <div style="font-size: 11px; font-weight: 800; color: #09090b; margin-top: 2px;">
                              ${activationTimeStr} IST
                            </div>
                          </td>
                          <td width="50%" valign="top" align="right" class="col-stack" style="text-align: right;">
                            <div style="font-size: 9px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px;">${isSubscription ? 'Plan Valid Until / Renews' : 'Validity Duration'}</div>
                            <div style="font-size: 11px; font-weight: 800; color: ${isSubscription ? '#4f46e5' : '#15803d'}; margin-top: 2px;">
                              ${isSubscription ? `${expiryTimeStr} IST` : (isVault ? 'Permanent Lifetime (+1 GB)' : 'Non-Expiring Lifetime')}
                            </div>
                          </td>
                        </tr>
                      </table>

                    </td>
                    <td align="center" class="hide-mobile" style="padding: 16px 12px; font-size: 13px; font-weight: 600; color: #09090b; vertical-align: top;">
                      1
                    </td>
                    <td align="right" class="hide-mobile" style="padding: 16px 12px; font-size: 13px; font-weight: 600; color: #09090b; vertical-align: top;">
                      ${formattedPrice}
                    </td>
                    <td align="right" style="padding: 16px 12px; font-size: 14px; font-weight: 800; color: #09090b; vertical-align: top;">
                      ${formattedPrice}
                </tbody>

              </table>
            </td>
          </tr>

          <!-- Summary & Totals Area -->
          <tr>
            <td style="padding-top: 24px;">
              <table width="100%" border="0" cellspacing="0" cellpadding="0">
                <tr>
                  <td width="30%" class="hide-mobile"></td>
                  <td width="70%" align="right" class="totals-container-mobile">
                    
                    <table border="0" cellspacing="0" cellpadding="0" style="width: 100%; max-width: 300px; margin-left: auto;" class="totals-container-mobile">
                      <tr>
                        <td style="padding: 4px 0; font-size: 13px; color: #64748b;">Subtotal</td>
                        <td style="padding: 4px 0; font-size: 13px; font-weight: 600; color: #09090b; text-align: right;">${formattedPrice}</td>
                      </tr>
                      <tr>
                        <td style="padding: 4px 0; font-size: 13px; color: #64748b;">Taxes / GST</td>
                        <td style="padding: 4px 0; font-size: 12px; font-weight: 600; color: #15803d; text-align: right;">Included</td>
                      </tr>
                      <tr>
                        <td colspan="2" style="padding-top: 8px;">
                          <div style="border-top: 1px solid #e2e8f0;"></div>
                        </td>
                      </tr>
                      <tr>
                        <td style="padding: 12px 0 4px 0; font-size: 16px; font-weight: 900; color: #09090b;">
                          Total Paid
                        </td>
                        <td style="padding: 12px 0 4px 0; font-size: 20px; font-weight: 900; color: #09090b; text-align: right;">
                          ${formattedPrice}
                        </td>
                      </tr>
                      <tr>
                        <td colspan="2" style="padding-top: 12px; text-align: right;" class="date-col-mobile">
                          <div style="font-size: 11px; font-weight: 600; color: #64748b;">
                            Payment Channel: <strong>Razorpay Secure</strong>
                          </div>
                          ${paymentId ? `
                          <div style="font-size: 11px; color: #64748b; margin-top: 2px;">
                            Transaction ID: <strong style="font-family: monospace; color: #09090b;">${paymentId}</strong>
                          </div>
                          ` : ""}
                        </td>
                      </tr>
                    </table>

                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Action Button -->
          <tr>
            <td align="center" style="padding-top: 36px; padding-bottom: 24px;">
              <a href="https://prepassist.in/dashboard" target="_blank" style="display: inline-block; background-color: #09090b; color: #ffffff; text-decoration: none; font-size: 13px; font-weight: 700; padding: 12px 32px; border-radius: 8px; letter-spacing: -0.2px;">
                Open PrepAssist Dashboard &rarr;
              </a>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="border-top: 1px solid #e2e8f0; padding-top: 20px; text-align: center;">
              <div style="font-size: 11px; color: #94a3b8; line-height: 1.5;">
                Thank you for subscribing to PrepAssist. If you have any questions or need support, reply directly to this email or write to <a href="mailto:support@prepassist.in" style="color: #09090b; text-decoration: none; font-weight: 600;">support@prepassist.in</a>.
              </div>
            </td>
          </tr>

        </table>

      </td>
    </tr>
  </table>

</body>
</html>
  `;
}

/**
 * Sends a premium transactional receipt email for subscriptions & credit purchases via Hostinger SMTP.
 */
export async function sendSubscriptionReceipt(payload: ReceiptPayload): Promise<{ success: boolean; messageId?: string; error?: string }> {
  try {
    const { to, planName } = payload;
    
    if (!to) {
      console.warn("[SMTP] Recipient email is missing. Skipping email dispatch.");
      return { success: false, error: "Missing recipient email" };
    }

    const transporter = getTransporter();
    const fromAddress = process.env.SMTP_FROM || `"PrepAssist AI" <${process.env.SMTP_USER || "support@prepassist.in"}>`;
    const html = generateReceiptHtml(payload);

    const info = await transporter.sendMail({
      from: fromAddress,
      to,
      subject: `Invoice: ${planName} Confirmed - PrepAssist`,
      html,
    });

    console.log(`[SMTP SUCCESS] Receipt email sent to ${to}, Message ID: ${info.messageId}`);
    return { success: true, messageId: info.messageId };
  } catch (error: any) {
    console.error("[SMTP ERROR] Failed to send subscription receipt email:", error);
    return { success: false, error: error?.message || "Unknown SMTP error" };
  }
}

/**
 * Universal helper to send any custom transactional email via Hostinger SMTP
 */
export async function sendPlatformEmail(to: string, subject: string, html: string): Promise<boolean> {
  try {
    const transporter = getTransporter();
    const fromAddress = process.env.SMTP_FROM || `"PrepAssist AI" <${process.env.SMTP_USER || "support@prepassist.in"}>`;
    
    const info = await transporter.sendMail({
      from: fromAddress,
      to,
      subject,
      html,
    });
    console.log(`[SMTP SUCCESS] Platform email sent to ${to}, Message ID: ${info.messageId}`);
    return true;
  } catch (error) {
    console.error("[SMTP ERROR] Failed to send platform email:", error);
    return false;
  }
}

export interface WelcomePayload {
  to: string;
  userName?: string;
}

/**
 * Generates an ultra-premium, executive Welcome & Onboarding Email HTML with animated 3D micro-icons
 */
export function generateWelcomeHtml(payload: WelcomePayload): string {
  const { to, userName } = payload;
  const rawName = userName && userName.trim() ? userName.trim() : "Scholar";
  const displayName = escapeHtml(rawName);

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <title>Welcome to PrepAssist AI</title>
  <style type="text/css">
    body, table, td, p, a {
      -webkit-text-size-adjust: 100%;
      -ms-text-size-adjust: 100%;
    }
    @keyframes floatIcon {
      0%, 100% { transform: translateY(0px); }
      50% { transform: translateY(-2px); }
    }
    @keyframes pulseBadge {
      0%, 100% { transform: scale(1); }
      50% { transform: scale(1.04); }
    }
    .react-icon-box {
      transition: all 0.3s ease;
      display: inline-block;
    }
    .react-icon-float {
      animation: floatIcon 3s ease-in-out infinite;
    }
    .react-icon-pulse {
      animation: pulseBadge 2.5s ease-in-out infinite;
    }
    @media screen and (max-width: 600px) {
      .email-wrapper { padding: 12px 6px !important; }
      .sheet-container { padding: 24px 18px !important; }
      .feature-col { display: block !important; width: 100% !important; margin-bottom: 12px !important; }
      .grid-stack { display: block !important; width: 100% !important; margin-bottom: 12px !important; }
      .wallet-col-left { display: block !important; width: 100% !important; margin-bottom: 12px !important; }
      .wallet-col-right { display: block !important; width: 100% !important; text-align: left !important; }
      .hide-mobile { display: none !important; }
    }
  </style>
</head>
<body style="margin: 0; padding: 0; background-color: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased; color: #09090b;">
  
  <table width="100%" border="0" cellspacing="0" cellpadding="0" class="email-wrapper" style="background-color: #f8fafc; padding: 36px 12px;">
    <tr>
      <td align="center">
        
        <!-- Main Document Container -->
        <table width="100%" border="0" cellspacing="0" cellpadding="0" class="sheet-container" style="max-width: 600px; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; box-shadow: 0 4px 24px rgba(0, 0, 0, 0.04); padding: 40px 44px; text-align: left;">
          
          <!-- Header Section -->
          <tr>
            <td style="padding-bottom: 24px; border-bottom: 1px solid #f1f5f9;">
              <table width="100%" border="0" cellspacing="0" cellpadding="0">
                <tr>
                  <td valign="middle">
                    <table border="0" cellspacing="0" cellpadding="0">
                      <tr>
                        <td valign="middle" style="padding-right: 14px;">
                          <img src="https://prepassist.in/1024x1024.png" alt="PrepAssist Logo" width="46" height="46" style="display: block; border-radius: 12px; border: 1px solid #f1f5f9; box-shadow: 0 2px 8px rgba(0,0,0,0.06);" />
                        </td>
                        <td valign="middle">
                          <div style="font-size: 22px; font-weight: 800; color: #09090b; letter-spacing: -0.5px; line-height: 1.1;">
                            PrepAssist <span style="background-color: #09090b; color: #ffffff; font-size: 10px; padding: 2px 7px; border-radius: 5px; font-weight: 700; margin-left: 2px; vertical-align: middle; letter-spacing: 0.5px;">AI</span>
                          </div>
                          <div style="font-size: 12px; color: #64748b; margin-top: 3px; font-weight: 500;">
                            The Intelligent UPSC Learning Ecosystem
                          </div>
                        </td>
                      </tr>
                    </table>
                  </td>
                  <td valign="middle" align="right">
                    <table border="0" cellspacing="0" cellpadding="0">
                      <tr>
                        <td valign="middle" style="padding-right: 5px;">
                          <img src="https://api.iconify.design/lucide:badge-check.svg?color=%2315803d" alt="Verified" width="16" height="16" style="display: block;" />
                        </td>
                        <td valign="middle">
                          <span style="color: #15803d; font-size: 11px; font-weight: 800; letter-spacing: 0.5px; text-transform: uppercase;">
                            VERIFIED
                          </span>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Hero Greeting with Headline Party Popper -->
          <tr>
            <td style="padding-top: 32px; padding-bottom: 24px;">
              <div style="font-size: 11px; font-weight: 800; color: #15803d; text-transform: uppercase; letter-spacing: 0.8px; margin-bottom: 8px;">
                Account Successfully Activated
              </div>

              <div style="font-size: 26px; font-weight: 900; color: #09090b; letter-spacing: -0.6px; line-height: 1.25;">
                Welcome to PrepAssist, ${displayName}! 🎉
              </div>
              <div style="font-size: 14px; color: #475569; margin-top: 10px; line-height: 1.6;">
                Your intelligent UPSC preparation environment is now unlocked. PrepAssist equips you with real-time sentence-level static linkages, 24/7 AI Mains evaluation, and daily editorial syllabus mapping to maximize your exam performance.
              </div>
            </td>
          </tr>

          <!-- Wallet Balance Gift Card with React Coins Vector Icon -->
          <tr>
            <td style="padding-bottom: 28px;">
              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background: linear-gradient(135deg, #f0fdf4 0%, #ffffff 100%); border: 1px solid #86efac; border-radius: 12px; padding: 18px 20px; box-shadow: 0 2px 10px rgba(22, 163, 74, 0.05);">
                <tr>
                  <td valign="middle" class="wallet-col-left">
                    <table border="0" cellspacing="0" cellpadding="0">
                      <tr>
                        <td valign="top" style="padding-right: 14px;">
                          <div class="react-icon-box react-icon-pulse" style="width: 42px; height: 42px; background-color: #ffffff; border: 1px solid #bbf7d0; border-radius: 10px; text-align: center; line-height: 42px;">
                            <img src="https://api.iconify.design/lucide:coins.svg?color=%2315803d" alt="Credits" width="22" height="22" style="display: inline-block; vertical-align: middle; margin-top: 10px;" />
                          </div>
                        </td>
                        <td valign="middle">
                          <div style="font-size: 14px; font-weight: 800; color: #15803d; letter-spacing: -0.2px;">
                            10 Free AI Credits Credited to Wallet
                          </div>
                          <div style="font-size: 12px; color: #4b5563; margin-top: 3px; line-height: 1.4;">
                            Ready to use across Sentence X-Ray, Mains Answer Evaluation & AI Mentorship.
                          </div>
                        </td>
                      </tr>
                    </table>
                  </td>
                  <td valign="middle" align="right" class="wallet-col-right" style="padding-left: 12px;">
                    <span style="display: inline-block; background-color: #15803d; color: #ffffff; font-size: 11px; font-weight: 800; padding: 6px 14px; border-radius: 8px; letter-spacing: 0.5px; white-space: nowrap;">
                      10 CREDITS READY
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- 4 Visual Capability Cards (2x2 Layout with React Vector Icons) -->
          <tr>
            <td style="padding-bottom: 28px;">
              <div style="font-size: 12px; font-weight: 800; color: #09090b; text-transform: uppercase; letter-spacing: 0.6px; margin-bottom: 14px;">
                Master your preparation with core AI engines:
              </div>

              <!-- Row 1: X-Ray & AI Mentorship -->
              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="margin-bottom: 12px;">
                <tr>
                  
                  <!-- Feature 1: Sentence X-Ray -->
                  <td width="48%" valign="top" class="grid-stack" style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 18px 16px;">
                    <table width="100%" border="0" cellspacing="0" cellpadding="0">
                      <tr>
                        <td valign="middle" width="36" style="padding-right: 10px;">
                          <div class="react-icon-box" style="width: 36px; height: 36px; background-color: #eef2ff; border: 1px solid #e0e7ff; border-radius: 8px; text-align: center;">
                            <img src="https://api.iconify.design/lucide:zap.svg?color=%236366f1" alt="X-Ray" width="20" height="20" style="display: inline-block; margin-top: 8px;" />
                          </div>
                        </td>
                        <td valign="middle">
                          <span style="font-size: 11px; font-weight: 800; color: #6366f1; text-transform: uppercase; letter-spacing: 0.5px;">
                            Core Engine
                          </span>
                        </td>
                      </tr>
                      <tr>
                        <td colspan="2" style="padding-top: 10px;">
                          <div style="font-size: 13px; font-weight: 800; color: #09090b; line-height: 1.3;">
                            Sentence X-Ray Engine
                          </div>
                          <div style="font-size: 11px; color: #64748b; margin-top: 5px; line-height: 1.5;">
                            Deconstruct standard books & notes with deep sentence-level static linkages and instant Prelims MCQs.
                          </div>
                        </td>
                      </tr>
                    </table>
                  </td>

                  <td width="4%" class="hide-mobile"></td>

                  <!-- Feature 2: Mains Evaluator -->
                  <td width="48%" valign="top" class="grid-stack" style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 18px 16px;">
                    <table width="100%" border="0" cellspacing="0" cellpadding="0">
                      <tr>
                        <td valign="middle" width="36" style="padding-right: 10px;">
                          <div class="react-icon-box" style="width: 36px; height: 36px; background-color: #f0f9ff; border: 1px solid #e0f2fe; border-radius: 8px; text-align: center;">
                            <img src="https://api.iconify.design/lucide:pen-tool.svg?color=%230284c7" alt="Mains" width="20" height="20" style="display: inline-block; margin-top: 8px;" />
                          </div>
                        </td>
                        <td valign="middle">
                          <span style="font-size: 11px; font-weight: 800; color: #0284c7; text-transform: uppercase; letter-spacing: 0.5px;">
                            Mains & Mentor
                          </span>
                        </td>
                      </tr>
                      <tr>
                        <td colspan="2" style="padding-top: 10px;">
                          <div style="font-size: 13px; font-weight: 800; color: #09090b; line-height: 1.3;">
                            Mains Answer Evaluator
                          </div>
                          <div style="font-size: 11px; color: #64748b; margin-top: 5px; line-height: 1.5;">
                            Rigorous UPSC Mains scoring against official rubrics with model answers and 24/7 conceptual mentoring.
                          </div>
                        </td>
                      </tr>
                    </table>
                  </td>

                </tr>
              </table>

              <!-- Row 2: Current Affairs & PYQ Vault -->
              <table width="100%" border="0" cellspacing="0" cellpadding="0">
                <tr>
                  
                  <!-- Feature 3: Current Affairs Analytics -->
                  <td width="48%" valign="top" class="grid-stack" style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 18px 16px;">
                    <table width="100%" border="0" cellspacing="0" cellpadding="0">
                      <tr>
                        <td valign="middle" width="36" style="padding-right: 10px;">
                          <div class="react-icon-box" style="width: 36px; height: 36px; background-color: #ecfdf5; border: 1px solid #d1fae5; border-radius: 8px; text-align: center;">
                            <img src="https://api.iconify.design/lucide:newspaper.svg?color=%23059669" alt="News Analytics" width="20" height="20" style="display: inline-block; margin-top: 8px;" />
                          </div>
                        </td>
                        <td valign="middle">
                          <span style="font-size: 11px; font-weight: 800; color: #059669; text-transform: uppercase; letter-spacing: 0.5px;">
                            Current Affairs
                          </span>
                        </td>
                      </tr>
                      <tr>
                        <td colspan="2" style="padding-top: 10px;">
                          <div style="font-size: 13px; font-weight: 800; color: #09090b; line-height: 1.3;">
                            Daily News & Editorials
                          </div>
                          <div style="font-size: 11px; color: #64748b; margin-top: 5px; line-height: 1.5;">
                            High-yield newspaper editorials automatically mapped directly to GS1, GS2, GS3, and GS4 syllabus nodes.
                          </div>
                        </td>
                      </tr>
                    </table>
                  </td>

                  <td width="4%" class="hide-mobile"></td>

                  <!-- Feature 4: PYQ Vault -->
                  <td width="48%" valign="top" class="grid-stack" style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 18px 16px;">
                    <table width="100%" border="0" cellspacing="0" cellpadding="0">
                      <tr>
                        <td valign="middle" width="36" style="padding-right: 10px;">
                          <div class="react-icon-box" style="width: 36px; height: 36px; background-color: #fffbeb; border: 1px solid #fef3c7; border-radius: 8px; text-align: center;">
                            <img src="https://api.iconify.design/lucide:book-open.svg?color=%23d97706" alt="Library" width="20" height="20" style="display: inline-block; margin-top: 8px;" />
                          </div>
                        </td>
                        <td valign="middle">
                          <span style="font-size: 11px; font-weight: 800; color: #d97706; text-transform: uppercase; letter-spacing: 0.5px;">
                            PYQ Question Bank
                          </span>
                        </td>
                      </tr>
                      <tr>
                        <td colspan="2" style="padding-top: 10px;">
                          <div style="font-size: 13px; font-weight: 800; color: #09090b; line-height: 1.3;">
                            Semantic PYQ Library
                          </div>
                          <div style="font-size: 11px; color: #64748b; margin-top: 5px; line-height: 1.5;">
                            Practice across thousands of verified Prelims and Mains PYQs categorized by syllabus topic and difficulty.
                          </div>
                        </td>
                      </tr>
                    </table>
                  </td>

                </tr>
              </table>

            </td>
          </tr>

          <!-- 3-Step Quick Start Guide with React Vector Icons -->
          <tr>
            <td style="padding-bottom: 28px;">
              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 18px 20px;">
                <tr>
                  <td style="padding-bottom: 12px;">
                    <div style="font-size: 12px; font-weight: 800; color: #09090b; text-transform: uppercase; letter-spacing: 0.5px;">
                      Quick 3-Step Onboarding:
                    </div>
                  </td>
                </tr>
                <tr>
                  <td>
                    <table width="100%" border="0" cellspacing="0" cellpadding="0">
                      
                      <!-- Step 1 -->
                      <tr>
                        <td width="28" valign="middle" style="padding-bottom: 10px;">
                          <img src="https://api.iconify.design/lucide:file-text.svg?color=%236366f1" alt="Document" width="16" height="16" style="display: block;" />
                        </td>
                        <td valign="middle" style="font-size: 12px; color: #334155; padding-bottom: 10px;">
                          <strong>Step 1:</strong> Open <strong>X-Ray Reader</strong> and upload a book chapter or coaching module.
                        </td>
                      </tr>

                      <!-- Step 2 -->
                      <tr>
                        <td width="28" valign="middle" style="padding-bottom: 10px;">
                          <img src="https://api.iconify.design/lucide:lightbulb.svg?color=%230284c7" alt="Bulb" width="16" height="16" style="display: block;" />
                        </td>
                        <td valign="middle" style="font-size: 12px; color: #334155; padding-bottom: 10px;">
                          <strong>Step 2:</strong> Query the <strong>AI Mentor</strong> with any UPSC concept or policy question.
                        </td>
                      </tr>

                      <!-- Step 3 -->
                      <tr>
                        <td width="28" valign="middle">
                          <img src="https://api.iconify.design/lucide:flame.svg?color=%23e11d48" alt="Streak" width="16" height="16" style="display: block;" />
                        </td>
                        <td valign="middle" style="font-size: 12px; color: #334155;">
                          <strong>Step 3:</strong> Solve daily editorial MCQs and build your daily UPSC preparation streak.
                        </td>
                      </tr>

                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Primary CTA Button -->
          <tr>
            <td align="center" style="padding-bottom: 24px;">
              <table border="0" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="center" style="background-color: #09090b; border-radius: 10px; box-shadow: 0 4px 16px rgba(9, 9, 11, 0.2);">
                    <a href="https://prepassist.in/dashboard" target="_blank" style="display: inline-block; background-color: #09090b; color: #ffffff; text-decoration: none; font-size: 14px; font-weight: 700; padding: 14px 38px; border-radius: 10px; letter-spacing: -0.2px;">
                      Launch PrepAssist Dashboard &rarr;
                    </a>
                  </td>
                </tr>
              </table>
              <div style="font-size: 11px; color: #94a3b8; margin-top: 10px; font-weight: 500;">
                No installation needed &bull; Seamless sync across Web & Mobile
              </div>
            </td>
          </tr>

          <!-- Account Details Card -->
          <tr>
            <td style="padding-bottom: 24px;">
              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #ffffff; border: 1px dashed #cbd5e1; border-radius: 10px; padding: 14px 18px;">
                <tr>
                  <td width="55%" valign="top">
                    <div style="font-size: 10px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px;">Registered Account</div>
                    <div style="font-size: 12px; font-weight: 700; color: #09090b; margin-top: 2px;">${to}</div>
                  </td>
                  <td width="45%" valign="top" align="right">
                    <div style="font-size: 10px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px;">Starting Balance</div>
                    <div style="font-size: 12px; font-weight: 800; color: #15803d; margin-top: 2px;">
                      <img src="https://api.iconify.design/lucide:coins.svg?color=%2315803d" alt="Credits" width="13" height="13" style="display: inline-block; vertical-align: middle; margin-right: 3px;" />10 Free Credits
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="border-top: 1px solid #e2e8f0; padding-top: 20px; text-align: center;">
              <div style="font-size: 11px; color: #94a3b8; line-height: 1.6;">
                PrepAssist Technologies &bull; Hyderabad, India<br />
                Have questions or need assistance? Reply directly to this email or write to <a href="mailto:support@prepassist.in" style="color: #09090b; text-decoration: none; font-weight: 700;">support@prepassist.in</a>.
              </div>
            </td>
          </tr>

        </table>

      </td>
    </tr>
  </table>

</body>
</html>
  `;
}

/**
 * Sends a welcome onboarding email to newly registered/verified users via Hostinger SMTP.
 */
export async function sendWelcomeEmail(payload: WelcomePayload): Promise<{ success: boolean; messageId?: string; error?: string }> {
  try {
    const { to, userName } = payload;
    
    if (!to) {
      console.warn("[SMTP] Recipient email is missing. Skipping welcome email.");
      return { success: false, error: "Missing recipient email" };
    }

    const transporter = getTransporter();
    const fromAddress = process.env.SMTP_FROM || `"PrepAssist AI" <${process.env.SMTP_USER || "support@prepassist.in"}>`;
    const html = generateWelcomeHtml(payload);
    const rawName = userName && userName.trim() ? userName.trim() : "Scholar";
    const safeSubjectName = rawName.replace(/[\r\n]/g, " ");

    const info = await transporter.sendMail({
      from: fromAddress,
      to: to.trim().toLowerCase(),
      subject: `Welcome to PrepAssist AI, ${safeSubjectName}! 🎉`,
      html,
    });

    console.log(`[SMTP SUCCESS] Welcome email sent to ${to}, Message ID: ${info.messageId}`);
    return { success: true, messageId: info.messageId };
  } catch (error: any) {
    console.error("[SMTP ERROR] Failed to send welcome email:", error);
    return { success: false, error: error?.message || "Unknown SMTP error" };
  }
}

export interface ExpiryReminderPayload {
  to: string;
  userName?: string;
  planName?: string;
  daysRemaining?: number;
  expiryDate?: string;
  tier?: string;
}

/**
 * Generates an executive, high-converting Subscription Expiry Reminder Email HTML
 */
export function generateExpiryReminderHtml(payload: ExpiryReminderPayload): string {
  const { to, userName, planName = "UPSC Pro Plan", daysRemaining = 3, expiryDate } = payload;
  const displayName = userName && userName.trim() ? userName.trim() : "Scholar";
  
  const displayExpiryDate = expiryDate || new Date(Date.now() + daysRemaining * 24 * 60 * 60 * 1000).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <title>Subscription Expiry Notice - PrepAssist AI</title>
  <style type="text/css">
    body, table, td, p, a {
      -webkit-text-size-adjust: 100%;
      -ms-text-size-adjust: 100%;
    }
    @keyframes pulseAlert {
      0%, 100% { transform: scale(1); }
      50% { transform: scale(1.05); }
    }
    .alert-pulse {
      animation: pulseAlert 2s ease-in-out infinite;
    }
    @media screen and (max-width: 600px) {
      .email-wrapper { padding: 12px 6px !important; }
      .sheet-container { padding: 24px 18px !important; }
      .grid-stack { display: block !important; width: 100% !important; margin-bottom: 12px !important; }
      .col-stack { display: block !important; width: 100% !important; }
      .hide-mobile { display: none !important; }
    }
  </style>
</head>
<body style="margin: 0; padding: 0; background-color: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased; color: #09090b;">
  
  <table width="100%" border="0" cellspacing="0" cellpadding="0" class="email-wrapper" style="background-color: #f8fafc; padding: 36px 12px;">
    <tr>
      <td align="center">
        
        <!-- Main Document Container -->
        <table width="100%" border="0" cellspacing="0" cellpadding="0" class="sheet-container" style="max-width: 600px; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; box-shadow: 0 4px 24px rgba(0, 0, 0, 0.04); padding: 40px 44px; text-align: left;">
          
          <!-- Header Section -->
          <tr>
            <td style="padding-bottom: 24px; border-bottom: 1px solid #f1f5f9;">
              <table width="100%" border="0" cellspacing="0" cellpadding="0">
                <tr>
                  <td valign="middle">
                    <table border="0" cellspacing="0" cellpadding="0">
                      <tr>
                        <td valign="middle" style="padding-right: 14px;">
                          <img src="https://prepassist.in/1024x1024.png" alt="PrepAssist Logo" width="46" height="46" style="display: block; border-radius: 12px; border: 1px solid #f1f5f9; box-shadow: 0 2px 8px rgba(0,0,0,0.06);" />
                        </td>
                        <td valign="middle">
                          <div style="font-size: 22px; font-weight: 800; color: #09090b; letter-spacing: -0.5px; line-height: 1.1;">
                            PrepAssist <span style="background-color: #09090b; color: #ffffff; font-size: 10px; padding: 2px 7px; border-radius: 5px; font-weight: 700; margin-left: 2px; vertical-align: middle; letter-spacing: 0.5px;">AI</span>
                          </div>
                          <div style="font-size: 12px; color: #64748b; margin-top: 3px; font-weight: 500;">
                            The Intelligent UPSC Learning Ecosystem
                          </div>
                        </td>
                      </tr>
                    </table>
                  </td>
                  <td valign="middle" align="right">
                    <span style="color: #b45309; font-size: 11px; font-weight: 800; letter-spacing: 0.5px; text-transform: uppercase;">
                      ${daysRemaining} DAYS REMAINING
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Hero Warning Section -->
          <tr>
            <td style="padding-top: 32px; padding-bottom: 24px;">
              <div style="font-size: 11px; font-weight: 800; color: #d97706; text-transform: uppercase; letter-spacing: 0.8px; margin-bottom: 8px;">
                Subscription Renewal Notice
              </div>

              <div style="font-size: 24px; font-weight: 900; color: #09090b; letter-spacing: -0.6px; line-height: 1.25;">
                Your ${planName} Ends in ${daysRemaining} Days
              </div>
              <div style="font-size: 14px; color: #475569; margin-top: 10px; line-height: 1.6;">
                Dear ${displayName}, your active <strong>${planName}</strong> compute access is scheduled to expire on <strong>${displayExpiryDate}</strong>. Renew your plan today to ensure continuous, uninterrupted preparation without losing access to your prioritized AI compute engines.
              </div>
            </td>
          </tr>

          <!-- Status Card -->
          <tr>
            <td style="padding-bottom: 24px;">
              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #fffbeb; border: 1px solid #fde68a; border-radius: 12px; padding: 18px 20px;">
                <tr>
                  <td width="55%" valign="top" class="col-stack">
                    <div style="font-size: 11px; font-weight: 700; color: #92400e; text-transform: uppercase;">Current Subscription</div>
                    <div style="font-size: 15px; font-weight: 800; color: #09090b; margin-top: 3px;">${planName}</div>
                  </td>
                  <td width="45%" valign="top" align="right" class="col-stack" style="text-align: right;">
                    <div style="font-size: 11px; font-weight: 700; color: #92400e; text-transform: uppercase;">Expiration Date</div>
                    <div style="font-size: 15px; font-weight: 800; color: #b45309; margin-top: 3px;">${displayExpiryDate}</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- What Will Expire Section -->
          <tr>
            <td style="padding-bottom: 28px;">
              <div style="font-size: 12px; font-weight: 800; color: #09090b; text-transform: uppercase; letter-spacing: 0.6px; margin-bottom: 12px;">
                What happens if your subscription lapses:
              </div>

              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="border: 1px solid #e2e8f0; border-radius: 12px; background-color: #f8fafc; padding: 16px 18px;">
                
                <tr>
                  <td style="padding-bottom: 12px;">
                    <table border="0" cellspacing="0" cellpadding="0">
                      <tr>
                        <td width="24" valign="top">
                          <img src="https://api.iconify.design/lucide:zap.svg?color=%2364748b" alt="Compute" width="16" height="16" style="display: block; margin-top: 2px;" />
                        </td>
                        <td valign="top" style="font-size: 12px; color: #475569; line-height: 1.5;">
                          <strong>AI Engine Downgrade:</strong> High-speed compute prioritization on Sentence X-Ray & Mains Evaluation reverts to free trial queue.
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>

                <tr>
                  <td style="padding-bottom: 12px; border-top: 1px solid #e2e8f0; padding-top: 12px;">
                    <table border="0" cellspacing="0" cellpadding="0">
                      <tr>
                        <td width="24" valign="top">
                          <img src="https://api.iconify.design/lucide:database.svg?color=%2364748b" alt="Vault" width="16" height="16" style="display: block; margin-top: 2px;" />
                        </td>
                        <td valign="top" style="font-size: 12px; color: #475569; line-height: 1.5;">
                          <strong>Cloud Vault Storage:</strong> Expanded vector storage access will be restricted until the subscription is renewed.
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>

                <tr>
                  <td style="border-top: 1px solid #e2e8f0; padding-top: 12px;">
                    <table border="0" cellspacing="0" cellpadding="0">
                      <tr>
                        <td width="24" valign="top">
                          <img src="https://api.iconify.design/lucide:coins.svg?color=%2364748b" alt="Credits" width="16" height="16" style="display: block; margin-top: 2px;" />
                        </td>
                        <td valign="top" style="font-size: 12px; color: #475569; line-height: 1.5;">
                          <strong>Monthly Credits Influx:</strong> Monthly AI credit replenishments are paused while your plan is inactive.
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>

              </table>
            </td>
          </tr>

          <!-- Primary Renewal CTA Button -->
          <tr>
            <td align="center" style="padding-bottom: 24px;">
              <table border="0" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="center" style="background-color: #09090b; border-radius: 10px; box-shadow: 0 4px 16px rgba(9, 9, 11, 0.2);">
                    <a href="https://prepassist.in/pricing" target="_blank" style="display: inline-block; background-color: #09090b; color: #ffffff; text-decoration: none; font-size: 14px; font-weight: 700; padding: 14px 38px; border-radius: 10px; letter-spacing: -0.2px;">
                      Renew ${planName} Now &rarr;
                    </a>
                  </td>
                </tr>
              </table>
              <div style="font-size: 11px; color: #94a3b8; margin-top: 10px; font-weight: 500;">
                Instant Renewal &bull; Zero disruption to your study workflow
              </div>
            </td>
          </tr>

          <!-- Account Details Card -->
          <tr>
            <td style="padding-bottom: 24px;">
              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #ffffff; border: 1px dashed #cbd5e1; border-radius: 10px; padding: 14px 18px;">
                <tr>
                  <td width="55%" valign="top">
                    <div style="font-size: 10px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px;">Account Email</div>
                    <div style="font-size: 12px; font-weight: 700; color: #09090b; margin-top: 2px;">${to}</div>
                  </td>
                  <td width="45%" valign="top" align="right">
                    <div style="font-size: 10px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px;">Renewal Option</div>
                    <div style="font-size: 12px; font-weight: 800; color: #15803d; margin-top: 2px;">
                      Direct Web & UPI
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="border-top: 1px solid #e2e8f0; padding-top: 20px; text-align: center;">
              <div style="font-size: 11px; color: #94a3b8; line-height: 1.6;">
                PrepAssist Technologies &bull; Hyderabad, India<br />
                Have questions or need billing help? Reply directly to this email or write to <a href="mailto:support@prepassist.in" style="color: #09090b; text-decoration: none; font-weight: 700;">support@prepassist.in</a>.
              </div>
            </td>
          </tr>

        </table>

      </td>
    </tr>
  </table>

</body>
</html>
  `;
}

/**
 * Sends a 3-day subscription expiry reminder email via Hostinger SMTP.
 */
export async function sendSubscriptionExpiryEmail(payload: ExpiryReminderPayload): Promise<{ success: boolean; messageId?: string; error?: string }> {
  try {
    const { to, planName = "UPSC Pro Plan", daysRemaining = 3 } = payload;
    
    if (!to) {
      console.warn("[SMTP] Recipient email is missing. Skipping expiry reminder email.");
      return { success: false, error: "Missing recipient email" };
    }

    const transporter = getTransporter();
    const fromAddress = process.env.SMTP_FROM || `"PrepAssist AI" <${process.env.SMTP_USER || "support@prepassist.in"}>`;
    const html = generateExpiryReminderHtml(payload);

    const info = await transporter.sendMail({
      from: fromAddress,
      to,
      subject: `Reminder: Your ${planName} ends in ${daysRemaining} days - PrepAssist`,
      html,
    });

    console.log(`[SMTP SUCCESS] Subscription expiry reminder sent to ${to}, Message ID: ${info.messageId}`);
    return { success: true, messageId: info.messageId };
  } catch (error: any) {
    console.error("[SMTP ERROR] Failed to send subscription expiry email:", error);
    return { success: false, error: error?.message || "Unknown SMTP error" };
  }
}

export interface CreditsDepletedPayload {
  to: string;
  userName?: string;
  lastFeatureUsed?: string;
}

/**
 * Generates an executive Zero-Credits Depleted Alert Email HTML with instant top-up package cards
 */
export function generateCreditsDepletedHtml(payload: CreditsDepletedPayload): string {
  const { to, userName } = payload;
  const displayName = userName && userName.trim() ? userName.trim() : "Scholar";

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <title>Credits Depleted - PrepAssist AI</title>
  <style type="text/css">
    body, table, td, p, a {
      -webkit-text-size-adjust: 100%;
      -ms-text-size-adjust: 100%;
    }
    @media screen and (max-width: 600px) {
      .email-wrapper { padding: 12px 6px !important; }
      .sheet-container { padding: 24px 18px !important; }
      .pack-col { display: block !important; width: 100% !important; margin-bottom: 8px !important; }
      .hide-mobile { display: none !important; }
    }
  </style>
</head>
<body style="margin: 0; padding: 0; background-color: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased; color: #09090b;">
  
  <table width="100%" border="0" cellspacing="0" cellpadding="0" class="email-wrapper" style="background-color: #f8fafc; padding: 36px 12px;">
    <tr>
      <td align="center">
        
        <!-- Main Document Container -->
        <table width="100%" border="0" cellspacing="0" cellpadding="0" class="sheet-container" style="max-width: 600px; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; box-shadow: 0 4px 24px rgba(0, 0, 0, 0.04); padding: 40px 44px; text-align: left;">
          
          <!-- Header Section -->
          <tr>
            <td style="padding-bottom: 24px; border-bottom: 1px solid #f1f5f9;">
              <table width="100%" border="0" cellspacing="0" cellpadding="0">
                <tr>
                  <td valign="middle">
                    <table border="0" cellspacing="0" cellpadding="0">
                      <tr>
                        <td valign="middle" style="padding-right: 14px;">
                          <img src="https://prepassist.in/1024x1024.png" alt="PrepAssist Logo" width="46" height="46" style="display: block; border-radius: 12px; border: 1px solid #f1f5f9; box-shadow: 0 2px 8px rgba(0,0,0,0.06);" />
                        </td>
                        <td valign="middle">
                          <div style="font-size: 22px; font-weight: 800; color: #09090b; letter-spacing: -0.5px; line-height: 1.1;">
                            PrepAssist <span style="background-color: #09090b; color: #ffffff; font-size: 10px; padding: 2px 7px; border-radius: 5px; font-weight: 700; margin-left: 2px; vertical-align: middle; letter-spacing: 0.5px;">AI</span>
                          </div>
                          <div style="font-size: 12px; color: #64748b; margin-top: 3px; font-weight: 500;">
                            The Intelligent UPSC Learning Ecosystem
                          </div>
                        </td>
                      </tr>
                    </table>
                  </td>
                  <td valign="middle" align="right">
                    <span style="color: #e11d48; font-size: 11px; font-weight: 800; letter-spacing: 0.5px; text-transform: uppercase;">
                      0 CREDITS LEFT
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Hero Section -->
          <tr>
            <td style="padding-top: 32px; padding-bottom: 24px;">
              <div style="font-size: 11px; font-weight: 800; color: #e11d48; text-transform: uppercase; letter-spacing: 0.8px; margin-bottom: 8px;">
                Wallet Balance Alert
              </div>

              <div style="font-size: 24px; font-weight: 900; color: #09090b; letter-spacing: -0.6px; line-height: 1.25;">
                Your AI Credits Have Been Depleted
              </div>
              <div style="font-size: 14px; color: #475569; margin-top: 10px; line-height: 1.6;">
                Hi ${displayName}, your wallet balance is currently at <strong>0 Credits</strong>. To continue utilizing Sentence X-Ray deep extractions, receiving automated Mains answer evaluations, and consulting the AI Mentor, top up your balance now.
              </div>
            </td>
          </tr>

          <!-- 0 Credits Banner -->
          <tr>
            <td style="padding-bottom: 28px;">
              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #fff1f2; border: 1px solid #fecdd3; border-radius: 12px; padding: 16px 20px;">
                <tr>
                  <td width="55%" valign="middle">
                    <div style="font-size: 11px; font-weight: 700; color: #9f1239; text-transform: uppercase;">Available Balance</div>
                    <div style="font-size: 18px; font-weight: 900; color: #e11d48; margin-top: 2px;">0 AI Credits</div>
                  </td>
                  <td width="45%" valign="middle" align="right">
                    <span style="display: inline-block; background-color: #e11d48; color: #ffffff; font-size: 10px; font-weight: 800; padding: 4px 10px; border-radius: 6px; letter-spacing: 0.5px; text-transform: uppercase;">
                      RECHARGE REQUIRED
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Available Top-Up Packs Grid -->
          <tr>
            <td style="padding-bottom: 28px;">
              <div style="font-size: 12px; font-weight: 800; color: #09090b; text-transform: uppercase; letter-spacing: 0.6px; margin-bottom: 12px;">
                Instant Non-Expiring Top-Up Packs:
              </div>

              <!-- Row 1: Single & Micro -->
              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="margin-bottom: 10px;">
                <tr>
                  
                  <td width="48%" valign="top" class="pack-col" style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px 16px;">
                    <table width="100%" border="0" cellspacing="0" cellpadding="0">
                      <tr>
                        <td>
                          <div style="font-size: 13px; font-weight: 800; color: #09090b;">Single Pack</div>
                          <div style="font-size: 11px; color: #64748b; margin-top: 2px;">1 AI Generation Credit</div>
                        </td>
                        <td align="right" valign="top">
                          <div style="font-size: 14px; font-weight: 900; color: #09090b;">₹10</div>
                        </td>
                      </tr>
                    </table>
                  </td>

                  <td width="4%" class="hide-mobile"></td>

                  <td width="48%" valign="top" class="pack-col" style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px 16px;">
                    <table width="100%" border="0" cellspacing="0" cellpadding="0">
                      <tr>
                        <td>
                          <div style="font-size: 13px; font-weight: 800; color: #09090b;">Micro Pack</div>
                          <div style="font-size: 11px; color: #64748b; margin-top: 2px;">80 AI Generation Credits</div>
                        </td>
                        <td align="right" valign="top">
                          <div style="font-size: 14px; font-weight: 900; color: #09090b;">₹99</div>
                        </td>
                      </tr>
                    </table>
                  </td>

                </tr>
              </table>

              <!-- Row 2: Standard & Ultra -->
              <table width="100%" border="0" cellspacing="0" cellpadding="0">
                <tr>
                  
                  <td width="48%" valign="top" class="pack-col" style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px 16px;">
                    <table width="100%" border="0" cellspacing="0" cellpadding="0">
                      <tr>
                        <td>
                          <div style="font-size: 13px; font-weight: 800; color: #09090b;">Standard Pack</div>
                          <div style="font-size: 11px; color: #64748b; margin-top: 2px;">170 AI Generation Credits</div>
                        </td>
                        <td align="right" valign="top">
                          <div style="font-size: 14px; font-weight: 900; color: #09090b;">₹199</div>
                        </td>
                      </tr>
                    </table>
                  </td>

                  <td width="4%" class="hide-mobile"></td>

                  <td width="48%" valign="top" class="pack-col" style="background-color: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 10px; padding: 14px 16px;">
                    <table width="100%" border="0" cellspacing="0" cellpadding="0">
                      <tr>
                        <td>
                          <div style="font-size: 13px; font-weight: 800; color: #15803d;">Ultra Pack (Best Value)</div>
                          <div style="font-size: 11px; color: #4b5563; margin-top: 2px;">399 AI Generation Credits</div>
                        </td>
                        <td align="right" valign="top">
                          <div style="font-size: 14px; font-weight: 900; color: #15803d;">₹399</div>
                        </td>
                      </tr>
                    </table>
                  </td>

                </tr>
              </table>

            </td>
          </tr>

          <!-- Primary Top-Up CTA Button -->
          <tr>
            <td align="center" style="padding-bottom: 24px;">
              <table border="0" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="center" style="background-color: #09090b; border-radius: 10px; box-shadow: 0 4px 16px rgba(9, 9, 11, 0.2);">
                    <a href="https://prepassist.in/pricing" target="_blank" style="display: inline-block; background-color: #09090b; color: #ffffff; text-decoration: none; font-size: 14px; font-weight: 700; padding: 14px 38px; border-radius: 10px; letter-spacing: -0.2px;">
                      Top Up AI Credits Now &rarr;
                    </a>
                  </td>
                </tr>
              </table>
              <div style="font-size: 11px; color: #94a3b8; margin-top: 10px; font-weight: 500;">
                Credits never expire &bull; Instant wallet activation via UPI & Cards
              </div>
            </td>
          </tr>

          <!-- Account Details Card -->
          <tr>
            <td style="padding-bottom: 24px;">
              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #ffffff; border: 1px dashed #cbd5e1; border-radius: 10px; padding: 14px 18px;">
                <tr>
                  <td width="55%" valign="top">
                    <div style="font-size: 10px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px;">Account Email</div>
                    <div style="font-size: 12px; font-weight: 700; color: #09090b; margin-top: 2px;">${to}</div>
                  </td>
                  <td width="45%" valign="top" align="right">
                    <div style="font-size: 10px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px;">Wallet Status</div>
                    <div style="font-size: 12px; font-weight: 800; color: #e11d48; margin-top: 2px;">
                      0 Credits Available
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="border-top: 1px solid #e2e8f0; padding-top: 20px; text-align: center;">
              <div style="font-size: 11px; color: #94a3b8; line-height: 1.6;">
                PrepAssist Technologies &bull; Hyderabad, India<br />
                Have questions or need assistance? Reply directly to this email or write to <a href="mailto:support@prepassist.in" style="color: #09090b; text-decoration: none; font-weight: 700;">support@prepassist.in</a>.
              </div>
            </td>
          </tr>

        </table>

      </td>
    </tr>
  </table>

</body>
</html>
  `;
}

/**
 * Sends a zero-credits depleted alert email with top-up options via Hostinger SMTP.
 */
export async function sendCreditsDepletedEmail(payload: CreditsDepletedPayload): Promise<{ success: boolean; messageId?: string; error?: string }> {
  try {
    const { to } = payload;
    
    if (!to) {
      console.warn("[SMTP] Recipient email is missing. Skipping credits depleted email.");
      return { success: false, error: "Missing recipient email" };
    }

    const transporter = getTransporter();
    const fromAddress = process.env.SMTP_FROM || `"PrepAssist AI" <${process.env.SMTP_USER || "support@prepassist.in"}>`;
    const html = generateCreditsDepletedHtml(payload);

    const info = await transporter.sendMail({
      from: fromAddress,
      to,
      subject: "Your PrepAssist AI credits are depleted — Top up to continue",
      html,
    });

    console.log(`[SMTP SUCCESS] Credits depleted email sent to ${to}, Message ID: ${info.messageId}`);
    return { success: true, messageId: info.messageId };
  } catch (error: any) {
    console.error("[SMTP ERROR] Failed to send credits depleted email:", error);
    return { success: false, error: error?.message || "Unknown SMTP error" };
  }
}

export interface TierChangeInfo {
  oldTier: string;
  newTier: string;
  isPromotion: boolean;
  isDemotion: boolean;
}

export interface CreditsChangeInfo {
  oldCredits: number;
  newCredits: number;
  delta: number;
}

export interface CloudVaultChangeInfo {
  oldStatus: boolean;
  newStatus: boolean;
}

export interface RoleChangeInfo {
  oldRole: string;
  newRole: string;
}

export interface AccountUpdatePayload {
  to: string;
  userName?: string;
  tierChange?: TierChangeInfo;
  creditsChange?: CreditsChangeInfo;
  cloudVaultChange?: CloudVaultChangeInfo;
  roleChange?: RoleChangeInfo;
  adminNote?: string;
}

/**
 * Format plan name nicely for human display
 */
function formatPlanTitle(tier: string): string {
  const t = (tier || "free").toLowerCase();
  if (t === "ultimate") return "UPSC Ultimate Plan";
  if (t === "pro") return "UPSC Pro Plan";
  if (t === "starter") return "UPSC Starter Plan";
  return "Free Tier";
}

/**
 * Generates an executive, single unified Account Update / Promotion / Demotion HTML email.
 * Only displays sections for properties that were explicitly modified.
 */
export function generateAccountUpdateHtml(payload: AccountUpdatePayload): string {
  const { to, userName, tierChange, creditsChange, cloudVaultChange, roleChange, adminNote } = payload;
  const displayName = userName && userName.trim() ? userName.trim() : "Scholar";

  const isPromotion = tierChange?.isPromotion;
  const isDemotion = tierChange?.isDemotion;
  const isCreditsOnly = !tierChange && !cloudVaultChange && !!creditsChange;
  const isVaultOnly = !tierChange && !creditsChange && !!cloudVaultChange;

  // Header tag styling & text
  let headerTagText = "ACCOUNT UPDATED";
  let headerTagColor = "#4f46e5"; // indigo

  if (isPromotion) {
    headerTagText = "ACCOUNT UPGRADED";
    headerTagColor = "#4f46e5";
  } else if (isDemotion) {
    headerTagText = "SUBSCRIPTION ADJUSTED";
    headerTagColor = "#b45309";
  } else if (isCreditsOnly) {
    headerTagText = creditsChange && creditsChange.delta > 0 ? "CREDITS ADDED" : "CREDITS UPDATED";
    headerTagColor = "#15803d";
  } else if (isVaultOnly) {
    headerTagText = cloudVaultChange?.newStatus ? "CLOUD VAULT UNLOCKED" : "CLOUD VAULT UPDATED";
    headerTagColor = "#0284c7";
  }

  // Hero Title & Subtitle
  let heroTitle = "Your PrepAssist Account Has Been Updated";
  let heroSubtitle = "The PrepAssist administration team has updated your account privileges.";

  if (isPromotion) {
    const newTitle = formatPlanTitle(tierChange!.newTier);
    heroTitle = `You've Been Upgraded to ${newTitle}!`;
    heroSubtitle = `Congratulations ${displayName}! Your account has been upgraded with expanded AI capabilities and premium preparation tools.`;
  } else if (isDemotion) {
    const newTitle = formatPlanTitle(tierChange!.newTier);
    heroTitle = `Your Subscription Has Been Adjusted to ${newTitle}`;
    heroSubtitle = `Hi ${displayName}, your subscription plan has been adjusted by administration.`;
  } else if (isCreditsOnly) {
    if (creditsChange && creditsChange.delta > 0) {
      heroTitle = `${creditsChange.delta} AI Credits Added to Your Wallet`;
      heroSubtitle = `Hi ${displayName}, bonus AI Generation Credits have been directly credited to your account by PrepAssist.`;
    } else {
      heroTitle = "Your AI Credit Balance Has Been Updated";
      heroSubtitle = `Hi ${displayName}, your account credit ledger has been updated by administration.`;
    }
  } else if (isVaultOnly) {
    if (cloudVaultChange?.newStatus) {
      heroTitle = "PrepAssist Cloud Vault Has Been Unlocked";
      heroSubtitle = `Hi ${displayName}, high-speed Cloud Vault document storage has been activated for your account.`;
    } else {
      heroTitle = "Cloud Vault Status Has Been Updated";
      heroSubtitle = `Hi ${displayName}, your Cloud Vault storage allocation has been updated.`;
    }
  }

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <title>Account Update - PrepAssist AI</title>
  <style type="text/css">
    body, table, td, p, a {
      -webkit-text-size-adjust: 100%;
      -ms-text-size-adjust: 100%;
    }
    @media screen and (max-width: 600px) {
      .email-wrapper { padding: 12px 6px !important; }
      .sheet-container { padding: 24px 18px !important; }
      .stack-col { display: block !important; width: 100% !important; margin-bottom: 8px !important; }
    }
  </style>
</head>
<body style="margin: 0; padding: 0; background-color: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased; color: #09090b;">
  
  <table width="100%" border="0" cellspacing="0" cellpadding="0" class="email-wrapper" style="background-color: #f8fafc; padding: 36px 12px;">
    <tr>
      <td align="center">
        
        <!-- Main Document Container -->
        <table width="100%" border="0" cellspacing="0" cellpadding="0" class="sheet-container" style="max-width: 600px; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; box-shadow: 0 4px 24px rgba(0, 0, 0, 0.04); padding: 40px 44px; text-align: left;">
          
          <!-- Header Section -->
          <tr>
            <td style="padding-bottom: 24px; border-bottom: 1px solid #f1f5f9;">
              <table width="100%" border="0" cellspacing="0" cellpadding="0">
                <tr>
                  <td valign="middle">
                    <table border="0" cellspacing="0" cellpadding="0">
                      <tr>
                        <td valign="middle" style="padding-right: 14px;">
                          <img src="https://prepassist.in/1024x1024.png" alt="PrepAssist Logo" width="46" height="46" style="display: block; border-radius: 12px; border: 1px solid #f1f5f9; box-shadow: 0 2px 8px rgba(0,0,0,0.06);" />
                        </td>
                        <td valign="middle">
                          <div style="font-size: 22px; font-weight: 800; color: #09090b; letter-spacing: -0.5px; line-height: 1.1;">
                            PrepAssist <span style="background-color: #09090b; color: #ffffff; font-size: 10px; padding: 2px 7px; border-radius: 5px; font-weight: 700; margin-left: 2px; vertical-align: middle; letter-spacing: 0.5px;">AI</span>
                          </div>
                          <div style="font-size: 12px; color: #64748b; margin-top: 3px; font-weight: 500;">
                            The Intelligent UPSC Learning Ecosystem
                          </div>
                        </td>
                      </tr>
                    </table>
                  </td>
                  <td valign="middle" align="right">
                    <span style="color: ${headerTagColor}; font-size: 11px; font-weight: 800; letter-spacing: 0.5px; text-transform: uppercase;">
                      ${headerTagText}
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Hero Section -->
          <tr>
            <td style="padding-top: 32px; padding-bottom: 24px;">
              <div style="font-size: 11px; font-weight: 800; color: ${headerTagColor}; text-transform: uppercase; letter-spacing: 0.8px; margin-bottom: 8px;">
                Administrative Update
              </div>

              <div style="font-size: 24px; font-weight: 900; color: #09090b; letter-spacing: -0.6px; line-height: 1.25;">
                ${heroTitle}
              </div>
              <div style="font-size: 14px; color: #475569; margin-top: 10px; line-height: 1.6;">
                ${heroSubtitle}
              </div>
            </td>
          </tr>

          <!-- Modifications Details Section -->
          <tr>
            <td style="padding-bottom: 24px;">
              <div style="font-size: 12px; font-weight: 800; color: #09090b; text-transform: uppercase; letter-spacing: 0.6px; margin-bottom: 12px;">
                Summary of Modifications:
              </div>

              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 18px 20px;">
                
                ${tierChange ? `
                <!-- 1. Subscription Tier Change Row -->
                <tr>
                  <td style="padding-bottom: ${creditsChange || cloudVaultChange || roleChange ? '16px' : '0'}; border-bottom: ${creditsChange || cloudVaultChange || roleChange ? '1px solid #e2e8f0' : 'none'};">
                    <table width="100%" border="0" cellspacing="0" cellpadding="0">
                      <tr>
                        <td valign="top">
                          <div style="font-size: 10px; font-weight: 800; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px;">Subscription Plan</div>
                          <div style="font-size: 14px; font-weight: 800; color: #09090b; margin-top: 3px;">
                            ${formatPlanTitle(tierChange.oldTier)} &rarr; <span style="color: ${tierChange.isPromotion ? '#4f46e5' : '#b45309'};">${formatPlanTitle(tierChange.newTier)}</span>
                          </div>
                          <div style="font-size: 12px; color: #64748b; margin-top: 4px; line-height: 1.4;">
                            ${tierChange.isPromotion 
                              ? `Upgraded to <strong>${formatPlanTitle(tierChange.newTier)}</strong> with priority AI processing and evaluation access.` 
                              : `Subscription adjusted to <strong>${formatPlanTitle(tierChange.newTier)}</strong>.`}
                          </div>
                        </td>
                        <td valign="top" align="right">
                          <span style="display: inline-block; background-color: ${tierChange.isPromotion ? '#4f46e5' : '#b45309'}; color: #ffffff; font-size: 10px; font-weight: 800; padding: 4px 9px; border-radius: 6px; letter-spacing: 0.5px; text-transform: uppercase;">
                            ${tierChange.isPromotion ? 'PROMOTED' : 'ADJUSTED'}
                          </span>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
                ` : ''}

                ${creditsChange ? `
                <!-- 2. Credits Change Row -->
                <tr>
                  <td style="padding-top: ${tierChange ? '16px' : '0'}; padding-bottom: ${cloudVaultChange || roleChange ? '16px' : '0'}; border-bottom: ${cloudVaultChange || roleChange ? '1px solid #e2e8f0' : 'none'};">
                    <table width="100%" border="0" cellspacing="0" cellpadding="0">
                      <tr>
                        <td valign="top">
                          <div style="font-size: 10px; font-weight: 800; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px;">AI Generation Credits</div>
                          <div style="font-size: 14px; font-weight: 800; color: #09090b; margin-top: 3px;">
                            ${creditsChange.delta > 0 
                              ? `<span style="color: #15803d;">+${creditsChange.delta} Credits Granted</span>` 
                              : `<span style="color: #09090b;">Balance Adjusted</span>`}
                            <span style="font-size: 12px; font-weight: 600; color: #64748b; margin-left: 6px;">(New Balance: ${creditsChange.newCredits} Credits)</span>
                          </div>
                          <div style="font-size: 12px; color: #64748b; margin-top: 4px; line-height: 1.4;">
                            ${creditsChange.delta > 0 
                              ? `Bonus credits added directly by PrepAssist administration.` 
                              : `Wallet balance updated from ${creditsChange.oldCredits} to ${creditsChange.newCredits} credits.`}
                          </div>
                        </td>
                        <td valign="top" align="right">
                          <span style="display: inline-block; background-color: ${creditsChange.delta > 0 ? '#15803d' : '#475569'}; color: #ffffff; font-size: 10px; font-weight: 800; padding: 4px 9px; border-radius: 6px; letter-spacing: 0.5px; text-transform: uppercase;">
                            ${creditsChange.delta > 0 ? `+${creditsChange.delta} CREDITS` : 'UPDATED'}
                          </span>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
                ` : ''}

                ${cloudVaultChange ? `
                <!-- 3. Cloud Vault Change Row -->
                <tr>
                  <td style="padding-top: ${tierChange || creditsChange ? '16px' : '0'}; padding-bottom: ${roleChange ? '16px' : '0'}; border-bottom: ${roleChange ? '1px solid #e2e8f0' : 'none'};">
                    <table width="100%" border="0" cellspacing="0" cellpadding="0">
                      <tr>
                        <td valign="top">
                          <div style="font-size: 10px; font-weight: 800; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px;">Cloud Vault Storage</div>
                          <div style="font-size: 14px; font-weight: 800; color: #09090b; margin-top: 3px;">
                            ${cloudVaultChange.newStatus 
                              ? `<span style="color: #0284c7;">Unlocked & Active (+1 GB Vault)</span>` 
                              : `<span style="color: #64748b;">Deactivated</span>`}
                          </div>
                          <div style="font-size: 12px; color: #64748b; margin-top: 4px; line-height: 1.4;">
                            ${cloudVaultChange.newStatus 
                              ? `Dedicated high-speed encrypted Cloud Notes storage is active for your account.` 
                              : `Cloud Notes Vault access has been updated.`}
                          </div>
                        </td>
                        <td valign="top" align="right">
                          <span style="display: inline-block; background-color: ${cloudVaultChange.newStatus ? '#0284c7' : '#64748b'}; color: #ffffff; font-size: 10px; font-weight: 800; padding: 4px 9px; border-radius: 6px; letter-spacing: 0.5px; text-transform: uppercase;">
                            ${cloudVaultChange.newStatus ? 'ACTIVE' : 'INACTIVE'}
                          </span>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
                ` : ''}

                ${roleChange ? `
                <!-- 4. Role Change Row -->
                <tr>
                  <td style="padding-top: ${tierChange || creditsChange || cloudVaultChange ? '16px' : '0'};">
                    <table width="100%" border="0" cellspacing="0" cellpadding="0">
                      <tr>
                        <td valign="top">
                          <div style="font-size: 10px; font-weight: 800; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px;">Security Role</div>
                          <div style="font-size: 14px; font-weight: 800; color: #09090b; margin-top: 3px;">
                            ${roleChange.oldRole} &rarr; <span style="color: #4f46e5;">${roleChange.newRole}</span>
                          </div>
                        </td>
                        <td valign="top" align="right">
                          <span style="display: inline-block; background-color: #4f46e5; color: #ffffff; font-size: 10px; font-weight: 800; padding: 4px 9px; border-radius: 6px; letter-spacing: 0.5px; text-transform: uppercase;">
                            ROLE
                          </span>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
                ` : ''}

              </table>
            </td>
          </tr>

          ${adminNote ? `
          <!-- Optional Admin Note -->
          <tr>
            <td style="padding-bottom: 24px;">
              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #f1f5f9; border-radius: 10px; padding: 14px 18px;">
                <tr>
                  <td>
                    <div style="font-size: 11px; font-weight: 700; color: #475569; text-transform: uppercase; letter-spacing: 0.5px;">Note from PrepAssist:</div>
                    <div style="font-size: 13px; color: #09090b; margin-top: 4px; line-height: 1.5;">${adminNote}</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          ` : ''}

          <!-- Primary CTA Button -->
          <tr>
            <td align="center" style="padding-bottom: 24px;">
              <table border="0" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="center" style="background-color: #09090b; border-radius: 10px; box-shadow: 0 4px 16px rgba(9, 9, 11, 0.2);">
                    <a href="https://prepassist.in/dashboard" target="_blank" style="display: inline-block; background-color: #09090b; color: #ffffff; text-decoration: none; font-size: 14px; font-weight: 700; padding: 14px 38px; border-radius: 10px; letter-spacing: -0.2px;">
                      Open Student Dashboard &rarr;
                    </a>
                  </td>
                </tr>
              </table>
              <div style="font-size: 11px; color: #94a3b8; margin-top: 10px; font-weight: 500;">
                Log in to experience your updated tools, credits, and features
              </div>
            </td>
          </tr>

          <!-- Account Details Card -->
          <tr>
            <td style="padding-bottom: 24px;">
              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #ffffff; border: 1px dashed #cbd5e1; border-radius: 10px; padding: 14px 18px;">
                <tr>
                  <td width="55%" valign="top">
                    <div style="font-size: 10px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px;">Account Email</div>
                    <div style="font-size: 12px; font-weight: 700; color: #09090b; margin-top: 2px;">${to}</div>
                  </td>
                  <td width="45%" valign="top" align="right">
                    <div style="font-size: 10px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px;">Action Source</div>
                    <div style="font-size: 12px; font-weight: 800; color: #4f46e5; margin-top: 2px;">
                      PrepAssist Admin
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="border-top: 1px solid #e2e8f0; padding-top: 20px; text-align: center;">
              <div style="font-size: 11px; color: #94a3b8; line-height: 1.6;">
                PrepAssist Technologies &bull; Hyderabad, India<br />
                Have questions regarding your account updates? Reply directly to this email or write to <a href="mailto:support@prepassist.in" style="color: #09090b; text-decoration: none; font-weight: 700;">support@prepassist.in</a>.
              </div>
            </td>
          </tr>

        </table>

      </td>
    </tr>
  </table>

</body>
</html>
  `;
}

/**
 * Sends a single consolidated Account Update / Promotion / Demotion notification email via Hostinger SMTP.
 */
export async function sendAccountUpdateEmail(payload: AccountUpdatePayload): Promise<{ success: boolean; messageId?: string; error?: string }> {
  try {
    const { to, tierChange, creditsChange, cloudVaultChange } = payload;
    
    if (!to) {
      console.warn("[SMTP] Recipient email is missing. Skipping account update email.");
      return { success: false, error: "Missing recipient email" };
    }

    // Determine intuitive subject line
    let subject = "Account Notification: Updates made to your PrepAssist account";
    if (tierChange?.isPromotion) {
      subject = `Congratulations! Your PrepAssist account has been upgraded to ${formatPlanTitle(tierChange.newTier)}`;
    } else if (tierChange?.isDemotion) {
      subject = `Account Update: Your PrepAssist subscription has been adjusted`;
    } else if (creditsChange && !tierChange && !cloudVaultChange) {
      if (creditsChange.delta > 0) {
        subject = `+${creditsChange.delta} AI Credits added to your PrepAssist wallet`;
      } else {
        subject = `Account Update: Your AI Credit balance has been updated`;
      }
    } else if (cloudVaultChange && !tierChange && !creditsChange) {
      subject = cloudVaultChange.newStatus 
        ? "PrepAssist Cloud Vault has been unlocked for your account" 
        : "PrepAssist Cloud Vault access updated";
    }

    const transporter = getTransporter();
    const fromAddress = process.env.SMTP_FROM || `"PrepAssist AI" <${process.env.SMTP_USER || "support@prepassist.in"}>`;
    const html = generateAccountUpdateHtml(payload);

    const info = await transporter.sendMail({
      from: fromAddress,
      to,
      subject,
      html,
    });

    console.log(`[SMTP SUCCESS] Account update email sent to ${to}, Message ID: ${info.messageId}`);
    return { success: true, messageId: info.messageId };
  } catch (error: any) {
    console.error("[SMTP ERROR] Failed to send account update email:", error);
    return { success: false, error: error?.message || "Unknown SMTP error" };
  }
}

export interface SubscriptionExpiredPayload {
  to: string;
  userName?: string;
  planName?: string;
  expiredDate?: string;
  tier?: string;
}

/**
 * Generates an executive Subscription Expired Notice HTML email.
 */
export function generateSubscriptionExpiredHtml(payload: SubscriptionExpiredPayload): string {
  const { to, userName, planName = "UPSC Pro Plan", expiredDate, tier } = payload;
  const displayName = userName && userName.trim() ? userName.trim() : "Scholar";

  const formattedDate = expiredDate 
    ? new Date(expiredDate).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
    : "Today";

  const isUltimate = (planName || "").toLowerCase().includes("ultimate") || tier === "ultimate";

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <title>Subscription Expired - PrepAssist AI</title>
  <style type="text/css">
    body, table, td, p, a {
      -webkit-text-size-adjust: 100%;
      -ms-text-size-adjust: 100%;
    }
    @media screen and (max-width: 600px) {
      .email-wrapper { padding: 12px 6px !important; }
      .sheet-container { padding: 24px 18px !important; }
      .stack-col { display: block !important; width: 100% !important; margin-bottom: 8px !important; }
    }
  </style>
</head>
<body style="margin: 0; padding: 0; background-color: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased; color: #09090b;">
  
  <table width="100%" border="0" cellspacing="0" cellpadding="0" class="email-wrapper" style="background-color: #f8fafc; padding: 36px 12px;">
    <tr>
      <td align="center">
        
        <!-- Main Document Container -->
        <table width="100%" border="0" cellspacing="0" cellpadding="0" class="sheet-container" style="max-width: 600px; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; box-shadow: 0 4px 24px rgba(0, 0, 0, 0.04); padding: 40px 44px; text-align: left;">
          
          <!-- Header Section -->
          <tr>
            <td style="padding-bottom: 24px; border-bottom: 1px solid #f1f5f9;">
              <table width="100%" border="0" cellspacing="0" cellpadding="0">
                <tr>
                  <td valign="middle">
                    <table border="0" cellspacing="0" cellpadding="0">
                      <tr>
                        <td valign="middle" style="padding-right: 14px;">
                          <img src="https://prepassist.in/1024x1024.png" alt="PrepAssist Logo" width="46" height="46" style="display: block; border-radius: 12px; border: 1px solid #f1f5f9; box-shadow: 0 2px 8px rgba(0,0,0,0.06);" />
                        </td>
                        <td valign="middle">
                          <div style="font-size: 22px; font-weight: 800; color: #09090b; letter-spacing: -0.5px; line-height: 1.1;">
                            PrepAssist <span style="background-color: #09090b; color: #ffffff; font-size: 10px; padding: 2px 7px; border-radius: 5px; font-weight: 700; margin-left: 2px; vertical-align: middle; letter-spacing: 0.5px;">AI</span>
                          </div>
                          <div style="font-size: 12px; color: #64748b; margin-top: 3px; font-weight: 500;">
                            The Intelligent UPSC Learning Ecosystem
                          </div>
                        </td>
                      </tr>
                    </table>
                  </td>
                  <td valign="middle" align="right">
                    <span style="color: #e11d48; font-size: 11px; font-weight: 800; letter-spacing: 0.5px; text-transform: uppercase;">
                      SUBSCRIPTION EXPIRED
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Hero Section -->
          <tr>
            <td style="padding-top: 32px; padding-bottom: 24px;">
              <div style="font-size: 11px; font-weight: 800; color: #e11d48; text-transform: uppercase; letter-spacing: 0.8px; margin-bottom: 8px;">
                Plan Status Notice
              </div>

              <div style="font-size: 24px; font-weight: 900; color: #09090b; letter-spacing: -0.6px; line-height: 1.25;">
                Your ${planName} Has Expired
              </div>
              <div style="font-size: 14px; color: #475569; margin-top: 10px; line-height: 1.6;">
                Hi ${displayName}, your <strong>${planName}</strong> billing cycle concluded on <strong>${formattedDate}</strong>. Your account has transitioned to the Free Tier. Renew now to instantly re-activate your high-speed compute privileges, priority X-Ray reading engine, and AI Mentorship.
              </div>
            </td>
          </tr>

          <!-- Expiration Status Card -->
          <tr>
            <td style="padding-bottom: 24px;">
              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #fff1f2; border: 1px solid #fecdd3; border-radius: 12px; padding: 18px 20px;">
                <tr>
                  <td width="60%" valign="middle">
                    <div style="font-size: 10px; font-weight: 800; color: #9f1239; text-transform: uppercase; letter-spacing: 0.5px;">Previous Subscription</div>
                    <div style="font-size: 16px; font-weight: 900; color: #e11d48; margin-top: 2px;">${planName}</div>
                    <div style="font-size: 11px; color: #9f1239; margin-top: 3px;">Ended on ${formattedDate}</div>
                  </td>
                  <td width="40%" valign="middle" align="right">
                    <span style="display: inline-block; background-color: #e11d48; color: #ffffff; font-size: 10px; font-weight: 800; padding: 5px 10px; border-radius: 6px; letter-spacing: 0.5px; text-transform: uppercase;">
                      EXPIRED
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Data Safety & Preservation Box -->
          <tr>
            <td style="padding-bottom: 24px;">
              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 18px 20px;">
                <tr>
                  <td>
                    <div style="font-size: 11px; font-weight: 800; color: #09090b; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px;">
                      Your Study Data is Safe & Intact
                    </div>
                    <div style="font-size: 13px; color: #475569; line-height: 1.5;">
                      All your uploaded notes, highlight links, solved MCQs, and study statistics remain permanently preserved in your account. You can pick up right where you left off the moment you renew.
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Renewal Features Preview Grid -->
          <tr>
            <td style="padding-bottom: 28px;">
              <div style="font-size: 12px; font-weight: 800; color: #09090b; text-transform: uppercase; letter-spacing: 0.6px; margin-bottom: 12px;">
                Instant Benefits Restored Upon Renewal:
              </div>

              <table width="100%" border="0" cellspacing="0" cellpadding="0">
                <tr>
                  <td width="48%" valign="top" class="stack-col" style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px 16px;">
                    <div style="font-size: 12px; font-weight: 800; color: #09090b;">Priority X-Ray Engine</div>
                    <div style="font-size: 11px; color: #64748b; margin-top: 3px; line-height: 1.4;">Instant multi-layer sentence breakdowns and static linkages.</div>
                  </td>
                  <td width="4%" class="hide-mobile"></td>
                  <td width="48%" valign="top" class="stack-col" style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px 16px;">
                    <div style="font-size: 12px; font-weight: 800; color: #09090b;">${isUltimate ? '200 AI Credits + 2 GB Vault' : '100 AI Credits + 1 GB Vault'}</div>
                    <div style="font-size: 11px; color: #64748b; margin-top: 3px; line-height: 1.4;">Fresh monthly compute balance and high-speed cloud sync.</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Primary Renewal CTA Button -->
          <tr>
            <td align="center" style="padding-bottom: 24px;">
              <table border="0" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="center" style="background-color: #09090b; border-radius: 10px; box-shadow: 0 4px 16px rgba(9, 9, 11, 0.2);">
                    <a href="https://prepassist.in/pricing" target="_blank" style="display: inline-block; background-color: #09090b; color: #ffffff; text-decoration: none; font-size: 14px; font-weight: 700; padding: 14px 38px; border-radius: 10px; letter-spacing: -0.2px;">
                      Renew ${planName} Now &rarr;
                    </a>
                  </td>
                </tr>
              </table>
              <div style="font-size: 11px; color: #94a3b8; margin-top: 10px; font-weight: 500;">
                Instant reactivation via UPI & Credit/Debit Cards &bull; Cancel anytime
              </div>
            </td>
          </tr>

          <!-- Account Details Card -->
          <tr>
            <td style="padding-bottom: 24px;">
              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #ffffff; border: 1px dashed #cbd5e1; border-radius: 10px; padding: 14px 18px;">
                <tr>
                  <td width="55%" valign="top">
                    <div style="font-size: 10px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px;">Account Email</div>
                    <div style="font-size: 12px; font-weight: 700; color: #09090b; margin-top: 2px;">${to}</div>
                  </td>
                  <td width="45%" valign="top" align="right">
                    <div style="font-size: 10px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px;">Current Tier</div>
                    <div style="font-size: 12px; font-weight: 800; color: #64748b; margin-top: 2px;">
                      Free Tier
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="border-top: 1px solid #e2e8f0; padding-top: 20px; text-align: center;">
              <div style="font-size: 11px; color: #94a3b8; line-height: 1.6;">
                PrepAssist Technologies &bull; Hyderabad, India<br />
                Have questions or need billing assistance? Reply directly to this email or write to <a href="mailto:support@prepassist.in" style="color: #09090b; text-decoration: none; font-weight: 700;">support@prepassist.in</a>.
              </div>
            </td>
          </tr>

        </table>

      </td>
    </tr>
  </table>

</body>
</html>
  `;
}

/**
 * Sends a subscription expired notification email via Hostinger SMTP.
 */
export async function sendSubscriptionExpiredEmail(payload: SubscriptionExpiredPayload): Promise<{ success: boolean; messageId?: string; error?: string }> {
  try {
    const { to, planName = "UPSC Pro Plan" } = payload;
    
    if (!to) {
      console.warn("[SMTP] Recipient email is missing. Skipping subscription expired email.");
      return { success: false, error: "Missing recipient email" };
    }

    const transporter = getTransporter();
    const fromAddress = process.env.SMTP_FROM || `"PrepAssist AI" <${process.env.SMTP_USER || "support@prepassist.in"}>`;
    const html = generateSubscriptionExpiredHtml(payload);

    const info = await transporter.sendMail({
      from: fromAddress,
      to,
      subject: `Your ${planName} has expired — Renew to restore full access`,
      html,
    });

    console.log(`[SMTP SUCCESS] Subscription expired email sent to ${to}, Message ID: ${info.messageId}`);
    return { success: true, messageId: info.messageId };
  } catch (error: any) {
    console.error("[SMTP ERROR] Failed to send subscription expired email:", error);
    return { success: false, error: error?.message || "Unknown SMTP error" };
  }
}

export interface OtpEmailPayload {
  to: string;
  otp: string;
  userName?: string;
  expiryMinutes?: number;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/**
 * Generates an executive, branded OTP verification email HTML.
 */
function generateOtpHtml(payload: OtpEmailPayload): string {
  const { otp, userName, expiryMinutes = 10 } = payload;
  const rawName = userName && userName.trim() ? userName.trim() : "Aspirant";
  const name = escapeHtml(rawName);
  const cleanOtp = escapeHtml(String(otp).trim());

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>PrepAssist Verification Code</title>
</head>
<body style="margin: 0; padding: 0; background-color: #020617; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #ffffff;">

  <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #020617; padding: 40px 15px;">
    <tr>
      <td align="center">
        
        <table width="100%" border="0" cellspacing="0" cellpadding="0" style="max-width: 540px; background-color: #0a0f1c; border-radius: 24px; border: 1px solid rgba(255, 255, 255, 0.08); overflow: hidden; box-shadow: 0 20px 40px rgba(0,0,0,0.6);">
          
          <!-- Brand Header -->
          <tr>
            <td style="padding: 36px 36px 20px; text-align: center; border-bottom: 1px solid rgba(255, 255, 255, 0.05);">
              <div style="display: inline-block; padding: 10px 20px; border-radius: 100px; background: rgba(99, 102, 241, 0.1); border: 1px solid rgba(99, 102, 241, 0.25); color: #818cf8; font-size: 11px; font-weight: 800; letter-spacing: 2px; text-transform: uppercase;">
                PrepAssist Ecosystem Verification
              </div>
              <h1 style="margin: 20px 0 8px; font-size: 26px; font-weight: 900; letter-spacing: -0.5px; color: #ffffff;">
                Verify Your Email
              </h1>
              <p style="margin: 0; font-size: 14px; color: #94a3b8; line-height: 1.5;">
                Hello <strong style="color: #e2e8f0;">${name}</strong>, please use the secure code below to confirm your email address and activate your account.
              </p>
            </td>
          </tr>

          <!-- OTP Code Box -->
          <tr>
            <td style="padding: 32px 36px; text-align: center;">
              <div style="background: linear-gradient(135deg, rgba(99, 102, 241, 0.08) 0%, rgba(14, 165, 233, 0.08) 100%); border: 1.5px dashed rgba(99, 102, 241, 0.4); border-radius: 20px; padding: 28px 20px;">
                <div style="font-size: 11px; font-weight: 800; letter-spacing: 2.5px; text-transform: uppercase; color: #818cf8; margin-bottom: 12px;">
                  Your Single-Use Verification Code
                </div>
                <div style="font-family: 'Courier New', Courier, monospace; font-size: 42px; font-weight: 900; letter-spacing: 12px; color: #ffffff; text-shadow: 0 0 20px rgba(99, 102, 241, 0.5); padding-left: 12px;">
                  ${cleanOtp}
                </div>
                <div style="margin-top: 14px; font-size: 12px; color: #64748b; font-weight: 600;">
                  ⏱️ Valid for <span style="color: #cbd5e1; font-weight: 700;">${expiryMinutes} minutes</span> &bull; Do not share with anyone
                </div>
              </div>
            </td>
          </tr>

          <!-- Security Notice -->
          <tr>
            <td style="padding: 0 36px 32px;">
              <div style="background: rgba(255, 255, 255, 0.02); border-radius: 14px; padding: 16px 20px; border: 1px solid rgba(255, 255, 255, 0.04); font-size: 12px; color: #94a3b8; line-height: 1.6;">
                <strong style="color: #f1f5f9;">Security Note:</strong> PrepAssist will never call or message you asking for this code. If you did not request this verification, please disregard this email.
              </div>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding: 24px 36px; background: rgba(0, 0, 0, 0.3); border-top: 1px solid rgba(255, 255, 255, 0.04); text-align: center;">
              <p style="margin: 0; font-size: 11px; color: #64748b; font-weight: 500;">
                &copy; ${new Date().getFullYear()} PrepAssist AI &bull; Engineered for UPSC Civil Services Excellence
              </p>
              <p style="margin: 6px 0 0; font-size: 11px; color: #475569;">
                Need help? Contact <a href="mailto:support@prepassist.in" style="color: #818cf8; text-decoration: none;">support@prepassist.in</a>
              </p>
            </td>
          </tr>

        </table>

      </td>
    </tr>
  </table>

</body>
</html>
  `;
}

/**
 * Sends a 6-digit OTP verification email via Hostinger SMTP.
 */
export async function sendOtpEmail(payload: OtpEmailPayload): Promise<{ success: boolean; messageId?: string; error?: string }> {
  try {
    const { to, otp } = payload;
    if (!to || !otp) {
      return { success: false, error: "Missing recipient email or OTP code" };
    }

    const cleanOtp = String(otp).trim();
    if (!/^\d{6}$/.test(cleanOtp)) {
      return { success: false, error: "Invalid OTP format. Must be a 6-digit numeric code." };
    }

    const fromAddress = process.env.SMTP_FROM || `"PrepAssist AI" <${process.env.SMTP_USER || "support@prepassist.in"}>`;
    const html = generateOtpHtml({ ...payload, otp: cleanOtp });

    const result = await sendMailWithResilience({
      from: fromAddress,
      to: to.trim().toLowerCase(),
      subject: `Your PrepAssist Verification Code is ${cleanOtp}`,
      html,
    });

    if (result.success) {
      console.log(`[SMTP SUCCESS] Verification code email sent to ${to}, Message ID: ${result.messageId}`);
    } else {
      console.error(`[SMTP ERROR] Failed to send OTP email: ${result.error}`);
    }
    return result;
  } catch (error: any) {
    console.error("[SMTP ERROR] Failed to send OTP email:", error);
    return { success: false, error: error?.message || "Unknown SMTP error" };
  }
}




