"use client";

import { useState, useEffect, useRef } from "react";
import { auth, db } from "@/lib/firebase";
import { 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  sendPasswordResetEmail, 
  signInWithPopup, 
  signInWithRedirect, 
  getRedirectResult, 
  GoogleAuthProvider, 
  onAuthStateChanged,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  signInWithCustomToken,
  linkWithPhoneNumber,
  PhoneAuthProvider,
  linkWithCredential,
  ConfirmationResult,
  EmailAuthProvider,
  signOut,
  getAdditionalUserInfo
} from "firebase/auth";
import { doc, setDoc, getDoc } from "firebase/firestore";
import { isAdminEmail } from "@/lib/rbac";
import { motion, AnimatePresence } from "framer-motion";
import { 
  Mail, 
  Lock, 
  ArrowRight, 
  Loader2, 
  User, 
  Phone, 
  MapPin, 
  Eye, 
  EyeOff, 
  BrainCircuit, 
  Target, 
  CheckCircle2, 
  RefreshCw, 
  Smartphone, 
  ShieldCheck, 
  ArrowLeft,
  KeyRound
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { recordAuthLog } from "@/lib/auth-logger";

// Format mobile numbers into E.164 (+91 standard for 10-digit Indian numbers)
function formatPhoneE164(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("+")) {
    return trimmed.replace(/[^\d+]/g, "");
  }
  let digits = trimmed.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("0")) {
    digits = digits.slice(1);
  } else if (digits.length === 12 && digits.startsWith("91")) {
    digits = digits.slice(2);
  }
  if (digits.length === 10) {
    return `+91${digits}`;
  }
  return `+${digits}`;
}

function normalizePhoneDigits(raw: string): string {
  let digits = raw.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("0")) {
    digits = digits.slice(1);
  } else if (digits.length === 12 && digits.startsWith("91")) {
    digits = digits.slice(2);
  }
  return digits;
}

function isValidIndianMobile(raw: string): boolean {
  return /^[6-9]\d{9}$/.test(normalizePhoneDigits(raw));
}

function toFriendlyAuthError(err: any, fallback = "Something went wrong. Please try again."): string {
  if (!err) return fallback;
  const code = String(err?.code || "");
  const raw = typeof err === "string" ? err : err?.message ? String(err.message) : String(err);
  const check = `${code} ${raw}`;
  if (check.includes("auth/invalid-credential") || check.includes("auth/wrong-password") || check.includes("auth/user-not-found")) {
    return "Invalid login credentials. Please verify your email and password.";
  }
  if (check.includes("auth/email-already-in-use")) {
    return "An account with this email already exists. Please sign in instead.";
  }
  if (check.includes("auth/credential-already-in-use")) {
    return "This email or mobile number is already associated with another account.";
  }
  if (check.includes("auth/provider-already-linked")) {
    return "This mobile number is already verified for your account.";
  }
  if (check.includes("auth/too-many-requests")) {
    return "Too many attempts. Please wait a few minutes and try again.";
  }
  if (check.includes("auth/quota-exceeded")) {
    return "Daily SMS quota reached. Please try again later or contact support.";
  }
  if (check.includes("auth/network-request-failed")) {
    return "Network unavailable. Please check your internet connection.";
  }
  if (check.includes("auth/invalid-verification-code") || check.includes("auth/missing-verification-code")) {
    return "Incorrect 6-digit SMS verification code. Please check and try again.";
  }
  if (check.includes("auth/code-expired") || check.includes("auth/session-expired")) {
    return "Verification code has expired. Please request a new code.";
  }
  if (check.includes("auth/invalid-phone-number")) {
    return "Invalid mobile number format. Please check your number.";
  }
  if (check.includes("auth/user-disabled")) {
    return "This account has been disabled. Please contact support.";
  }
  if (check.includes("auth/captcha-check-failed")) {
    return "Security check failed. Please refresh and try again.";
  }
  if (check.includes("auth/invalid-app-credential") || check.includes("auth/app-not-authorized")) {
    return `App verification failed on '${typeof window !== "undefined" ? window.location.hostname : "this domain"}'. Ensure this domain is authorized in Firebase Console.`;
  }
  if (check.includes("auth/operation-not-allowed")) {
    return "Verification service is temporarily unavailable. Please try again later.";
  }
  if (/firebase:\s*error|auth\//i.test(raw)) {
    return fallback;
  }
  return raw || fallback;
}

// Detect whether input identifier is mobile or email
function detectIdentifierType(input: string): "empty" | "phone" | "email" {
  const trimmed = input.trim();
  if (!trimmed) return "empty";
  if (trimmed.includes("@")) return "email";
  
  const stripped = trimmed.replace(/[\s\-()]/g, "");
  if (/^\+?\d+$/.test(stripped)) {
    return "phone";
  }
  return "email";
}

export default function LoginPage() {
  const [isLogin, setIsLogin] = useState(true);
  const [isForgotPassword, setIsForgotPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [message, setMessage] = useState({ text: "", type: "" }); // "error" | "success"

  // ==========================================
  // LOGIN STATE (Single Input Box Architecture)
  // ==========================================
  const [loginIdentifier, setLoginIdentifier] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [loginPhoneStep, setLoginPhoneStep] = useState<"input" | "otp">("input");
  const [loginPhoneOtp, setLoginPhoneOtp] = useState("");
  const [loginPhoneConfirmResult, setLoginPhoneConfirmResult] = useState<ConfirmationResult | null>(null);
  const [loginCooldown, setLoginCooldown] = useState(0);

  // ==========================================
  // REGISTRATION STATE (Dual OTP Verification)
  // ==========================================
  const [fullName, setFullName] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPhone, setRegPhone] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regConfirmPassword, setRegConfirmPassword] = useState("");
  const [regCity, setRegCity] = useState("");
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [showRegConfirmPassword, setShowRegConfirmPassword] = useState(false);

  // Registration OTP Stage
  const [regStep, setRegStep] = useState<"form" | "otp_verification">("form");
  const [emailOtp, setEmailOtp] = useState("");
  const [phoneOtp, setPhoneOtp] = useState("");
  const [isEmailVerified, setIsEmailVerified] = useState(false);
  const [isPhoneVerified, setIsPhoneVerified] = useState(false);
  const [regPhoneConfirmResult, setRegPhoneConfirmResult] = useState<ConfirmationResult | null>(null);
  const [emailVerificationToken, setEmailVerificationToken] = useState("");
  const isRegisteringRef = useRef(false);
  const isVerifyingLoginRef = useRef(false);
  const isLoggingInRef = useRef(false);
  const phoneVerifySeqRef = useRef(0);
  const regGenRef = useRef(0);
  const authInFlightRef = useRef(false);

  const [emailCooldown, setEmailCooldown] = useState(0);
  const [phoneCooldown, setPhoneCooldown] = useState(0);
  const [emailSending, setEmailSending] = useState(false);
  const [phoneSending, setPhoneSending] = useState(false);
  const [emailVerifying, setEmailVerifying] = useState(false);
  const [phoneVerifying, setPhoneVerifying] = useState(false);

  // Forgot password email
  const [forgotPasswordEmail, setForgotPasswordEmail] = useState("");

  // ==========================================
  // GOOGLE ONBOARDING STATE (Details + SMS OTP)
  // ==========================================
  const [googleOnboardingUser, setGoogleOnboardingUser] = useState<any | null>(null);
  const [googleName, setGoogleName] = useState("");
  const [googleCity, setGoogleCity] = useState("");
  const [googlePhone, setGooglePhone] = useState("");
  const [googlePhoneStep, setGooglePhoneStep] = useState<"input" | "otp">("input");
  const [googlePhoneOtp, setGooglePhoneOtp] = useState("");
  const [googlePhoneConfirmResult, setGooglePhoneConfirmResult] = useState<ConfirmationResult | null>(null);
  const [googlePhoneCooldown, setGooglePhoneCooldown] = useState(0);
  const [googleSending, setGoogleSending] = useState(false);
  const [googleVerifying, setGoogleVerifying] = useState(false);

  const recaptchaVerifierRef = useRef<RecaptchaVerifier | null>(null);
  const TRUSTED_DEVICE_STORAGE_KEY = "prepassist_trusted_device_token";

  const issueTrustedDeviceToken = async (user: any) => {
    if (!user || typeof window === "undefined") return;
    try {
      const idToken = await user.getIdToken(true);
      const res = await fetch("/api/auth/trusted-device/issue", {
        method: "POST",
        headers: { "Authorization": `Bearer ${idToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.success && data.deviceToken) {
          localStorage.setItem(TRUSTED_DEVICE_STORAGE_KEY, data.deviceToken);
        }
      }
    } catch (e) {
      console.warn("[Trusted Device] Issue skipped:", e);
    }
  };

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("source") === "mobile") {
        window.location.href = "prepassist://";
      }
    }
  }, []);

  // Countdown timer hooks
  useEffect(() => {
    if (loginCooldown <= 0) return;
    const t = setInterval(() => setLoginCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(t);
  }, [loginCooldown]);

  useEffect(() => {
    if (emailCooldown <= 0) return;
    const t = setInterval(() => setEmailCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(t);
  }, [emailCooldown]);

  useEffect(() => {
    if (phoneCooldown <= 0) return;
    const t = setInterval(() => setPhoneCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(t);
  }, [phoneCooldown]);

  useEffect(() => {
    if (googlePhoneCooldown <= 0) return;
    const t = setInterval(() => setGooglePhoneCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(t);
  }, [googlePhoneCooldown]);

  // Clean up reCAPTCHA verifier on unmount
  useEffect(() => {
    return () => {
      try {
        if (recaptchaVerifierRef.current) {
          recaptchaVerifierRef.current.clear();
          recaptchaVerifierRef.current = null;
        }
      } catch (e) {}
    };
  }, []);

  // Auto-redirect if already logged in (suppressed during active registration & login verification)
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (isRegisteringRef.current || isVerifyingLoginRef.current || isLoggingInRef.current) {
        return;
      }
      if (user) {
        try {
          const profileDoc = await getDoc(doc(db, "users", user.uid));
          const storedPhone = profileDoc.exists() ? String(profileDoc.data()?.phoneNumber || "").replace(/\D/g, "") : "";
          const isGoogleUser = user.providerData?.some((p: any) => p.providerId === "google.com");

          if (profileDoc.exists() && (!isGoogleUser || storedPhone.length >= 10)) {
            window.location.href = "/dashboard";
          } else if (isGoogleUser) {
            setGoogleOnboardingUser(user);
            setGoogleName(user.displayName || user.email?.split("@")[0] || "");
            setAuthChecked(true);
          } else {
            setAuthChecked(true);
          }
        } catch (e) {
          setAuthChecked(true);
        }
      } else {
        setAuthChecked(true);
      }
    });
    return () => unsubscribe();
  }, []);

  // Catch Route Queries: ?mode=register or ?ref=...
  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("mode") === "register") {
        setIsLogin(false);
      }
      const refParams = params.get("ref");
      if (refParams) {
        setIsLogin(false);
        localStorage.setItem("referralPayload", refParams);
      }
    }
  }, []);

  // Handle Google Login redirect results gracefully
  useEffect(() => {
    const handleRedirectResultFlow = async () => {
      try {
        const result = await getRedirectResult(auth);
        if (result?.user) {
          setLoading(true);
          isLoggingInRef.current = true;
          await handleSuccessfulLogin(result.user, "google");
        }
      } catch (error: any) {
        console.error("Redirect auth error:", error);
        let errorMsg = error.message;
        if (error.code === "auth/unauthorized-domain") {
          errorMsg = `Google Auth Error: The domain '${window.location.hostname}' is not authorized in your Firebase Project. Please add it to your Firebase Console under Auth -> Settings -> Authorized Domains.`;
        }
        setMessage({ text: errorMsg, type: "error" });
      } finally {
        setLoading(false);
        isLoggingInRef.current = false;
      }
    };
    handleRedirectResultFlow();
  }, []);

  // Helper to get or create an invisible RecaptchaVerifier
  const getRecaptchaVerifier = (containerId: string = "recaptcha-container", forceFresh: boolean = false): RecaptchaVerifier => {
    if (forceFresh && recaptchaVerifierRef.current) {
      try {
        recaptchaVerifierRef.current.clear();
      } catch (e) {}
      recaptchaVerifierRef.current = null;
    }
    if (recaptchaVerifierRef.current) {
      return recaptchaVerifierRef.current;
    }
    const verifier = new RecaptchaVerifier(auth, containerId, {
      size: "invisible",
      callback: () => {
        // Solved automatically
      },
      "expired-callback": () => {
        console.warn("[reCAPTCHA] expired");
      }
    });
    recaptchaVerifierRef.current = verifier;
    return verifier;
  };

  const handleSuccessfulLogin = async (user: any, method: "password" | "google" | "phone" = "password") => {
    const profileRef = doc(db, "users", user.uid);
    const profileSnap = await getDoc(profileRef);
    const existingPhoneDigits = profileSnap.exists()
      ? String(profileSnap.data()?.phoneNumber || "").replace(/\D/g, "")
      : "";
    const isGoogleMethod = method === "google" || user.providerData?.some((p: any) => p.providerId === "google.com");

    // Require user details + SMS OTP verification for Google signups (or existing Google accounts missing a phone number)
    if (isGoogleMethod && (!profileSnap.exists() || existingPhoneDigits.length < 10)) {
      setGoogleOnboardingUser(user);
      setGoogleName(
        (profileSnap.exists() && profileSnap.data()?.fullName) ||
          user.displayName ||
          user.email?.split("@")[0] ||
          ""
      );
      setGoogleCity((profileSnap.exists() && profileSnap.data()?.city) || "");
      setGooglePhone("");
      setGooglePhoneStep("input");
      setGooglePhoneOtp("");
      setGooglePhoneConfirmResult(null);
      setMessage({
        text: "Google email verified! Please enter your details and verify your mobile number via SMS OTP to continue.",
        type: "success",
      });
      setLoading(false);
      isLoggingInRef.current = false;
      return;
    }

    if (!profileSnap.exists()) {
      await setDoc(profileRef, {
        userId: user.uid,
        email: user.email || "",
        fullName: user.displayName || user.email?.split("@")[0] || "Scholar",
        phoneNumber: user.phoneNumber || "",
        credits: 10,
        tier: "free",
        role: "student",
        createdAt: new Date().toISOString()
      }, { merge: true });

      await recordAuthLog({
        userId: user.uid,
        email: user.email || user.phoneNumber || "",
        phoneNumber: user.phoneNumber || null,
        fullName: user.displayName,
        action: "signup",
        method,
      });
    }

    // Issue/refresh trusted device token on ALL returning logins (including Email/Password & Google) when user has a verified phone
    if (user.phoneNumber || existingPhoneDigits.length === 10) {
      await issueTrustedDeviceToken(user);
    }

    await recordAuthLog({
      userId: user.uid,
      email: user.email || user.phoneNumber || "",
      phoneNumber: user.phoneNumber || null,
      fullName: user.displayName,
      action: "login",
      method,
    });

    window.location.href = "/dashboard";
  };

  // ==========================================
  // GOOGLE ONBOARDING: PHONE OTP + PROFILE
  // ==========================================
  const handleGoogleSendPhoneOtp = async () => {
    if (authInFlightRef.current) return;
    setMessage({ text: "", type: "" });
    if (!googleName.trim()) {
      return setMessage({ text: "Please enter your Full Name.", type: "error" });
    }
    const cleanPhone = normalizePhoneDigits(googlePhone);
    if (!isValidIndianMobile(cleanPhone)) {
      return setMessage({ text: "Please enter a valid 10-digit mobile number (starting with 6–9).", type: "error" });
    }
    if (!auth.currentUser) {
      return setMessage({ text: "Google session expired. Please sign in with Google again.", type: "error" });
    }

    authInFlightRef.current = true;
    setGoogleSending(true);
    try {
      // 1. Check phone availability
      const availRes = await fetch("/api/auth/check-availability", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: cleanPhone }),
      });
      const availData = await availRes.json();
      if (!availRes.ok || !availData.available) {
        return setMessage({
          text: availData.error || "This mobile number is already associated with another account.",
          type: "error",
        });
      }

      // 2. Link phone number via Firebase SMS OTP
      const formattedPhone = formatPhoneE164(cleanPhone);
      const verifier = getRecaptchaVerifier("recaptcha-container", true);
      const confirmResult = await linkWithPhoneNumber(auth.currentUser, formattedPhone, verifier);
      setGooglePhoneConfirmResult(confirmResult);
      setGooglePhoneStep("otp");
      setGooglePhoneCooldown(60);
      setMessage({ text: `SMS OTP sent to ${formattedPhone}. Please enter the 6-digit code.`, type: "success" });
    } catch (err: any) {
      console.error("[Google Onboarding SMS OTP Error]:", err);
      setMessage({ text: toFriendlyAuthError(err, "Failed to send SMS OTP."), type: "error" });
    } finally {
      setGoogleSending(false);
      authInFlightRef.current = false;
    }
  };

  const handleGoogleVerifyAndComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authInFlightRef.current) return;
    setMessage({ text: "", type: "" });
    if (!googleName.trim()) {
      return setMessage({ text: "Please enter your Full Name.", type: "error" });
    }
    if (!googlePhoneConfirmResult) {
      return setMessage({ text: "Please request an SMS OTP first.", type: "error" });
    }
    if (googlePhoneOtp.trim().length !== 6) {
      return setMessage({ text: "Please enter the 6-digit SMS OTP.", type: "error" });
    }

    authInFlightRef.current = true;
    setGoogleVerifying(true);
    try {
      const cred = await googlePhoneConfirmResult.confirm(googlePhoneOtp.trim());
      const user = cred.user || auth.currentUser;
      if (!user) {
        throw new Error("Verification session lost. Please try again.");
      }

      const idToken = await user.getIdToken(true);
      const cleanPhone = normalizePhoneDigits(googlePhone);
      const completeRes = await fetch("/api/auth/complete-signup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          fullName: googleName.trim(),
          email: user.email || googleOnboardingUser?.email || "",
          phoneNumber: cleanPhone,
          city: googleCity.trim(),
        }),
      });
      const completeData = await completeRes.json();
      if (!completeRes.ok || !completeData.success) {
        throw new Error(completeData.error || "Failed to complete Google profile setup.");
      }

      await issueTrustedDeviceToken(user);

      await recordAuthLog({
        userId: user.uid,
        email: user.email || "",
        phoneNumber: user.phoneNumber || `+91${cleanPhone}`,
        fullName: googleName.trim(),
        action: "signup",
        method: "google",
      });
      await recordAuthLog({
        userId: user.uid,
        email: user.email || "",
        phoneNumber: user.phoneNumber || `+91${cleanPhone}`,
        fullName: googleName.trim(),
        action: "login",
        method: "google",
      });

      setMessage({ text: "Mobile verified & profile saved! Redirecting to dashboard...", type: "success" });
      setTimeout(() => {
        window.location.href = "/dashboard";
      }, 800);
    } catch (err: any) {
      console.error("[Google Verify & Complete Error]:", err);
      setMessage({ text: toFriendlyAuthError(err, "Invalid SMS OTP code."), type: "error" });
      setGoogleVerifying(false);
    } finally {
      authInFlightRef.current = false;
    }
  };

  const handleCancelGoogleOnboarding = async () => {
    setGoogleOnboardingUser(null);
    setGooglePhoneStep("input");
    setGooglePhoneOtp("");
    setGooglePhoneConfirmResult(null);
    setMessage({ text: "", type: "" });
    if (auth.currentUser) {
      try {
        await signOut(auth);
      } catch (e) {}
    }
  };

  // ==========================================
  // LOGIN FLOW (AUTO-DETECT EMAIL vs MOBILE)
  // ==========================================
  const detectedType = detectIdentifierType(loginIdentifier);

  // Send SMS OTP for Login
  const handleLoginSendSmsOtp = async () => {
    if (authInFlightRef.current) return;
    setMessage({ text: "", type: "" });
    const targetIdentifier = loginIdentifier.trim();
    const cleanDigits = normalizePhoneDigits(targetIdentifier);
    if (!isValidIndianMobile(cleanDigits)) {
      setMessage({ text: "Please enter a valid 10-digit mobile number (starting with 6–9).", type: "error" });
      return;
    }

    authInFlightRef.current = true;
    setLoading(true);
    try {
      // Check Trusted Device Token first to skip SMS OTP on returning verified devices
      const storedDeviceToken =
        typeof window !== "undefined" ? localStorage.getItem(TRUSTED_DEVICE_STORAGE_KEY) : null;

      if (storedDeviceToken) {
        try {
          const tdRes = await fetch("/api/auth/trusted-device/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              phoneNumber: targetIdentifier,
              deviceToken: storedDeviceToken,
            }),
          });
          const tdData = await tdRes.json();
          if (tdRes.ok && tdData?.success && tdData.customToken) {
            isVerifyingLoginRef.current = true;
            isLoggingInRef.current = true;
            const customCred = await signInWithCustomToken(auth, tdData.customToken);
            if (loginIdentifier.trim() !== targetIdentifier) {
              isVerifyingLoginRef.current = false;
              isLoggingInRef.current = false;
              return;
            }
            setMessage({ text: "Trusted device recognized! Signing in...", type: "success" });
            await handleSuccessfulLogin(customCred.user, "phone");
            isVerifyingLoginRef.current = false;
            return;
          } else if (tdData?.clearToken && typeof window !== "undefined") {
            localStorage.removeItem(TRUSTED_DEVICE_STORAGE_KEY);
          }
        } catch (tdErr) {
          console.warn("[Trusted Device] Fallback to SMS OTP:", tdErr);
          isVerifyingLoginRef.current = false;
          isLoggingInRef.current = false;
        }
      }

      const formattedPhone = formatPhoneE164(targetIdentifier);
      const verifier = getRecaptchaVerifier("recaptcha-container", true);
      const confirmationResult = await signInWithPhoneNumber(auth, formattedPhone, verifier);
      
      // If user altered or cleared the identifier while dispatch was pending, discard completion
      if (loginIdentifier.trim() !== targetIdentifier) {
        return;
      }

      setLoginPhoneConfirmResult(confirmationResult);
      setLoginPhoneStep("otp");
      setLoginCooldown(60);
      setMessage({ text: `Verification code sent to ${formattedPhone}`, type: "success" });
    } catch (err: any) {
      console.error("[Login SMS OTP Error]:", err);
      try {
        if (recaptchaVerifierRef.current) {
          recaptchaVerifierRef.current.clear();
          recaptchaVerifierRef.current = null;
        }
      } catch (e) {}

      setMessage({ text: toFriendlyAuthError(err, "Failed to send SMS OTP."), type: "error" });
    } finally {
      setLoading(false);
      authInFlightRef.current = false;
    }
  };

  // Verify SMS OTP for Login
  const handleLoginVerifySmsOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authInFlightRef.current) return;
    if (!loginPhoneConfirmResult) {
      setMessage({ text: "Please request a verification code first.", type: "error" });
      return;
    }
    if (loginPhoneOtp.trim().length !== 6) {
      setMessage({ text: "Please enter the 6-digit verification code.", type: "error" });
      return;
    }

    authInFlightRef.current = true;
    setLoading(true);
    isVerifyingLoginRef.current = true;
    isLoggingInRef.current = true;
    setMessage({ text: "", type: "" });

    let cred;
    try {
      cred = await loginPhoneConfirmResult.confirm(loginPhoneOtp.trim());
    } catch (err: any) {
      console.error("[Login SMS OTP Verify Error]:", err);
      setMessage({ text: toFriendlyAuthError(err, "Incorrect verification code. Please check and try again."), type: "error" });
      setLoading(false);
      isVerifyingLoginRef.current = false;
      isLoggingInRef.current = false;
      authInFlightRef.current = false;
      return;
    }

    try {
      const profileRef = doc(db, "users", cred.user.uid);
      const profileSnap = await getDoc(profileRef);

      if (!profileSnap.exists()) {
        await setDoc(profileRef, {
          userId: cred.user.uid,
          email: cred.user.email || "",
          fullName: cred.user.displayName || "Scholar",
          phoneNumber: cred.user.phoneNumber || "",
          credits: 10,
          tier: "free",
          role: "student",
          createdAt: new Date().toISOString()
        }, { merge: true });
      }

      await handleSuccessfulLogin(cred.user, "phone");
    } catch (profileErr: any) {
      console.error("[Login Profile Sync Error]:", profileErr);
      setMessage({ text: "Failed to load account profile. Please try logging in again.", type: "error" });
      setLoading(false);
      isLoggingInRef.current = false;
    } finally {
      isVerifyingLoginRef.current = false;
      authInFlightRef.current = false;
    }
  };

  // Email & Password Login
  const handleLoginEmailPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authInFlightRef.current) return;
    setMessage({ text: "", type: "" });

    const cleanEmail = loginIdentifier.trim().toLowerCase();
    if (isAdminEmail(cleanEmail)) {
      return setMessage({ 
        text: "System Conflict: Administrative accounts must exclusively authenticate via the dedicated Admin Gateway.", 
        type: "error" 
      });
    }

    if (!loginPassword) {
      return setMessage({ text: "Please enter your password.", type: "error" });
    }

    authInFlightRef.current = true;
    setLoading(true);
    isLoggingInRef.current = true;
    try {
      const cred = await signInWithEmailAndPassword(auth, cleanEmail, loginPassword);
      await handleSuccessfulLogin(cred.user, "password");
    } catch (error: any) {
      isLoggingInRef.current = false;
      console.error("[Email Login Error]:", error);
      setMessage({ text: toFriendlyAuthError(error, "Invalid login credentials."), type: "error" });
      setLoading(false);
    } finally {
      authInFlightRef.current = false;
    }
  };

  // ==========================================
  // REGISTRATION FLOW (DUAL OTP VERIFICATION)
  // ==========================================

  // Real-time pre-checks to notify users immediately if their email or mobile is already registered
  const handleCheckEmailAvailability = async (emailToCheck: string) => {
    const clean = emailToCheck.trim().toLowerCase();
    if (!clean.includes("@") || !clean.includes(".")) return;
    try {
      const res = await fetch("/api/auth/check-availability", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: clean })
      });
      const data = await res.json();
      if (!data.available) {
        setMessage({ text: data.error, type: "error" });
      }
    } catch (e) {}
  };

  const handleCheckPhoneAvailability = async (phoneToCheck: string) => {
    const digits = phoneToCheck.replace(/\D/g, "");
    if (digits.length < 10) return;
    try {
      const res = await fetch("/api/auth/check-availability", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: digits })
      });
      const data = await res.json();
      if (!data.available) {
        setMessage({ text: data.error, type: "error" });
      }
    } catch (e) {}
  };

  // Step 1 -> Step 2: Validate inputs and trigger both OTPs simultaneously
  const handleInitiateRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authInFlightRef.current) return;
    setMessage({ text: "", type: "" });

    if (fullName.trim().length < 2) {
      return setMessage({ text: "Please enter a valid full name (min 2 characters).", type: "error" });
    }

    const cleanEmail = regEmail.trim().toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(cleanEmail)) {
      return setMessage({ text: "Please enter a valid email address.", type: "error" });
    }

    const cleanPhone = normalizePhoneDigits(regPhone);
    if (!isValidIndianMobile(cleanPhone)) {
      return setMessage({ text: "Please enter a valid 10-digit mobile number (starting with 6–9).", type: "error" });
    }

    const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?~`])[\S]{8,}$/;
    if (!passwordRegex.test(regPassword)) {
      return setMessage({ 
        text: "Password must contain Upper Case, Lower Case, a Number, and a Special Character (min 8 chars).", 
        type: "error" 
      });
    }

    if (regPassword !== regConfirmPassword) {
      return setMessage({ text: "Passwords do not match.", type: "error" });
    }

    setLoading(true);
    isRegisteringRef.current = true;

    try {
      // 0. Pre-check: Detect whether email or mobile already exist in userbase before requesting OTPs
      const checkRes = await fetch("/api/auth/check-availability", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: cleanEmail,
          phone: cleanPhone
        })
      });
      const checkData = await checkRes.json();
      if (!checkData.available) {
        setLoading(false);
        isRegisteringRef.current = false;
        return setMessage({
          text: checkData.error || "An account is already connected with these details. Please sign in instead.",
          type: "error"
        });
      }

      // 1. Dispatch Email OTP first via server endpoint (also checks if email is already in use)
      const emailRes = await fetch("/api/auth/email-otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: cleanEmail,
          fullName: fullName.trim(),
          purpose: "signup"
        })
      });
      const emailData = await emailRes.json();
      if (!emailRes.ok || !emailData.success) {
        setLoading(false);
        isRegisteringRef.current = false;
        return setMessage({ text: emailData.error || "Failed to send email verification code.", type: "error" });
      }

      // 2. Dispatch Firebase Phone SMS OTP via signInWithPhoneNumber
      const formattedPhone = formatPhoneE164(cleanPhone);
      const verifier = getRecaptchaVerifier("recaptcha-container", true);
      const confirmResult = await signInWithPhoneNumber(auth, formattedPhone, verifier);

      setRegPhoneConfirmResult(confirmResult);
      setEmailCooldown(60);
      setPhoneCooldown(60);
      setRegStep("otp_verification");
      setMessage({ 
        text: "Verification codes dispatched to both your Mobile Number and Email Address.", 
        type: "success" 
      });
    } catch (err: any) {
      console.error("[Registration Init Error]:", err);
      isRegisteringRef.current = false;
      try {
        if (recaptchaVerifierRef.current) {
          recaptchaVerifierRef.current.clear();
          recaptchaVerifierRef.current = null;
        }
      } catch (e) {}

      let errMessage = err.message || "Failed to initiate verification codes.";
      if (err.code === "auth/invalid-phone-number") {
        errMessage = "Invalid mobile number. Please check your 10-digit number.";
      } else if (err.code === "auth/too-many-requests") {
        errMessage = "Too many SMS requests sent. Please wait before retrying.";
      } else if (err.code === "auth/quota-exceeded") {
        errMessage = "Daily SMS quota reached. Please try again later or contact support.";
      } else if (err.code === "auth/operation-not-allowed") {
        errMessage = "SMS verification temporarily unavailable for this region. Please contact support.";
      }
      setMessage({ text: errMessage, type: "error" });
    } finally {
      setLoading(false);
    }
  };

  // Resend Email OTP during Registration
  const handleResendEmailOtp = async () => {
    if (emailCooldown > 0 || emailSending) return;
    setEmailSending(true);
    setMessage({ text: "", type: "" });
    try {
      const res = await fetch("/api/auth/email-otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: regEmail.trim().toLowerCase(),
          fullName: fullName.trim(),
          purpose: "signup"
        })
      });
      const data = await res.json();
      if (data.success) {
        setEmailCooldown(60);
        setMessage({ text: "New verification code sent to your email.", type: "success" });
      } else {
        setMessage({ text: data.error || "Failed to resend email code.", type: "error" });
      }
    } catch (e: any) {
      setMessage({ text: e.message || "Error resending email OTP.", type: "error" });
    } finally {
      setEmailSending(false);
    }
  };

  // Resend SMS OTP during Registration
  const handleResendPhoneOtp = async () => {
    if (phoneCooldown > 0 || phoneSending) return;
    const currentGen = regGenRef.current;
    setPhoneSending(true);
    setMessage({ text: "", type: "" });
    try {
      const formattedPhone = formatPhoneE164(regPhone);
      const verifier = getRecaptchaVerifier("recaptcha-container", true);
      const confirmResult = await signInWithPhoneNumber(auth, formattedPhone, verifier);
      if (currentGen !== regGenRef.current) return;
      setRegPhoneConfirmResult(confirmResult);
      setPhoneCooldown(60);
      setMessage({ text: "New SMS code sent to your mobile number.", type: "success" });
    } catch (e: any) {
      if (currentGen !== regGenRef.current) return;
      try {
        if (recaptchaVerifierRef.current) {
          recaptchaVerifierRef.current.clear();
          recaptchaVerifierRef.current = null;
        }
      } catch (recaptchaErr) {}
      let resendErr = e.message || "Failed to resend SMS code.";
      if (e.code === "auth/too-many-requests") {
        resendErr = "Too many SMS requests sent. Please wait before retrying.";
      } else if (e.code === "auth/quota-exceeded") {
        resendErr = "Daily SMS quota reached. Please try again later.";
      } else if (e.code === "auth/operation-not-allowed") {
        resendErr = "SMS verification temporarily unavailable for this region.";
      }
      setMessage({ text: resendErr, type: "error" });
    } finally {
      if (currentGen === regGenRef.current) {
        setPhoneSending(false);
      }
    }
  };

  // Verify Email OTP
  const handleVerifyEmailOtp = async () => {
    if (emailOtp.trim().length !== 6) {
      return setMessage({ text: "Please enter the 6-digit email verification code.", type: "error" });
    }
    setEmailVerifying(true);
    setMessage({ text: "", type: "" });
    try {
      const res = await fetch("/api/auth/email-otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: regEmail.trim().toLowerCase(),
          otp: emailOtp.trim()
        })
      });
      const data = await res.json();
      if (data.success && data.verificationToken) {
        setEmailVerificationToken(data.verificationToken);
        setIsEmailVerified(true);
        setMessage({ text: "Email Address verified successfully! ✓", type: "success" });
      } else {
        setMessage({ text: data.error || "Incorrect email code.", type: "error" });
      }
    } catch (e: any) {
      setMessage({ text: e.message || "Verification request failed.", type: "error" });
    } finally {
      setEmailVerifying(false);
    }
  };

  // Verify Phone SMS OTP
  const handleVerifyPhoneOtp = async () => {
    if (phoneOtp.trim().length !== 6) {
      return setMessage({ text: "Please enter the 6-digit mobile SMS code.", type: "error" });
    }
    if (!regPhoneConfirmResult) {
      return setMessage({ text: "No active SMS verification session. Please resend code.", type: "error" });
    }
    const currentSeq = ++phoneVerifySeqRef.current;
    setPhoneVerifying(true);
    setMessage({ text: "", type: "" });
    try {
      const cred = await regPhoneConfirmResult.confirm(phoneOtp.trim());
      // Invalidate if a reset or tab change occurred while confirm was in-flight
      if (currentSeq !== phoneVerifySeqRef.current) {
        if (auth.currentUser) await signOut(auth);
        return;
      }

      // Guard: If this phone number already belongs to an existing account, block signup and redirect to Sign In
      const existingSnap = await getDoc(doc(db, "users", cred.user.uid)).catch(() => null);
      const hasOtherProvider = cred.user.providerData?.some((p) => p.providerId !== "phone");
      if (existingSnap?.exists() || Boolean(cred.user.email) || hasOtherProvider) {
        await handleResetRegistrationState();
        setIsLogin(true);
        setMessage({
          text: "An account is already connected with this mobile number. Please sign in instead.",
          type: "error",
        });
        return;
      }

      setIsPhoneVerified(true);
      setMessage({ text: "Mobile Number verified successfully! ✓", type: "success" });
    } catch (e: any) {
      console.error("[Phone Verify Error]:", e);
      setMessage({ text: toFriendlyAuthError(e, "Incorrect SMS verification code. Please check and try again."), type: "error" });
    } finally {
      setPhoneVerifying(false);
    }
  };

  // Finalize Registration (Both OTPs verified!)
  const handleCompleteRegistration = async () => {
    if (!isEmailVerified || !isPhoneVerified) {
      return setMessage({ 
        text: "Both Mobile SMS OTP and Email OTP must be verified to create your account.", 
        type: "error" 
      });
    }

    if (!auth.currentUser) {
      return setMessage({
        text: "Mobile verification session lost. Please re-verify your mobile number.",
        type: "error"
      });
    }

    setLoading(true);
    setMessage({ text: "", type: "" });

    try {
      const cleanEmail = regEmail.trim().toLowerCase();
      const cleanPhone = regPhone.trim().replace(/\D/g, "");
      const user = auth.currentUser;

      // 1. Link email and password to this phone-authenticated user if not already linked
      const hasEmailProvider = user.providerData.some((p) => p.providerId === "password");
      if (!hasEmailProvider) {
        const emailCred = EmailAuthProvider.credential(cleanEmail, regPassword);
        await linkWithCredential(user, emailCred);
      }

      // 2. Complete server-side verification and Firestore setup
      const idToken = await user.getIdToken(true);
      const completeRes = await fetch("/api/auth/complete-signup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${idToken}`
        },
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: cleanEmail,
          phoneNumber: cleanPhone,
          city: regCity.trim(),
          emailVerificationToken: emailVerificationToken
        })
      });

      const completeData = await completeRes.json();
      if (!completeRes.ok || !completeData.success) {
        const errorText = completeData.error || "Failed to finalize account profile on server.";
        // If email verification expired, allow easy renewal without re-creating account
        if (
          errorText.toLowerCase().includes("email") || 
          errorText.toLowerCase().includes("token") || 
          errorText.toLowerCase().includes("expired")
        ) {
          setIsEmailVerified(false);
          setEmailVerificationToken("");
        }
        throw new Error(errorText);
      }

      // 3. Issue trusted device token & log signup event
      await issueTrustedDeviceToken(user);
      await recordAuthLog({
        userId: user.uid,
        email: cleanEmail,
        fullName: fullName.trim(),
        action: "signup",
        method: "password"
      });

      isRegisteringRef.current = false;
      setMessage({ text: "Account created and verified successfully! Accessing workspace...", type: "success" });
      setTimeout(() => {
        window.location.href = "/dashboard";
      }, 1000);
    } catch (err: any) {
      console.error("[Finalize Registration Error]:", err);
      let errMessage = err.message || "Failed to complete account creation.";
      if (err.code === "auth/email-already-in-use") {
        errMessage = "An account with this email already exists. Please sign in instead.";
      } else if (err.code === "auth/credential-already-in-use") {
        errMessage = "This email or phone number is already associated with another account.";
      }
      setMessage({ text: errMessage, type: "error" });
      setLoading(false);
    }
  };

  // Reset registration state cleanly
  const handleResetRegistrationState = async () => {
    regGenRef.current++;
    phoneVerifySeqRef.current++;
    setRegStep("form");
    setIsEmailVerified(false);
    setIsPhoneVerified(false);
    setEmailVerificationToken("");
    setEmailOtp("");
    setPhoneOtp("");
    setRegPhoneConfirmResult(null);
    isRegisteringRef.current = false;
    setMessage({ text: "", type: "" });
    if (auth.currentUser) {
      try {
        await signOut(auth);
      } catch (e) {}
    }
  };

  // Google OAuth Login
  const handleGoogleLogin = async () => {
    if (authInFlightRef.current) return;
    authInFlightRef.current = true;
    setLoading(true);
    isLoggingInRef.current = true;
    setMessage({ text: "", type: "" });
    try {
      const provider = new GoogleAuthProvider();
      try {
        const { user } = await signInWithPopup(auth, provider);
        await handleSuccessfulLogin(user, "google");
      } catch (popupError: any) {
        if (
          popupError.code === "auth/popup-blocked" ||
          popupError.code === "auth/operation-not-supported-in-this-environment" ||
          /ipad|iphone|ipod|android/i.test(navigator.userAgent)
        ) {
          await signInWithRedirect(auth, provider);
        } else if (popupError.code === "auth/popup-closed-by-user") {
          // User intentionally closed the popup — do not redirect
          setLoading(false);
          isLoggingInRef.current = false;
          return;
        } else {
          throw popupError;
        }
      }
    } catch (error: any) {
      isLoggingInRef.current = false;
      console.error("[Google Login Error]:", error);
      setMessage({ text: toFriendlyAuthError(error, "Google sign-in failed. Please try again."), type: "error" });
      setLoading(false);
    } finally {
      authInFlightRef.current = false;
    }
  };

  // Forgot Password
  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!forgotPasswordEmail) {
      return setMessage({ text: "Please enter your registered email address.", type: "error" });
    }
    setLoading(true);
    setMessage({ text: "", type: "" });
    try {
      const redirectUrl = typeof window !== "undefined" ? `${window.location.origin}/login` : "https://prepassist.in/login";
      await sendPasswordResetEmail(auth, forgotPasswordEmail.trim().toLowerCase(), {
        url: redirectUrl
      });
      setMessage({ 
        text: "If this email is registered, a password recovery link has been dispatched.", 
        type: "success" 
      });
    } catch (error: any) {
      setMessage({ text: error.message, type: "error" });
    } finally {
      setLoading(false);
    }
  };

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-[#020617] flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-10 h-10 border-4 border-indigo-500/30 border-t-indigo-500 rounded-full animate-spin" />
          <p className="text-white/40 text-sm font-medium tracking-widest uppercase">Verifying session...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#020617] flex font-sans overflow-hidden">
      {/* Hidden reCAPTCHA container for Phone Auth */}
      <div id="recaptcha-container"></div>

      {/* LEFT MARKETING PANEL (Desktop Only) */}
      <div className="hidden lg:flex w-1/2 relative flex-col justify-between overflow-hidden shadow-[20px_0_50px_rgba(0,0,0,0.5)] z-20">
        <div className="absolute inset-0 z-0">
          <Image 
            src="/ai_upsc_marketing.png"
            sizes="(max-width: 768px) 100vw, 50vw"
            alt="AI UPSC Ecosystem Platform Architecture"
            fill 
            className={`object-cover transition-all duration-[3000ms] ${isLogin ? "scale-100 opacity-20" : "scale-105 opacity-40"}`}
            priority
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#020617] via-[#020617]/70 to-[#020617]/10" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#020617] via-[#020617]/20 to-transparent" />
        </div>

        <div className="relative z-10 p-16 h-full flex flex-col justify-between max-w-2xl">
          <Link href="/" className="inline-block bg-white p-2 rounded-xl w-32 hover:scale-105 transition-transform shadow-[0_0_30px_rgba(255,255,255,0.1)]">
            <Image src="/1024x1024.png" unoptimized alt="PrepAssist Logo" width={100} height={100} className="object-contain" priority />
          </Link>

          <AnimatePresence mode="wait">
            <motion.div 
              key={isLogin ? "login" : "register"}
              initial={{ opacity: 0, x: -30 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 30 }}
              transition={{ duration: 0.5, ease: "easeOut" }}
              className="mt-auto mb-16"
            >
              <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/5 border border-white/10 text-[10px] font-black tracking-widest text-sky-400 mb-6 backdrop-blur-md uppercase shadow-lg">
                {isLogin ? "Secure Core Access Required" : "Dual-Verified Identity Network"}
              </div>
              
              <h1 className="text-5xl font-black text-white leading-[1.1] mb-6 tracking-tighter drop-shadow-2xl">
                {isForgotPassword ? (
                  <>Recover your <span className="text-transparent bg-clip-text bg-gradient-to-r from-red-400 to-orange-400">access.</span></>
                ) : isLogin ? (
                  <>Resume your <span className="text-transparent bg-clip-text bg-gradient-to-r from-sky-400 to-indigo-400">mastery.</span></>
                ) : (
                  <>Add the <span className="text-transparent bg-clip-text bg-gradient-to-r from-emerald-400 to-sky-400">Power of AI</span> to your UPSC prep.</>
                )}
              </h1>
              
              <p className="text-lg text-white/60 font-medium leading-relaxed drop-shadow-md">
                {isForgotPassword ? (
                  "Initiate secure recovery protocols for your identity. Access instructions will be dispatched to your registered relay."
                ) : isLogin ? (
                  "Sign in effortlessly with either your registered Email Address or Mobile Number OTP. Access your True-RAG notes, Mains evaluation, and question banks."
                ) : (
                  "Every aspirant account is verified with both SMS and Email security keys, ensuring an authentic, dedicated ecosystem for serious civil services preparation."
                )}
              </p>

              {!isLogin && (
                <motion.div 
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.2 }}
                  className="mt-10 grid grid-cols-2 gap-4"
                >
                  <div className="p-5 rounded-2xl bg-white/5 border border-white/10 backdrop-blur-md hover:bg-white/10 transition-colors">
                    <BrainCircuit className="w-8 h-8 text-emerald-400 mb-3" />
                    <h4 className="text-white font-bold mb-1 text-sm">True-RAG Architecture</h4>
                    <p className="text-white/40 text-xs font-medium">Extract exact historical context dynamically pulled from live Vector databases absolutely without hallucination.</p>
                  </div>
                  <div className="p-5 rounded-2xl bg-white/5 border border-white/10 backdrop-blur-md hover:bg-white/10 transition-colors">
                    <Target className="w-8 h-8 text-sky-400 mb-3" />
                    <h4 className="text-white font-bold mb-1 text-sm">Adaptive Formations</h4>
                    <p className="text-white/40 text-xs font-medium">Auto-generate hyper-accurate multi-difficulty MCQ layers testing specifically exactly on parameters you missed.</p>
                  </div>
                </motion.div>
              )}
            </motion.div>
          </AnimatePresence>

          <div className="flex items-center gap-4 text-[10px] font-black text-white/30 uppercase tracking-widest">
            <span>&copy; 2026 PREPASSIST V2</span>
            <div className="w-1 h-1 rounded-full bg-white/20" />
            <span>ENGINEERED FOR EXCELLENCE</span>
          </div>
        </div>
      </div>

      {/* RIGHT AUTHENTICATION PANEL */}
      <div className="w-full lg:w-1/2 flex items-center justify-center relative p-6 h-screen overflow-y-auto custom-scrollbar">
        <div className="lg:hidden absolute top-[-10%] -left-32 w-[600px] h-[600px] bg-indigo-500/10 rounded-full mix-blend-screen filter blur-[100px] pointer-events-none fixed" />
        <div className="lg:hidden absolute bottom-[-10%] -right-32 w-[600px] h-[600px] bg-sky-500/10 rounded-full mix-blend-screen filter blur-[100px] pointer-events-none fixed" />

        <motion.div 
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.5 }}
          className="w-full max-w-md p-8 glass rounded-3xl z-10 border border-white/5 shadow-[0_0_50px_rgba(0,0,0,0.5)] backdrop-blur-2xl bg-[#0a0f1c]/80 my-auto"
        >
          {/* Header Mobile */}
          <div className="flex flex-col items-center mb-8 lg:hidden">
            <div className="bg-white p-2 rounded-xl mb-4 shadow-[0_0_20px_rgba(255,255,255,0.1)]">
              <Image src="/1024x1024.png" unoptimized alt="PrepAssist Branding" width={80} height={80} className="object-contain" priority />
            </div>
            <h2 className="text-2xl font-black text-white mb-1 tracking-tight">
              {googleOnboardingUser
                ? "Verify Mobile Number"
                : isForgotPassword
                  ? "Reset Password"
                  : isLogin
                    ? "Welcome Back"
                    : regStep === "form"
                      ? "Register Account"
                      : "Verify Both OTPs"}
            </h2>
          </div>

          {/* Header Desktop */}
          <div className="hidden lg:block mb-6">
            <h2 className="text-3xl font-black text-white mb-2 tracking-tight">
              {googleOnboardingUser
                ? "Complete Your Profile"
                : isForgotPassword
                  ? "Reset Password"
                  : isLogin
                    ? "Sign In"
                    : regStep === "form"
                      ? "Register Account"
                      : "Verify Both OTPs"}
            </h2>
            <p className="text-white/40 text-xs font-medium">
              {googleOnboardingUser
                ? "Google email verified. Enter your details and verify your mobile number via SMS OTP to continue."
                : isForgotPassword
                  ? "Enter your email to request a secure reset link."
                  : isLogin
                    ? "Enter your Mobile Number or Email below. The system automatically detects your identifier."
                    : regStep === "form"
                      ? "Both SMS OTP & Email OTP verification are required to activate your account."
                      : "Verify codes sent to your mobile and email to complete account setup."}
            </p>
          </div>

          {/* ========================================================= */}
          {/* 0. GOOGLE ONBOARDING VIEW: USER DETAILS + SMS OTP          */}
          {/* ========================================================= */}
          {googleOnboardingUser && (
            <div className="space-y-4">
              {/* Verified Google Email Badge */}
              <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Mail className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="text-xs font-medium text-white/80 truncate">{googleOnboardingUser.email}</span>
                </div>
                <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-emerald-400 bg-emerald-500/20 px-2 py-0.5 rounded-md shrink-0">
                  <CheckCircle2 className="w-3 h-3" /> Google Verified
                </span>
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase tracking-widest text-white/50 mb-1.5 ml-1">
                  Full Name *
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                    <User className="h-4 w-4 text-white/30" />
                  </div>
                  <input
                    type="text"
                    value={googleName}
                    onChange={(e) => setGoogleName(e.target.value)}
                    disabled={googlePhoneStep === "otp" || googleSending || googleVerifying}
                    className="w-full pl-10 pr-4 py-3 bg-black/40 border border-white/10 rounded-xl text-white text-sm placeholder-white/30 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 disabled:opacity-50"
                    placeholder="Shruti Sharma"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase tracking-widest text-white/50 mb-1.5 ml-1">
                  City / State (Optional)
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                    <MapPin className="h-4 w-4 text-white/30" />
                  </div>
                  <input
                    type="text"
                    value={googleCity}
                    onChange={(e) => setGoogleCity(e.target.value)}
                    disabled={googlePhoneStep === "otp" || googleSending || googleVerifying}
                    className="w-full pl-10 pr-4 py-3 bg-black/40 border border-white/10 rounded-xl text-white text-sm placeholder-white/30 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 disabled:opacity-50"
                    placeholder="New Delhi"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5 ml-1">
                  <label className="text-[10px] font-black uppercase tracking-widest text-white/50">
                    10-Digit Mobile Number *
                  </label>
                  {googlePhoneStep === "otp" && (
                    <button
                      type="button"
                      onClick={() => {
                        setGooglePhoneStep("input");
                        setGooglePhoneOtp("");
                        setMessage({ text: "", type: "" });
                      }}
                      className="text-[10px] font-bold text-indigo-400 hover:text-indigo-300"
                    >
                      Change Number
                    </button>
                  )}
                </div>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                    <Phone className="h-4 w-4 text-emerald-400" />
                  </div>
                  <input
                    type="tel"
                    maxLength={10}
                    value={googlePhone}
                    onChange={(e) => setGooglePhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                    disabled={googlePhoneStep === "otp" || googleSending || googleVerifying}
                    className="w-full pl-10 pr-4 py-3 bg-black/40 border border-white/10 rounded-xl text-white text-sm placeholder-white/30 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 disabled:opacity-50"
                    placeholder="9876543210"
                    required
                  />
                </div>
              </div>

              {googlePhoneStep === "input" ? (
                <button
                  type="button"
                  onClick={handleGoogleSendPhoneOtp}
                  disabled={googleSending || !googleName.trim() || googlePhone.replace(/\D/g, "").length !== 10}
                  className="w-full py-3.5 bg-gradient-to-r from-emerald-500 to-sky-500 hover:from-emerald-600 hover:to-sky-600 text-white rounded-xl font-bold text-sm transition-all flex items-center justify-center gap-2 disabled:opacity-50 shadow-[0_0_20px_rgba(16,185,129,0.3)]"
                >
                  {googleSending ? <Loader2 className="w-5 h-5 animate-spin" /> : <>Send Mobile SMS OTP <ArrowRight className="w-4 h-4" /></>}
                </button>
              ) : (
                <form onSubmit={handleGoogleVerifyAndComplete} className="space-y-3">
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-widest text-emerald-400 mb-1.5 ml-1">
                      6-Digit SMS Verification Code
                    </label>
                    <input
                      type="text"
                      maxLength={6}
                      value={googlePhoneOtp}
                      onChange={(e) => setGooglePhoneOtp(e.target.value.replace(/\D/g, ""))}
                      className="w-full px-4 py-3 bg-black/40 border border-emerald-500/30 rounded-xl text-white text-center font-mono text-lg tracking-[0.5em] focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                      placeholder="••••••"
                      autoFocus
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={googleVerifying || googlePhoneOtp.length !== 6}
                    className="w-full py-3.5 bg-gradient-to-r from-emerald-500 to-sky-500 hover:from-emerald-600 hover:to-sky-600 text-white rounded-xl font-black text-sm transition-all flex items-center justify-center gap-2 disabled:opacity-40 shadow-[0_0_25px_rgba(16,185,129,0.4)]"
                  >
                    {googleVerifying ? <Loader2 className="w-5 h-5 animate-spin" /> : <>Verify OTP & Complete Setup <ArrowRight className="w-4 h-4" /></>}
                  </button>

                  <div className="flex items-center justify-between text-[11px] text-white/40 pt-1">
                    <span>Didn&apos;t receive SMS?</span>
                    <button
                      type="button"
                      onClick={handleGoogleSendPhoneOtp}
                      disabled={googlePhoneCooldown > 0 || googleSending}
                      className="font-bold text-emerald-400 hover:text-emerald-300 disabled:opacity-40"
                    >
                      {googlePhoneCooldown > 0 ? `Resend in ${googlePhoneCooldown}s` : "Resend SMS"}
                    </button>
                  </div>
                </form>
              )}

              {message.text && (
                <div className={`p-3.5 border rounded-xl text-xs font-medium ${message.type === "error" ? "bg-red-500/10 border-red-500/20 text-red-400" : "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"}`}>
                  {message.text}
                </div>
              )}

              <button
                type="button"
                onClick={handleCancelGoogleOnboarding}
                disabled={googleSending || googleVerifying}
                className="w-full py-2 text-center text-xs font-bold text-white/40 hover:text-white transition-colors"
              >
                Cancel &amp; Use Another Account
              </button>
            </div>
          )}

          {/* ========================================================= */}
          {/* 1. FORGOT PASSWORD VIEW                                  */}
          {/* ========================================================= */}
          {!googleOnboardingUser && isForgotPassword && (
            <form onSubmit={handleForgotPassword} className="space-y-4">
              <div>
                <label className="block text-[10px] font-black uppercase tracking-widest text-white/50 mb-2 ml-1">
                  Registered Email Address
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                    <Mail className="h-4 w-4 text-white/30" />
                  </div>
                  <input 
                    type="email" 
                    value={forgotPasswordEmail}
                    onChange={(e) => setForgotPasswordEmail(e.target.value)}
                    className="w-full pl-11 pr-4 py-3.5 bg-black/40 border border-white/10 rounded-xl text-white text-sm placeholder-white/30 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-colors"
                    placeholder="ias.scholar@example.com"
                    required
                  />
                </div>
              </div>

              {message.text && (
                <div className={`p-3.5 border rounded-xl text-xs font-medium ${message.type === "error" ? "bg-red-500/10 border-red-500/20 text-red-400" : "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"}`}>
                  {message.text}
                </div>
              )}

              <button 
                type="submit" 
                disabled={loading}
                className="w-full py-3.5 bg-gradient-to-r from-indigo-500 to-sky-500 hover:from-indigo-600 hover:to-sky-600 text-white rounded-xl font-bold text-sm transition-all flex items-center justify-center gap-2 disabled:opacity-50 shadow-lg"
              >
                {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <>Send Reset Link <ArrowRight className="w-4 h-4" /></>}
              </button>

              <button 
                type="button" 
                onClick={() => { setIsForgotPassword(false); setMessage({ text: "", type: "" }); }}
                className="w-full py-2 text-center text-xs font-bold text-white/50 hover:text-white transition-colors"
              >
                Return to Login
              </button>
            </form>
          )}

          {/* ========================================================= */}
          {/* 2. LOGIN VIEW: SINGLE INPUT BOX IDENTIFIER               */}
          {/* ========================================================= */}
          {!googleOnboardingUser && isLogin && !isForgotPassword && (
            <div className="space-y-4">
              {/* Single Input Box */}
              <div>
                <div className="flex items-center justify-between mb-2 ml-1">
                  <label className="text-[10px] font-black uppercase tracking-widest text-white/50">
                    Email or Mobile Number
                  </label>
                </div>

                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                    {detectedType === "phone" ? (
                      <Phone className="h-4 w-4 text-emerald-400" />
                    ) : (
                      <Mail className="h-4 w-4 text-white/30" />
                    )}
                  </div>
                  <input 
                    type="text"
                    value={loginIdentifier}
                    onChange={(e) => {
                      setLoginIdentifier(e.target.value);
                      if (loginPhoneStep === "otp") setLoginPhoneStep("input");
                      setMessage({ text: "", type: "" });
                    }}
                    disabled={loading || loginPhoneStep === "otp"}
                    className="w-full pl-11 pr-4 py-3.5 bg-black/40 border border-white/10 rounded-xl text-white text-sm placeholder-white/30 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-colors disabled:opacity-50"
                    placeholder="Enter 10-digit mobile or email address"
                    required
                  />
                </div>
              </div>

              {/* BRANCH A: MOBILE NUMBER DETECTED -> SMS OTP LOGIN */}
              {detectedType === "phone" && (
                <div className="space-y-4 pt-1">
                  {loginPhoneStep === "input" && (
                    <button 
                      type="button" 
                      onClick={handleLoginSendSmsOtp}
                      disabled={loading || loginIdentifier.replace(/\D/g, "").length < 10}
                      className="w-full py-3.5 bg-gradient-to-r from-emerald-500 to-sky-500 hover:from-emerald-600 hover:to-sky-600 text-white rounded-xl font-bold text-sm transition-all flex items-center justify-center gap-2 group disabled:opacity-50 shadow-[0_0_20px_rgba(16,185,129,0.3)]"
                    >
                      {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : (
                        <>Send Login SMS OTP <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" /></>
                      )}
                    </button>
                  )}

                  {loginPhoneStep === "otp" && (
                    <form onSubmit={handleLoginVerifySmsOtp} className="space-y-3">
                      <div>
                        <div className="flex items-center justify-between mb-1.5 ml-1">
                          <label className="text-[10px] font-black uppercase tracking-widest text-emerald-400">
                            6-Digit SMS Code
                          </label>
                          <button 
                            type="button"
                            onClick={() => { setLoginPhoneStep("input"); setLoginPhoneOtp(""); }}
                            className="text-[10px] font-bold text-white/40 hover:text-white transition-colors"
                          >
                            Change Number
                          </button>
                        </div>
                        <div className="relative">
                          <input 
                            type="text" 
                            maxLength={6}
                            value={loginPhoneOtp}
                            onChange={(e) => setLoginPhoneOtp(e.target.value.replace(/\D/g, ""))}
                            className="w-full px-4 py-3.5 bg-black/40 border border-emerald-500/40 rounded-xl text-white text-center font-mono text-xl tracking-[0.5em] focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                            placeholder="••••••"
                            autoFocus
                            required
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-xs text-white/50 px-1">
                        <span>Didn't receive SMS?</span>
                        <button
                          type="button"
                          onClick={handleLoginSendSmsOtp}
                          disabled={loginCooldown > 0 || loading}
                          className="font-bold text-indigo-400 hover:text-indigo-300 disabled:opacity-40"
                        >
                          {loginCooldown > 0 ? `Resend in ${loginCooldown}s` : "Resend SMS"}
                        </button>
                      </div>

                      <button 
                        type="submit" 
                        disabled={loading || loginPhoneOtp.length !== 6}
                        className="w-full py-3.5 bg-gradient-to-r from-emerald-500 to-sky-500 hover:from-emerald-600 hover:to-sky-600 text-white rounded-xl font-bold text-sm transition-all flex items-center justify-center gap-2 disabled:opacity-50 shadow-[0_0_20px_rgba(16,185,129,0.3)]"
                      >
                        {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : (
                          <>Verify & Sign In <ArrowRight className="w-4 h-4" /></>
                        )}
                      </button>
                    </form>
                  )}
                </div>
              )}

              {/* BRANCH B: EMAIL ADDRESS DETECTED -> PASSWORD LOGIN */}
              {detectedType === "email" && (
                <form onSubmit={handleLoginEmailPassword} className="space-y-4 pt-1">
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-widest text-white/50 mb-2 ml-1">
                      Account Password
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                        <Lock className="h-4 w-4 text-white/30" />
                      </div>
                      <input 
                        type={showLoginPassword ? "text" : "password"} 
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        className="w-full pl-11 pr-12 py-3.5 bg-black/40 border border-white/10 rounded-xl text-white text-sm placeholder-white/30 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-colors"
                        placeholder="••••••••••••"
                        required
                      />
                      <button 
                        type="button"
                        onClick={() => setShowLoginPassword(!showLoginPassword)}
                        className="absolute inset-y-0 right-0 pr-4 flex items-center text-white/30 hover:text-white/60 transition-colors"
                        tabIndex={-1}
                      >
                        {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    <div className="flex justify-end mt-2">
                      <button 
                        type="button" 
                        onClick={() => { 
                          setIsForgotPassword(true); 
                          if (detectedType === "email" && loginIdentifier.trim().includes("@")) {
                            setForgotPasswordEmail(loginIdentifier.trim());
                          }
                          setMessage({ text: "", type: "" }); 
                        }}
                        className="text-[10px] text-white/40 hover:text-white/80 transition-colors uppercase font-bold tracking-widest"
                      >
                        Forgot Password?
                      </button>
                    </div>
                  </div>

                  <button 
                    type="submit" 
                    disabled={loading || !loginIdentifier.trim() || !loginPassword}
                    className="w-full py-3.5 bg-gradient-to-r from-indigo-500 to-sky-500 hover:from-indigo-600 hover:to-sky-600 text-white rounded-xl font-bold text-sm transition-all flex items-center justify-center gap-2 disabled:opacity-50 shadow-[0_0_20px_rgba(99,102,241,0.3)]"
                  >
                    {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : (
                      <>Secure Sign In <ArrowRight className="w-4 h-4" /></>
                    )}
                  </button>
                </form>
              )}

              {/* Message Banner */}
              {message.text && (
                <div className={`p-3.5 border rounded-xl text-xs font-medium ${message.type === "error" ? "bg-red-500/10 border-red-500/20 text-red-400" : "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"}`}>
                  {message.text}
                </div>
              )}
            </div>
          )}

          {/* ========================================================= */}
          {/* 3. REGISTRATION VIEW: DUAL OTP VERIFICATION (EMAIL + SMS) */}
          {/* ========================================================= */}
          {!googleOnboardingUser && !isLogin && !isForgotPassword && (
            <div>
              {/* STAGE A: Input Form Details */}
              {regStep === "form" && (
                <form onSubmit={handleInitiateRegistration} className="space-y-3.5">
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-widest text-white/50 mb-1.5 ml-1">
                      Full Name *
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                        <User className="h-4 w-4 text-white/30" />
                      </div>
                      <input 
                        type="text" 
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        disabled={loading}
                        className="w-full pl-10 pr-3.5 py-3 bg-black/40 border border-white/10 rounded-xl text-white text-sm placeholder-white/30 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 disabled:opacity-50"
                        placeholder="e.g. Shruti Sharma"
                        required
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-widest text-white/50 mb-1.5 ml-1">
                      Email Address (Will be verified via OTP) *
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                        <Mail className="h-4 w-4 text-white/30" />
                      </div>
                      <input 
                        type="email" 
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        onBlur={() => handleCheckEmailAvailability(regEmail)}
                        disabled={loading}
                        className="w-full pl-10 pr-3.5 py-3 bg-black/40 border border-white/10 rounded-xl text-white text-sm placeholder-white/30 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 disabled:opacity-50"
                        placeholder="scholar@example.com"
                        required
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-black uppercase tracking-widest text-white/50 mb-1.5 ml-1">
                        Mobile (SMS OTP) *
                      </label>
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                          <Phone className="h-4 w-4 text-white/30" />
                        </div>
                        <input 
                          type="tel" 
                          maxLength={14}
                          value={regPhone}
                          onChange={(e) => {
                            let val = e.target.value.replace(/\D/g, "");
                            if (val.length === 12 && val.startsWith("91")) val = val.slice(2);
                            if (val.length === 11 && val.startsWith("0")) val = val.slice(1);
                            setRegPhone(val.slice(0, 10));
                          }}
                          onBlur={() => handleCheckPhoneAvailability(regPhone)}
                          disabled={loading}
                          className="w-full pl-9 pr-2.5 py-3 bg-black/40 border border-white/10 rounded-xl text-white text-sm placeholder-white/30 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 disabled:opacity-50"
                          placeholder="9876543210"
                          required
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] font-black uppercase tracking-widest text-white/50 mb-1.5 ml-1">
                        City
                      </label>
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                          <MapPin className="h-4 w-4 text-white/30" />
                        </div>
                        <input 
                          type="text" 
                          value={regCity}
                          onChange={(e) => setRegCity(e.target.value)}
                          disabled={loading}
                          className="w-full pl-9 pr-2.5 py-3 bg-black/40 border border-white/10 rounded-xl text-white text-sm placeholder-white/30 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 disabled:opacity-50"
                          placeholder="New Delhi"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-widest text-white/50 mb-1.5 ml-1">
                      Create Password *
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                        <Lock className="h-4 w-4 text-white/30" />
                      </div>
                      <input 
                        type={showRegPassword ? "text" : "password"} 
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        disabled={loading}
                        className="w-full pl-10 pr-10 py-3 bg-black/40 border border-white/10 rounded-xl text-white text-sm placeholder-white/30 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 disabled:opacity-50"
                        placeholder="••••••••••••"
                        required
                      />
                      <button 
                        type="button"
                        onClick={() => setShowRegPassword(!showRegPassword)}
                        disabled={loading}
                        className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-white/30 hover:text-white/60 disabled:opacity-50"
                        tabIndex={-1}
                      >
                        {showRegPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-widest text-white/50 mb-1.5 ml-1">
                      Confirm Password *
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                        <Lock className="h-4 w-4 text-white/30" />
                      </div>
                      <input 
                        type={showRegConfirmPassword ? "text" : "password"} 
                        value={regConfirmPassword}
                        onChange={(e) => setRegConfirmPassword(e.target.value)}
                        disabled={loading}
                        className="w-full pl-10 pr-10 py-3 bg-black/40 border border-white/10 rounded-xl text-white text-sm placeholder-white/30 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 disabled:opacity-50"
                        placeholder="••••••••••••"
                        required
                      />
                      <button 
                        type="button"
                        onClick={() => setShowRegConfirmPassword(!showRegConfirmPassword)}
                        className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-white/30 hover:text-white/60"
                        tabIndex={-1}
                      >
                        {showRegConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="p-3 bg-white/5 border border-white/10 rounded-xl text-[11px] text-white/60">
                    <p className="font-bold text-emerald-400 text-[10px] uppercase tracking-wider mb-1">
                      Password Requirements:
                    </p>
                    <p>8+ characters with Upper & Lowercase, Number, and Special character (@$!%*?&#).</p>
                  </div>

                  {message.text && (
                    <div className={`p-3 border rounded-xl text-xs font-medium ${message.type === "error" ? "bg-red-500/10 border-red-500/20 text-red-400" : "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"}`}>
                      {message.text}
                    </div>
                  )}

                  <button 
                    type="submit" 
                    disabled={loading}
                    className="w-full py-3.5 mt-2 bg-gradient-to-r from-indigo-500 to-sky-500 hover:from-indigo-600 hover:to-sky-600 text-white rounded-xl font-bold text-sm transition-all flex items-center justify-center gap-2 group disabled:opacity-50 shadow-[0_0_20px_rgba(99,102,241,0.3)]"
                  >
                    {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : (
                      <>Verify Mobile & Email OTPs <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" /></>
                    )}
                  </button>
                </form>
              )}

              {/* STAGE B: Dual OTP Verification Screen */}
              {regStep === "otp_verification" && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between pb-2 border-b border-white/5">
                    <button 
                      type="button"
                      onClick={handleResetRegistrationState}
                      disabled={phoneVerifying || emailVerifying || loading || phoneSending || emailSending}
                      className="text-xs font-bold text-white/50 hover:text-white flex items-center gap-1 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" /> Edit Information
                    </button>
                    <span className="text-[10px] uppercase font-black tracking-widest text-indigo-400">
                      Step 2 of 2
                    </span>
                  </div>

                  {/* 1. Mobile SMS OTP Box */}
                  <div className={`p-4 rounded-2xl border transition-all ${isPhoneVerified ? "bg-emerald-500/10 border-emerald-500/30" : "bg-white/5 border-white/10"}`}>
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <Smartphone className={`w-4 h-4 ${isPhoneVerified ? "text-emerald-400" : "text-indigo-400"}`} />
                        <span className="text-xs font-bold text-white">1. Mobile SMS OTP</span>
                      </div>
                      {isPhoneVerified ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-emerald-400 bg-emerald-500/20 px-2 py-0.5 rounded-md">
                          <CheckCircle2 className="w-3 h-3" /> Verified
                        </span>
                      ) : (
                        <span className="text-[10px] font-mono text-white/40 truncate max-w-[140px]">
                          +91 {regPhone}
                        </span>
                      )}
                    </div>

                    {!isPhoneVerified ? (
                      <div className="space-y-2 mt-3">
                        <div className="flex gap-2">
                          <input 
                            type="text" 
                            maxLength={6}
                            value={phoneOtp}
                            onChange={(e) => setPhoneOtp(e.target.value.replace(/\D/g, ""))}
                            placeholder="6-digit SMS code"
                            className="flex-1 px-3 py-2 bg-black/40 border border-white/10 rounded-xl text-white text-sm text-center font-mono tracking-widest focus:outline-none focus:border-indigo-500"
                          />
                          <button 
                            type="button"
                            onClick={handleVerifyPhoneOtp}
                            disabled={phoneVerifying || phoneOtp.length !== 6}
                            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs rounded-xl disabled:opacity-40"
                          >
                            {phoneVerifying ? <Loader2 className="w-4 h-4 animate-spin" /> : "Verify"}
                          </button>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-white/40 pt-1">
                          <span>Didn't get SMS?</span>
                          <button
                            type="button"
                            onClick={handleResendPhoneOtp}
                            disabled={phoneCooldown > 0 || phoneSending}
                            className="font-bold text-indigo-400 hover:text-indigo-300 disabled:opacity-40"
                          >
                            {phoneCooldown > 0 ? `Resend in ${phoneCooldown}s` : "Resend SMS"}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="text-[11px] text-emerald-400/80 mt-1">
                        Mobile number +91 {regPhone} verified with Firebase SMS key.
                      </p>
                    )}
                  </div>

                  {/* 2. Email OTP Box */}
                  <div className={`p-4 rounded-2xl border transition-all ${isEmailVerified ? "bg-emerald-500/10 border-emerald-500/30" : "bg-white/5 border-white/10"}`}>
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <Mail className={`w-4 h-4 ${isEmailVerified ? "text-emerald-400" : "text-sky-400"}`} />
                        <span className="text-xs font-bold text-white">2. Email OTP</span>
                      </div>
                      {isEmailVerified ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-emerald-400 bg-emerald-500/20 px-2 py-0.5 rounded-md">
                          <CheckCircle2 className="w-3 h-3" /> Verified
                        </span>
                      ) : (
                        <span className="text-[10px] font-mono text-white/40 truncate max-w-[140px]">
                          {regEmail}
                        </span>
                      )}
                    </div>

                    {!isEmailVerified ? (
                      <div className="space-y-2 mt-3">
                        <div className="flex gap-2">
                          <input 
                            type="text" 
                            maxLength={6}
                            value={emailOtp}
                            onChange={(e) => setEmailOtp(e.target.value.replace(/\D/g, ""))}
                            placeholder="6-digit Email code"
                            className="flex-1 px-3 py-2 bg-black/40 border border-white/10 rounded-xl text-white text-sm text-center font-mono tracking-widest focus:outline-none focus:border-sky-500"
                          />
                          <button 
                            type="button"
                            onClick={handleVerifyEmailOtp}
                            disabled={emailVerifying || emailOtp.length !== 6}
                            className="px-4 py-2 bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs rounded-xl disabled:opacity-40"
                          >
                            {emailVerifying ? <Loader2 className="w-4 h-4 animate-spin" /> : "Verify"}
                          </button>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-white/40 pt-1">
                          <span>Didn't get email? Check spam.</span>
                          <button
                            type="button"
                            onClick={handleResendEmailOtp}
                            disabled={emailCooldown > 0 || emailSending}
                            className="font-bold text-sky-400 hover:text-sky-300 disabled:opacity-40"
                          >
                            {emailCooldown > 0 ? `Resend in ${emailCooldown}s` : "Resend Email"}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="text-[11px] text-emerald-400/80 mt-1">
                        Email address {regEmail} verified with security code.
                      </p>
                    )}
                  </div>

                  {message.text && (
                    <div className={`p-3 border rounded-xl text-xs font-medium ${message.type === "error" ? "bg-red-500/10 border-red-500/20 text-red-400" : "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"}`}>
                      {message.text}
                    </div>
                  )}

                  {/* Verification Requirement Banner */}
                  <div className="text-center py-1">
                    {isEmailVerified && isPhoneVerified ? (
                      <span className="text-xs font-bold text-emerald-400 flex items-center justify-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" /> Both Verifications Confirmed. Ready to Complete!
                      </span>
                    ) : (
                      <span className="text-xs font-medium text-amber-400/90">
                        {isEmailVerified 
                          ? "1 of 2 verified &bull; Please verify Mobile SMS OTP to proceed" 
                          : (isPhoneVerified 
                              ? "1 of 2 verified &bull; Please verify Email OTP to proceed" 
                              : "0 of 2 verified &bull; Both SMS and Email OTP must be verified")}
                      </span>
                    )}
                  </div>

                  {/* Final Action Button: Enabled ONLY when BOTH are verified */}
                  <button 
                    type="button" 
                    onClick={handleCompleteRegistration}
                    disabled={loading || !isEmailVerified || !isPhoneVerified}
                    className="w-full py-4 bg-gradient-to-r from-emerald-500 to-sky-500 hover:from-emerald-600 hover:to-sky-600 text-white rounded-xl font-black text-sm transition-all flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed shadow-[0_0_25px_rgba(16,185,129,0.4)]"
                  >
                    {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : (
                      <>Complete Account Setup & Access Workspace <ArrowRight className="w-4 h-4" /></>
                    )}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* ========================================================= */}
          {/* 4. GOOGLE AUTHENTICATION & PORTAL SWITCHES                */}
          {/* ========================================================= */}
          {!googleOnboardingUser && !isForgotPassword && regStep === "form" && (
            <>
              <div className="my-5 flex items-center gap-4">
                <div className="h-px bg-white/10 flex-1"></div>
                <span className="text-[10px] font-black uppercase tracking-widest text-white/30">OR CONTINUE WITH</span>
                <div className="h-px bg-white/10 flex-1"></div>
              </div>

              <button 
                type="button"
                onClick={handleGoogleLogin}
                className="w-full py-3.5 bg-white text-black hover:bg-white/90 rounded-xl font-bold text-sm flex items-center justify-center gap-3 transition-transform hover:scale-[1.02] shadow-xl"
              >
                <Image src="https://www.svgrepo.com/show/475656/google-color.svg" alt="Google Logo" width={18} height={18} />
                Google Authentication
              </button>
            </>
          )}

          {!googleOnboardingUser && (
            <div className="mt-6 text-center border-t border-white/5 pt-5">
              <p className="text-white/50 text-xs font-medium">
                {isLogin ? "Don't have an active account yet?" : "Already mapped your identity?"}{" "}
                <button 
                  onClick={() => { 
                    setIsLogin(!isLogin); 
                    handleResetRegistrationState();
                  }} 
                  disabled={phoneVerifying || emailVerifying || loading || phoneSending || emailSending}
                  className="text-indigo-400 font-bold hover:text-indigo-300 transition-colors uppercase tracking-wider ml-1 disabled:opacity-30 disabled:cursor-not-allowed"
                >
                  {isLogin ? "Register Now" : "Sign In Instead"}
                </button>
              </p>
              
              <div className="mt-5">
                <a href="/admin/login" className="text-[10px] text-white/30 hover:text-white/50 uppercase tracking-widest font-black transition-colors flex items-center justify-center gap-2">
                  <Lock className="w-3 h-3" /> Secure Administrative Gateway
                </a>
              </div>
            </div>
          )}
        </motion.div>
      </div>
    </div>
  );
}
