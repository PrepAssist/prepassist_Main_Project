"use client";

import { useState, useEffect } from "react";
import { auth } from "@/lib/firebase";
import { sendEmailVerification, onAuthStateChanged } from "firebase/auth";
import { motion, AnimatePresence } from "framer-motion";
import { Mail, ArrowRight, Loader2, Target, BrainCircuit, ShieldAlert, RefreshCcw } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { isAdminEmail } from "@/lib/rbac";

export default function VerifyEmailPage() {
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState({ text: "", type: "" });
  const [userEmail, setUserEmail] = useState("");
  const router = useRouter();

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

  const handleResend = async () => {
      setLoading(true);
      setMessage({ text: "", type: "" });
      try {
          if (auth.currentUser) {
              await sendEmailVerification(auth.currentUser);
              setMessage({ text: "Verification email sent! Please check your inbox and spam folder.", type: "success" });
          }
      } catch (error: any) {
          setMessage({ text: error.message || "Failed to send email. Please try again later.", type: "error" });
      } finally {
          setLoading(false);
      }
  };

  const handleCheckStatus = async () => {
      setChecking(true);
      setMessage({ text: "", type: "" });
      try {
          if (auth.currentUser) {
              await auth.currentUser.reload();
              if (auth.currentUser.emailVerified) {
                  setMessage({ text: "Email verified successfully! Redirecting to dashboard...", type: "success" });
                  setTimeout(() => {
                      window.location.href = "/dashboard";
                  }, 1500);
              } else {
                  setMessage({ text: "Email is not verified yet. Please click the link in your email.", type: "error" });
              }
          }
      } catch (error: any) {
          setMessage({ text: "Failed to check status. Try refreshing the page.", type: "error" });
      } finally {
          setChecking(false);
      }
  };

  return (
    <div className="min-h-screen bg-[#020617] flex font-sans overflow-hidden">
      
      {/* LEFT MARKETING PANEL (Visible solely on Desktop) */}
      <div className="hidden lg:flex w-1/2 relative flex-col justify-between overflow-hidden shadow-[20px_0_50px_rgba(0,0,0,0.5)] z-20">
         <div className="absolute inset-0 z-0">
            <Image 
              src="/ai_upsc_marketing.png"
              sizes="(max-width: 768px) 100vw, 50vw"
              alt="AI UPSC Ecosystem Platform Architecture"
              fill 
              className={`object-cover transition-all duration-[3000ms] scale-100 opacity-20`}
              priority
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#020617] via-[#020617]/70 to-[#020617]/10" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#020617] via-[#020617]/20 to-transparent" />
         </div>

         <div className="relative z-10 p-16 h-full flex flex-col justify-between max-w-2xl">
            <Link href="/" className="inline-block bg-white p-2 rounded-xl w-32 hover:scale-105 transition-transform shadow-\[0_0_30px_rgba(255,255,255,0.1)\]">
                <Image src="/1024x1024.png" unoptimized alt="PrepAssist Logo" width={100} height={100} className="object-contain" priority />
             </Link>

            <AnimatePresence mode="wait">
               <motion.div 
                 initial={{ opacity: 0, x: -30 }}
                 animate={{ opacity: 1, x: 0 }}
                 className="mt-auto mb-16"
               >
                 <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/5 border border-white/10 text-[10px] font-black tracking-widest text-emerald-400 mb-6 backdrop-blur-md uppercase shadow-lg">
                    Security Verification
                 </div>
                 
                 <h1 className="text-5xl font-black text-white leading-[1.1] mb-6 tracking-tighter drop-shadow-2xl">
                    Verify Your <span className="text-transparent bg-clip-text bg-gradient-to-r from-emerald-400 to-sky-400">Identity</span>.
                 </h1>
                 
                 <p className="text-lg text-white/60 font-medium leading-relaxed drop-shadow-md">
                    To maintain the highest security standards within the preparation ecosystem, we require email verification before granting dashboard access.
                 </p>

                 <motion.div className="mt-10 grid grid-cols-2 gap-4">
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
           className="w-full max-w-md p-8 glass rounded-3xl z-10 border border-white/5 shadow-[0_0_50px_rgba(0,0,0,0.5)] backdrop-blur-2xl bg-[#0a0f1c]/80 my-auto text-center"
         >
           
           <div className="flex flex-col items-center mb-8">
              <div className="w-20 h-20 rounded-full bg-amber-500/10 border border-amber-500/20 flex items-center justify-center mb-6 shadow-[0_0_30px_rgba(245,158,11,0.2)]">
                 <ShieldAlert className="w-10 h-10 text-amber-400" />
              </div>
              <h2 className="text-3xl font-black text-white mb-2 tracking-tight">
                Check Your Email
              </h2>
              <p className="text-white/60 text-sm font-medium mt-2">
                We sent a verification link to <span className="text-white font-bold">{userEmail}</span>. Please click the link to secure your account.
              </p>
           </div>

           {message.text && (
             <motion.div initial={{opacity:0, y:-5}} animate={{opacity:1, y:0}} className={`p-4 border rounded-xl flex items-center justify-center mb-6 ${message.type === 'error' ? 'bg-red-500/10 border-red-500/20' : 'bg-emerald-500/10 border-emerald-500/20'}`}>
               <p className={`text-sm text-center font-bold ${message.type === 'error' ? 'text-red-400' : 'text-emerald-400'}`}>{message.text}</p>
             </motion.div>
           )}

           <div className="space-y-4">
              <button 
                 onClick={handleCheckStatus}
                 disabled={checking || loading}
                 className="w-full py-4 bg-white text-black hover:bg-white/90 rounded-xl font-bold text-sm transition-all flex items-center justify-center gap-2 group disabled:opacity-70 disabled:cursor-not-allowed shadow-xl"
              >
                 {checking ? <Loader2 className="w-5 h-5 animate-spin" /> : (
                    <>
                       I have verified my email <RefreshCcw className="w-4 h-4 group-hover:rotate-180 transition-transform duration-500" />
                    </>
                 )}
              </button>

              <button 
                 onClick={handleResend}
                 disabled={loading || checking}
                 className="w-full py-4 bg-transparent border border-white/10 text-white hover:bg-white/5 rounded-xl font-bold text-sm transition-all flex items-center justify-center gap-2 group disabled:opacity-70 disabled:cursor-not-allowed"
              >
                 {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : (
                    <>
                       Resend Link <Mail className="w-4 h-4" />
                    </>
                 )}
              </button>
           </div>

           <div className="mt-8 text-center border-t border-white/5 pt-6">
              <button onClick={() => { auth.signOut(); router.push('/login'); }} className="text-indigo-400 font-bold hover:text-indigo-300 transition-colors uppercase tracking-wider text-xs">
                Log Out
              </button>
           </div>
         </motion.div>
      </div>
    </div>
  );
}
