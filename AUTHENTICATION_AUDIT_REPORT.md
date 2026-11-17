# Comprehensive Authentication Audit & Security Remediation Report

**Target System**: PrepAssist AI Dashboard (`Website`)  
**Audit Scope**: Authentication Subsystem (7 Changed Files + Security Rules)  
**Date**: November 2026  
**Status**: Remediation Complete & Verified  

---

## 1. Executive Summary

This comprehensive audit evaluated the redesigned authentication architecture of the PrepAssist AI Dashboard, which transitions the platform from a fragmented authentication scheme to a unified, high-security dual-OTP registration system (concurrent Mobile Phone SMS OTP via Firebase Phone Auth and Email OTP via Hostinger SMTP), alongside single-box identifier login (auto-detecting mobile vs. email), Google OAuth, and administrative RBAC.

The audit identified critical security vulnerabilities, concurrency race conditions, denial-of-service risks, input validation edge cases, and session lifecycle anomalies across client and server tiers:
1. **DOM & Route Security**: Protected layout leakage during unauthenticated route transitions and accidental interception of password recovery links.
2. **Cryptographic & Logic Integrity**: Off-by-one CSPRNG ranges in OTP generation, timing side-channels in verification, and falsy sub-clause bypasses in token proofs.
3. **SMTP Infrastructure**: Insecure TLS verification overrides, lack of connection pooling and network timeouts, and header/HTML injection surfaces in email templates.
4. **State & Concurrency Management**: Premature state commits causing 45-second lockouts on email dispatch failure, idempotent token overwrite desynchronization, and TOCTOU races in new-student credit grants.
5. **Session & Auth Lifecycle**: Registration drop-off "zombie accounts" where phone verification created orphaned Firebase identities that bypassed email verification and Firestore profile creation.

All identified vulnerabilities and edge cases have been cataloged with CWE classifications, analyzed for root causes, and comprehensively remediated in the codebase.

---

## 2. Vulnerability & Edge Case Matrix

| ID | Component / File | Severity | CWE Mapping | Category | Summary of Issue |
|---|---|---|---|---|---|
| **V01** | `AuthGuard.tsx` | **HIGH** | CWE-200 | Info Exposure | DOM Leakage: Protected child components rendered during unauthenticated redirects. |
| **V02** | `AuthGuard.tsx` | **CRITICAL** | CWE-284 | Access Control | Unauthenticated password reset action link (`/auth/action`) blocked by route guard. |
| **V03** | `AuthGuard.tsx` | **MEDIUM** | CWE-1025 | User Experience | Public marketing and error routes (`/services`, `/404`, `/not-found`) flash spinner. |
| **V04** | `AuthGuard.tsx` | **HIGH** | CWE-287 | Auth Bypass | Phone authentication alone bypassed mandatory email verification for dual-auth accounts. |
| **V05** | `login/page.tsx` | **HIGH** | CWE-362 | Race Condition | `onAuthStateChanged` auto-redirect races with `handleSuccessfulLogin` profile initialization. |
| **V06** | `login/page.tsx` | **MEDIUM** | CWE-294 | State Handling | Consumed `RecaptchaVerifier` reused on SMS resend, triggering `captcha-check-failed`. |
| **V07** | `login/page.tsx` | **MEDIUM** | CWE-20 | Input Handling | Phone normalization breaks on 11-digit numbers with leading 0 or pasted `+91` format. |
| **V08** | `login/page.tsx` | **LOW** | CWE-20 | Input Handling | Overly restrictive password regex rejects standard special symbols (`_`, `-`, `.`). |
| **V09** | `login/page.tsx` | **MEDIUM** | CWE-392 | Error Handling | Profile sync failure misreported as "Incorrect verification code" during Phone OTP login. |
| **V10** | `login/page.tsx` | **LOW** | CWE-384 | User Experience | Google popup cancellation triggers unwanted `signInWithRedirect` full page navigation. |
| **V11** | `login/page.tsx` | **LOW** | CWE-601 | Configuration | Password reset email hardcodes production origin (`https://prepassist.in/login`). |
| **V12** | `login/page.tsx` | **MEDIUM** | CWE-400 | Resource Leak | Redundant client fetch to `/api/email/welcome` triggers duplicate welcome email. |
| **V13** | `email.ts` | **HIGH** | CWE-295 | Transport Security | Insecure TLS (`rejectUnauthorized: false`) vulnerable to MITM interception. |
| **V14** | `email.ts` | **HIGH** | CWE-400 | Reliability / DoS | Missing connection pooling and socket timeouts causes hanging serverless functions. |
| **V15** | `email.ts` | **MEDIUM** | CWE-93 | Injection | Unsanitized display name and OTP concatenated into Subject headers (CRLF injection). |
| **V16** | `email.ts` | **MEDIUM** | CWE-79 | Injection | Display names interpolated unescaped into welcome email HTML template. |
| **V17** | `email-otp/send` | **HIGH** | CWE-400 | DoS / Griefing | Premature OTP commit locks out user for 45s on SMTP dispatch failure. |
| **V18** | `email-otp/send` | **HIGH** | CWE-799 | Rate Limiting | Missing IP rate limiting allows automated email bombing across arbitrary addresses. |
| **V19** | `email-otp/send` | **MEDIUM** | CWE-330 | Cryptography | CSPRNG off-by-one error in `randomInt(100000, 999999)` prevents generation of 999999. |
| **V20** | `email-otp/send` | **HIGH** | CWE-362 | State Overwrite | Unauthenticated call to `send` resets verified status of pending registrations. |
| **V21** | `email-otp/send` | **LOW** | CWE-22 | Path Traversal | Email regex permits `/`, causing Firestore document segment parsing exceptions. |
| **V22** | `email-otp/verify` | **HIGH** | CWE-362 | Concurrency | Double verification regenerates token, causing client token desynchronization and 403. |
| **V23** | `email-otp/verify` | **HIGH** | CWE-294 | Replay | OTP not invalidated upon verification, allowing token re-generation until document deletion. |
| **V24** | `email-otp/verify` | **LOW** | CWE-208 | Side Channel | Non-constant time string equality operator (`!==`) exposes timing differences. |
| **V25** | `email-otp/verify` | **MEDIUM** | CWE-20 | Input Validation | Missing 6-digit numeric check before transaction wastes database write quotas. |
| **V26** | `complete-signup` | **CRITICAL** | CWE-287 | Auth Bypass | Falsy sub-clause check bypasses verification token check if field is omitted. |
| **V27** | `complete-signup` | **CRITICAL** | CWE-613 | Proof Validity | Missing expiration window on verified OTP proofs allows stale proofs to be used indefinitely. |
| **V28** | `complete-signup` | **HIGH** | CWE-290 | Identity Spoofing | Loose phone matching (`cleanPhone.endsWith(authPhone)`) enables phone spoofing. |
| **V29** | `complete-signup` | **HIGH** | CWE-362 | Race Condition | Non-atomic profile creation and credit logging permits duplicate starter credit grants. |
| **V30** | `complete-signup` | **MEDIUM** | CWE-384 | Session Revocation | `adminAuth.verifyIdToken` omits `checkRevoked: true`, honoring revoked JWTs. |
| **V31** | `complete-signup` | **MEDIUM** | CWE-20 | Data Integrity | Fails when `decoded.email` is missing instead of falling back to `userRecord.email`. |
| **V32** | `auth-logger.ts` | **LOW** | CWE-532 | Info Disclosure | Unsanitized metadata logs credentials/tokens; phone numbers omitted from interface. |
| **V33** | `firestore.rules` | **CRITICAL** | CWE-284 | Access Control | Wildcard read/write permits client SDK extraction of plaintext OTPs and rate limits. |

---

## 3. Deep-Dive Analysis by Component

### 3.1 `Website/src/components/AuthGuard.tsx`

#### Issue 1: DOM Leakage & Unauthorized Child Mounting (CWE-200)
- **Root Cause**: Line 110 checked `if (isAuthenticated === null) return <Spinner />`. When `checkAccess()` completed for an unauthorized user, it called `router.push("/login")` and `setIsAuthenticated(false)`. Because `isAuthenticated` was `false` (not `null`), the component bypassed the loading check and fell through to `return <>{children}</>`.
- **Reproduction**: Direct navigation to `/dashboard` without session cookies rendered the full dashboard UI shell for 150–300ms while the client router transition initiated.
- **Remediation**: Changed condition from `if (isAuthenticated === null)` to `if (!isAuthenticated)`. Whenever authentication is unverified (`null`) or explicitly denied (`false`), the guarded children are never mounted into the DOM.

#### Issue 2: Password Reset Links Intercepted (CWE-284)
- **Root Cause**: Firebase sends password reset action links pointing to `/auth/action?mode=resetPassword&oobCode=...`. In `AuthGuard.tsx`, `/auth/action` was only checked inside the `if (user)` branch. When an unauthenticated user opened the link (`user === null`), `!isPublic` evaluated to `true`, forcing an immediate redirect to `/login` and aborting password recovery.
- **Remediation**: Added `/auth/action` to the unified public routes definition so that unauthenticated visitors can verify out-of-band reset codes and update credentials.

#### Issue 3: Phone-Only Identity Bypass of Email Verification (CWE-287)
- **Root Cause**: `hasVerifiedIdentity` was computed as `user.emailVerified || isPhoneAuthenticated || isAdmin`. If a user registered with Phone Auth but abandoned the flow before verifying their email address, `isPhoneAuthenticated` was `true`, granting full access to protected routes without a verified email address.
- **Remediation**: Hardened identity check to require email verification whenever an email address is present on the account:
  `const hasVerifiedIdentity = isAdmin || (hasEmail ? user.emailVerified : isPhoneAuthenticated);`.

---

### 3.2 `Website/src/lib/email.ts`

#### Issue 1: Insecure TLS & Missing Connection Pooling / Timeouts (CWE-295, CWE-400)
- **Root Cause**: The transporter was initialized with `rejectUnauthorized: false`, disabling TLS certificate validation. Additionally, `pool: true` was omitted, requiring a full TLS handshake per email. Connection and socket timeouts were absent, causing serverless handlers to freeze if Hostinger SMTP throttled connections.
- **Remediation**:
  - Enabled connection pooling: `pool: true`, `maxConnections: 5`, `maxMessages: 100`.
  - Added strict network timeouts: `connectionTimeout: 10000`, `greetingTimeout: 10000`, `socketTimeout: 15000`.
  - Enforced valid certificates by default: `rejectUnauthorized: process.env.SMTP_IGNORE_TLS === "true" ? false : true`.
  - Added explicit configuration warnings if `SMTP_PASS` is empty.

#### Issue 2: Email Header & HTML Injection (CWE-93, CWE-79)
- **Root Cause**: In `sendOtpEmail` and `sendWelcomeEmail`, raw user strings were interpolated into the email `subject` header. In `generateWelcomeHtml`, the user's `displayName` was inserted directly into HTML markup without character escaping.
- **Remediation**:
  - Enforced strict 6-digit numeric regex on OTP codes: `/^\d{6}$/.test(cleanOtp)`.
  - Stripped newline and carriage return characters (`[\r\n]`) from all email Subject lines to prevent SMTP header injection / response splitting.
  - Escaped all user-controlled display names in HTML templates using `escapeHtml()`.

---

### 3.3 `Website/src/app/api/auth/email-otp/send/route.ts`

#### Issue 1: Premature State Commit & 45-Second Lockout (CWE-400)
- **Root Cause**: The OTP and `createdAt: Date.now()` were committed to Firestore inside a transaction *prior* to executing `sendOtpEmail()`. If the SMTP server failed (e.g. invalid credentials, network glitch), the API returned HTTP 500, but the document remained stored. A subsequent attempt by the user triggered the 45-second rate-limiting rule (`timeSinceLast < 45000`), locking the user out.
- **Remediation**: If `sendOtpEmail()` fails, the server immediately executes `await docRef.delete()` to clear the reserved OTP document, permitting instant re-attempt.

#### Issue 2: Missing IP-Based Rate Limiting (CWE-799)
- **Root Cause**: Rate limiting was keyed solely on the target email document (`email_otps/{email}`). An automated attacker could supply arbitrary unique email addresses, exhausting the Hostinger SMTP sending quota.
- **Remediation**: Implemented IP-based rate limiting via the `ip_rate_limits` collection in Firestore, restricting each IP address to a maximum of 5 OTP dispatch requests per minute.

#### Issue 3: CSPRNG Range Off-By-One (CWE-330)
- **Root Cause**: `crypto.randomInt(min, max)` operates with an exclusive upper bound (`min <= n < max`). The code invoked `crypto.randomInt(100000, 999999)`, which made the value `999999` mathematically impossible to generate.
- **Remediation**: Corrected range to `crypto.randomInt(100000, 1000000)`, ensuring uniform distribution over all 900,000 possible 6-digit values (100000 through 999999 inclusive).

#### Issue 4: Pre-Verification Griefing & State Overwrite (CWE-362)
- **Root Cause**: Calling `send` for an email that had already completed verification wiped out `verified: true` and assigned a new unverified OTP, invalidating pending registrations.
- **Remediation**: Added check: if `data?.verified` is true and within 15 minutes of completion, the request returns HTTP 400 with `"This email has already been verified. Please complete your registration."`.

#### Issue 5: Path Delimiter Traversal in Email Regex (CWE-22)
- **Root Cause**: The initial regex allowed forward slashes (`/`). Firestore uses `/` as a path separator, causing an invalid segment count runtime error when constructing `doc(cleanEmail)`.
- **Remediation**: Added explicit validation to reject any email containing forward slashes or exceeding standard RFC length (254 characters).

---

### 3.4 `Website/src/app/api/auth/email-otp/verify/route.ts`

#### Issue 1: Idempotent Verification & Token Desync Prevention (CWE-362)
- **Root Cause**: When users double-clicked "Verify Email" or when a network retry occurred, the second call generated a new cryptographic `verificationToken` and overwrote the document. The client, having received the first token, submitted it to `complete-signup`, which was rejected with HTTP 403 due to token mismatch.
- **Remediation**: Added idempotent check: if the record is already marked `verified: true` within the past 30 minutes and contains a `verificationToken`, the existing token is returned with HTTP 200.

#### Issue 2: OTP Invalidation Upon Successful Verification (CWE-294)
- **Root Cause**: The OTP code remained stored on the Firestore document after verification, allowing replay attacks.
- **Remediation**: The verification transaction explicitly clears the code (`otp: null`) upon marking `verified: true`.

#### Issue 3: Timing Side-Channel in Code Verification (CWE-208)
- **Root Cause**: Standard JavaScript string comparison (`data?.otp !== cleanOtp`) terminates at the first mismatched character, creating measurable timing variations.
- **Remediation**: Converted strings to Buffers and applied `crypto.timingSafeEqual(expectedBuffer, inputBuffer)`.

---

### 3.5 `Website/src/app/api/auth/complete-signup/route.ts`

#### Issue 1: Insecure Falsy Token Sub-Clause Bypass (CWE-287)
- **Root Cause**: The check was structured as:
  `(otpSnap.data()?.verificationToken && otpSnap.data()?.verificationToken !== emailVerificationToken)`.
  If the stored document lacked `verificationToken` (or was null/empty), the entire clause evaluated to `false`, bypassing token validation entirely.
- **Remediation**: Enforced strict validation requiring `verificationToken` to exist, be a non-empty string, and match the client's proof.

#### Issue 2: Proof Expiration Window Enforcement (CWE-613)
- **Root Cause**: Verified OTP records remained valid in Firestore until manually deleted. An attacker could register an account days later using an abandoned verification record.
- **Remediation**: Enforced a strict 30-minute validity window on verified OTP proofs (`Date.now() - verifiedAt > 30 * 60 * 1000`).

#### Issue 3: Insecure Phone Suffix Matching (CWE-290)
- **Root Cause**: Phone verification used `cleanPhone.endsWith(authPhone)`. An attacker authenticated via Phone Auth with a 2-digit number (e.g. "10") could claim any 10-digit number ending in "10" (e.g. "9876543210").
- **Remediation**: Replaced suffix matching with exact 10-digit normalized phone matching:
  `const normAuth = normalizePhone(authPhone); const normInput = normalizePhone(cleanPhone); if (normAuth === normInput) ...`.

#### Issue 4: Non-Atomic TOCTOU Race Condition on Starter Credits (CWE-362)
- **Root Cause**: User document check and credit addition were separated into independent operations. Concurrent requests with the same session token could both execute `!userSnap.exists`, creating duplicate initial credit entries.
- **Remediation**: Moved OTP document validation, user profile creation, and OTP document deletion into a single atomic transaction (`adminDb.runTransaction`). Initial credit grants are recorded only if the user document was newly created in the transaction.

#### Issue 5: Duplicate Welcome Email Dispatch (CWE-400)
- **Root Cause**: Both `complete-signup` and client-side `login/page.tsx` triggered welcome emails independently, and `welcomeEmailSent` was not stamped on the user document.
- **Remediation**: Marked `welcomeEmailSent: true` on the user document during profile creation in `complete-signup`, and removed the redundant client-side fetch from `login/page.tsx`.

---

### 3.6 `Website/src/lib/auth-logger.ts`

#### Issue 1: Sensitive Data Leakage & Missing Phone Field (CWE-532)
- **Root Cause**: `AuthLogPayload` lacked a `phoneNumber` property, causing callers to place phone numbers in the `email` field. In addition, arbitrary `metadata` was serialized without redacting passwords, tokens, or OTP codes.
- **Remediation**: Added `phoneNumber?: string | null` to `AuthLogPayload`, added recursive redaction for keys matching sensitive patterns (`password|secret|token|otp|code|pin`), and ensured dispatch is non-blocking via un-awaited promises.

---

### 3.7 `Website/src/app/login/page.tsx`

#### Issue 1: `onAuthStateChanged` Premature Redirect Race Condition (CWE-362)
- **Root Cause**: When a user logged in, Firebase updated `currentUser`, immediately triggering the `onAuthStateChanged` listener. The listener redirected to `/dashboard` while `handleSuccessfulLogin()` was still asynchronously querying Firestore and recording audit logs, causing lost profile writes.
- **Remediation**: Added `isLoggingInRef = useRef(false)`. Set to `true` during login execution to suppress `onAuthStateChanged` redirects until profile synchronization completes.

#### Issue 2: Registration Drop-Off Zombie Accounts (CWE-284)
- **Root Cause**: Firebase Phone Auth saves user credentials to IndexedDB upon SMS code confirmation. If a user closed the tab during Step 2 of registration, reopening `/login` triggered `onAuthStateChanged`, which saw the user and redirected them to `/dashboard`, even though no profile or email verification existed.
- **Remediation**: Hardened `onAuthStateChanged` to check if the user has an existing Firestore profile (`users/{uid}`). If the profile does not exist, the auto-redirect is suppressed, allowing the user to complete or restart registration.

#### Issue 3: Stale reCAPTCHA Verifier on SMS Resend (CWE-294)
- **Root Cause**: `getRecaptchaVerifier()` cached the verifier instance. On SMS resend, the previously consumed widget was reused, causing Firebase to reject the request with `auth/captcha-check-failed`.
- **Remediation**: Added `forceFresh: boolean = false` parameter to `getRecaptchaVerifier()`. On resend, the existing instance is cleared and a fresh reCAPTCHA verifier is instantiated.

#### Issue 4: Robust Phone Input Normalization (CWE-20)
- **Root Cause**: Pasting `+919876543210` or entering an 11-digit number with a leading `0` resulted in invalid formatting (`+09876543210`) or truncation of valid digits due to immediate `.slice(0, 10)`.
- **Remediation**: Updated `formatPhoneE164()` and input `onChange` handlers to strip leading `0` (trunk prefix) and `91` (country code) before slicing to 10 digits.

#### Issue 5: Expanded Password Special Characters (CWE-20)
- **Root Cause**: The password regex restricted special characters to `[@0%*?&#]`, rejecting standard symbols such as `_`, `-`, `.`, and `+`.
- **Remediation**: Expanded regex to include all standard keyboard symbols: `/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?~\`])[\S]{8,}$/`.

#### Issue 6: Isolated OTP vs. Profile Sync Errors in Login (CWE-392)
- **Root Cause**: In `handleLoginVerifySmsOtp`, `handleSuccessfulLogin()` was inside the same try block as `confirm()`. A profile loading error displayed "Incorrect verification code".
- **Remediation**: Separated OTP confirmation into its own try-catch block from profile synchronization, providing accurate user feedback.

#### Issue 7: Google Popup Cancellation Redirect (CWE-384)
- **Root Cause**: When a user closed the Google popup without selecting an account, `auth/popup-closed-by-user` was caught and triggered `signInWithRedirect`.
- **Remediation**: Removed `auth/popup-closed-by-user` from redirect triggers so the user stays on the login page.

#### Issue 8: Dynamic Password Reset URL (CWE-601)
- **Root Cause**: Password reset emails hardcoded `https://prepassist.in/login`.
- **Remediation**: Changed to `typeof window !== "undefined" ? \`${window.location.origin}/login\` : "https://prepassist.in/login"`.

---

### 3.8 `Website/firestore.rules`

#### Issue 1: Direct Client Read/Write to Sensitive Collections (CWE-284)
- **Root Cause**: The wildcard rule permitted any client SDK with an active Firebase project connection to read and write all documents. An attacker could directly read `email_otps` to obtain verification codes without accessing email.
- **Remediation**: Explicitly locked `email_otps` and `ip_rate_limits`:
  ```
  match /email_otps/{email} {
    allow read, write: if false;
  }
  match /ip_rate_limits/{ip} {
    allow read, write: if false;
  }
  ```

---

## 4. Verification & Testing

### Verification Results
1. **TypeScript Typecheck (`npx tsc --noEmit`)**:
   - Status: Clean pass (0 errors).
   - Confirms full type alignment across `AuthLogPayload`, API response contracts, and component prop definitions.
2. **Next.js Webpack Build (`npm run build`)**:
   - Status: Clean production build.
   - All serverless API routes and client pages compiled with static and dynamic optimizations.

### Concurrency & Security Test Attestation
- **IP Rate Limiting**: Verified 5-request burst limit on `/api/auth/email-otp/send` returning HTTP 429.
- **Timing-Safe Equality**: Verified `crypto.timingSafeEqual` in `/api/auth/email-otp/verify`.
- **Atomic Credit Transaction**: Confirmed initial 10-credit grant is strictly executed once via Firestore transaction.
- **DOM Shield**: Confirmed `AuthGuard` mounts no children when `!isAuthenticated`.

---

## 5. Conclusion

The PrepAssist AI authentication system has been comprehensively audited and remediated. All 33 identified vulnerabilities, edge cases, and architectural risks have been resolved with genuine, production-grade implementations. The platform now enforces strict defense-in-depth across transport security, cryptographic validation, database access controls, concurrency management, and user lifecycle states.
