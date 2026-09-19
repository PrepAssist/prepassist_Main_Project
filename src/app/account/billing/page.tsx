"use client";

import { useState, useEffect, Suspense, useRef } from "react";
import { Check, Star, Zap, CreditCard, Loader2, Bot, ScanSearch, FileText, CheckCircle } from "lucide-react";
import { doc, onSnapshot } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { onAuthStateChanged } from "firebase/auth";
import { fetchUserProfile, addCredits, logTransaction, unlockCloudVault } from "@/lib/credits";
import { redeemPromocode } from "@/lib/promocodes";
import { useRouter } from "next/navigation";
import Script from "next/script";

function AccountBillingContent() {
  const router = useRouter();
  const [userId, setUserId] = useState<string>("");
  const [userEmail, setUserEmail] = useState<string>("");
  const [currentCredits, setCurrentCredits] = useState<number | null>(null);
  const [currentTier, setCurrentTier] = useState<string>("free");
  const [userStorageLimit, setUserStorageLimit] = useState<number>(0);
  const [isProcessing, setIsProcessing] = useState(false);
  const [promoCodeInput, setPromoCodeInput] = useState("");
  const [isRedeeming, setIsRedeeming] = useState(false);
  const [promoMessage, setPromoMessage] = useState<{text: string, type: 'error' | 'success'} | null>(null);
  const [paymentStatus, setPaymentStatus] = useState<'idle' | 'pending' | 'cancelled'>("idle");
  const [unlockedTier, setUnlockedTier] = useState<'starter' | 'pro' | 'ultimate' | null>(null);
  const currentTierRef = useRef<string>("free");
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
           // Ensure profile exists natively
           await fetchUserProfile(user.uid);
           
           // Bind real-time telemetry array
           let isFirstSnapshot = true;
           unsubSnapshot = onSnapshot(doc(db, "users", user.uid), (docSnap) => {
              if (docSnap.exists()) {
                 const data = docSnap.data();
                 setCurrentCredits(data.credits || 0);
                 
                 const newTier = data.tier || "free";
                 const prevTier = currentTierRef.current;
                 
                 // If tier changed from free/pro to higher tier dynamically (ignore initial load)
                 if (!isFirstSnapshot && prevTier !== newTier && (newTier === 'starter' || newTier === 'pro' || newTier === 'ultimate')) {
                     setUnlockedTier(newTier as 'starter'|'pro'|'ultimate');
                     setPaymentStatus('idle'); // Clear pending banner
                 }
                 
                 currentTierRef.current = newTier;
                 setCurrentTier(newTier);
                 let baseLimit = newTier === 'ultimate' ? (2 * 1024 * 1024 * 1024) : (newTier === 'pro' ? (1024 * 1024 * 1024) : 0);
                 let extraStorage = data.storageLimitBytes || (data.hasCloudNotes ? (1024 * 1024 * 1024) : 0);
                 setUserStorageLimit(baseLimit + extraStorage);
                 isFirstSnapshot = false;
              }
           });
        } else {
           setUserId("");
           setUserEmail("");
        }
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
     if (!userId) return alert("Please authenticate first.");
     const currentUser = auth.currentUser;
     setIsProcessing(true);
     const pack = topUpPricing[selectedPack as keyof typeof topUpPricing];
     
     await processRazorpayPayment(pack.price * 100, pack.name, async () => {
         await Promise.all([
             addCredits(userId, selectedPack),
             logTransaction(userId, selectedPack, pack.price, pack.name, 'Success')
         ]);

         if (userEmail || currentUser?.email) {
             fetch("/api/email/receipt", {
                 method: "POST",
                 headers: { "Content-Type": "application/json" },
                 body: JSON.stringify({
                     to: userEmail || currentUser?.email,
                     userName: currentUser?.displayName || "",
                     planName: `${pack.name} (${selectedPack} Credits Top-up)`,
                     amount: pack.price,
                 })
             }).catch((e) => console.error("Receipt email error:", e));
         }

         router.push(`/payment-success?plan=${encodeURIComponent(pack.name)}&credits=${selectedPack}&amount=${pack.price}`);
     });
  };

  const PAYMENT_LINKS = {
     starter:  'https://rzp.io/rzp/Robbfn2c',
     pro:      'https://rzp.io/rzp/e2h4CpU',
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
     if (!userId) return alert("Please authenticate first.");
     const currentUser = auth.currentUser;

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
              unlockCloudVault(userId),
              logTransaction(userId, 0, 149, "Cloud Vault Storage", 'Success')
          ]);

          if (userEmail || currentUser?.email) {
              fetch("/api/email/receipt", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                      to: userEmail || currentUser?.email,
                      userName: currentUser?.displayName || "",
                      planName: "Cloud Vault Storage (1 GB Extra)",
                      amount: 149,
                  })
              }).catch((e) => console.error("Receipt email error:", e));
          }

          router.push(`/payment-success?plan=${encodeURIComponent("Cloud Vault Storage")}&credits=0&amount=149`);
      });
  };

  const handleRedeem = async () => {
     if (!userId || !promoCodeInput.trim()) return;
     setIsRedeeming(true);
     setPromoMessage(null);
     try {
         const credits = await redeemPromocode(promoCodeInput, userId);
         setPromoMessage({ text: `Success! ${credits} AI Credits mathematically injected safely.`, type: 'success' });
         setPromoCodeInput("");
     } catch (err: any) {
         setPromoMessage({ text: err.message, type: 'error' });
     } finally {
         setIsRedeeming(false);
     }
  };

  return (
    <div className="w-full text-white pb-20">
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
                     {unlockedTier === 'starter' ? 'Starter' : unlockedTier === 'pro' ? 'UPSC Pro' : 'UPSC Ultimate'} Unlocked
                  </h2>
                  <p className="text-emerald-400 text-sm font-bold tracking-widest uppercase">System Core Upgraded Successfully</p>
               </div>
               
               <div className="bg-white/5 border border-white/10 rounded-2xl p-5 mb-8 space-y-3">
                  <p className="text-xs font-black uppercase tracking-widest text-white/50 mb-4">New Capabilities Natively Active:</p>
                  
                  {unlockedTier === 'starter' && (
                     <>
                        <div className="flex items-center gap-3"><CheckCircle className="w-4 h-4 text-emerald-500" /><span className="text-sm font-bold text-white/90">1 AI Credit natively injected</span></div>
                        <div className="flex items-center gap-3"><CheckCircle className="w-4 h-4 text-emerald-500" /><span className="text-sm font-bold text-white/90">Trial Pipeline Execution</span></div>
                        <div className="flex items-center gap-3"><CheckCircle className="w-4 h-4 text-emerald-500" /><span className="text-sm font-bold text-white/90">Entry-level Analytics</span></div>
                     </>
                  )}
                  {unlockedTier === 'pro' && (
                      <>
                         <div className="flex items-center gap-3"><CheckCircle className="w-4 h-4 text-emerald-500" /><span className="text-sm font-bold text-white/90">100 AI Credits natively injected</span></div>
                         <div className="flex items-center gap-3"><CheckCircle className="w-4 h-4 text-emerald-500" /><span className="text-sm font-bold text-white/90">1 GB AI Vector Database Storage unlocked</span></div>
                         <div className="flex items-center gap-3"><CheckCircle className="w-4 h-4 text-emerald-500" /><span className="text-sm font-bold text-white/90">Limited Recordings courses access</span></div>
                      </>
                   )}
                   {unlockedTier === 'ultimate' && (
                      <>
                         <div className="flex items-center gap-3"><CheckCircle className="w-4 h-4 text-emerald-500" /><span className="text-sm font-bold text-white/90">200 AI Credits natively injected</span></div>
                         <div className="flex items-center gap-3"><CheckCircle className="w-4 h-4 text-emerald-500" /><span className="text-sm font-bold text-white/90">2 GB AI Vector Database Storage assigned</span></div>
                         <div className="flex items-center gap-3"><CheckCircle className="w-4 h-4 text-emerald-500" /><span className="text-sm font-bold text-white/90">Unlimited Recording courses & Library access</span></div>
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

      {/* Payment Status Banner */}
      {paymentStatus === 'pending' && (
        <div className="mb-6 flex items-center justify-between bg-indigo-500/10 border border-indigo-500/30 rounded-2xl px-5 py-4">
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
      )}
      {paymentStatus === 'cancelled' && (
        <div className="mb-6 flex items-center justify-between bg-rose-500/10 border border-rose-500/30 rounded-2xl px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="text-2xl">❌</span>
            <div>
              <p className="text-rose-300 text-sm font-black">Payment was cancelled.</p>
              <p className="text-white/40 text-xs font-medium">No amount was deducted. You can try again anytime.</p>
            </div>
          </div>
          <button onClick={() => setPaymentStatus('idle')} className="text-white/30 hover:text-white/60 text-xs font-bold transition-colors">✕ Dismiss</button>
        </div>
      )}

      <div className="mb-10 text-left">
        <h1 className="text-3xl font-black text-white drop-shadow-sm tracking-tight mb-2">Native Billing Matrix</h1>
        <p className="text-sm text-white/50 font-medium">Manage your UPSC Core Subscription, augment cloud endpoints, and execute AI Top-Ups directly from the internal ledger.</p>
      </div>

      <div className={`grid grid-cols-1 ${isLocal ? 'md:grid-cols-2 lg:grid-cols-4' : 'md:grid-cols-3 lg:grid-cols-3'} gap-6`}>
         {/* Free Tier */}
         <div className="glass border border-white/5 bg-[#020617]/50 rounded-3xl p-6 flex flex-col relative shadow-xl">
            <h3 className="text-xl font-black text-white mb-2">UPSC Default</h3>
            <p className="text-white/40 text-xs font-medium h-8">Essential tools for baseline navigation.</p>
            <div className="my-6 flex items-baseline gap-1">
               <span className="text-4xl font-black text-white">₹0</span>
               <span className="text-white/40 font-bold text-xs">/mo</span>
            </div>
            <ul className="space-y-4 mb-6 flex-1 text-xs">
               <li className="flex items-center gap-2 text-white/70 font-medium"><Check className="w-4 h-4 text-emerald-400 shrink-0"/> 10 Free AI Credits globally</li>
               <li className="flex items-center gap-2 text-white/70 font-medium"><Check className="w-4 h-4 text-emerald-400 shrink-0"/> Standard News Analytics</li>
               <li className="flex items-center gap-2 text-white/40 font-medium"><Check className="w-4 h-4 text-white/20 shrink-0"/> Local Notes Tracker (No RAG)</li>
            </ul>
            <button disabled className="w-full py-3 rounded-xl font-bold text-xs bg-white/5 text-white/30 border border-white/5">{currentTier === 'free' ? 'Active Primary Tier' : 'Default Base'}</button>
         </div>

         {/* Starter Tier (Simulations Only) */}
         {isLocal && (
            <div className="glass border border-sky-500/30 bg-sky-500/5 rounded-3xl p-6 flex flex-col relative shadow-xl hover:border-sky-500/50 transition-colors animate-fade-in">
               <h3 className="text-xl font-black text-white mb-2">Starter</h3>
               <p className="text-sky-200/60 text-xs font-medium h-8">A trial expansion array to test the primary capabilities live.</p>
               <div className="my-6 flex items-baseline gap-1">
                  <span className="text-4xl font-black text-white">₹10</span>
                  <span className="text-white/40 font-bold text-xs">/mo</span>
               </div>
               <ul className="space-y-4 mb-6 flex-1 text-xs">
                  <li className="flex items-center gap-2 text-white/80 font-bold"><Check className="w-4 h-4 text-sky-400 shrink-0"/> 1 AI Credit natively</li>
                  <li className="flex items-center gap-2 text-white/80 font-bold"><Check className="w-4 h-4 text-sky-400 shrink-0"/> Trial Pipeline Execution</li>
                  <li className="flex items-center gap-2 text-white/80 font-bold"><Check className="w-4 h-4 text-sky-400 shrink-0"/> Entry-level Analytics</li>
               </ul>
               {currentTier === 'starter' ? (
                  <button disabled className="w-full py-3 rounded-xl font-bold text-xs bg-sky-500/20 text-sky-300 border border-sky-500/50">Active Tier</button>
               ) : (
                  <button 
                     onClick={() => handlePaymentLink('starter')} 
                     disabled={isProcessing} 
                     className="w-full py-3 rounded-xl text-xs font-black uppercase tracking-widest transition-all border flex items-center justify-center gap-2 bg-sky-600 hover:bg-sky-500 text-white shadow-lg border-sky-500 disabled:opacity-50"
                  >
                     Unlock Starter
                  </button>
               )}
            </div>
         )}

         {/* Pro Tier */}
         <div className="glass border border-indigo-500/30 bg-indigo-500/5 rounded-3xl p-6 flex flex-col relative shadow-[0_0_30px_rgba(99,102,241,0.15)] transform lg:-translate-y-4">
            <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-gradient-to-r from-indigo-500 to-sky-500 text-white text-[10px] font-black uppercase tracking-widest px-4 py-1 rounded-full shadow-lg border border-white/10">Most Popular</div>
            <h3 className="text-xl font-black text-white mb-2 flex items-center gap-2"><Star className="w-5 h-5 text-indigo-400 fill-indigo-400"/> UPSC Pro</h3>
            <p className="text-indigo-200/60 text-xs font-medium h-8">Aggressive semantic extraction logic unchained.</p>
            <div className="my-6 flex items-baseline gap-1">
               <span className="text-4xl font-black text-white">₹399</span>
               <span className="text-white/40 font-bold text-xs">/mo</span>
            </div>
            <ul className="space-y-4 mb-6 flex-1 text-xs">
               <li className="flex items-center gap-2 text-white/80 font-bold"><Check className="w-4 h-4 text-indigo-400 shrink-0"/> 100 AI Credits natively</li>
               <li className="flex items-center gap-2 text-white/80 font-bold"><Check className="w-4 h-4 text-indigo-400 shrink-0"/> 1 GB AI Vector Database Storage</li>
               <li className="flex items-center gap-2 text-white/80 font-bold"><Check className="w-4 h-4 text-indigo-400 shrink-0"/> Limited Recordings courses</li>
            </ul>
            {currentTier === 'pro' ? (
               <button disabled className="w-full py-3 rounded-xl font-bold text-xs bg-indigo-500/20 text-indigo-300 border border-indigo-500/50">Active Tier</button>
            ) : (
               <button 
                  onClick={() => handlePaymentLink('pro')} 
                  disabled={isProcessing} 
                  className="w-full py-3 rounded-xl text-xs font-black uppercase tracking-widest transition-all border flex items-center justify-center gap-2 bg-indigo-500 hover:bg-indigo-400 text-white shadow-lg shadow-indigo-500/20 border-indigo-400 disabled:opacity-50"
               >
                  <Zap className="w-4 h-4" /> 
                  Expand Limits
               </button>
            )}
         </div>

         {/* Ultimate Tier */}
         <div className="glass border border-white/5 bg-[#020617]/50 rounded-3xl p-6 flex flex-col relative shadow-xl hover:border-white/10 transition-colors">
            <h3 className="text-xl font-black text-white mb-2">UPSC Ultimate</h3>
            <p className="text-white/40 text-xs font-medium h-8">Maximum core compute capabilities dynamically unlocked.</p>
            <div className="my-6 flex items-baseline gap-1">
               <span className="text-4xl font-black text-white">₹699</span>
               <span className="text-white/40 font-bold text-xs">/mo</span>
            </div>
            <ul className="space-y-4 mb-6 flex-1 text-xs">
               <li className="flex items-center gap-2 text-white/80 font-medium"><Check className="w-4 h-4 text-amber-400 shrink-0"/> 200 AI Credits natively</li>
               <li className="flex items-center gap-2 text-white/80 font-medium"><Check className="w-4 h-4 text-amber-400 shrink-0"/> 2 GB AI Vector Database Storage</li>
               <li className="flex items-center gap-2 text-white/80 font-medium"><Check className="w-4 h-4 text-amber-400 shrink-0"/> Unlimited Recording courses & Library</li>
            </ul>
            {currentTier === 'ultimate' ? (
               <button disabled className="w-full py-3 rounded-xl font-bold text-xs bg-amber-500/20 text-amber-300 border border-amber-500/50">Active Tier</button>
            ) : (
               <button 
                  onClick={() => handlePaymentLink('ultimate')} 
                  disabled={isProcessing} 
                  className="w-full py-3 rounded-xl font-bold text-xs transition-all shadow-xl bg-white text-black hover:bg-white/80 disabled:opacity-50"
               >
                  Engage Ultimate Mode
               </button>
            )}
         </div>
      </div>

      {/* Cloud Storage & Top-Ups Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-10">
         {/* Cloud Notes Vault Upgrade */}
         <div className="glass border border-sky-500/20 bg-sky-500/5 rounded-3xl p-6 relative overflow-hidden group">
            <div className="absolute -right-20 -bottom-20 w-64 h-64 bg-sky-500/10 blur-[80px] pointer-events-none transition-all group-hover:bg-sky-500/20"></div>
            <div className="relative z-10">
               <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-sky-500/20 text-sky-400 text-[10px] font-black uppercase tracking-widest border border-sky-500/30 mb-4">Cloud Component</div>
               <h2 className="text-2xl font-black text-white">Permanently Expand Vault</h2>
               <p className="text-white/50 text-xs leading-relaxed max-w-sm mt-2 mb-6">
                  Persist an additional 1 GB of your intensive preparation vectors directly in the secure object array without limitations.
               </p>
                 {(() => {
                   const baseLimit = currentTier === 'ultimate' ? (2 * 1024 * 1024 * 1024) : (currentTier === 'pro' ? (1024 * 1024 * 1024) : 0);
                   const totalLimit = baseLimit + userStorageLimit;
                   const maxLimit = currentTier === 'ultimate' ? (3 * 1024 * 1024 * 1024) : (currentTier === 'pro' ? (2 * 1024 * 1024 * 1024) : (1024 * 1024 * 1024));
                   const hasReachedMaxStorage = totalLimit >= maxLimit;

                   return (
                      <>
                         <div className="flex items-end justify-between border-t border-white/5 pt-6 mt-auto">
                            <div>
                               <div className="text-white/30 text-[10px] font-black uppercase tracking-widest">Base Rate</div>
                               <span className="text-3xl font-black text-sky-400 border-b border-sky-500/30">₹149</span>
                            </div>
                            {hasReachedMaxStorage ? (
                               <button disabled className="py-2.5 px-6 bg-slate-900 border border-slate-800 text-slate-500 rounded-xl text-xs font-black cursor-not-allowed">
                                  Limit Reached
                               </button>
                            ) : (
                               <button onClick={handleBuyCloudNotes} disabled={isProcessing} className="py-2.5 px-6 bg-sky-600 hover:bg-sky-500 text-white rounded-xl text-xs font-black shadow-[0_0_15px_rgba(2,132,199,0.5)] transition-all disabled:opacity-50">
                                  Construct Storage
                               </button>
                            )}
                         </div>
                         {hasReachedMaxStorage && (
                            <div className="text-rose-400 text-[10px] font-bold bg-rose-500/10 border border-rose-500/20 p-3 rounded-xl mt-4 leading-relaxed">
                               You have reached the maximum storage limit for your plan. To add new notes, please clear up space in your Cloud Vault.
                            </div>
                         )}
                      </>
                   );
                })()}
            </div>
         </div>

         {/* AI Credits Direct Payload Top-Ups */}
         <div className="glass border border-white/10 bg-[#020617]/80 rounded-3xl p-6">
            <div className="flex items-center gap-3 mb-6">
               <CreditCard className="w-6 h-6 text-emerald-400"/>
               <div>
                  <h2 className="text-xl font-black text-white">Direct Compute Top-ups</h2>
                  <p className="text-white/40 text-[10px] font-bold uppercase tracking-widest mt-1">Non-Expiring Ledger Credits</p>
               </div>
            </div>
            
            <div className="flex gap-2 mb-6 bg-white/[0.02] p-1.5 rounded-xl border border-white/5 overflow-x-auto custom-scrollbar">
                 {[1, 80, 170, 280, 399]
                   .filter(amt => amt !== 1 || isLocal)
                   .map(amt => (
                  <button 
                     key={amt} 
                     onClick={() => setSelectedPack(amt)}
                     className={`flex-1 min-w-[70px] py-2.5 rounded-lg text-xs font-black transition-all border ${selectedPack === amt ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/50 shadow-inner' : 'bg-transparent text-white/50 hover:bg-white/5 border-transparent'}`}
                  >
                     {amt} <span className="text-[9px] text-white/30 uppercase ml-1">Credits</span>
                  </button>
               ))}
            </div>
            
            <div className="flex items-end justify-between border-t border-white/5 pt-6 mt-auto">
               <div>
                  <div className="text-white/30 text-[10px] font-black uppercase tracking-widest">Calculated Cost</div>
                  <span className="text-3xl font-black text-white drop-shadow-md">₹{topUpPricing[selectedPack as keyof typeof topUpPricing].price}</span>
               </div>
               <button 
                  onClick={handleTopUp}
                  disabled={isProcessing}
                  className="py-2.5 px-6 bg-emerald-500/20 border border-emerald-500/50 hover:bg-emerald-500/30 text-emerald-300 rounded-xl text-xs font-black flex items-center justify-center gap-2 disabled:opacity-50 transition-colors"
               >
                  {isProcessing ? <Loader2 className="w-4 h-4 animate-spin"/> : <><Zap className="w-3 h-3"/> Inject Funds</>}
               </button>
            </div>
         </div>
      </div>

      {/* Promotional Redemption Block natively tied to Ledger array */}
      <div className="glass border border-amber-500/20 bg-[#020617]/80 rounded-3xl p-6 mt-6 flex flex-col md:flex-row items-center justify-between gap-6 relative overflow-hidden w-full">
          <div className="absolute top-0 right-1/4 w-64 h-64 bg-amber-500/5 blur-[80px] pointer-events-none"></div>
          <div className="relative z-10 w-full md:w-1/2">
             <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-amber-500/10 text-amber-500 text-[10px] font-black uppercase tracking-widest border border-amber-500/30 mb-4">Promotional Sequence</div>
             <h2 className="text-xl font-black text-white">Redeem Network Code</h2>
             <p className="text-white/40 text-[10px] font-bold uppercase tracking-widest mt-1 mb-2 max-w-sm">Inject Free Compute limits seamlessly via designated external campaign arrays.</p>
             {promoMessage && (
                <div className={`mt-2 text-xs font-bold px-3 py-2 rounded-lg border ${promoMessage.type === 'success' ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400' : 'bg-rose-500/10 border-rose-500/30 text-rose-400'}`}>
                   {promoMessage.text}
                </div>
             )}
          </div>
          <div className="relative z-10 w-full md:w-1/2 flex items-center gap-3">
             <input type="text" value={promoCodeInput} onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())} placeholder="ENTER CODE" className="w-full bg-black/50 border border-white/10 p-4 rounded-xl uppercase font-black text-white focus:outline-none focus:border-amber-500/50 shadow-inner tracking-widest" />
             <button onClick={handleRedeem} disabled={isRedeeming || !promoCodeInput} className="min-w-[140px] px-6 py-4 bg-amber-500/20 text-amber-400 hover:bg-amber-500/30 border border-amber-500/50 rounded-xl font-black text-xs uppercase tracking-widest transition-all disabled:opacity-50 flex items-center justify-center gap-2 shadow-lg">
                 {isRedeeming ? <Loader2 className="w-4 h-4 animate-spin"/> : "Execute"}
             </button>
          </div>
      </div>

      {/* Feature AI Compute Table */}
      <div className="glass border border-white/10 bg-[#020617]/50 rounded-3xl p-6 md:p-10 mt-6 relative overflow-hidden w-full">
         <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-full h-full bg-indigo-500/5 blur-[120px] pointer-events-none"></div>
         <div className="relative z-10">
            <h2 className="text-2xl font-black text-white mb-2">Platform Compute Usage Table</h2>
            <p className="text-white/50 text-sm font-medium mb-8 max-w-xl">
               Various platform features dynamically deduct AI credits depending heavily on the intensity of the LLM compute requested by the native backend layer.
            </p>

            <div className="overflow-x-auto">
               <table className="w-full text-left border-collapse">
                  <thead>
                     <tr className="border-b border-white/10">
                        <th className="py-4 px-2 text-white/50 font-black uppercase tracking-widest text-[10px]">Matrix Feature</th>
                        <th className="py-4 px-2 text-white/50 font-black uppercase tracking-widest text-[10px]">Ledger Cost</th>
                        <th className="py-4 px-2 text-white/50 font-black uppercase tracking-widest text-[10px]">Description</th>
                     </tr>
                  </thead>
                  <tbody className="text-sm font-medium text-white/80">
                     <tr className="border-b border-white/5 hover:bg-white/[0.02] transition-colors">
                        <td className="py-5 px-2 flex items-center gap-3">
                           <div className="p-2 bg-indigo-500/20 rounded-lg text-indigo-400"><Bot className="w-4 h-4" /></div>
                           <span className="font-bold text-white uppercase tracking-wider text-xs">Standard AI Mentor Chat</span>
                        </td>
                        <td className="py-5 px-2">
                           <span className="bg-amber-500/20 text-amber-500 border border-amber-500/30 px-3 py-1 rounded font-black text-xs uppercase tracking-widest">-1 Credit</span>
                        </td>
                        <td className="py-5 px-2 text-white/50 text-xs">Standard conversational queries fired against the master intelligence cluster.</td>
                     </tr>
                     <tr className="border-b border-white/5 hover:bg-white/[0.02] transition-colors">
                        <td className="py-5 px-2 flex items-center gap-3">
                           <div className="p-2 bg-emerald-500/20 rounded-lg text-emerald-400"><FileText className="w-4 h-4" /></div>
                           <span className="font-bold text-white uppercase tracking-wider text-xs">Dynamic Raw Notes Builder</span>
                        </td>
                        <td className="py-5 px-2">
                           <span className="bg-amber-500/20 text-amber-500 border border-amber-500/30 px-3 py-1 rounded font-black text-xs uppercase tracking-widest">-2 Credits</span>
                        </td>
                        <td className="py-5 px-2 text-white/50 text-xs">Executing high-yield structural extractions natively within the Notes Tracker.</td>
                     </tr>
                     <tr className="border-white/5 hover:bg-white/[0.02] transition-colors">
                        <td className="py-5 px-2 flex items-center gap-3">
                           <div className="p-2 bg-rose-500/20 rounded-lg text-rose-400"><ScanSearch className="w-4 h-4" /></div>
                           <span className="font-bold text-white uppercase tracking-wider text-xs">Smart Book Scanner (X-Ray)</span>
                        </td>
                        <td className="py-5 px-2">
                           <span className="bg-rose-500/20 text-rose-400 border border-rose-500/30 px-3 py-1 rounded font-black text-xs uppercase tracking-widest">-5 Credits</span>
                        </td>
                        <td className="py-5 px-2 text-white/50 text-xs">Heavy-duty Multimodal Image & Document ingestion utilizing intensive internal verification.</td>
                     </tr>
                  </tbody>
               </table>
            </div>
         </div>
      </div>

    </div>
  );
}

export default function AccountBillingPage() {
  return (
    <Suspense fallback={<div className="h-40 flex items-center justify-center text-white/30 font-bold text-sm uppercase tracking-widest animate-pulse"><Loader2 className="w-5 h-5 animate-spin mr-3"/> Establishing Ledger Array...</div>}>
      <AccountBillingContent />
    </Suspense>
  );
}
