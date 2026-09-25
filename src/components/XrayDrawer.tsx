"use client";

import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Network, Globe, Target, Loader2, BookOpen, BookText, TrendingUp, Leaf, Cpu, Sparkles } from "lucide-react";
import InteractiveMCQList from "./InteractiveMCQList";

interface XrayData {
  match: boolean;
  similarity?: number;
  deep_dive: string;
  current_affairs: string;
  prelims_practice: string;
  history: string;
  references: string;
  text?: string;
  [key: string]: any;
}

export default function XrayDrawer({ 
  isOpen, 
  onClose, 
  targetSentence,
  externalData = null,
  subject = "history",
  localContext = "",
  sectionHeading = ""
}: { 
  isOpen: boolean; 
  onClose: () => void;
  targetSentence?: string;
  externalData?: XrayData | null;
  subject?: string;
  localContext?: string;
  sectionHeading?: string;
}) {
  const [activeTab, setActiveTab] = useState<"DEEP" | "CURRENT" | "PRELIMS" | "HISTORY" | "REFERENCES">("DEEP");

  const getHistoryTabConfig = () => {
    const s = (subject || "history").toLowerCase();
    if (s === "polity") {
      return { icon: <BookOpen className="w-4 h-4" />, label: "Polity Static" };
    }
    if (s === "economy") {
      return { icon: <TrendingUp className="w-4 h-4" />, label: "Economy Static" };
    }
    if (s === "geography") {
      return { icon: <Globe className="w-4 h-4" />, label: "Geography Static" };
    }
    if (s === "environment") {
      return { icon: <Leaf className="w-4 h-4" />, label: "Environment Static" };
    }
    if (s === "science") {
      return { icon: <Cpu className="w-4 h-4" />, label: "Science Static" };
    }
    return { icon: <BookOpen className="w-4 h-4" />, label: "History" };
  };

  const getHistoryHeaderLabel = () => {
    const s = (subject || "history").toLowerCase();
    if (s === "polity") return "Constitutional Evolution & Static Linkages";
    if (s === "economy") return "Economic Background & Static Linkages";
    if (s === "geography") return "Geographical Context & Static Linkages";
    if (s === "environment") return "Environmental Context & Static Linkages";
    if (s === "science") return "Scientific Background & Static Linkages";
    return "Historical Background & Static Linkages";
  };

  const [isSearching, setIsSearching] = useState(false);
  const [xrayData, setXrayData] = useState<XrayData | null>(null);

  useEffect(() => {
    if (isOpen) {
      if (externalData) {
        setXrayData(externalData);
        setIsSearching(false);
      } else if (targetSentence) {
        triggerBackendXRay();
      }
    }
  }, [isOpen, targetSentence, externalData]);

  const triggerBackendXRay = async () => {
    setIsSearching(true);
    setXrayData(null);
    try {
      const response = await fetch("/api/xray-query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          sentence: targetSentence,
          subject: subject,
          local_context: localContext || undefined,
          section_heading: sectionHeading || undefined
        })
      });
      const data = await response.json();
      setXrayData(data);
    } catch (e) {
      console.error("XRay Drawer Network Sequence Failed:", e);
    } finally {
      setIsSearching(false);
    }
  };

  const renderHighlightedDrawerText = (text: string) => {
    if (!text) return null;
    return text;
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Transparent Dark Overlay */}
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-900/30 backdrop-blur-[2px] z-[100]"
          />
          
          {/* Main X-Ray Drawer Core */}
          <motion.div 
            initial={{ x: "100%", opacity: 0.5 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: "100%", opacity: 0.5 }}
            transition={{ type: "spring", damping: 25, stiffness: 200 }}
            className="fixed right-0 top-0 h-screen w-full max-w-[540px] bg-white border-l border-slate-200 shadow-[0_0_80px_rgba(0,0,0,0.15)] z-[101] flex flex-col"
          >
             <div className="p-6 border-b border-slate-100 flex items-start justify-between bg-slate-50 relative overflow-hidden flex-shrink-0">
                <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none"></div>
                <div>
                   <h2 className="text-xl font-black text-slate-800 flex items-center gap-2">
                     <span className="w-2.5 h-2.5 rounded-full bg-indigo-500 animate-pulse"></span>
                     UPSC Sentence X-Ray
                   </h2>
                   <p className="text-xs font-bold text-slate-400 mt-1 uppercase tracking-widest">Master Mentor Synthesis</p>
                </div>
                <button onClick={onClose} className="p-2 bg-white rounded-full hover:bg-rose-50 hover:text-rose-500 transition-colors shadow-sm z-10 border border-slate-100">
                   <X className="w-5 h-5 text-slate-600" />
                </button>
             </div>

             <div className="p-5 bg-indigo-900 text-white flex-shrink-0">
                <span className="text-[10px] font-black tracking-widest text-indigo-300 uppercase mb-1.5 block">Target Sentence</span>
                <p className="text-indigo-50 font-serif leading-relaxed line-clamp-3 text-sm italic">
                  &quot;{targetSentence || externalData?.text || "Selected Academic Sentence"}&quot;
                </p>
             </div>

             {/* Tab Navigation */}
             <div className="flex px-5 pt-3 gap-2 border-b border-slate-100 overflow-x-auto whitespace-nowrap scrollbar-hide flex-shrink-0 bg-white">
                <button 
                  onClick={() => setActiveTab("DEEP")}
                  className={`pb-2.5 px-2 font-bold text-xs tracking-wide transition-colors relative ${activeTab === "DEEP" ? "text-indigo-600" : "text-slate-400 hover:text-slate-600"}`}
                >
                  <div className="flex items-center gap-1.5"><Network className="w-3.5 h-3.5"/> Context Depth</div>
                  {activeTab === "DEEP" && <motion.div layoutId="xrayTab" className="absolute bottom-0 left-0 w-full h-[3px] bg-indigo-600 rounded-t-full" />}
                </button>
                <button 
                  onClick={() => setActiveTab("CURRENT")}
                  className={`pb-2.5 px-2 font-bold text-xs tracking-wide transition-colors relative ${activeTab === "CURRENT" ? "text-indigo-600" : "text-slate-400 hover:text-slate-600"}`}
                >
                  <div className="flex items-center gap-1.5"><Globe className="w-3.5 h-3.5"/> Current Affairs</div>
                  {activeTab === "CURRENT" && <motion.div layoutId="xrayTab" className="absolute bottom-0 left-0 w-full h-[3px] bg-indigo-600 rounded-t-full" />}
                </button>
                <button 
                  onClick={() => setActiveTab("PRELIMS")}
                  className={`pb-2.5 px-2 font-bold text-xs tracking-wide transition-colors relative ${activeTab === "PRELIMS" ? "text-indigo-600" : "text-slate-400 hover:text-slate-600"}`}
                >
                  <div className="flex items-center gap-1.5"><Target className="w-3.5 h-3.5"/> Prelims MCQs</div>
                  {activeTab === "PRELIMS" && <motion.div layoutId="xrayTab" className="absolute bottom-0 left-0 w-full h-[3px] bg-indigo-600 rounded-t-full" />}
                </button>
                <button 
                  onClick={() => setActiveTab("HISTORY")}
                  className={`pb-2.5 px-2 font-bold text-xs tracking-wide transition-colors relative ${activeTab === "HISTORY" ? "text-indigo-600" : "text-slate-400 hover:text-slate-600"}`}
                >
                  <div className="flex items-center gap-1.5">{getHistoryTabConfig().icon} {getHistoryTabConfig().label}</div>
                  {activeTab === "HISTORY" && <motion.div layoutId="xrayTab" className="absolute bottom-0 left-0 w-full h-[3px] bg-indigo-600 rounded-t-full" />}
                </button>
                <button 
                  onClick={() => setActiveTab("REFERENCES")}
                  className={`pb-2.5 px-2 font-bold text-xs tracking-wide transition-colors relative ${activeTab === "REFERENCES" ? "text-indigo-600" : "text-slate-400 hover:text-slate-600"}`}
                >
                  <div className="flex items-center gap-1.5"><BookText className="w-3.5 h-3.5"/> References</div>
                  {activeTab === "REFERENCES" && <motion.div layoutId="xrayTab" className="absolute bottom-0 left-0 w-full h-[3px] bg-indigo-600 rounded-t-full" />}
                </button>
             </div>

             {/* Dynamic Body Content */}
             <div className="flex-1 overflow-y-auto p-6">
                {isSearching ? (
                  <div className="h-full flex flex-col items-center justify-center text-slate-400 py-12">
                     <Loader2 className="w-8 h-8 animate-spin text-indigo-500 mb-4" />
                     <p className="font-bold text-xs tracking-wide text-center max-w-[220px] text-slate-600">Executing Dual-Grounded Synthesis &amp; Syllabus Match...</p>
                  </div>
                ) : xrayData ? (
                  <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
                    {activeTab === "DEEP" && (
                      <div className="space-y-3">
                         <div className="flex items-center justify-between pb-2 border-b border-indigo-100">
                           <h3 className="text-xs font-black text-indigo-700 uppercase tracking-widest flex items-center gap-2">
                             <Network className="w-3.5 h-3.5" /> Contextual Depth &amp; Analytical Breakdown
                           </h3>
                         </div>
                         <div className="text-slate-700 leading-relaxed font-medium text-sm md:text-[15px] space-y-3">
                           {(xrayData.deep_dive || "").split("\n\n").map((para, pIdx) => (
                             <p key={pIdx}>{renderHighlightedDrawerText(para)}</p>
                           ))}
                         </div>
                      </div>
                    )}
                    {activeTab === "CURRENT" && (
                      <div className="space-y-3">
                         <div className="flex items-center justify-between pb-2 border-b border-sky-100">
                           <h3 className="text-xs font-black text-sky-700 uppercase tracking-widest flex items-center gap-2">
                             <Globe className="w-3.5 h-3.5" /> Recent Current Affairs &amp; Developments
                           </h3>
                         </div>
                         <div className="text-slate-700 leading-relaxed font-medium text-sm md:text-[15px] space-y-3">
                           {(xrayData.current_affairs || "").split("\n\n").map((para, pIdx) => (
                             <p key={pIdx}>{renderHighlightedDrawerText(para)}</p>
                           ))}
                         </div>
                      </div>
                    )}
                    {activeTab === "HISTORY" && (
                      <div className="space-y-3">
                         <div className="flex items-center justify-between pb-2 border-b border-amber-100">
                           <h3 className="text-xs font-black text-amber-800 uppercase tracking-widest flex items-center gap-2">
                             {getHistoryTabConfig().icon} {getHistoryHeaderLabel()}
                           </h3>
                         </div>
                         <div className="text-slate-800 leading-relaxed font-medium text-sm md:text-[15px] space-y-3">
                           {(xrayData.history || "").split("\n\n").map((para, pIdx) => (
                             <p key={pIdx}>{renderHighlightedDrawerText(para)}</p>
                           ))}
                         </div>
                      </div>
                    )}
                    {activeTab === "REFERENCES" && (
                      <div className="space-y-3">
                         <div className="flex items-center justify-between pb-2 border-b border-emerald-100">
                           <h3 className="text-xs font-black text-emerald-700 uppercase tracking-widest flex items-center gap-2">
                             <BookText className="w-3.5 h-3.5" /> Authoritative Sources &amp; Citations
                           </h3>
                         </div>
                         <div className="text-slate-700 leading-relaxed font-medium text-xs md:text-sm space-y-2">
                           {(Array.isArray(xrayData.references) ? xrayData.references : String(xrayData.references || "").split("\n")).map((refLine: string, rIdx: number) => (
                             <p key={rIdx} className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">{renderHighlightedDrawerText(refLine)}</p>
                           ))}
                         </div>
                      </div>
                    )}
                    {activeTab === "PRELIMS" && (
                      <div className="space-y-3">
                         <div className="flex items-center justify-between pb-2 border-b border-amber-100">
                           <h3 className="text-xs font-black text-amber-800 uppercase tracking-widest flex items-center gap-2">
                             <Target className="w-3.5 h-3.5 text-indigo-600" />
                             Expected Prelims MCQ (1 Question)
                           </h3>
                         </div>
                         <InteractiveMCQList rawInput={xrayData.prelims_practice} />
                      </div>
                    )}
                    
                    <div className="mt-8 flex items-center justify-between text-[10px] font-black tracking-widest uppercase text-slate-400 border-t pt-4">
                      <span>Source Identity Mechanism</span>
                      {xrayData.match ? (
                        <span className="text-emerald-600 bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200 flex items-center gap-1 font-bold">
                          {((xrayData.similarity || 0) * 100).toFixed(1)}% Syllabus Match
                        </span>
                      ) : (
                        <span className="text-indigo-600 bg-indigo-50 px-2.5 py-1 rounded-md border border-indigo-200 flex items-center gap-1 font-bold">
                          <Sparkles className="w-3 h-3" /> Deep AI Synthesis (UPSC Grounded)
                        </span>
                      )}
                    </div>
                  </motion.div>
                ) : null}
             </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
