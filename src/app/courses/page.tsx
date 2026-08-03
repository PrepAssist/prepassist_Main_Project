"use client";

import { useEffect, useState, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { onAuthStateChanged, User } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { 
  GraduationCap, 
  Rocket, 
  Sparkles, 
  BookOpen, 
  ArrowRight, 
  ShieldCheck, 
  AlertCircle, 
  Loader2,
  Tv,
  CheckCircle2
} from "lucide-react";

export default function CoursesPortal() {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [ssoLoading, setSsoLoading] = useState(false);
  const [ssoStep, setSsoStep] = useState<"idle" | "token" | "redirect">("idle");
  const [error, setError] = useState<string | null>(null);

  const autoSsoTriggered = useRef(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (loading || autoSsoTriggered.current) return;

    const params = new URLSearchParams(window.location.search);
    const isSso = params.get("sso") === "true";
    const appToken = params.get("token");

    if (isSso) {
      autoSsoTriggered.current = true;
      if (appToken) {
        setSsoLoading(true);
        setSsoStep("redirect");
        const ssoBaseUrl = process.env.NEXT_PUBLIC_COURSES_SSO_URL || "https://learn.prepassist.in/sso/login";
        const form = document.createElement("form");
        form.method = "POST";
        form.action = ssoBaseUrl;

        const input = document.createElement("input");
        input.type = "hidden";
        input.name = "firebase_token";
        input.value = appToken;

        form.appendChild(input);
        document.body.appendChild(form);
        form.submit();
      } else if (currentUser) {
        handleAccessCourses();
      }
    }
  }, [loading, currentUser]);

  const handleAccessCourses = async () => {
    try {
      setError(null);
      setSsoLoading(true);
      setSsoStep("token");

      const user = auth.currentUser;
      if (!user) {
        throw new Error("Authentication session missing. Please log in again.");
      }

      const idToken = await user.getIdToken(true);
      if (!idToken) {
        throw new Error("Failed to retrieve authentication token.");
      }

      setSsoStep("redirect");
      
      // Perform a POST redirect to LMS SSO endpoint using form submission
      // sending the raw Firebase ID Token JWT (which has exactly two dots)
      const ssoBaseUrl = process.env.NEXT_PUBLIC_COURSES_SSO_URL || "https://learn.prepassist.in/sso/login";
      
      const form = document.createElement("form");
      form.method = "POST";
      form.action = ssoBaseUrl;

      const input = document.createElement("input");
      input.type = "hidden";
      input.name = "firebase_token";
      input.value = idToken; // The raw Firebase ID Token JWT

      form.appendChild(input);
      document.body.appendChild(form);
      
      // Short delay for visual transition effect
      setTimeout(() => {
        form.submit();
      }, 800);



    } catch (err: any) {
      console.error("SSO flow error:", err);
      setError(err.message || "An unexpected error occurred during redirection.");
      setSsoLoading(false);
      setSsoStep("idle");
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#020617] flex flex-col items-center justify-center p-6 relative overflow-hidden select-none">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-indigo-500/5 rounded-full blur-[120px] pointer-events-none" />
        <Loader2 className="w-10 h-10 text-indigo-400 animate-spin mb-4" />
        <p className="text-sm font-semibold text-slate-400 tracking-wide uppercase">
          Verifying Identity...
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#020617] flex items-center justify-center p-6 relative overflow-hidden select-none">
      {/* Dynamic Background Glow Effects */}
      <div className="absolute top-1/4 left-1/4 w-[500px] h-[500px] bg-indigo-500/8 rounded-full blur-[150px] pointer-events-none" />
      <div className="absolute bottom-1/4 right-1/4 w-[400px] h-[400px] bg-purple-500/8 rounded-full blur-[150px] pointer-events-none" />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-violet-500/5 rounded-full blur-[200px] pointer-events-none" />

      {/* Main Container Card */}
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 15 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.5, ease: "easeOut" }}
        className="w-full max-w-2xl bg-white/[0.02] backdrop-blur-3xl border border-white/[0.06] rounded-[32px] p-8 md:p-12 shadow-[0_40px_120px_rgba(0,0,0,0.8)] relative z-10"
      >
        {/* Top Header Card */}
        <div className="text-center mb-8">
          <motion.div
            initial={{ scale: 0.8 }}
            animate={{ scale: 1 }}
            transition={{ duration: 0.4, type: "spring", stiffness: 150 }}
            className="w-20 h-20 mx-auto mb-6 flex items-center justify-center relative"
          >
            <div className="absolute inset-0 rounded-2xl bg-gradient-to-br from-indigo-500/20 to-purple-500/20 border border-indigo-500/20 shadow-[0_0_40px_rgba(99,102,241,0.15)]" />
            <GraduationCap className="w-10 h-10 text-indigo-400 relative z-10" />
          </motion.div>

          <h1 className="text-3xl font-extrabold text-white tracking-tight mb-3">
            PrepAssist Courses Portal
          </h1>
          <p className="text-sm text-slate-400 max-w-md mx-auto leading-relaxed">
            Welcome, <span className="text-indigo-400 font-bold">{currentUser?.displayName || currentUser?.email || "Aspirant"}</span>. Access expert lectures, syllabus coverage, and learning programs designed for rigorous UPSC CSE preparation.
          </p>
        </div>

        {/* Feature Cards Section */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-8">
          {[
            {
              icon: Tv,
              title: "Video Lessons & Lectures",
              description: "Structured video syllabus covering GS foundation, key concepts, and exam strategies."
            },
            {
              icon: Sparkles,
              title: "AI-Enhanced Pedagogy",
              description: "Integrated learning materials directly synchronized with your prep environment."
            }
          ].map((item, idx) => (
            <div key={idx} className="bg-white/[0.02] border border-white/[0.04] rounded-2xl p-5 hover:border-white/10 transition-all duration-300">
              <div className="flex items-center gap-3 mb-2.5">
                <div className="p-2 rounded-lg bg-indigo-500/10 text-indigo-400">
                  <item.icon className="w-5 h-5" />
                </div>
                <h3 className="text-sm font-bold text-slate-200">{item.title}</h3>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">{item.description}</p>
            </div>
          ))}
        </div>

        {/* Action Area */}
        <div className="space-y-4">
          <AnimatePresence mode="wait">
            {error && (
              <motion.div
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="flex items-center gap-3 bg-red-500/10 border border-red-500/20 text-red-300 rounded-2xl p-4 text-xs font-semibold"
              >
                <AlertCircle className="w-5 h-5 shrink-0 text-red-400" />
                <span>{error}</span>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Premium SSO Access Button */}
          <button
            disabled={ssoLoading}
            onClick={handleAccessCourses}
            className="w-full relative py-4 px-6 rounded-2xl text-white font-extrabold text-sm tracking-wide transition-all duration-300 overflow-hidden cursor-pointer select-none disabled:cursor-not-allowed group"
          >
            {/* Background Gradient & Border */}
            <div className="absolute inset-0 bg-gradient-to-r from-indigo-600 via-violet-600 to-indigo-700 hover:brightness-110 active:brightness-95 transition-all duration-300" />
            
            {/* Hover Reflection Effect */}
            <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-500 bg-[radial-gradient(circle_at_center,rgba(255,255,255,0.15)_0%,transparent_60%)] pointer-events-none" />

            <div className="relative flex items-center justify-center gap-2">
              {ssoLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-white" />
                  <span>
                    {ssoStep === "token" ? "Generating secure access session..." : "Redirecting to learn.prepassist.in..."}
                  </span>
                </>
              ) : (
                <>
                  <span>Access Learning Hub</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                </>
              )}
            </div>
          </button>

          {/* Secure Handshake Notice */}
          <div className="flex items-center justify-center gap-2 text-[10px] text-slate-500 mt-2 font-semibold">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500/60" />
            <span>Single Sign-On (SSO) active. Your data stays securely encrypted.</span>
          </div>
        </div>

        {/* Footer info */}
        <div className="border-t border-white/[0.04] mt-8 pt-6 flex justify-between items-center text-[10px] text-slate-500 font-bold uppercase tracking-wider">
          <div className="flex items-center gap-1.5">
            <CheckCircle2 className="w-3 h-3 text-indigo-500/50" />
            <span>Connected to PrepAssist Ecosystem</span>
          </div>
          <span>learn.prepassist.in</span>
        </div>
      </motion.div>
    </div>
  );
}
