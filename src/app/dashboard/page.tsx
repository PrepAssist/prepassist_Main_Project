"use client";

import { motion } from "framer-motion";
import { 
  FileText, 
  BrainCircuit, 
  Activity, 
  PenTool, 
  ScanLine, 
  Globe, 
  Cloud, 
  Network, 
  ArrowRight, 
  Zap,
  Sparkles
} from "lucide-react";
import { useAuth } from "@/lib/useAuth";
import { useEffect, useState } from "react";

// Using Next.js Link instead
import NextLink from "next/link";

export default function Dashboard() {
  const { user } = useAuth();
  const [userName, setUserName] = useState("");

  useEffect(() => {
    if (user) {
      setUserName(user.displayName || user.email?.split('@')[0] || "Explorer");
    }
  }, [user]);

  const cards = [
    {
      title: "PDF Extraction",
      description: "Upload massive native test series documents and process logic dynamically via Deep GCP routing bypassing structural blocks.",
      icon: <FileText className="w-6 h-6 text-orange-500" />,
      iconBg: "bg-orange-50",
      link: "/quiz",
      action: "SPIN UP ENGINE"
    },
    {
      title: "AI Generation",
      description: "Interface directly with neural cores engineering rigorous structural MCQs identical to precise UPSC exam environments.",
      icon: <Sparkles className="w-6 h-6 text-emerald-500" />,
      iconBg: "bg-emerald-50",
      link: "/ai-mentor",
      action: "FORGE SESSION"
    },
    {
      title: "Telemetry Hub",
      description: "Isolate historical structural biases natively querying massive arrays isolating exact conceptual weaknesses dynamically.",
      icon: <Activity className="w-6 h-6 text-rose-500" />,
      iconBg: "bg-rose-50",
      link: "/progress",
      action: "RENDER METRICS"
    },
    {
      title: "Mains Answer Bank",
      description: "Access Centralized Structural Evaluators natively or execute isolated Mock Analysis instantly passing strict grading payloads.",
      icon: <PenTool className="w-6 h-6 text-indigo-500" />,
      iconBg: "bg-indigo-50",
      link: "/mains-bank",
      action: "ACCESS MODELS"
    },
    {
      title: "Mains Evaluation",
      description: "Upload UPSC Mains descriptive answers natively to dynamically construct highly granular semantic grading matrices against standard parameters.",
      icon: <ScanLine className="w-6 h-6 text-teal-500" />,
      iconBg: "bg-teal-50",
      link: "/evaluate",
      action: "GRADE ANSWER"
    },
    {
      title: "Daily Current Affairs",
      description: "Consume strictly parsed multi-source current affairs arrays tracking massive real-time events straight into memory mapping components.",
      icon: <Globe className="w-6 h-6 text-amber-600" />,
      iconBg: "bg-amber-50",
      link: "/daily-news",
      action: "READ NEWS"
    },
    {
      title: "RAG Cloud Notes",
      description: "Vault your explicit logic sequences digitally scaling massive interconnected databases retrievable natively through semantic querying loops.",
      icon: <Cloud className="w-6 h-6 text-sky-500" />,
      iconBg: "bg-sky-50",
      link: "/rag-notes",
      action: "ACCESS VAULT"
    },
    {
      title: "AI Mindmaps",
      description: "Consume recursive structural visualization maps tracking massive chronological events seamlessly plotted via Framer nodes.",
      icon: <Network className="w-6 h-6 text-green-500" />,
      iconBg: "bg-green-50",
      link: "/mindmaps",
      action: "SYNTHESIZE TREE"
    }
  ];

  return (
    <div className="min-h-screen bg-white rounded-tl-[40px] p-8 lg:p-12 shadow-inner">
      {/* Hero Section */}
      <div className="max-w-7xl mx-auto mb-12">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex items-center gap-2 mb-6"
        >
          <div className="px-4 py-1.5 rounded-full bg-orange-50 border border-orange-100 flex items-center gap-2">
            <Zap className="w-3.5 h-3.5 text-orange-500" />
            <span className="text-[10px] font-black uppercase tracking-widest text-orange-700">Core Headquarters</span>
          </div>
        </motion.div>

        <motion.h1 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="text-5xl font-medium text-slate-900 mb-6 font-serif"
        >
          Welcome back, <span className="text-orange-500 font-serif italic">{userName}</span>.
        </motion.h1>

        <motion.p 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="text-lg text-slate-500 max-w-2xl leading-relaxed"
        >
          Your centralized command architecture. Securely access dynamic logic streams, intelligent extraction matrices, and deep historic telemetry natively straight from here.
        </motion.p>
      </div>

      {/* Bento Grid */}
      <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
        {cards.map((card, idx) => (
          <motion.div
            key={idx}
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.1 + idx * 0.05 }}
            whileHover={{ y: -5 }}
            className="group relative bg-white border border-slate-100 rounded-[32px] p-8 shadow-sm hover:shadow-xl hover:border-slate-200 transition-all duration-300 flex flex-col justify-between min-h-[340px]"
          >
            <div>
              <div className={`w-14 h-14 ${card.iconBg} rounded-2xl flex items-center justify-center mb-8 group-hover:scale-110 transition-transform duration-500`}>
                {card.icon}
              </div>
              <h3 className="text-xl font-bold text-slate-800 mb-4 tracking-tight">
                {card.title}
              </h3>
              <p className="text-slate-500 text-sm leading-relaxed mb-8">
                {card.description}
              </p>
            </div>

            <NextLink href={card.link} className="inline-flex items-center gap-2 text-[10px] font-black tracking-widest text-orange-700 hover:text-orange-800 transition-colors uppercase mt-auto">
              {card.action} <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
            </NextLink>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
