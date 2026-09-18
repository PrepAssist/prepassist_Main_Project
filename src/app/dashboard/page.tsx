"use client";

import { useEffect, useState, Suspense } from "react";
import useSWR from "swr";
import { getCurrentUser } from "@/lib/auth";
import { motion } from "framer-motion";
import { FileText, Target, Activity, ArrowRight, BrainCircuit, PenTool, Globe, Cloud, Network, Megaphone, ShieldAlert, Layers } from "lucide-react";
import Link from "next/link";
import { addCredits, logTransaction, unlockCloudVault } from "@/lib/credits";
import { fetchNotices, Notice } from "@/lib/notices";
import { fetchFlashcards, Flashcard } from "@/lib/flashcards";
import { isAdminEmail } from "@/lib/rbac";
import { db } from "@/lib/firebase";
import { doc, getDoc, collection, getDocs, query, orderBy, limit } from "firebase/firestore";
import TestSeriesAnalyticsWidget from "@/components/TestSeriesAnalyticsWidget";

function DashboardContent() {
  const [userName, setUserName] = useState<string>("User");
  const [userId, setUserId] = useState<string | null>(null);
  // SWR Caching: Cache these global static resources across the session to stop expensive Firebase Egress
  const { data: notices = [] } = useSWR("dashboard_notices", () => fetchNotices(3), { revalidateOnFocus: false, dedupingInterval: 300000 });
  const { data: flashcards = [] } = useSWR("dashboard_flashcards", () => fetchFlashcards("English", 10), { revalidateOnFocus: false, dedupingInterval: 300000 });
  
  const [weeklyStudyData, setWeeklyStudyData] = useState<{ dateStr: string, studyMinutes: number }[]>([]);
  
  // Flashcard Constraints
  const [flippedCards, setFlippedCards] = useState<string[]>([]);

  const toggleFlip = (id: string) => {
     if (flippedCards.includes(id)) {
         setFlippedCards(flippedCards.filter(cid => cid !== id));
     } else {
         setFlippedCards([...flippedCards, id]);
     }
  };
  
  useEffect(() => {
     const fetchUser = async () => {
        const user = await getCurrentUser();
        if (user) {
           // Intercept and redirect to Admin Dashboard if the user is an administrator
           try {
              const userDoc = await getDoc(doc(db, "users", user.uid));
              const userData = userDoc.data();
              
              if (userData?.role === "admin" || isAdminEmail(user.email)) {
                  window.location.href = "/admin";
                  return;
              }
           } catch(e) {
              console.error("Admin identity check failed", e);
           }

           setUserName(user.displayName || user.email?.split("@")[0] || "User");
           setUserId(user.uid);
           
           try {
              const q = query(collection(db, "users", user.uid, "daily_stats"), orderBy("dateStr", "desc"), limit(7));
              const snap = await getDocs(q);
              const data = snap.docs.map(d => ({ dateStr: d.id, studyMinutes: d.data().studyMinutes || 0 }));
              setWeeklyStudyData(data);
           } catch(e) {
              console.error(e);
           }
        }
     };
     fetchUser();
  }, []);

  return (
    <div className="max-w-[1600px] mx-auto min-h-screen bg-[#fdfcfb] font-sans selection:bg-[#f97316]/20 pb-20">
       <div className="p-6 md:p-12 relative overflow-hidden">
          {/* Ambient Warm Backlighting */}
          <div className="absolute top-0 right-0 w-[600px] h-[600px] bg-[#f3efe9] rounded-full blur-[120px] pointer-events-none opacity-50 z-0"></div>
          <div className="absolute bottom-0 left-0 w-[500px] h-[500px] bg-[#f97316]/5 rounded-full blur-[100px] pointer-events-none opacity-50 z-0"></div>

          <div className="relative z-10 max-w-7xl mx-auto">
            <motion.div initial={{opacity:0, y:20}} animate={{opacity:1, y:0}} className="mb-16">
               <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#f3efe9] border border-[#d1c8b8] text-[#8b5a2b] text-xs font-black uppercase tracking-widest mb-6 shadow-sm">
                  <BrainCircuit className="w-4 h-4" /> Core Headquarters
               </div>
               <h1 className="text-4xl md:text-6xl font-black tracking-tight mb-4 text-[#2a2a2a] font-serif">
                 Welcome back, <span className="text-[#f97316]">{userName}</span>.
               </h1>
               <p className="text-[#666666] text-lg font-medium max-w-2xl leading-relaxed">
                 Your centralized command architecture. Securely access dynamic logic streams, intelligent extraction matrices, and deep historic telemetry natively straight from here.
               </p>
            </motion.div>

            {/* Live Broadcast Feed */}
            {notices.length > 0 && (
               <div className="mb-12 max-w-4xl">
                  <h3 className="text-[10px] font-black uppercase tracking-widest text-[#8b5a2b] mb-4 flex items-center gap-2">
                    <Megaphone className="w-3 h-3" /> Priority Global Transmissions Active
                  </h3>
                  <div className="space-y-3">
                     {notices.map((n, i) => (
                        <motion.div 
                           initial={{opacity:0, x:-20}} 
                           animate={{opacity:1, x:0}} 
                           transition={{delay: i * 0.1}}
                           key={n.id || i} 
                           className={`p-4 md:p-5 rounded-2xl border flex items-start gap-4 ${n.isCritical ? 'bg-[#fee2e2] border-[#ef4444]/30 text-[#ef4444] shadow-sm' : 'bg-[#eef9f0] border-[#d1e8d5] text-[#2e4a35] shadow-sm'}`}
                        >
                           {n.isCritical ? <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5 text-[#ef4444]" /> : <Megaphone className="w-5 h-5 shrink-0 mt-0.5 text-[#2e4a35]" />}
                           <p className="text-sm font-medium leading-relaxed whitespace-pre-wrap">{n.message}</p>
                        </motion.div>
                     ))}
                  </div>
               </div>
            )}

            {/* Analytics Telemetry Row: Study Time & Test Series to Quiz OLAP Matrix */}
            <div className="mb-12 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
               {/* Study Minutes Widget */}
               <div className="lg:col-span-4 flex flex-col">
                  <div className="flex items-center gap-3 mb-4">
                     <Activity className="w-5 h-5 text-indigo-500" />
                     <h3 className="text-xl font-black text-[#2a2a2a] font-serif tracking-tight">Study Time</h3>
                  </div>
                  <div className="bg-[#fdfbf7] border border-[#d1c8b8] rounded-[2rem] p-8 shadow-sm relative overflow-hidden flex-1 flex flex-col justify-between">
                     <div className="flex items-start justify-between mb-8">
                        <div>
                           <div className="text-xs font-bold uppercase tracking-widest text-slate-400 mb-2">This week</div>
                           <div className="text-4xl font-black text-[#2a2a2a] tracking-tight flex items-baseline gap-1">
                              {(() => {
                                 const chartData = [];
                                 const days = ["S", "M", "T", "W", "T", "F", "S"];
                                 const today = new Date();
                                 for (let i = 6; i >= 0; i--) {
                                    const d = new Date(today);
                                    d.setDate(d.getDate() - i);
                                    const dateStr = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, '0') + "-" + String(d.getDate()).padStart(2, '0');
                                    const found = weeklyStudyData?.find(w => w.dateStr === dateStr);
                                    chartData.push({ label: days[d.getDay()], value: found ? found.studyMinutes : 0, isToday: i === 0 });
                                 }
                                 const totalMins = chartData.reduce((s, d) => s + d.value, 0);
                                 const hrs = Math.floor(totalMins / 60);
                                 const mins = totalMins % 60;
                                 return (
                                    <>
                                       {hrs > 0 ? `${hrs}h ` : ""}
                                       {mins}
                                       <span className="text-lg font-bold text-slate-400 ml-1">{hrs > 0 ? "m" : "min"}</span>
                                    </>
                                 );
                              })()}
                           </div>
                        </div>
                        <div className="bg-emerald-500/10 text-emerald-600 font-bold text-xs px-3 py-1.5 rounded-full flex items-center gap-1">
                           <Activity className="w-3 h-3" /> Active
                        </div>
                     </div>
                     
                     <div className="flex items-end justify-between h-32 gap-2">
                        {(() => {
                           const chartData = [];
                           const days = ["S", "M", "T", "W", "T", "F", "S"];
                           const today = new Date();
                           for (let i = 6; i >= 0; i--) {
                              const d = new Date(today);
                              d.setDate(d.getDate() - i);
                              const dateStr = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, '0') + "-" + String(d.getDate()).padStart(2, '0');
                              const found = weeklyStudyData?.find(w => w.dateStr === dateStr);
                              chartData.push({ label: days[d.getDay()], value: found ? found.studyMinutes : 0, isToday: i === 0 });
                           }
                           const maxVal = Math.max(...chartData.map(w => w.value));
                           return chartData.map((d, i) => {
                              const h = Math.max(8, maxVal === 0 ? 8 : (d.value / maxVal) * 100);
                              return (
                                 <div key={i} className="flex flex-col items-center gap-3 w-full">
                                    <div className="w-full h-full flex items-end justify-center">
                                       <div 
                                          className={`w-full rounded-md transition-all ${d.isToday ? 'bg-indigo-500' : 'bg-slate-200/60'}`}
                                          style={{ height: `${h}%`, minHeight: '8px' }}
                                       />
                                    </div>
                                    <span className={`text-[10px] font-bold ${d.isToday ? 'text-indigo-500' : 'text-slate-400'}`}>{d.label}</span>
                                 </div>
                              );
                           });
                        })()}
                     </div>
                  </div>
               </div>

               {/* Test Series to Quiz Multidimensional Analytics Widget */}
               <div className="lg:col-span-8 flex flex-col">
                  <div className="flex items-center gap-3 mb-4">
                     <Layers className="w-5 h-5 text-[#f97316]" />
                     <h3 className="text-xl font-black text-[#2a2a2a] font-serif tracking-tight">Test Series Analytics</h3>
                  </div>
                  <div className="flex-1">
                     <TestSeriesAnalyticsWidget userId={userId} />
                  </div>
               </div>
            </div>

            {/* Flash Card Matrix */}
            {flashcards.length > 0 && (
               <div className="mb-16">
                  <div className="flex items-center gap-3 mb-6">
                     <Layers className="w-5 h-5 text-[#f97316]" />
                     <h3 className="text-xl font-black text-[#2a2a2a] font-serif tracking-tight">Active Memory Graphs</h3>
                  </div>
                  
                  {/* Horizontal Draggable Belt */}
                  <div className="flex gap-6 overflow-x-auto pb-6 pt-2 custom-scrollbar snap-x snap-mandatory">
                     {flashcards.map((card) => {
                        const isFlipped = flippedCards.includes(card.id!);
                        return (
                           <div 
                              key={card.id} 
                              className="snap-center shrink-0 w-80 h-48 [perspective:1000px] cursor-pointer"
                              onClick={() => toggleFlip(card.id!)}
                           >
                              <motion.div 
                                 className="w-full h-full relative"
                                 animate={{ rotateY: isFlipped ? 180 : 0 }}
                                 transition={{ duration: 0.6, type: "spring", stiffness: 200, damping: 20 }}
                                 style={{ transformStyle: "preserve-3d" }}
                              >
                                 {/* Front Face: Concept */}
                                 <div className="absolute inset-0 w-full h-full bg-[#f3efe9] border border-[#d1c8b8] rounded-3xl p-6 flex flex-col justify-center items-center text-center shadow-md" style={{ backfaceVisibility: "hidden" }}>
                                    <span className="absolute top-4 left-4 text-[10px] uppercase font-black tracking-widest text-[#8b5a2b] bg-white/50 px-2 py-0.5 rounded-md border border-[#e5e0d8]">Tap to Reveal</span>
                                    <h4 className="text-lg font-bold text-[#2a2a2a] leading-snug">{card.frontText}</h4>
                                    <div className="absolute bottom-4 right-4 text-[10px] font-black text-[#f97316]">#{card.topic}</div>
                                 </div>
                                 
                                 {/* Back Face: Definition */}
                                 <div className="absolute inset-0 w-full h-full bg-[#fdfbf7] border border-[#f97316]/30 rounded-3xl p-6 flex flex-col justify-center items-center text-center shadow-lg overflow-hidden" style={{ backfaceVisibility: "hidden", transform: "rotateY(180deg)" }}>
                                    <p className="text-sm font-medium text-[#666666] leading-snug break-words max-h-full overflow-y-auto custom-scrollbar pr-2">{card.backText}</p>
                                 </div>
                              </motion.div>
                           </div>
                        )
                     })}
                  </div>
               </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
               <Link href="/quiz" className="block outline-none">
                  <motion.div whileHover={{ y: -5 }} className="bg-[#fdfbf7] p-8 rounded-[2rem] md:rounded-[2.5rem] border border-[#d1c8b8] shadow-sm relative overflow-hidden group h-full flex flex-col justify-between hover:shadow-lg transition-all">
                     <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-[#f97316]/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity"></div>
                     <div>
                       <div className="w-16 h-16 bg-[#f3efe9] border border-[#d1c8b8] rounded-2xl flex items-center justify-center mb-8 shadow-sm group-hover:scale-110 transition-transform">
                          <FileText className="w-8 h-8 text-[#f97316]" />
                       </div>
                       <h3 className="text-2xl font-black text-[#2a2a2a] font-serif mb-3 tracking-tight">PDF Extraction</h3>
                       <p className="text-[#666666] text-sm font-medium leading-relaxed mb-10">Upload massive native test series documents and process logic dynamically via Deep GCP routing bypassing structural blocks.</p>
                     </div>
                     <div className="mt-auto flex items-center gap-3 text-[#f97316] font-black text-[11px] uppercase tracking-widest bg-[#f97316]/10 px-4 py-2 rounded-xl group-hover:bg-[#f97316] group-hover:text-white transition-all w-fit">
                       Spin Up Engine <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform"/>
                     </div>
                  </motion.div>
               </Link>

               <Link href="/ai-prelims" className="block outline-none">
                  <motion.div whileHover={{ y: -5 }} className="bg-[#fdfbf7] p-8 rounded-[2rem] md:rounded-[2.5rem] border border-[#d1c8b8] shadow-sm relative overflow-hidden group h-full flex flex-col justify-between hover:shadow-lg transition-all">
                     <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-[#2e4a35]/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity"></div>
                     <div>
                       <div className="w-16 h-16 bg-[#eef9f0] border border-[#d1e8d5] rounded-2xl flex items-center justify-center mb-8 shadow-sm group-hover:scale-110 transition-transform">
                          <Target className="w-8 h-8 text-[#2e4a35]" />
                       </div>
                       <h3 className="text-2xl font-black text-[#2a2a2a] font-serif mb-3 tracking-tight">AI Generation</h3>
                       <p className="text-[#666666] text-sm font-medium leading-relaxed mb-10">Interface directly with neural cores engineering rigorous structural MCQs identical to precise UPSC exam environments.</p>
                     </div>
                     <div className="mt-auto flex items-center gap-3 text-[#2e4a35] font-black text-[11px] uppercase tracking-widest bg-[#eef9f0] border border-[#d1e8d5] px-4 py-2 rounded-xl group-hover:bg-[#2e4a35] group-hover:text-white transition-all w-fit">
                       Forge Session <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform"/>
                     </div>
                  </motion.div>
               </Link>

               <Link href="/progress" className="block outline-none">
                  <motion.div whileHover={{ y: -5 }} className="bg-[#fdfbf7] p-8 rounded-[2rem] md:rounded-[2.5rem] border border-[#d1c8b8] shadow-sm relative overflow-hidden group h-full flex flex-col justify-between hover:shadow-lg transition-all">
                     <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-[#8b5a2b]/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity"></div>
                     <div>
                       <div className="w-16 h-16 bg-[#f3efe9] border border-[#e5e0d8] rounded-2xl flex items-center justify-center mb-8 shadow-sm group-hover:scale-110 transition-transform">
                          <Activity className="w-8 h-8 text-[#8b5a2b]" />
                       </div>
                       <h3 className="text-2xl font-black text-[#2a2a2a] font-serif mb-3 tracking-tight">Telemetry Hub</h3>
                       <p className="text-[#666666] text-sm font-medium leading-relaxed mb-10">Isolate historical structural biases natively querying massive arrays isolating exact conceptual weaknesses dynamically.</p>
                     </div>
                     <div className="mt-auto flex items-center gap-3 text-[#8b5a2b] font-black text-[11px] uppercase tracking-widest bg-[#f3efe9] border border-[#e5e0d8] px-4 py-2 rounded-xl group-hover:bg-[#8b5a2b] group-hover:text-white transition-all w-fit">
                       Render Metrics <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform"/>
                     </div>
                  </motion.div>
               </Link>

               <Link href="/mains-bank" className="block outline-none">
                  <motion.div whileHover={{ y: -5 }} className="bg-[#fdfbf7] p-8 rounded-[2rem] md:rounded-[2.5rem] border border-[#d1c8b8] shadow-sm relative overflow-hidden group h-full flex flex-col justify-between hover:shadow-lg transition-all">
                     <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-[#f97316]/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity"></div>
                     <div>
                       <div className="w-16 h-16 bg-[#f3efe9] border border-[#d1c8b8] rounded-2xl flex items-center justify-center mb-8 shadow-sm group-hover:scale-110 transition-transform">
                          <PenTool className="w-8 h-8 text-[#f97316]" />
                       </div>
                       <h3 className="text-2xl font-black text-[#2a2a2a] font-serif mb-3 tracking-tight">Mains Answer Bank</h3>
                       <p className="text-[#666666] text-sm font-medium leading-relaxed mb-10">Access Centralized Structural Evaluators natively or execute isolated Mock Analysis instantly passing strict grading payloads.</p>
                     </div>
                     <div className="mt-auto flex items-center gap-3 text-[#f97316] font-black text-[11px] uppercase tracking-widest bg-[#f97316]/10 px-4 py-2 rounded-xl group-hover:bg-[#f97316] group-hover:text-white transition-all w-fit">
                       Access Models <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform"/>
                     </div>
                  </motion.div>
               </Link>

               <Link href="/evaluate" className="block outline-none">
                  <motion.div whileHover={{ y: -5 }} className="bg-[#fdfbf7] p-8 rounded-[2rem] md:rounded-[2.5rem] border border-[#d1c8b8] shadow-sm relative overflow-hidden group h-full flex flex-col justify-between hover:shadow-lg transition-all">
                     <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-[#2e4a35]/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity"></div>
                     <div>
                       <div className="w-16 h-16 bg-[#eef9f0] border border-[#d1e8d5] rounded-2xl flex items-center justify-center mb-8 shadow-sm group-hover:scale-110 transition-transform">
                          <PenTool className="w-8 h-8 text-[#2e4a35]" />
                       </div>
                       <h3 className="text-2xl font-black text-[#2a2a2a] font-serif mb-3 tracking-tight">Mains Evaluation</h3>
                       <p className="text-[#666666] text-sm font-medium leading-relaxed mb-10">Upload UPSC Mains descriptive answers natively to dynamically construct highly granular semantic grading matrices against standard parameters.</p>
                     </div>
                     <div className="mt-auto flex items-center gap-3 text-[#2e4a35] font-black text-[11px] uppercase tracking-widest bg-[#eef9f0] border border-[#d1e8d5] px-4 py-2 rounded-xl group-hover:bg-[#2e4a35] group-hover:text-white transition-all w-fit">
                       Grade Answer <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform"/>
                     </div>
                  </motion.div>
               </Link>

               <Link href="/daily-news" className="block outline-none">
                  <motion.div whileHover={{ y: -5 }} className="bg-[#fdfbf7] p-8 rounded-[2rem] md:rounded-[2.5rem] border border-[#d1c8b8] shadow-sm relative overflow-hidden group h-full flex flex-col justify-between hover:shadow-lg transition-all">
                     <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-[#8b5a2b]/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity"></div>
                     <div>
                       <div className="w-16 h-16 bg-[#f3efe9] border border-[#e5e0d8] rounded-2xl flex items-center justify-center mb-8 shadow-sm group-hover:scale-110 transition-transform">
                          <Globe className="w-8 h-8 text-[#8b5a2b]" />
                       </div>
                       <h3 className="text-2xl font-black text-[#2a2a2a] font-serif mb-3 tracking-tight">Daily Current Affairs</h3>
                       <p className="text-[#666666] text-sm font-medium leading-relaxed mb-10">Consume strictly parsed multi-source current affairs arrays tracking massive real-time events straight into memory mapping components.</p>
                     </div>
                     <div className="mt-auto flex items-center gap-3 text-[#8b5a2b] font-black text-[11px] uppercase tracking-widest bg-[#f3efe9] border border-[#e5e0d8] px-4 py-2 rounded-xl group-hover:bg-[#8b5a2b] group-hover:text-white transition-all w-fit">
                       Read News <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform"/>
                     </div>
                  </motion.div>
               </Link>

               <Link href="/rag-notes" className="block outline-none">
                  <motion.div whileHover={{ y: -5 }} className="bg-[#fdfbf7] p-8 rounded-[2rem] md:rounded-[2.5rem] border border-[#d1c8b8] shadow-sm relative overflow-hidden group h-full flex flex-col justify-between hover:shadow-lg transition-all">
                     <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-[#f97316]/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity"></div>
                     <div>
                       <div className="w-16 h-16 bg-[#f3efe9] border border-[#d1c8b8] rounded-2xl flex items-center justify-center mb-8 shadow-sm group-hover:scale-110 transition-transform">
                          <Cloud className="w-8 h-8 text-[#f97316]" />
                       </div>
                       <h3 className="text-2xl font-black text-[#2a2a2a] font-serif mb-3 tracking-tight">RAG Cloud Notes</h3>
                       <p className="text-[#666666] text-sm font-medium leading-relaxed mb-10">Vault your explicit logic sequences digitally scaling massive interconnected databases retrievable natively through semantic querying loops.</p>
                     </div>
                     <div className="mt-auto flex items-center gap-3 text-[#f97316] font-black text-[11px] uppercase tracking-widest bg-[#f97316]/10 px-4 py-2 rounded-xl group-hover:bg-[#f97316] group-hover:text-white transition-all w-fit">
                       Access Vault <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform"/>
                     </div>
                  </motion.div>
               </Link>

               <Link href="/mindmaps" className="block outline-none">
                  <motion.div whileHover={{ y: -5 }} className="bg-[#fdfbf7] p-8 rounded-[2rem] md:rounded-[2.5rem] border border-[#d1c8b8] shadow-sm relative overflow-hidden group h-full flex flex-col justify-between hover:shadow-lg transition-all">
                     <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-[#2e4a35]/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity"></div>
                     <div>
                       <div className="w-16 h-16 bg-[#eef9f0] border border-[#d1e8d5] rounded-2xl flex items-center justify-center mb-8 shadow-sm group-hover:scale-110 transition-transform">
                          <Network className="w-8 h-8 text-[#2e4a35]" />
                       </div>
                       <h3 className="text-2xl font-black text-[#2a2a2a] font-serif mb-3 tracking-tight">AI Mindmaps</h3>
                       <p className="text-[#666666] text-sm font-medium leading-relaxed mb-10">Consume recursive structural visualization maps tracking massive chronological events seamlessly plotted via Framer nodes.</p>
                     </div>
                     <div className="mt-auto flex items-center gap-3 text-[#2e4a35] font-black text-[11px] uppercase tracking-widest bg-[#eef9f0] border border-[#d1e8d5] px-4 py-2 rounded-xl group-hover:bg-[#2e4a35] group-hover:text-white transition-all w-fit">
                       Synthesize Tree <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform"/>
                     </div>
                  </motion.div>
               </Link>
            </div>
          </div>
       </div>
    </div>
  );
}

export default function UserDashboard() {
  return (
    <Suspense fallback={<div className="min-h-screen p-8 text-center text-white/50 pt-32 font-bold animate-pulse">Initializing Core Headquarters...</div>}>
      <DashboardContent />
    </Suspense>
  );
}
