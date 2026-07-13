"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, Home } from "lucide-react";

export default function NotFound() {
  const router = useRouter();

  return (
    <div className="fixed inset-0 z-50 bg-[#020617] flex flex-col items-center justify-center p-6 overflow-hidden">
      {/* Background glow effects */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-indigo-500/20 rounded-full blur-[120px] pointer-events-none" />
      <div className="absolute top-1/4 right-1/4 w-[300px] h-[300px] bg-purple-500/10 rounded-full blur-[100px] pointer-events-none" />

      <div className="relative z-10 flex flex-col items-center max-w-md text-center">
        {/* Animated Icon */}
        <div className="w-24 h-24 mb-8 relative">
          <div className="absolute inset-0 bg-indigo-500/20 rounded-full animate-ping" />
          <div className="relative bg-indigo-500/10 border border-indigo-500/30 w-full h-full rounded-full flex items-center justify-center backdrop-blur-sm">
            <AlertCircle className="w-10 h-10 text-indigo-400" />
          </div>
        </div>

        <h1 className="text-7xl font-black text-transparent bg-clip-text bg-gradient-to-br from-white to-white/40 mb-4 tracking-tighter">
          404
        </h1>
        
        <h2 className="text-2xl font-bold text-white mb-4">
          Route Not Found
        </h2>
        
        <p className="text-white/60 mb-8 leading-relaxed">
          The ecosystem node you are trying to access does not exist, has been restricted, or was permanently moved to another sector.
        </p>

        <div className="flex flex-col sm:flex-row gap-4 w-full">
          <button 
            onClick={() => router.back()}
            className="flex-1 flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-white font-medium transition-all group"
          >
            <ArrowLeft className="w-4 h-4 text-white/50 group-hover:text-white transition-colors" />
            Go Back
          </button>
          
          <Link 
            href="/"
            className="flex-1 flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-medium transition-all shadow-[0_0_20px_rgba(79,70,229,0.3)] hover:shadow-[0_0_30px_rgba(79,70,229,0.5)]"
          >
            <Home className="w-4 h-4" />
            Ecosystem Core
          </Link>
        </div>
      </div>
      
      {/* Footer Branding */}
      <div className="absolute bottom-8 left-0 w-full text-center">
        <div className="text-white/20 text-[10px] font-black uppercase tracking-widest">
          PrepAssist Intelligence Systems
        </div>
      </div>
    </div>
  );
}
