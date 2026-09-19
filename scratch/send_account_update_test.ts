import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
dotenv.config({ path: ".env" });

import { generateAccountUpdateHtml, sendAccountUpdateEmail } from "../src/lib/email";

async function main() {
  console.log("=== Testing 1: Multi-Diff Promotion (Free -> Pro, Cloud Vault True, +100 Credits) ===");
  const html1 = generateAccountUpdateHtml({
    to: "rayulumukku@gmail.com",
    userName: "Rayulu Mukku",
    tierChange: { oldTier: "free", newTier: "pro", isPromotion: true, isDemotion: false },
    creditsChange: { oldCredits: 0, newCredits: 100, delta: 100 },
    cloudVaultChange: { oldStatus: false, newStatus: true },
    adminNote: "Welcome to PrepAssist Pro! Your complimentary access has been activated.",
  });
  console.log("Generated HTML 1 length:", html1.length);

  console.log("\n=== Testing 2: Single-Diff Demotion (Ultimate -> Pro Plan Only) ===");
  const html2 = generateAccountUpdateHtml({
    to: "rayulumukku@gmail.com",
    userName: "Rayulu Mukku",
    tierChange: { oldTier: "ultimate", newTier: "pro", isPromotion: false, isDemotion: true },
  });
  console.log("Generated HTML 2 length:", html2.length);

  // Verify that HTML 2 does NOT contain mentions of credits or cloud vault
  const mentionsCreditsIn2 = html2.includes("AI Generation Credits");
  const mentionsVaultIn2 = html2.includes("Cloud Vault Storage");
  console.log("HTML 2 contains credits section:", mentionsCreditsIn2, "(expected: false)");
  console.log("HTML 2 contains cloud vault section:", mentionsVaultIn2, "(expected: false)");

  if (mentionsCreditsIn2 || mentionsVaultIn2) {
    throw new Error("HTML 2 should NOT contain credits or cloud vault sections!");
  }

  console.log("\n=== Sending Live SMTP Dispatch Test for Account Update ===");
  const res = await sendAccountUpdateEmail({
    to: "support@prepassist.in",
    userName: "Rayulu Mukku",
    tierChange: { oldTier: "free", newTier: "pro", isPromotion: true, isDemotion: false },
    creditsChange: { oldCredits: 0, newCredits: 100, delta: 100 },
    cloudVaultChange: { oldStatus: false, newStatus: true },
    adminNote: "Complementary test dispatch for unified account modification system.",
  });
  console.log("SMTP Send Result:", res);
}

main().catch(console.error);
