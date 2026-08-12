"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { User, Phone, Save, Loader2, AlertCircle } from "lucide-react";
import { db } from "@/lib/firebase";
import { doc, updateDoc } from "firebase/firestore";

interface ProfileCompletionModalProps {
  userId: string;
  isOpen: boolean;
  onComplete: () => void;
  currentFullName?: string;
  email?: string;
}

export default function ProfileCompletionModal({ userId, isOpen, onComplete, currentFullName, email }: ProfileCompletionModalProps) {
  const [fullName, setFullName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (currentFullName) {
      setFullName(currentFullName);
    } else if (email && !fullName) {
      setFullName(email.split('@')[0]);
    }
  }, [currentFullName, email, fullName]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      setError("Full Name is mandatory to identify you in the ecosystem.");
      return;
    }
    if (phoneNumber.length < 10) {
      setError("A valid 10-digit Phone Number is mandatory.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const ref = doc(db, "users", userId);
      await updateDoc(ref, {
        fullName: fullName.trim(),
        phoneNumber: phoneNumber.trim(),
      });
      onComplete();
    } catch (err: any) {
      console.error("Failed to save profile details:", err);
      setError("Failed to update profile. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
        >
          <motion.div
            initial={{ scale: 0.95, y: 20 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.95, y: 20 }}
            className="bg-[#020617] border border-white/10 rounded-[2rem] p-8 max-w-md w-full shadow-2xl relative overflow-hidden"
          >
            {/* Ambient Background */}
            <div className="absolute top-0 right-0 w-64 h-64 bg-indigo-500/10 rounded-full blur-[80px] pointer-events-none" />

            <div className="relative z-10">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/10 text-indigo-400 text-[10px] font-black tracking-widest uppercase mb-6 border border-indigo-500/20">
                <AlertCircle className="w-3 h-3" /> Profile Check
              </div>

              <h2 className="text-3xl font-black text-white mb-2 tracking-tight">Complete Your Identity</h2>
              <p className="text-white/50 text-sm font-medium mb-8 leading-relaxed">
                To proceed in the ecosystem, please map out your core identification parameters. <span className="text-white/80 font-bold">Both Full Name and Phone Number are mandatory.</span>
              </p>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-widest text-white/50 mb-2 ml-1">Full Name *</label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                      <User className="h-4 w-4 text-white/30" />
                    </div>
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full pl-11 pr-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white text-sm focus:outline-none focus:border-indigo-500 transition-colors"
                      placeholder="e.g. Shruti Sharma"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase tracking-widest text-white/50 mb-2 ml-1">Phone Number *</label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                      <Phone className="h-4 w-4 text-white/30" />
                    </div>
                    <input
                      type="tel"
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      maxLength={10}
                      className="w-full pl-11 pr-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white text-sm focus:outline-none focus:border-indigo-500 transition-colors"
                      placeholder="9999999999"
                      required
                    />
                  </div>
                </div>

                {error && <p className="text-rose-400 text-xs font-bold mt-2 text-center">{error}</p>}

                <button
                  type="submit"
                  disabled={loading || !fullName.trim() || phoneNumber.length < 10}
                  className="w-full py-4 mt-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold text-sm transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <><Save className="w-4 h-4" /> Save Identity</>}
                </button>
              </form>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
