"use client";

import { motion } from "framer-motion";
import { GraduationCap, Rocket, Bell, Sparkles } from "lucide-react";

export default function CoursesComingSoon() {
  return (
    <div className="min-h-screen bg-[#020617] flex items-center justify-center p-6 relative overflow-hidden select-none">
      {/* Background Glow Effects */}
      <div className="absolute top-1/4 left-1/4 w-[500px] h-[500px] bg-indigo-500/8 rounded-full blur-[150px] pointer-events-none" />
      <div className="absolute bottom-1/4 right-1/4 w-[400px] h-[400px] bg-purple-500/8 rounded-full blur-[150px] pointer-events-none" />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-violet-500/5 rounded-full blur-[200px] pointer-events-none" />

      {/* Main Card */}
      <motion.div
        initial={{ opacity: 0, scale: 0.92, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.6, ease: "easeOut" }}
        className="w-full max-w-lg bg-white/[0.03] backdrop-blur-2xl border border-white/[0.06] rounded-[32px] p-12 shadow-[0_40px_120px_rgba(0,0,0,0.8)] text-center relative z-10"
      >
        {/* Animated Icon */}
        <motion.div
          initial={{ scale: 0.8, rotate: -10 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ duration: 0.5, delay: 0.2, type: "spring", stiffness: 200 }}
          className="relative w-24 h-24 mx-auto mb-10 flex items-center justify-center"
        >
          <div className="absolute inset-0 rounded-3xl bg-gradient-to-br from-indigo-500/20 to-purple-500/20 border border-indigo-500/20 shadow-[0_0_60px_rgba(99,102,241,0.15)]" />
          <GraduationCap className="w-12 h-12 text-indigo-400 relative z-10" />
          <motion.div
            animate={{ scale: [1, 1.2, 1], opacity: [0.3, 0.6, 0.3] }}
            transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}
            className="absolute inset-0 rounded-3xl border border-indigo-400/30"
          />
        </motion.div>

        {/* Title */}
        <motion.h1
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
          className="text-3xl font-extrabold text-white tracking-tight mb-4"
        >
          Courses Coming Soon
        </motion.h1>

        {/* Message */}
        <motion.p
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4 }}
          className="text-base text-slate-400 leading-relaxed max-w-sm mx-auto mb-10"
        >
          We are uploading the Courses soon, Stay tuned!!
        </motion.p>

        {/* Feature Chips */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.5 }}
          className="flex flex-wrap items-center justify-center gap-3 mb-10"
        >
          {[
            { icon: Rocket, text: "Expert-Led Content" },
            { icon: Sparkles, text: "AI-Powered Learning" },
            { icon: Bell, text: "Get Notified" },
          ].map((chip, idx) => (
            <div
              key={idx}
              className="flex items-center gap-2 bg-white/[0.04] border border-white/[0.06] rounded-full px-4 py-2"
            >
              <chip.icon className="w-3.5 h-3.5 text-indigo-400" />
              <span className="text-xs font-semibold text-slate-300">{chip.text}</span>
            </div>
          ))}
        </motion.div>

        {/* Animated Status Bar */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.6 }}
          className="bg-white/[0.02] border border-white/[0.05] rounded-2xl py-4 px-6 mb-6"
        >
          <div className="flex items-center justify-center gap-3">
            <motion.div
              animate={{ rotate: 360 }}
              transition={{ duration: 3, repeat: Infinity, ease: "linear" }}
              className="w-4 h-4 border-2 border-indigo-500/30 border-t-indigo-400 rounded-full"
            />
            <span className="text-xs font-bold text-slate-300 tracking-wide uppercase">
              Preparing Course Library...
            </span>
          </div>
        </motion.div>

        {/* Footer */}
        <div className="flex items-center justify-center gap-2 text-[10px] font-black uppercase tracking-[0.2em] text-slate-600">
          <GraduationCap className="w-3 h-3 text-indigo-500/60" />
          <span>PrepAssist Learning Hub</span>
        </div>
      </motion.div>
    </div>
  );
}
