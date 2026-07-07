"use client";

// ============================================================================
// src/app/payment-success/page.tsx  (REWIRED — no client-side credit grants)
// ----------------------------------------------------------------------------
// The old version verified the payment and then called addCredits/upgradeTier/
// logTransaction FROM THE BROWSER. That let anyone forge a grant. All of that is
// gone. Fulfilment now happens server-side in the Razorpay webhook.
//
// This page's only job now is to reflect the result: it watches the user doc
// and shows the balance updating live as the webhook grants credits (which
// usually lands within a couple of seconds of the redirect). If the webhook is
// briefly delayed, it shows a "confirming" state and keeps listening.
// ============================================================================

import { useEffect, useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { CheckCircle2, ArrowRight, Loader2, CreditCard, ShieldCheck, Clock } from "lucide-react";
import Link from "next/link";
import { motion } from "framer-motion";

function PaymentSuccessContent() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const plan = searchParams.get('plan') || "Pack";

  const [loading, setLoading] = useState(true);
  const [currentBalance, setCurrentBalance] = useState<number | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  // Tracks the balance we saw first, so we can detect the webhook applying the grant.
  const [initialBalance, setInitialBalance] = useState<number | null>(null);

  useEffect(() => {
    let unsub: (() => void) | undefined;
    let timeout: ReturnType<typeof setTimeout>;

    const watch = async () => {
      const user = await getCurrentUser();
      if (!user) {
        setLoading(false);
        return;
      }

      unsub = onSnapshot(doc(db, "users", user.uid), (snap) => {
        if (!snap.exists()) return;
        const credits = snap.data().credits ?? 0;

        setCurrentBalance(credits);
        setLoading(false);

        if (initialBalance === null) {
          setInitialBalance(credits);
        } else if (credits > initialBalance) {
          // Webhook applied the grant.
          setConfirmed(true);
        }
      });

      // If the webhook hasn't landed within ~15s, stop the spinner and let the
      // user proceed — the grant will still apply server-side; the dashboard
      // will reflect it. (Razorpay retries failed webhooks automatically.)
      timeout = setTimeout(() => setLoading(false), 15000);
    };

    watch();
    return () => {
      if (unsub) unsub();
      if (timeout) clearTimeout(timeout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-slate-900 font-sans">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="max-w-md w-full bg-white border border-slate-200 rounded-[2rem] p-8 md:p-10 shadow-xl relative overflow-hidden"
      >
        <div className="absolute top-0 right-0 w-64 h-64 bg-emerald-100/50 rounded-full blur-[80px] -z-10 pointer-events-none translate-x-1/2 -translate-y-1/2"></div>

        <div className="flex justify-center mb-6">
          <div className="w-20 h-20 bg-emerald-50 rounded-full flex items-center justify-center border-4 border-emerald-100/50 relative">
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ type: "spring", stiffness: 200, damping: 15, delay: 0.2 }}
            >
              <CheckCircle2 className="w-10 h-10 text-emerald-500" />
            </motion.div>
            <div className="absolute -bottom-2 -right-2 bg-white rounded-full p-1 shadow-sm border border-slate-100">
              <ShieldCheck className="w-5 h-5 text-indigo-500" />
            </div>
          </div>
        </div>

        <div className="text-center mb-8">
          <h1 className="text-3xl font-black text-slate-900 mb-2 tracking-tight">Payment Received</h1>
          <p className="text-slate-500 text-sm font-medium">
            {confirmed
              ? "Your transaction is complete and the ledger has been updated."
              : "Your payment went through. We're applying it to your account now."}
          </p>
        </div>

        <div className="bg-slate-50 border border-slate-100 rounded-2xl p-6 mb-8 space-y-4">
          <div className="flex justify-between items-center">
            <span className="text-slate-500 text-xs font-bold uppercase tracking-widest">Plan Mapped</span>
            <span className="text-slate-900 font-bold text-sm">{plan}</span>
          </div>
          <div className="flex justify-between items-center pt-4 border-t border-slate-200">
            <span className="text-slate-500 text-xs font-bold uppercase tracking-widest">Ledger Status</span>
            {confirmed ? (
              <span className="text-emerald-600 font-black text-sm inline-flex items-center gap-1">
                <CheckCircle2 className="w-4 h-4" /> Applied
              </span>
            ) : (
              <span className="text-amber-600 font-bold text-sm inline-flex items-center gap-1">
                <Clock className="w-4 h-4" /> Confirming
              </span>
            )}
          </div>
        </div>

        <div className="text-center mb-10">
          {loading ? (
            <div className="flex items-center justify-center gap-2 text-slate-400 text-xs font-bold uppercase tracking-widest">
              <Loader2 className="w-4 h-4 animate-spin" /> Verifying New Balance...
            </div>
          ) : (
            <div className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-50 text-indigo-700 rounded-xl border border-indigo-100/50">
              <CreditCard className="w-4 h-4" />
              <span className="text-xs font-bold uppercase tracking-widest">Current Balance:</span>
              <span className="font-black">{currentBalance !== null ? currentBalance : "---"}</span>
            </div>
          )}
        </div>

        <button
          onClick={() => router.replace('/dashboard')}
          className="w-full py-4 rounded-xl font-bold bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-500/20 transition-all flex items-center justify-center gap-2"
        >
          Return to Dashboard <ArrowRight className="w-4 h-4" />
        </button>

        <div className="mt-6 text-center">
          <Link href="/account/payments" className="text-xs font-bold text-slate-400 hover:text-slate-600 uppercase tracking-widest transition-colors">
            View Payment History
          </Link>
        </div>
      </motion.div>
    </div>
  );
}

export default function PaymentSuccessPage() {
  return (
    <Suspense fallback={<div className="min-h-screen p-8 flex items-center justify-center text-slate-400 font-bold animate-pulse">Initializing Receipt...</div>}>
      <PaymentSuccessContent />
    </Suspense>
  );
}
