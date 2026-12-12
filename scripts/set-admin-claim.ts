import { adminAuth } from "../src/lib/firebase-admin";

async function main() {
  const email = process.argv[2];
  if (!email) {
    console.error("Usage: npx tsx scripts/set-admin-claim.ts <admin-email>");
    process.exit(1);
  }

  const user = await adminAuth.getUserByEmail(email);
  console.log("Before customClaims:", JSON.stringify(user.customClaims || {}));

  await adminAuth.setCustomUserClaims(user.uid, {
    ...(user.customClaims || {}),
    admin: true,
  });

  const updated = await adminAuth.getUser(user.uid);
  console.log("After customClaims:", JSON.stringify(updated.customClaims || {}));
  console.log("NOTE: The admin must sign out and sign back in for the new claim to take effect.");
}

main().catch((err) => {
  console.error("Failed to set admin claim:", err);
  process.exit(1);
});
