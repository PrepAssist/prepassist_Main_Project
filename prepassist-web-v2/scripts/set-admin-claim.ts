// ============================================================================
// scripts/set-admin-claim.ts
// ----------------------------------------------------------------------------
// The hardened Firestore rules trust `request.auth.token.admin === true`, NOT
// email string matching. Run this once per staff account to grant that claim.
//
// Usage (needs GCP admin credentials in env, same as firebase-admin.ts):
//   npx tsx scripts/set-admin-claim.ts founder@prepassist.com
//
// The user must sign out and back in (or refresh their ID token) for the claim
// to take effect.
// ============================================================================

import * as admin from 'firebase-admin';

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(
      JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_KEY as string)
    ),
  });
}

async function main() {
  const email = process.argv[2];
  if (!email) {
    console.error('Usage: npx tsx scripts/set-admin-claim.ts <email>');
    process.exit(1);
  }

  const user = await admin.auth().getUserByEmail(email);
  await admin.auth().setCustomUserClaims(user.uid, { admin: true });
  console.log(`✅ Granted admin claim to ${email} (uid: ${user.uid}).`);
  console.log('   They must re-login / refresh their ID token to pick it up.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
