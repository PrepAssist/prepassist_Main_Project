"use client";

import { useState, useEffect, Suspense, useRef } from "react";
import { Check, Star, Zap, CreditCard, Loader2, ListTree, Target, PenTool, Database } from "lucide-react";
import { doc, getDoc, onSnapshot } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { onAuthStateChanged } from "firebase/auth";
import { fetchUserProfile, addCredits, logTransaction, unlockCloudVault, upgradeTier } from "@/lib/credits";
import { useRouter, useSearchParams } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import Script from "next/script";


function PricingContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [userId, setUserId] = useState<string>("");
  const [userEmail, setUserEmail] = useState<string>("");
  const [isLocal, setIsLocal] = useState(false);
  const [selectedPack, setSelectedPack] = useState(80);
  
  useEffect(() => {
    if (typeof window !== "undefined") {
      const local = window.location.hostname === "localhost" ||
                    window.location.hostname === "127.0.0.1" ||
                    window.location.hostname.endsWith(".local");
      setIsLocal(local);
      if (local) {
        setSelectedPack(1);
      }
    }
  }, []);
  const [currentCredits, setCurrentCredits] = useState<number | null>(null);
  const [currentTier, setCurrentTier] = useState<string>("free");
  const currentTierRef = useRef<string>("free");
  const [isProcessing, setIsProcessing] = useState(false);
  const [authLoaded, setAuthLoaded] = useState(false);
  const [paymentStatus, setPaymentStatus] = useState<'idle' | 'pending' | 'cancelled'>("idle");
  const [unlockedTier, setUnlockedTier] = useState<'pro' | 'ultimate' | null>(null);
  const [userHasCloudVault, setUserHasCloudVault] = useState(false);
  const [userStorageLimit, setUserStorageLimit] = useState<number>(0);
  
  const topUpPricing = {
     1: { price: 10, name: 'Single Pack' },
     80: { price: 99, name: 'Micro Pack' },
     170: { price: 199, name: 'Standard Pack' },
     280: { price: 299, name: 'Mega Pack' },
     399: { price: 399, name: 'Ultra Pack' }
  };

  useEffect(() => {
     let unsubSnapshot: (() => void) | undefined;
     
     const unsubscribe = onAuthStateChanged(auth, async (user) => {
        if (user) {
           setUserId(user.uid);
           setUserEmail(user.email || "");
           await fetchUserProfile(user.uid);
           
           let isFirstSnapshot = true;
           unsubSnapshot = onSnapshot(doc(db, "users", user.uid), (docSnap) => {
              if (docSnap.exists()) {
                 const data = docSnap.data();
                 setCurrentCredits(data.credits || 0);
                 
                 const newTier = data.tier || "free";
                 const prevTier = currentTierRef.current;
                 
                 if (!isFirstSnapshot && prevTier !== newTier && (newTier === 'pro' || newTier === 'ultimate')) {
                     setUnlockedTier(newTier as 'pro'|'ultimate');
                     setPaymentStatus('idle');
                 }
                 
                 currentTierRef.current = newTier;
                 setCurrentTier(newTier);
                 setUserHasCloudVault(!!data.hasCloudNotes);
                 let baseLimit = newTier === 'ultimate' ? (2 * 1024 * 1024 * 1024) : (newTier === 'pro' ? (1024 * 1024 * 1024) : 0);
                 let extraStorage = data.storageLimitBytes || (data.hasCloudNotes ? (1024 * 1024 * 1024) : 0);
                 setUserStorageLimit(baseLimit + extraStorage);
                 isFirstSnapshot = false;
              }
           });
        } else {
           setUserId("");
           setUserEmail("");
           setCurrentCredits(null);
           setCurrentTier("free");
        }
        setAuthLoaded(true);
     });
     return () => {
        unsubscribe();
        if (unsubSnapshot) unsubSnapshot();
     };
  }, []);

  const processRazorpayPayment = async (amountPaise: number, planName: string, onSuccess: () => void) => {
     try {
         const response = await fetch("/api/razorpay/order", {
             method: "POST",
             headers: {
                 "Content-Type": "application/json"
             },
             body: JSON.stringify({
                 amount: amountPaise,
                 currency: "INR",
                 receipt: "receipt_" + userId.slice(0, 10) + "_" + Date.now(),
             })
         });

         const orderData = await response.json();
         if (!orderData.id) throw new Error("Failed to generate Order ID");

         const options = {
             key: 'rzp_live_T50sCCcuIGMoAb',
             amount: amountPaise,
             currency: 'INR',
             name: 'PrepAssist',
             description: `${planName} Access`,
             image: 'https://i.imgur.com/3g7nmJC.png',
             order_id: orderData.id,
             handler: async function (response: any) {
                 await onSuccess();
             },
             prefill: { email: userEmail || '', contact: '' },
             theme: { color: '#6366f1' },
             modal: {
                 ondismiss: () => {
                     setIsProcessing(false);
                 }
             }
         };

         const rzp = new (window as any).Razorpay(options);
         rzp.on('payment.failed', function (response: any) {
             setIsProcessing(false);
             router.push(`/payment-failed?reason=${encodeURIComponent(response?.error?.description || 'Payment was declined or cancelled.')}&plan=${encodeURIComponent(planName)}`);
         });
         rzp.open();
     } catch (error) {
         console.error(error);
         setIsProcessing(false);
         router.push('/payment-failed?reason=Could+not+initiate+payment.+Please+try+again.');
     }
  };

  const handleTopUp = async () => {
     const currentUser = auth.currentUser;
     if (!currentUser) {
         router.push('/login');
         return;
     }
     const uid = currentUser.uid;
     setIsProcessing(true);
     
     const pack = topUpPricing[selectedPack as keyof typeof topUpPricing];
     
      await processRazorpayPayment(pack.price * 100, pack.name, async () => {
          await Promise.all([
              addCredits(uid, selectedPack),
              logTransaction(uid, selectedPack, pack.price, pack.name, 'Success')
          ]);
          
          if (currentUser.email || userEmail) {
              fetch("/api/email/receipt", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                      to: currentUser.email || userEmail,
                      userName: currentUser.displayName || "",
                      planName: `${pack.name} (${selectedPack} Credits Top-up)`,
                      amount: pack.price,
                  })
              }).catch((e) => console.error("Receipt email error:", e));
          }

          router.push(`/payment-success?plan=${encodeURIComponent(pack.name)}&credits=${selectedPack}&amount=${pack.price}`);
      });
   };

  const PAYMENT_LINKS = {
     starter: 'https://rzp.io/rzp/Robbfn2c',
     pro:     'https://rzp.io/rzp/e2h4CpU',
     ultimate: 'https://rzp.io/rzp/wdhlXpKA',
  };

  const handlePaymentLink = (tier: 'starter' | 'pro' | 'ultimate') => {
     const currentUser = auth.currentUser;
     if (!currentUser) {
         router.push('/login');
         return;
     }
     const email = currentUser.email || '';
     const base = PAYMENT_LINKS[tier];
     const url = email ? `${base}?prefill_email=${encodeURIComponent(email)}` : base;
     setPaymentStatus('pending');
     window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleBuyCloudNotes = async () => {
      const currentUser = auth.currentUser;
      if (!currentUser) {
          router.push('/login');
          return;
      }
      const uid = currentUser.uid;

      const baseLimit = currentTier === 'ultimate' ? (2 * 1024 * 1024 * 1024) : (currentTier === 'pro' ? (1024 * 1024 * 1024) : 0);
      const totalLimit = baseLimit + userStorageLimit;
      const maxLimit = currentTier === 'ultimate' ? (3 * 1024 * 1024 * 1024) : (currentTier === 'pro' ? (2 * 1024 * 1024 * 1024) : (1024 * 1024 * 1024));
      if (totalLimit >= maxLimit) {
          const displayMax = currentTier === 'ultimate' ? "3 GB" : (currentTier === 'pro' ? "2 GB" : "1 GB");
          alert(`You have reached the maximum storage limit (${displayMax}) for your plan. To add new notes, please clear up space in your Cloud Vault.`);
          return;
      }

      setIsProcessing(true);

      await processRazorpayPayment(14900, "Cloud Vault Storage", async () => {
          await Promise.all([
              unlockCloudVault(uid),
              logTransaction(uid, 0, 149, "Cloud Vault Storage", 'Success')
          ]);

          if (currentUser.email || userEmail) {
              fetch("/api/email/receipt", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                      to: currentUser.email || userEmail,
                      userName: currentUser.displayName || "",
                      planName: "Cloud Vault Storage (1 GB Extra)",
                      amount: 149,
                  })
              }).catch((e) => console.error("Receipt email error:", e));
          }

          router.push(`/payment-success?plan=${encodeURIComponent("Cloud Vault Storage")}&credits=0&amount=149`);
      });
   };

  return (
    <div className="min-h-screen bg-[#020617] text-white selection:bg-indigo-500/30 selection:text-indigo-200">
      <Script src="https://checkout.razorpay.com/v1/checkout.js" />
      
      {/* Tier Unlocked Modal */}
      {unlockedTier && (
         <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
            <div className="bg-[#020617] border border-emerald-500/30 w-full max-w-lg rounded-[2rem] p-8 shadow-2xl shadow-emerald-500/20 relative overflow-hidden">
               <div className="absolute top-0 right-0 w-64 h-64 bg-emerald-500/20 rounded-full blur-[80px] -z-10 pointer-events-none translate-x-1/2 -translate-y-1/2"></div>
               
               <div className="flex justify-center mb-6">
                  <div className="w-20 h-20 bg-emerald-500/10 rounded-full flex items-center justify-center border-2 border-emerald-500/30">
                     <span className="text-4xl">🎉</span>
                  </div>
               </div>
               
               <div className="text-center mb-8">
                  <h2 className="text-3xl font-black text-white mb-2">
                     {unlockedTier === 'pro' ? 'UPSC Pro' : 'UPSC Ultimate'} Unlocked
                  </h2>
                  <p className="text-emerald-400 text-sm font-bold tracking-widest uppercase">System Core Upgraded Successfully</p>
               </div>
               
               <div className="bg-white/5 border border-white/10 rounded-2xl p-5 mb-8 space-y-3">
                  <p className="text-xs font-black uppercase tracking-widest text-white/50 mb-4">New Capabilities Natively Active:</p>
                  
                  {unlockedTier === 'pro' && (
                     <>
                        <div className="flex items-center gap-3"><Check className="w-4 h-4 text-emerald-500" /><span className="text-sm font-bold text-white/90">100 AI Credits natively injected</span></div>
                        <div className="flex items-center gap-3"><Check className="w-4 h-4 text-emerald-500" /><span className="text-sm font-bold text-white/90">1 GB AI Vector Database Storage unlocked</span></div>
                        <div className="flex items-center gap-3"><Check className="w-4 h-4 text-emerald-500" /><span className="text-sm font-bold text-white/90">Limited Recordings courses access</span></div>
                     </>
                  )}
                  {unlockedTier === 'ultimate' && (
                     <>
                        <div className="flex items-center gap-3"><Check className="w-4 h-4 text-emerald-500" /><span className="text-sm font-bold text-white/90">200 AI Credits natively injected</span></div>
                        <div className="flex items-center gap-3"><Check className="w-4 h-4 text-emerald-500" /><span className="text-sm font-bold text-white/90">2 GB AI Vector Database Storage assigned</span></div>
                        <div className="flex items-center gap-3"><Check className="w-4 h-4 text-emerald-500" /><span className="text-sm font-bold text-white/90">Unlimited Recording courses & Library access</span></div>
                     </>
                  )}
               </div>
               
               <button 
                  onClick={() => setUnlockedTier(null)}
                  className="w-full py-4 rounded-xl font-black uppercase tracking-widest text-sm bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg transition-all"
               >
                  Initialize Subsystems
               </button>
            </div>
         </div>
      )}


      <div className="max-w-7xl mx-auto space-y-16 mt-28 px-6 md:px-8">

      {/* Payment Status Banner */}
      {paymentStatus === 'pending' && (
        <div className="max-w-7xl mx-auto px-6 mt-8">
          <div className="flex items-center justify-between bg-indigo-500/10 border border-indigo-500/30 rounded-2xl px-5 py-4">
            <div className="flex items-center gap-3">
              <div className="w-2 h-2 rounded-full bg-indigo-400 animate-pulse" />
              <span className="text-indigo-300 text-sm font-bold">Payment page opened in new tab — complete your payment there.</span>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={() => setPaymentStatus('cancelled')}
                className="text-rose-400 text-xs font-black uppercase tracking-widest hover:text-rose-300 transition-colors"
              >Payment cancelled?</button>
              <button onClick={() => setPaymentStatus('idle')} className="text-white/30 hover:text-white/60 text-xs font-bold transition-colors">✕</button>
            </div>
          </div>
        </div>
      )}
      {paymentStatus === 'cancelled' && (
        <div className="max-w-7xl mx-auto px-6 mt-8">
          <div className="flex items-center justify-between bg-rose-500/10 border border-rose-500/30 rounded-2xl px-5 py-4">
            <div className="flex items-center gap-3">
              <span className="text-2xl">❌</span>
              <div>
                <p className="text-rose-300 text-sm font-black">Payment was cancelled.</p>
                <p className="text-white/40 text-xs font-medium">No amount was deducted. You can try again anytime.</p>
              </div>
            </div>
            <button onClick={() => setPaymentStatus('idle')} className="text-white/30 hover:text-white/60 text-xs font-bold transition-colors">✕ Dismiss</button>
          </div>
        </div>
      )}

      {/* Universal Pricing Header */}
      <div className="text-center space-y-4 max-w-3xl mx-auto">
        <h1 className="text-4xl md:text-5xl font-black text-white drop-shadow-sm tracking-tight">Supercharge your <span className="text-transparent bg-clip-text bg-gradient-to-r from-indigo-500 to-sky-500">UPSC Output.</span></h1>
        <p className="text-lg text-slate-400 font-medium">Access hyper-optimized analysis, unlimited semantic querying, and granular Mains evaluation arrays directly.</p>
      </div>

      <div className={`grid grid-cols-1 ${isLocal ? 'lg:grid-cols-4 md:grid-cols-2' : 'md:grid-cols-3'} gap-8 pt-8`}>
         {/* Free Tier */}
         <div className="bg-[#0a0f1e] border border-slate-800 rounded-3xl p-8 flex flex-col relative shadow-sm hover:shadow-md transition-shadow">
            <h3 className="text-2xl font-black text-white mb-2">UPSC Free</h3>
            <p className="text-slate-500 text-sm font-medium h-10">Essential tools to experience the foundational AI architecture.</p>
            <div className="my-8 flex items-baseline gap-1">
               <span className="text-5xl font-black text-white">₹0</span>
               <span className="text-slate-500 font-bold">/mo</span>
            </div>
            <ul className="space-y-4 mb-8 flex-1">
               <li className="flex items-center gap-3 text-slate-300 font-medium text-sm"><Check className="w-5 h-5 text-emerald-500 shrink-0"/> 10 Free AI Credits globally</li>
               <li className="flex items-center gap-3 text-slate-300 font-medium text-sm"><Check className="w-5 h-5 text-emerald-500 shrink-0"/> Standard News Analytics</li>
               <li className="flex items-center gap-3 text-slate-600 font-medium text-sm"><Check className="w-5 h-5 text-slate-800 shrink-0"/> Local Notes Tracker (No RAG)</li>
            </ul>
            <button 
               onClick={() => { const u = auth.currentUser; if (!u) router.push('/login'); }}
               disabled={!!userId}
               className={`w-full py-4 rounded-xl font-bold border transition-all ${userId ? 'bg-slate-900 text-slate-600 border-slate-800 cursor-not-allowed' : 'bg-white hover:bg-slate-50 text-indigo-600 border-indigo-200 shadow-sm'}`}
            >
               {userId ? 'Active Default' : 'Get Started Free'}
            </button>
         </div>

         {/* Starter Tier (Simulations Only) */}
         {isLocal && (
            <div className="bg-[#0a0f1e] border border-sky-500/30 rounded-3xl p-8 flex flex-col relative shadow-sm hover:shadow-md transition-shadow animate-fade-in">
               <h3 className="text-2xl font-black text-white mb-2">Starter</h3>
               <p className="text-slate-500 text-sm font-medium h-10">A trial expansion array to test the primary capabilities live.</p>
               <div className="my-8 flex items-baseline gap-1">
                  <span className="text-5xl font-black text-white">₹10</span>
                  <span className="text-slate-500 font-bold">/mo</span>
               </div>
               <ul className="space-y-4 mb-8 flex-1">
                  <li className="flex items-center gap-3 text-slate-300 font-medium text-sm"><Check className="w-5 h-5 text-sky-500 shrink-0"/> 1 AI Credit natively</li>
                  <li className="flex items-center gap-3 text-slate-300 font-medium text-sm"><Check className="w-5 h-5 text-sky-500 shrink-0"/> Trial Pipeline Execution</li>
                  <li className="flex items-center gap-3 text-slate-300 font-medium text-sm"><Check className="w-5 h-5 text-sky-500 shrink-0"/> Entry-level Analytics</li>
               </ul>
               <div className="text-[10px] text-slate-500 text-center mb-3">
                  Subscription renews automatically unless cancelled at least 24 hours before the end of the current billing period.
                  <div className="mt-1 flex items-center justify-center gap-2">
                     <a href="https://www.prepassist.in/privacy-policy" target="_blank" rel="noopener noreferrer" className="text-sky-400 hover:underline">Privacy Policy</a>
                     <span>•</span>
                     <a href="https://www.apple.com/legal/internet-services/itunes/dev/stdeula/" target="_blank" rel="noopener noreferrer" className="text-sky-400 hover:underline">Terms of Use</a>
                  </div>
               </div>
               <button 
                  onClick={() => handlePaymentLink('starter')} 
                  disabled={isProcessing} 
                  className="w-full py-4 rounded-xl font-bold bg-sky-600 hover:bg-sky-500 text-white shadow-lg transition-all disabled:opacity-50"
               >
                  Unlock Starter
               </button>
            </div>
         )}

         {/* Pro Tier */}
         <div className="bg-[#0a0f1e] border border-indigo-500/30 rounded-3xl p-8 flex flex-col relative shadow-xl transform md:-translate-y-4">
            <div className="absolute -top-4 left-1/2 -translate-x-1/2 bg-gradient-to-r from-indigo-500 to-sky-500 text-white text-xs font-black uppercase tracking-widest px-4 py-1.5 rounded-full shadow-md">Most Popular</div>
            <h3 className="text-2xl font-black text-white mb-2 flex items-center gap-2"><Star className="w-6 h-6 text-indigo-500 fill-indigo-500"/> UPSC Pro</h3>
            <p className="text-indigo-400/80 text-sm font-medium h-10">Aggressive extraction logic unlocking the full potential of Semantic AI.</p>
            <div className="my-8 flex items-baseline gap-1">
               <span className="text-5xl font-black text-white">₹399</span>
               <span className="text-slate-500 font-bold">/mo</span>
            </div>
            <ul className="space-y-4 mb-8 flex-1">
               <li className="flex items-center gap-3 text-slate-300 font-medium text-sm"><Check className="w-5 h-5 text-indigo-500 shrink-0"/> 100 AI Credits natively</li>
               <li className="flex items-center gap-3 text-slate-300 font-medium text-sm"><Check className="w-5 h-5 text-indigo-500 shrink-0"/> 1 GB AI Vector Database Storage</li>
               <li className="flex items-center gap-3 text-slate-300 font-medium text-sm"><Check className="w-5 h-5 text-indigo-500 shrink-0"/> Limited Recordings courses</li>
               <li className="flex items-center gap-3 text-slate-300 font-medium text-sm"><Check className="w-5 h-5 text-indigo-500 shrink-0"/> Mains Evaluator & Priority Extraction</li>
            </ul>
            <div className="text-[10px] text-slate-500 text-center mb-3">
               Subscription renews automatically unless cancelled at least 24 hours before the end of the current billing period.
               <div className="mt-1 flex items-center justify-center gap-2">
                  <a href="https://www.prepassist.in/privacy-policy" target="_blank" rel="noopener noreferrer" className="text-indigo-400 hover:underline">Privacy Policy</a>
                  <span>•</span>
                  <a href="https://www.apple.com/legal/internet-services/itunes/dev/stdeula/" target="_blank" rel="noopener noreferrer" className="text-indigo-400 hover:underline">Terms of Use</a>
               </div>
            </div>
            <button 
               onClick={() => handlePaymentLink('pro')} 
               disabled={isProcessing} 
               className="w-full py-4 rounded-xl font-bold bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg transition-all disabled:opacity-50"
            >
               Upgrade to Pro
            </button>
         </div>

         {/* Ultimate Tier */}
         <div className="bg-[#0a0f1e] border border-slate-800 rounded-3xl p-8 flex flex-col relative shadow-sm hover:shadow-md transition-shadow">
            <h3 className="text-2xl font-black text-white mb-2">Ultimate</h3>
            <p className="text-slate-500 text-sm font-medium h-10">Explicit maximum compute limits strictly tailored for extreme intensive preparation.</p>
            <div className="my-8 flex items-baseline gap-1">
               <span className="text-5xl font-black text-white">₹699</span>
               <span className="text-slate-500 font-bold">/mo</span>
            </div>
            <ul className="space-y-4 mb-8 flex-1">
               <li className="flex items-center gap-3 text-slate-300 font-medium text-sm"><Check className="w-5 h-5 text-indigo-500 shrink-0"/> 200 AI Credits natively</li>
               <li className="flex items-center gap-3 text-slate-300 font-medium text-sm"><Check className="w-5 h-5 text-indigo-500 shrink-0"/> 2 GB AI Vector Database Storage</li>
               <li className="flex items-center gap-3 text-slate-300 font-medium text-sm"><Check className="w-5 h-5 text-indigo-500 shrink-0"/> Unlimited Recording courses</li>
               <li className="flex items-center gap-3 text-slate-300 font-medium text-sm"><Check className="w-5 h-5 text-indigo-500 shrink-0"/> Access to future Library</li>
            </ul>
            <div className="text-[10px] text-slate-500 text-center mb-3">
               Subscription renews automatically unless cancelled at least 24 hours before the end of the current billing period.
               <div className="mt-1 flex items-center justify-center gap-2">
                  <a href="https://www.prepassist.in/privacy-policy" target="_blank" rel="noopener noreferrer" className="text-indigo-400 hover:underline">Privacy Policy</a>
                  <span>•</span>
                  <a href="https://www.apple.com/legal/internet-services/itunes/dev/stdeula/" target="_blank" rel="noopener noreferrer" className="text-indigo-400 hover:underline">Terms of Use</a>
               </div>
            </div>
            <button 
               onClick={() => handlePaymentLink('ultimate')} 
               disabled={isProcessing} 
               className="w-full py-4 rounded-xl font-bold bg-white hover:bg-slate-200 text-slate-900 transition-all disabled:opacity-50"
            >
               Select Ultimate
            </button>
         </div>
      </div>

      {/* Cloud Storage Expansion */}
      <div className="max-w-4xl mx-auto mt-16 bg-sky-950/20 border border-sky-900/50 rounded-3xl p-8 md:p-12 relative overflow-hidden">
         <div className="absolute -right-20 -bottom-20 w-80 h-80 bg-sky-500/10 blur-[100px] pointer-events-none z-0"></div>
         <div className="relative z-10 flex flex-col md:flex-row items-center justify-between gap-10">
            <div className="md:w-2/3 space-y-4">
               <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-sky-500/10 text-sky-400 text-xs font-black uppercase tracking-widest border border-sky-500/30">Storage Expansion</div>
               <h2 className="text-3xl md:text-4xl font-black text-white">PrepAssist Cloud Vault</h2>
               <p className="text-slate-400 text-sm md:text-base leading-relaxed max-w-xl">
                  Unlock the full power of native Document Tracking. Bypass the Free Tier restrictions and securely upload an additional 1 GB size of encrypted PDFs directly into your Firebase Cloud Storage container to manage your notes eternally.
               </p>
               <ul className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-6">
                  <li className="flex items-center gap-2 text-slate-300 text-sm font-bold"><Check className="w-4 h-4 text-sky-500"/> +1 GB Storage per Unlock</li>
                  <li className="flex items-center gap-2 text-slate-300 text-sm font-bold"><Check className="w-4 h-4 text-sky-500"/> Permanent File Lifetime</li>
                  <li className="flex items-center gap-2 text-slate-300 text-sm font-bold"><Check className="w-4 h-4 text-sky-500"/> Zero Data Archiving</li>
                  <li className="flex items-center gap-2 text-slate-300 text-sm font-bold"><Check className="w-4 h-4 text-sky-500"/> Memory-Weight Analytics</li>
               </ul>
            </div>
            
            <div className="md:w-1/3 w-full bg-[#020617] p-8 rounded-3xl border border-slate-800 shadow-xl flex flex-col items-center">
               <div className="text-slate-500 text-sm font-black uppercase tracking-widest mb-2">Monthly Fee</div>
               <div className="flex items-baseline gap-1 mb-6">
                  <span className="text-6xl font-black text-transparent bg-clip-text bg-gradient-to-br from-sky-400 to-indigo-400">₹149</span>
               </div>
               <div className="text-[10px] text-slate-500 text-center mb-4">
                  Subscription renews automatically unless cancelled at least 24 hours before the end of the current billing period.
                  <div className="mt-1 flex items-center justify-center gap-2">
                     <a href="https://www.prepassist.in/privacy-policy" target="_blank" rel="noopener noreferrer" className="text-sky-400 hover:underline">Privacy Policy</a>
                     <span>•</span>
                     <a href="https://www.apple.com/legal/internet-services/itunes/dev/stdeula/" target="_blank" rel="noopener noreferrer" className="text-sky-400 hover:underline">Terms of Use</a>
                  </div>
               </div>
               <button onClick={handleBuyCloudNotes} disabled={isProcessing} className="w-full py-4 bg-sky-600 hover:bg-sky-500 text-white font-black rounded-xl shadow-lg transition-all disabled:opacity-50">
                  {isProcessing ? <Loader2 className="w-5 h-5 animate-spin mx-auto" /> : (userHasCloudVault ? 'Extend Cloud Vault (+1GB)' : 'Unlock Cloud Vault')}
               </button>
            </div>
         </div>
      </div>

      {/* Credit Packs Top-up Matrix */}
      <div className="mt-16 bg-[#0a0f1e] border border-slate-800 shadow-sm rounded-3xl p-10 flex flex-col md:flex-row items-center justify-between gap-10">
         <div className="md:w-1/2 space-y-4">
            <h2 className="text-3xl font-black text-white flex items-center gap-3"><CreditCard className="w-8 h-8 text-emerald-500"/> Instant Credit Top-ups</h2>
            <p className="text-slate-400 text-sm max-w-md">Depleted your monthly credits but don't want to natively expand your tier limits? Buy instant non-expiring AI Credit bundles explicitly for one-off extraction workloads.</p>
         </div>
         <div className="md:w-1/2 w-full bg-[#020617] rounded-2xl p-6 border border-slate-800">
            <div className="flex gap-2 mb-6 overflow-x-auto pb-2 custom-scrollbar">
               {[1, 80, 170, 280, 399]
                  .filter(amt => amt !== 1 || isLocal)
                  .map(amt => (
                     <button 
                        key={amt} 
                        onClick={() => setSelectedPack(amt)}
                        className={`flex-1 min-w-[80px] py-4 rounded-xl font-black transition-all ${selectedPack === amt ? 'bg-indigo-600 text-white shadow-md' : 'bg-white/5 text-white/70 hover:bg-white/10 border border-white/5'}`}
                     >
                        {amt}
                     </button>
                  ))}
            </div>
            <div className="flex items-center justify-between mt-4">
               <div>
                  <div className="text-slate-400 text-xs font-black uppercase tracking-widest">Total Cost</div>
                  <div className="text-4xl font-black text-white">₹{topUpPricing[selectedPack as keyof typeof topUpPricing].price}</div>
               </div>
               <button 
                  onClick={handleTopUp}
                  disabled={isProcessing}
                  className="px-8 py-4 bg-emerald-500 hover:bg-emerald-400 text-white rounded-xl font-bold font-sans shadow-lg transition-all flex items-center gap-2 disabled:opacity-50"
               >
                  {isProcessing ? <Loader2 className="w-5 h-5 animate-spin"/> : 'Purchase Pack'}
               </button>
            </div>
         </div>
      </div>

      </div>

      {/* Compute Ledger Table */}
      <div className="mt-16 bg-white border border-slate-200 shadow-sm rounded-3xl p-10 max-w-7xl mx-auto mb-20 overflow-hidden relative">
         <div className="absolute top-0 right-0 w-[400px] h-[400px] bg-slate-100 rounded-full blur-[100px] pointer-events-none opacity-50 -z-10"></div>
         <div className="flex items-center gap-3 mb-8 pb-4 border-b border-slate-100">
            <Database className="w-8 h-8 text-indigo-500" />
            <div>
               <h2 className="text-2xl font-black text-slate-900">Compute Cost Ledger</h2>
               <p className="text-sm font-medium text-slate-500 mt-1">Exact AI Credit requirements strictly mapped for every computational feature dynamically.</p>
            </div>
         </div>

         <div className="overflow-x-auto custom-scrollbar">
            <table className="w-full text-left border-collapse min-w-[600px]">
               <thead>
                  <tr className="bg-slate-50 text-slate-400 text-[10px] font-black uppercase tracking-widest border-y border-slate-200">
                     <th className="py-4 px-6 rounded-tl-xl w-1/3">Feature Subsystem</th>
                     <th className="py-4 px-6 w-1/3">Execution Volume</th>
                     <th className="py-4 px-6 rounded-tr-xl">Mandatory Ledger Cost</th>
                  </tr>
               </thead>
               <tbody className="divide-y divide-slate-100">
                  <tr className="hover:bg-slate-50 transition-colors">
                     <td className="py-5 px-6 flex items-center gap-3">
                        <div className="p-2 bg-indigo-50 rounded-lg text-indigo-500 border border-indigo-100"><ListTree className="w-4 h-4"/></div>
                        <span className="font-bold text-slate-700 text-sm">PDF to Quiz Parsing</span>
                     </td>
                     <td className="py-5 px-6 font-medium text-slate-500 text-sm">Per Standard Document Extracted</td>
                     <td className="py-5 px-6">
                        <span className="px-3 py-1 bg-indigo-50 text-indigo-600 font-black text-xs uppercase tracking-widest rounded-md border border-indigo-100 border-dashed">
                           5 AI Credits
                        </span>
                     </td>
                  </tr>
                  
                  <tr className="hover:bg-slate-50 transition-colors">
                     <td className="py-5 px-6 flex items-center gap-3">
                        <div className="p-2 bg-fuchsia-50 rounded-lg text-fuchsia-500 border border-fuchsia-100"><PenTool className="w-4 h-4"/></div>
                        <span className="font-bold text-slate-700 text-sm">Mains Answer Evaluation</span>
                     </td>
                     <td className="py-5 px-6 font-medium text-slate-500 text-sm">Per Handwritten or Typed Answer Scanned</td>
                     <td className="py-5 px-6">
                        <span className="px-3 py-1 bg-fuchsia-50 text-fuchsia-600 font-black text-xs uppercase tracking-widest rounded-md border border-fuchsia-100 border-dashed">
                           3 AI Credits
                        </span>
                     </td>
                  </tr>
                  
                  <tr className="hover:bg-slate-50 transition-colors">
                     <td className="py-5 px-6 flex items-center gap-3">
                        <div className="p-2 bg-amber-50 rounded-lg text-amber-500 border border-amber-100"><Target className="w-4 h-4"/></div>
                        <span className="font-bold text-slate-700 text-sm">AI Prelims Generation</span>
                     </td>
                     <td className="py-5 px-6 font-medium text-slate-500 text-sm">Per 10 Native Questions Forged</td>
                     <td className="py-5 px-6">
                        <span className="px-3 py-1 bg-amber-50 text-amber-600 font-black text-xs uppercase tracking-widest rounded-md border border-amber-100 border-dashed">
                           2 AI Credits
                        </span>
                     </td>
                  </tr>

                  <tr className="hover:bg-slate-50 transition-colors">
                     <td className="py-5 px-6 flex items-center gap-3">
                        <div className="p-2 bg-emerald-50 rounded-lg text-emerald-500 border border-emerald-100"><Zap className="w-4 h-4"/></div>
                        <span className="font-bold text-slate-700 text-sm">Notes Tracker AI Merging</span>
                     </td>
                     <td className="py-5 px-6 font-medium text-slate-500 text-sm">Per Explicit RAG API Sequence Executed</td>
                     <td className="py-5 px-6">
                        <span className="px-3 py-1 bg-emerald-50 text-emerald-600 font-black text-xs uppercase tracking-widest rounded-md border border-emerald-100 border-dashed">
                           0.5 AI Credits
                        </span>
                     </td>
                  </tr>
               </tbody>
            </table>
         </div>
      </div>
    </div>
  );
}

export default function PricingPage() {
  return (
    <Suspense fallback={<div className="min-h-screen p-8 text-center text-white/50 pt-32 font-bold animate-pulse">Loading Ledger...</div>}>
      <PricingContent />
    </Suspense>
  );
}
