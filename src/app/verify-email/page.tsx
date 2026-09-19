"use client";

import { useState, useEffect, useCallback } from "react";
import { auth } from "@/lib/firebase";
import { sendEmailVerification, onAuthStateChanged, signOut } from "firebase/auth";
import { 
  Mail, 
  RefreshCcw, 
  Loader2, 
  CheckCircle2, 
  AlertCircle, 
  ExternalLink, 
  LogOut,
  Copy,
  Check
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { isAdminEmail } from "@/lib/rbac";

export default function VerifyEmailPage() {
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState<{ text: string; type: "success" | "error" | "" }>({ text: "", type: "" });
  const [userEmail, setUserEmail] = useState("");
  const [resendCooldown, setResendCooldown] = useState(0);
  const [isVerified, setIsVerified] = useState(false);
  const [copied, setCopied] = useState(false);
  const router = useRouter();

  // Cooldown countdown timer
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const interval = setInterval(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [resendCooldown]);

  // Check email verification status
  const checkStatus = useCallback(async (isSilent = false) => {
    if (!isSilent) setChecking(true);
    try {
      if (auth.currentUser) {
        await auth.currentUser.reload();
        if (auth.currentUser.emailVerified || isAdminEmail(auth.currentUser.email)) {
          setIsVerified(true);
          
          // Dispatch Welcome Email upon successful email verification
          if (auth.currentUser.email) {
            fetch("/api/email/welcome", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                to: auth.currentUser.email,
                userName: auth.currentUser.displayName || auth.currentUser.email.split('@')[0] || "",
                userId: auth.currentUser.uid,
              }),
            }).catch((err) => console.error("[SMTP] Welcome email error on verification:", err));
          }

          setMessage({
            text: "Email verified successfully! Redirecting to dashboard...",
            type: "success"
          });
          setTimeout(() => {
            window.location.href = "/dashboard";
          }, 1000);
          return true;
        } else if (!isSilent) {
          setMessage({
            text: "Email not verified yet. Please click the link sent to your inbox.",
            type: "error"
          });
        }
      }
    } catch {
      if (!isSilent) {
        setMessage({
          text: "Unable to check status. Please refresh the page.",
          type: "error"
        });
      }
    } finally {
      if (!isSilent) setChecking(false);
    }
    return false;
  }, []);

  // Monitor auth state
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        setUserEmail(user.email || "");
        if (user.emailVerified || isAdminEmail(user.email)) {
          router.push("/dashboard");
        }
      } else {
        router.push("/login");
      }
    });
    return () => unsubscribe();
  }, [router]);

  // Auto-check when switching back to tab
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === "visible" && !isVerified) {
        checkStatus(true);
      }
    };
    const handleFocus = () => {
      if (!isVerified) {
        checkStatus(true);
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", handleFocus);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", handleFocus);
    };
  }, [checkStatus, isVerified]);

  // Subtle poll every 5s while waiting
  useEffect(() => {
    if (isVerified) return;
    const pollTimer = setInterval(() => {
      if (document.visibilityState === "visible") {
        checkStatus(true);
      }
    }, 5000);
    return () => clearInterval(pollTimer);
  }, [checkStatus, isVerified]);

  // Handle Resend Verification Email
  const handleResend = async () => {
    if (resendCooldown > 0 || loading) return;
    setLoading(true);
    setMessage({ text: "", type: "" });
    try {
      if (auth.currentUser) {
        await sendEmailVerification(auth.currentUser);
        setMessage({
          text: "Verification email sent. Please check your inbox.",
          type: "success"
        });
        setResendCooldown(60);
      }
    } catch (error: any) {
      if (error?.code === "auth/too-many-requests") {
        setMessage({
          text: "Too many requests. Please wait a moment before trying again.",
          type: "error"
        });
        setResendCooldown(60);
      } else {
        setMessage({
          text: error?.message || "Failed to send email. Please try again.",
          type: "error"
        });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleCopyEmail = () => {
    if (!userEmail) return;
    navigator.clipboard.writeText(userEmail);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleLogout = async () => {
    await signOut(auth);
    router.push("/login");
  };

  // Webmail launcher
  const getEmailProvider = (email: string) => {
    const domain = email.split("@")[1]?.toLowerCase() || "";
    if (domain === "gmail.com" || domain === "googlemail.com") {
      return { name: "Open Gmail", url: "https://mail.google.com" };
    }
    if (domain === "outlook.com" || domain === "hotmail.com" || domain === "live.com" || domain === "msn.com") {
      return { name: "Open Outlook", url: "https://outlook.live.com" };
    }
    if (domain === "yahoo.com" || domain === "ymail.com") {
      return { name: "Open Yahoo Mail", url: "https://mail.yahoo.com" };
    }
    if (domain === "icloud.com" || domain === "me.com" || domain === "mac.com") {
      return { name: "Open iCloud Mail", url: "https://www.icloud.com/mail" };
    }
    return null;
  };

  const provider = getEmailProvider(userEmail);

  return (
    <div className="min-h-screen w-full bg-[#f8fafc] text-slate-900 flex flex-col justify-between font-sans">
      
      {/* Top Navbar using the exact Home Page Logo */}
      <header className="w-full border-b border-slate-200/60 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-20 flex items-center justify-between">
          <Link href="/" className="flex items-center group">
            <Image 
              src="/1024x1024.png" 
              alt="PrepAssist Logo" 
              width={70} 
              height={70} 
              className="object-contain w-[50px] h-[50px] md:w-[70px] md:h-[70px] group-hover:opacity-80 transition-opacity" 
              unoptimized
              priority
            />
          </Link>

          <button
            onClick={handleLogout}
            className="text-sm font-bold text-slate-600 hover:text-indigo-600 transition-colors flex items-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign out</span>
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 flex items-center justify-center px-4 py-12 sm:py-16">
        <div className="w-full max-w-md bg-white border border-slate-200/90 rounded-2xl p-8 sm:p-10 shadow-sm text-center">
          
          {/* Simple, Crisp Mail Icon */}
          <div className="w-14 h-14 mx-auto mb-6 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center">
            {isVerified ? (
              <CheckCircle2 className="w-7 h-7 text-emerald-600" />
            ) : (
              <Mail className="w-7 h-7 text-indigo-600" />
            )}
          </div>

          {/* Clean, Natural Heading */}
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight mb-2.5">
            Check your email
          </h1>

          <p className="text-slate-600 text-sm leading-relaxed mb-5">
            We sent a verification link to:
          </p>

          {/* Email Address Pill */}
          <div className="mb-6 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-slate-50 border border-slate-200/90 text-slate-800 text-sm font-medium">
            <span className="font-semibold text-slate-900 truncate max-w-[240px]">
              {userEmail || "your email"}
            </span>
            <button
              onClick={handleCopyEmail}
              title="Copy email address"
              className="text-slate-400 hover:text-slate-700 transition-colors p-0.5"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>

          {/* Feedback Alert */}
          {message.text && (
            <div
              className={`p-3.5 mb-5 rounded-xl text-xs font-medium flex items-start gap-2.5 text-left border ${
                message.type === "success"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                  : "bg-rose-50 border-rose-200 text-rose-800"
              }`}
            >
              {message.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
              )}
              <span className="leading-relaxed">{message.text}</span>
            </div>
          )}

          {/* Actions */}
          <div className="space-y-3">
            {provider && (
              <a
                href={provider.url}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-3 px-4 rounded-xl font-semibold text-sm bg-slate-900 hover:bg-slate-800 text-white transition-colors flex items-center justify-center gap-2 shadow-xs"
              >
                <span>{provider.name}</span>
                <ExternalLink className="w-3.5 h-3.5 opacity-60" />
              </a>
            )}

            <button
              onClick={() => checkStatus(false)}
              disabled={checking || loading || isVerified}
              className={`w-full py-3 px-4 rounded-xl font-semibold text-sm transition-colors flex items-center justify-center gap-2 ${
                provider
                  ? "bg-white hover:bg-slate-50 text-slate-700 border border-slate-200/90 shadow-2xs"
                  : "bg-slate-900 hover:bg-slate-800 text-white shadow-xs"
              } disabled:opacity-50 disabled:cursor-not-allowed`}
            >
              {checking ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-slate-400" />
                  <span>Checking...</span>
                </>
              ) : (
                <>
                  <RefreshCcw className="w-3.5 h-3.5 text-slate-400" />
                  <span>I&apos;ve verified my email</span>
                </>
              )}
            </button>
          </div>

          {/* Resend Row */}
          <div className="mt-6 pt-6 border-t border-slate-100 flex items-center justify-center gap-1.5 text-xs text-slate-500">
            <span>Didn&apos;t receive the email?</span>
            <button
              onClick={handleResend}
              disabled={resendCooldown > 0 || loading || checking || isVerified}
              className="font-semibold text-indigo-600 hover:text-indigo-700 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : "Click to resend"}
            </button>
          </div>

          <p className="mt-3 text-[11px] text-slate-400 leading-normal">
            Check your spam or junk folder if the email doesn&apos;t appear in your inbox within a couple of minutes.
          </p>

          {/* Wrong Account Link */}
          <div className="mt-5 pt-4 border-t border-slate-100 text-xs text-slate-400">
            Wrong email address?{" "}
            <button
              onClick={handleLogout}
              className="font-medium text-slate-600 hover:text-slate-900 underline underline-offset-2 transition-colors"
            >
              Sign out and switch
            </button>
          </div>
        </div>
      </main>

      {/* Clean, Human Footer */}
      <footer className="w-full py-6 text-center text-xs text-slate-400">
        &copy; {new Date().getFullYear()} PrepAssist. All rights reserved.
      </footer>
    </div>
  );
}
