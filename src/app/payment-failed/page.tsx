"use client";

import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { XCircle, ArrowLeft, RefreshCw, MessageCircle } from "lucide-react";
import Link from "next/link";
import { motion } from "framer-motion";

function PaymentFailedContent() {
   const router = useRouter();
   const searchParams = useSearchParams();

   const reason = searchParams.get('reason') || "Payment was not completed.";
   const plan = searchParams.get('plan') || null;

   return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-slate-900 font-sans">
         <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className="max-w-md w-full bg-white border border-slate-200 rounded-[2rem] p-8 md:p-10 shadow-xl relative overflow-hidden"
         >
            {/* Red ambient glow */}
            <div className="absolute top-0 right-0 w-64 h-64 bg-rose-100/60 rounded-full blur-[80px] -z-10 pointer-events-none translate-x-1/2 -translate-y-1/2" />
            <div className="absolute bottom-0 left-0 w-48 h-48 bg-rose-50/40 rounded-full blur-[60px] -z-10 pointer-events-none -translate-x-1/2 translate-y-1/2" />

            {/* Icon */}
            <div className="flex justify-center mb-6">
               <div className="w-20 h-20 bg-rose-50 rounded-full flex items-center justify-center border-4 border-rose-100/50">
                  <motion.div
                     initial={{ scale: 0, rotate: -30 }}
                     animate={{ scale: 1, rotate: 0 }}
                     transition={{ type: "spring", stiffness: 200, damping: 15, delay: 0.2 }}
                  >
                     <XCircle className="w-10 h-10 text-rose-500" />
                  </motion.div>
               </div>
            </div>

            {/* Title */}
            <div className="text-center mb-8">
               <h1 className="text-3xl font-black text-slate-900 mb-2 tracking-tight">Payment Failed</h1>
               <p className="text-slate-500 text-sm font-medium">
                  {reason}
               </p>
               {plan && (
                  <div className="mt-3 inline-flex items-center gap-2 px-3 py-1.5 bg-slate-100 text-slate-500 rounded-lg text-xs font-bold uppercase tracking-widest">
                     Plan: {plan}
                  </div>
               )}
            </div>

            {/* Info box */}
            <div className="bg-rose-50 border border-rose-100 rounded-2xl p-5 mb-8 text-sm text-rose-700 font-medium space-y-2">
               <p className="font-black text-rose-600 text-xs uppercase tracking-widest mb-2">What happened?</p>
               <ul className="space-y-1.5 text-xs text-rose-600/80 list-disc list-inside">
                  <li>Your payment was not captured by our system</li>
                  <li>No amount has been deducted from your account</li>
                  <li>Your plan and credits remain unchanged</li>
               </ul>
            </div>

            {/* Actions */}
            <div className="space-y-3">
               <button
                  onClick={() => router.replace('/pricing')}
                  className="w-full py-4 rounded-xl font-bold bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-500/20 transition-all flex items-center justify-center gap-2"
               >
                  <RefreshCw className="w-4 h-4" /> Try Again
               </button>
               <button
                  onClick={() => router.replace('/dashboard')}
                  className="w-full py-3 rounded-xl font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 transition-all flex items-center justify-center gap-2"
               >
                  <ArrowLeft className="w-4 h-4" /> Return to Dashboard
               </button>
            </div>

            <div className="mt-6 text-center">
               <Link
                  href="mailto:support@prepassist.in"
                  className="text-xs font-bold text-slate-400 hover:text-slate-600 uppercase tracking-widest transition-colors flex items-center justify-center gap-1.5"
               >
                  <MessageCircle className="w-3.5 h-3.5" /> Contact Support
               </Link>
            </div>
         </motion.div>
      </div>
   );
}

export default function PaymentFailedPage() {
   return (
      <Suspense fallback={<div className="min-h-screen p-8 flex items-center justify-center text-slate-400 font-bold animate-pulse">Loading...</div>}>
         <PaymentFailedContent />
      </Suspense>
   );
}
