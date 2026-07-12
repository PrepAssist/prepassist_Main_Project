"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { motion } from "framer-motion";
import { GraduationCap, Loader2, ShieldCheck } from "lucide-react";

export default function CoursesRedirect() {
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const checkUser = async () => {
      try {
        const { data: { user: currentUser } } = await supabase.auth.getUser();
        setUser(currentUser);
      } catch (err) {
        console.error("Supabase auth check failed:", err);
      } finally {
        setLoading(false);
      }
    };
    checkUser();
  }, []);

  useEffect(() => {
    if (!loading) {
      const baseLmsUrl = process.env.NEXT_PUBLIC_LMS_URL || "https://lms.prepassist.in";
      
      try {
        const redirectUrl = new URL(baseLmsUrl);
        if (user) {
          redirectUrl.searchParams.set("email", user.email || "");
          redirectUrl.searchParams.set("uid", user.id || "");
          redirectUrl.searchParams.set("name", user.user_metadata?.full_name || user.email?.split("@")[0] || "");
        }
        
        // Premium transition delay to allow user to appreciate the connection security
        const timer = setTimeout(() => {
          window.location.href = redirectUrl.toString();
        }, 1200);
        
        return () => clearTimeout(timer);
      } catch (err) {
        console.error("Invalid LMS URL configured:", err);
        window.location.href = baseLmsUrl;
      }
    }
  }, [user, loading]);

  return (
    <div className="min-h-screen bg-[#020617] flex items-center justify-center p-6 relative overflow-hidden select-none">
      {/* Background Glow effects */}
      <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-indigo-500/10 rounded-full blur-[120px] pointer-events-none" />
      <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-purple-500/10 rounded-full blur-[120px] pointer-events-none" />

      {/* Main Glassmorphic Container */}
      <motion.div 
        initial={{ opacity: 0, scale: 0.95, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.5, ease: "easeOut" }}
        className="w-full max-w-md bg-white/[0.02] backdrop-blur-2xl border border-white/5 rounded-[32px] p-10 shadow-[0_30px_100px_rgba(0,0,0,0.8)] text-center relative z-10"
      >
        {/* Core Icon Aura */}
        <div className="relative w-20 h-20 mx-auto mb-8 flex items-center justify-center bg-indigo-500/10 rounded-2xl border border-indigo-500/25 shadow-[0_0_50px_rgba(99,102,241,0.15)]">
          <GraduationCap className="w-10 h-10 text-indigo-400" />
          <span className="absolute inset-0 rounded-2xl border border-indigo-500/30 animate-pulse" />
        </div>

        {/* Status Messaging */}
        <h2 className="text-2xl font-bold text-white tracking-tight mb-3">
          Verifying Identity
        </h2>
        <p className="text-sm text-slate-400 leading-relaxed max-w-xs mx-auto mb-8">
          Securing your encrypted credential tunnel to PrepAssist LMS Hub.
        </p>

        {/* Interactive Loader Indicator */}
        <div className="flex flex-col items-center gap-3 bg-white/[0.01] border border-white/5 rounded-2xl py-4 px-6 mb-8 max-w-sm mx-auto backdrop-blur-md">
          <div className="flex items-center gap-3">
            <Loader2 className="w-4 h-4 text-indigo-400 animate-spin" />
            <span className="text-xs font-semibold text-slate-300 tracking-wide">
              Establishing Handshake...
            </span>
          </div>
        </div>

        {/* Security Footer */}
        <div className="flex items-center justify-center gap-2 text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">
          <ShieldCheck className="w-3.5 h-3.5 text-indigo-500/80" />
          <span>PrepAssist Security Mesh</span>
        </div>
      </motion.div>
    </div>
  );
}
