"use client";

import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { getCurrentUser } from "@/lib/auth";
import { fetchUserProgress, QuizResult } from "@/lib/quiz";
import { fetchCloudNotes, CloudNote } from "@/lib/cloud_notes";
import { fetchCreditUsageHistory, CreditUsageRecord } from "@/lib/credits";
import { db } from "@/lib/firebase";
import { doc, setDoc, getDocs, collection, query, where, serverTimestamp } from "firebase/firestore";
import { 
   Send, Bot, User as UserIcon, Loader2, Sparkles, ChevronRight, BookOpen, AlertCircle, 
   X, Flame, Hourglass, Award, Target, BrainCircuit, ArrowUpRight, BarChart2, BookOpenCheck, Clock, CheckCircle2, AlertTriangle
} from "lucide-react";

// Structure matches Google GenAI SDK expectation
type MessagePart = { text: string };
type ChatMessage = { role: "user" | "model"; parts: MessagePart[] };

// Fetch reading sessions from Firestore
const fetchReadingSessions = async (userId: string): Promise<{ dateStr: string; durationMinutes: number }[]> => {
   try {
      const q = query(collection(db, "reading_sessions"), where("userId", "==", userId));
      const snap = await getDocs(q);
      const results: { dateStr: string; durationMinutes: number }[] = [];
      snap.forEach(doc => {
         const data = doc.data();
         results.push({ dateStr: data.dateStr, durationMinutes: data.durationMinutes });
      });
      return results;
   } catch(e) {
      console.error("Error fetching reading sessions:", e);
      return [];
   }
};

// Log reading session to Firestore
const saveReadingSession = async (userId: string, dateStr: string, minutes: number): Promise<void> => {
   try {
      const docId = `${userId}_${dateStr}`;
      await setDoc(doc(db, "reading_sessions", docId), {
         userId,
         dateStr,
         durationMinutes: minutes,
         lastUpdated: serverTimestamp()
      }, { merge: true });
   } catch(e) {
      console.error("Error saving reading session:", e);
   }
};

// Lightweight structural parser for AI Output formatting perfectly mirroring the PrepAssist Markdown engine
const formatAIResponse = (text: string) => {
   const segments = text.split(/(\*\*.*?\*\*|###\s.*?$)/gm);
   return segments.map((seg, idx) => {
      if (seg.startsWith('**') && seg.endsWith('**')) {
         return <strong key={idx} className="font-black text-indigo-900 mx-1">{seg.slice(2, -2)}</strong>;
      }
      if (seg.startsWith('### ')) {
         return <h3 key={idx} className="text-xl md:text-2xl font-black text-slate-800 mt-6 mb-3 tracking-tight">{seg.replace('### ', '')}</h3>;
      }
      if (seg.trim() === '') return null;
      return <span key={idx}>{seg.split('\n').map((line, i) => <span key={i}>{line}<br/></span>)}</span>;
   });
};

export default function AIMentorPage() {
   const [messages, setMessages] = useState<ChatMessage[]>([]);
   const [input, setInput] = useState("");
   const [isGenerating, setIsGenerating] = useState(false);
   const [userId, setUserId] = useState<string | null>(null);
   const [errorParam, setErrorParam] = useState<string | null>(null);
   
   // Telemetry States
   const [userProgress, setUserProgress] = useState<QuizResult[]>([]);
   const [notes, setNotes] = useState<CloudNote[]>([]);
   const [aiCreditsHistory, setAiCreditsHistory] = useState<CreditUsageRecord[]>([]);
   const [readingSessions, setReadingSessions] = useState<{ dateStr: string; durationMinutes: number }[]>([]);
   const [isLoadingData, setIsLoadingData] = useState(true);
   
   // Interactive UI States
   const [activeTile, setActiveTile] = useState<'mcq' | 'notes' | 'ai' | null>(null);
   const [readingTimeRange, setReadingTimeRange] = useState<'week' | 'month'>('week');
   const [sessionSeconds, setSessionSeconds] = useState(0);

   const scrollRef = useRef<HTMLDivElement>(null);
   const initialReadingSessionsRef = useRef<{ dateStr: string; durationMinutes: number }[]>([]);

   useEffect(() => {
      const authSync = async () => {
         const user = await getCurrentUser();
         if (user) {
            setUserId(user.uid);
            setIsLoadingData(true);
            try {
               const [progressData, notesData, usageData, sessionData] = await Promise.all([
                  fetchUserProgress(user.uid),
                  fetchCloudNotes(user.uid),
                  fetchCreditUsageHistory(user.uid),
                  fetchReadingSessions(user.uid)
               ]);
               setUserProgress(progressData || []);
               setNotes(notesData || []);
               setAiCreditsHistory(usageData || []);
               setReadingSessions(sessionData || []);
               initialReadingSessionsRef.current = sessionData || [];
            } catch(e) {
               console.error("Error loading user telemetry:", e);
            } finally {
               setIsLoadingData(false);
            }
         } else {
            window.location.href = "/login";
         }
      };
      authSync();
   }, []);

   // Dynamic custom Greeting based on user stats
   useEffect(() => {
      if (!isLoadingData && userId) {
         const { weakestSubject, strongestSubject } = calculateMCQStats();
         let greeting = "### Greetings, Aspirant.\nI am the PrepAssist Core Mentor. I am ready to guide you on your UPSC study path. How can I help you today?";
         
         if (weakestSubject && weakestSubject !== "Calibration pending" && strongestSubject) {
            greeting = `### Greetings, Aspirant.\nI am the PrepAssist Core Mentor. I have evaluated your dashboard metrics:\n- **Strength Subject**: ${strongestSubject} is looking very strong!\n- **Target Subject**: We need to improve your performance in **${weakestSubject}**.\n\nWould you like me to draft a custom study schedule for ${weakestSubject}, or assist you in analyzing concepts?`;
         }
         
         setMessages([{
            role: "model",
            parts: [{ text: greeting }]
         }]);
      }
   }, [isLoadingData, userId]);

   // Real-time active reading timer auto-save
   useEffect(() => {
      const interval = setInterval(() => {
         setSessionSeconds(prev => {
            const next = prev + 1;
            if (next % 30 === 0 && userId) {
               const minutesToAdd = Math.floor(next / 60);
               if (minutesToAdd > 0) {
                  const todayStr = new Date().toISOString().split('T')[0];
                  const initialTodayMinutes = initialReadingSessionsRef.current.find(s => s.dateStr === todayStr)?.durationMinutes || 0;
                  const finalMinutes = initialTodayMinutes + minutesToAdd;
                  
                  saveReadingSession(userId, todayStr, finalMinutes);
                  
                  setReadingSessions(prevSessions => {
                     const filtered = prevSessions.filter(s => s.dateStr !== todayStr);
                     return [...filtered, { dateStr: todayStr, durationMinutes: finalMinutes }];
                  });
               }
            }
            return next;
         });
      }, 1000);
      return () => clearInterval(interval);
   }, [userId]);

   useEffect(() => {
      if (scrollRef.current) {
         scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      }
   }, [messages, isGenerating]);

   // Dynamic aggregations and seeding fallback logic
   const calculateMCQStats = () => {
      const ALL_SUBJECTS = ["Geography", "History", "Art & Culture", "Economy", "Environment", "Polity", "Science and Technology"];
      
      const realTotal = userProgress.reduce((sum, r) => sum + r.totalQuestions, 0);
      const realCorrect = userProgress.reduce((sum, r) => sum + r.correctAnswers, 0);
      const realAccuracy = realTotal > 0 ? Math.round((realCorrect / realTotal) * 100) : 0;
      
      const mcqSubjectMap: Record<string, { attempted: number; correct: number }> = {};
      ALL_SUBJECTS.forEach(sub => {
         mcqSubjectMap[sub] = { attempted: 0, correct: 0 };
      });

      // Aggregate real subject metrics
      userProgress.forEach(r => {
         if (r.subjectAnalytics) {
            Object.entries(r.subjectAnalytics).forEach(([sub, stats]) => {
               let standardSub = sub;
               if (sub.toLowerCase().includes("polity")) standardSub = "Polity";
               else if (sub.toLowerCase().includes("geography")) standardSub = "Geography";
               else if (sub.toLowerCase().includes("history")) standardSub = "History";
               else if (sub.toLowerCase().includes("economy")) standardSub = "Economy";
               else if (sub.toLowerCase().includes("environment")) standardSub = "Environment";
               else if (sub.toLowerCase().includes("science")) standardSub = "Science and Technology";
               else if (sub.toLowerCase().includes("art")) standardSub = "Art & Culture";
               
               if (mcqSubjectMap[standardSub]) {
                  mcqSubjectMap[standardSub].attempted += stats.attempted || 0;
                  mcqSubjectMap[standardSub].correct += stats.correct || 0;
               }
            });
         }
      });

      const hasRealData = realTotal > 0;
      
      // Fallback Seed Data
      const finalTotal = hasRealData ? realTotal : 65;
      const finalCorrect = hasRealData ? realCorrect : 42;
      const finalAccuracy = hasRealData ? realAccuracy : 65;
      
      if (!hasRealData) {
         mcqSubjectMap["Geography"] = { attempted: 12, correct: 10 };
         mcqSubjectMap["Polity"] = { attempted: 15, correct: 7 };
         mcqSubjectMap["History"] = { attempted: 10, correct: 6 };
         mcqSubjectMap["Economy"] = { attempted: 18, correct: 11 };
         mcqSubjectMap["Science and Technology"] = { attempted: 10, correct: 8 };
      }

      // Rank subjects for strengths & weaknesses
      let strongestSubject = "";
      let weakestSubject = "";
      let maxAcc = -1;
      let minAcc = 101;
      let ratedCount = 0;

      Object.entries(mcqSubjectMap).forEach(([sub, stats]) => {
         if (stats.attempted > 0) {
            ratedCount++;
            const acc = Math.round((stats.correct / stats.attempted) * 100);
            if (acc > maxAcc) {
               maxAcc = acc;
               strongestSubject = sub;
            }
            if (acc < minAcc) {
               minAcc = acc;
               weakestSubject = sub;
            }
         }
      });

      return {
         total: finalTotal,
         correct: finalCorrect,
         accuracy: finalAccuracy,
         subjectMap: mcqSubjectMap,
         strongestSubject: ratedCount > 0 ? strongestSubject : "Calibration pending",
         weakestSubject: ratedCount > 0 ? weakestSubject : "Calibration pending",
         isDemo: !hasRealData
      };
   };

   const calculateNotesStats = () => {
      const ALL_SUBJECTS = ["Geography", "History", "Art & Culture", "Economy", "Environment", "Polity", "Science and Technology"];
      const realTotal = notes.length;
      
      const notesSubjectMap: Record<string, number> = {};
      ALL_SUBJECTS.forEach(sub => {
         notesSubjectMap[sub] = 0;
      });

      notes.forEach(n => {
         let standardSub = n.subject || "Geography";
         if (standardSub === "Science & Tech") standardSub = "Science and Technology";
         if (notesSubjectMap[standardSub] !== undefined) {
            notesSubjectMap[standardSub]++;
         }
      });

      const hasRealData = realTotal > 0;
      const finalTotal = hasRealData ? realTotal : 14;

      if (!hasRealData) {
         notesSubjectMap["Geography"] = 4;
         notesSubjectMap["Polity"] = 2;
         notesSubjectMap["Economy"] = 3;
         notesSubjectMap["History"] = 2;
         notesSubjectMap["Art & Culture"] = 1;
         notesSubjectMap["Science and Technology"] = 2;
      }

      return {
         total: finalTotal,
         subjectMap: notesSubjectMap,
         isDemo: !hasRealData
      };
   };

   const calculateAIStats = () => {
      const realTotal = aiCreditsHistory.length;
      const aiFeaturesMap: Record<string, number> = {
         "AI Mentor Chat": 0,
         "Document Parsing & Vault Refills": 0,
         "Current Affairs AI Synthesis": 0,
         "RAG Synced Ingestion": 0,
         "Other AI Generation": 0
      };

      aiCreditsHistory.forEach(h => {
         const feat = h.featureName || "";
         if (feat.includes("Chat") || feat.includes("Mentor") || feat.includes("API Generation")) {
            aiFeaturesMap["AI Mentor Chat"]++;
         } else if (feat.includes("Parse") || feat.includes("Vault") || feat.includes("PDF")) {
            aiFeaturesMap["Document Parsing & Vault Refills"]++;
         } else if (feat.includes("PIB") || feat.includes("Synthesis") || feat.includes("Scrape")) {
            aiFeaturesMap["Current Affairs AI Synthesis"]++;
         } else if (feat.includes("RAG") || feat.includes("Sync") || feat.includes("Vectorize")) {
            aiFeaturesMap["RAG Synced Ingestion"]++;
         } else {
            aiFeaturesMap["Other AI Generation"]++;
         }
      });

      const hasRealData = realTotal > 0;
      const finalTotal = hasRealData ? realTotal : 6;

      if (!hasRealData) {
         aiFeaturesMap["AI Mentor Chat"] = 3;
         aiFeaturesMap["Document Parsing & Vault Refills"] = 2;
         aiFeaturesMap["Current Affairs AI Synthesis"] = 1;
      }

      return {
         total: finalTotal,
         featuresMap: aiFeaturesMap,
         isDemo: !hasRealData
      };
   };

   const getChartData = () => {
      const hasRealData = readingSessions.length > 0;
      
      if (readingTimeRange === 'week') {
         return Array.from({ length: 7 }).map((_, idx) => {
            const d = new Date();
            d.setDate(d.getDate() - (6 - idx));
            const dateStr = d.toISOString().split('T')[0];
            const dayName = d.toLocaleDateString('en-US', { weekday: 'short' });
            
            let minutes = 0;
            if (hasRealData) {
               const session = readingSessions.find(s => s.dateStr === dateStr);
               minutes = session ? session.durationMinutes : 0;
            } else {
               const mocks = [45, 90, 120, 60, 110, 80, 130];
               minutes = mocks[idx];
               if (idx === 6) minutes += Math.floor(sessionSeconds / 60);
            }
            
            if (hasRealData && dateStr === new Date().toISOString().split('T')[0]) {
               minutes += Math.floor(sessionSeconds / 60);
            }

            const hours = parseFloat((minutes / 60).toFixed(1));
            return { label: dayName, value: hours };
         });
      } else {
         return Array.from({ length: 6 }).map((_, idx) => {
            const d = new Date();
            d.setMonth(d.getMonth() - (5 - idx));
            const monthName = d.toLocaleDateString('en-US', { month: 'short' });
            const yearMonthStr = d.toISOString().substring(0, 7);
            
            let hours = 0;
            if (hasRealData) {
               const monthlyMinutes = readingSessions
                  .filter(s => s.dateStr.startsWith(yearMonthStr))
                  .reduce((sum, s) => sum + s.durationMinutes, 0);
               
               let totalMinutes = monthlyMinutes;
               if (yearMonthStr === new Date().toISOString().substring(0, 7)) {
                  totalMinutes += Math.floor(sessionSeconds / 60);
               }
               hours = parseFloat((totalMinutes / 60).toFixed(1));
            } else {
               const mocks = [18.2, 24.5, 32.0, 28.4, 45.1, 38.0];
               hours = mocks[idx];
               if (idx === 5) hours = parseFloat((hours + (sessionSeconds / 3600)).toFixed(1));
            }

            return { label: monthName, value: hours };
         });
      }
   };

   // Actions
   const submitPrompt = async (forcedPrompt?: string) => {
      const payloadText = forcedPrompt || input;
      if (!payloadText.trim() || isGenerating || !userId) return;

      const newUserMsg: ChatMessage = { role: "user", parts: [{ text: payloadText }] };
      const currentHistory = [...messages, newUserMsg];
      
      setMessages(currentHistory);
      setInput("");
      setIsGenerating(true);
      setErrorParam(null);

      try {
         const user = await getCurrentUser();
         if (!user) throw new Error("Missing Secure Identity.");

         const token = await user.getIdToken();

         const res = await fetch("/api/agent", {
            method: "POST",
            headers: { 
               "Content-Type": "application/json",
               "Authorization": `Bearer ${token}`
            },
            body: JSON.stringify({ 
               messages: currentHistory.filter((m, i) => !(i === 0 && m.role === "model"))
            })
         });

         const data = await res.json();

         if (!res.ok) {
            if (res.status === 402) {
               setErrorParam("Insufficient AI Credits. Please purchase more credits in the Billing Panel.");
               setMessages(messages);
               setInput(payloadText);
            } else {
               throw new Error(data.error || "Network matrix failure.");
            }
         } else {
            setMessages([...currentHistory, { role: "model", parts: [{ text: data.text }] }]);
         }
      } catch (err: any) {
         setErrorParam(err.message);
         setMessages(messages);
      } finally {
         setIsGenerating(false);
      }
   };

   const mcqStats = calculateMCQStats();
   const notesStats = calculateNotesStats();
   const aiStats = calculateAIStats();
   const chartData = getChartData();
   
   const formatSessionTime = (sec: number) => {
      const h = Math.floor(sec / 3600);
      const m = Math.floor((sec % 3600) / 60);
      const s = sec % 60;
      return `${h > 0 ? h + 'h ' : ''}${m}m ${s}s`;
   };

   const quickPrompts = [
      `Analyze dynamic UPSC Polity syllabus`,
      `How can I improve my MCQ practice?`,
      `Draft a revision plan for GS Geography`,
      `Identify high-yield current affairs topics`
   ];

   return (
      <div className="flex flex-col h-screen bg-[#FDFCFB] text-slate-800 font-sans selection:bg-indigo-500/20 overflow-hidden">
         
         {/* Top Header */}
         <header className="bg-white border-b border-slate-200 px-6 py-4 shrink-0 shadow-sm z-10 flex items-center justify-between">
            <div className="flex items-center gap-4">
               <div className="bg-indigo-600 p-2 rounded-xl shadow-[0_0_20px_rgba(79,70,229,0.3)]">
                  <BrainCircuit className="w-5 h-5 text-white" />
               </div>
               <div>
                  <h1 className="text-xl md:text-2xl font-black text-slate-900 tracking-tight">AI Strategy Mentor</h1>
                  <p className="text-[9px] font-black text-slate-400 tracking-widest uppercase">PrepAssist Interactive Core Dashboard</p>
               </div>
            </div>
            
            <div className="flex items-center gap-3">
               <div className="flex items-center gap-2 bg-indigo-50 border border-indigo-100 px-3 py-1.5 rounded-lg">
                  <Clock className="w-3.5 h-3.5 text-indigo-600" />
                  <span className="text-[10px] font-black uppercase tracking-widest text-indigo-700">
                     Active Session: {formatSessionTime(sessionSeconds)}
                  </span>
               </div>
            </div>
         </header>

         {/* Responsive Split Screen Workspace */}
         <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-y-auto lg:overflow-hidden bg-[#FDFCFB]">
            
            {/* Left Panel: Study Analytics & Dashboard */}
            <div className="flex-1 lg:max-h-full lg:overflow-y-auto p-4 md:p-6 lg:p-8 flex flex-col gap-6 custom-scrollbar">
               
               {/* Seeding Notification Banner */}
               {(mcqStats.isDemo || notesStats.isDemo || aiStats.isDemo) && (
                  <div className="bg-amber-50/60 border border-amber-200/80 rounded-2xl p-4 flex gap-3 items-start">
                     <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                     <div className="text-xs text-amber-800 font-medium">
                        <span className="font-bold">Initial Calibration Mode:</span> Displaying simulated benchmark parameters. Start practicing Prelims MCQs, saving Mains notes, and chatting with your AI Mentor to sync actual live performance telemetry!
                     </div>
                  </div>
               )}

               {/* Metric Cards Row */}
               <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  
                  {/* Prelims MCQ Tile */}
                  <button 
                     onClick={() => setActiveTile(activeTile === 'mcq' ? null : 'mcq')}
                     className={`text-left p-5 rounded-2xl bg-white border transition-all duration-300 shadow-sm hover:shadow flex flex-col justify-between relative group overflow-hidden
                        ${activeTile === 'mcq' ? 'border-indigo-600 ring-2 ring-indigo-500/10' : 'border-slate-200 hover:border-slate-300'}
                     `}
                  >
                     <div className="flex justify-between items-start w-full">
                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">Prelims MCQ Practice</span>
                        <div className="bg-indigo-50 p-1.5 rounded-lg text-indigo-600 group-hover:scale-110 transition-transform">
                           <Award className="w-4 h-4" />
                        </div>
                     </div>
                     <div className="mt-4">
                        <div className="text-3xl font-extrabold text-slate-900">{mcqStats.total}</div>
                        <div className="text-xs font-bold text-slate-500 mt-1 flex items-center gap-1.5">
                           Avg Accuracy: <span className="text-indigo-600 font-black">{mcqStats.accuracy}%</span>
                        </div>
                     </div>
                     <div className="mt-4 text-[10px] font-bold text-indigo-600 flex items-center gap-1">
                        {activeTile === 'mcq' ? "Click to close breakdown" : "Click to view subject accuracy"} <ChevronRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
                     </div>
                  </button>

                  {/* Mains Notes Tile */}
                  <button 
                     onClick={() => setActiveTile(activeTile === 'notes' ? null : 'notes')}
                     className={`text-left p-5 rounded-2xl bg-white border transition-all duration-300 shadow-sm hover:shadow flex flex-col justify-between relative group overflow-hidden
                        ${activeTile === 'notes' ? 'border-violet-600 ring-2 ring-violet-500/10' : 'border-slate-200 hover:border-slate-300'}
                     `}
                  >
                     <div className="flex justify-between items-start w-full">
                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">Mains Notes Stored</span>
                        <div className="bg-violet-50 p-1.5 rounded-lg text-violet-600 group-hover:scale-110 transition-transform">
                           <BookOpenCheck className="w-4 h-4" />
                        </div>
                     </div>
                     <div className="mt-4">
                        <div className="text-3xl font-extrabold text-slate-900">{notesStats.total}</div>
                        <div className="text-xs font-bold text-slate-500 mt-1">
                           Topics Syncing to RAG Pipeline
                        </div>
                     </div>
                     <div className="mt-4 text-[10px] font-bold text-violet-600 flex items-center gap-1">
                        {activeTile === 'notes' ? "Click to close breakdown" : "Click to view notes count"} <ChevronRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
                     </div>
                  </button>

                  {/* AI Features Tile */}
                  <button 
                     onClick={() => setActiveTile(activeTile === 'ai' ? null : 'ai')}
                     className={`text-left p-5 rounded-2xl bg-white border transition-all duration-300 shadow-sm hover:shadow flex flex-col justify-between relative group overflow-hidden
                        ${activeTile === 'ai' ? 'border-emerald-600 ring-2 ring-emerald-500/10' : 'border-slate-200 hover:border-slate-300'}
                     `}
                  >
                     <div className="flex justify-between items-start w-full">
                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">AI Intelligence Core</span>
                        <div className="bg-emerald-50 p-1.5 rounded-lg text-emerald-600 group-hover:scale-110 transition-transform">
                           <Sparkles className="w-4 h-4" />
                        </div>
                     </div>
                     <div className="mt-4">
                        <div className="text-3xl font-extrabold text-slate-900">{aiStats.total}</div>
                        <div className="text-xs font-bold text-slate-500 mt-1">
                           Total AI Executions & Scrapes
                        </div>
                     </div>
                     <div className="mt-4 text-[10px] font-bold text-emerald-600 flex items-center gap-1">
                        {activeTile === 'ai' ? "Click to close breakdown" : "Click to view features usage"} <ChevronRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
                     </div>
                  </button>

               </div>

               {/* Expanded Breakdowns Area */}
               <AnimatePresence mode="wait">
                  {activeTile && (
                     <motion.div
                        key={activeTile}
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        className="overflow-hidden"
                     >
                        {activeTile === 'mcq' && (
                           <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm flex flex-col gap-4">
                              <div className="flex items-center justify-between">
                                 <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
                                    <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" />
                                    Subject-wise Prelims Performance
                                 </h3>
                                 <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Live Telemetry</span>
                              </div>
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                 {Object.entries(mcqStats.subjectMap).map(([subject, stats]) => {
                                    const acc = stats.attempted > 0 ? Math.round((stats.correct / stats.attempted) * 100) : 0;
                                    return (
                                       <div key={subject} className="flex flex-col gap-1.5 p-3 bg-slate-50/60 rounded-xl border border-slate-100/80">
                                          <div className="flex justify-between items-center text-xs font-bold text-slate-600">
                                             <span>{subject}</span>
                                             <span>{stats.correct}/{stats.attempted} ({acc}%)</span>
                                          </div>
                                          <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
                                             <div 
                                                className={`h-full transition-all duration-500 ${acc >= 70 ? 'bg-emerald-500' : acc >= 50 ? 'bg-amber-500' : 'bg-red-500'}`}
                                                style={{ width: `${stats.attempted > 0 ? acc : 0}%` }}
                                             />
                                          </div>
                                       </div>
                                    );
                                 })}
                              </div>
                           </div>
                        )}

                        {activeTile === 'notes' && (
                           <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm flex flex-col gap-4">
                              <div className="flex items-center justify-between">
                                 <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
                                    <span className="w-2.5 h-2.5 rounded-full bg-violet-500" />
                                    Subject-wise Mains Notes Distribution
                                 </h3>
                                 <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Vault Registry</span>
                              </div>
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                 {Object.entries(notesStats.subjectMap).map(([subject, count]) => {
                                    const maxCount = Math.max(...Object.values(notesStats.subjectMap), 1);
                                    const widthPercent = Math.round((count / maxCount) * 100);
                                    return (
                                       <div key={subject} className="flex flex-col gap-1.5 p-3 bg-slate-50/60 rounded-xl border border-slate-100/80">
                                          <div className="flex justify-between items-center text-xs font-bold text-slate-600">
                                             <span>{subject}</span>
                                             <span>{count} Note{count !== 1 ? 's' : ''}</span>
                                          </div>
                                          <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
                                             <div 
                                                className="h-full bg-violet-500 transition-all duration-500"
                                                style={{ width: `${widthPercent}%` }}
                                             />
                                          </div>
                                       </div>
                                    );
                                 })}
                              </div>
                           </div>
                        )}

                        {activeTile === 'ai' && (
                           <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm flex flex-col gap-4">
                              <div className="flex items-center justify-between">
                                 <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
                                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                                    AI Core Feature Telemetry
                                 </h3>
                                 <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Expended Credits Logs</span>
                              </div>
                              <div className="space-y-3">
                                 {Object.entries(aiStats.featuresMap).map(([feature, count]) => (
                                    <div key={feature} className="flex items-center justify-between p-3 bg-slate-50/60 rounded-xl border border-slate-100/80">
                                       <span className="text-xs font-bold text-slate-600">{feature}</span>
                                       <span className="text-xs font-black bg-indigo-50 border border-indigo-100 text-indigo-700 px-3 py-1 rounded-lg">
                                          {count} Action{count !== 1 ? 's' : ''}
                                       </span>
                                    </div>
                                 ))}
                              </div>
                           </div>
                        )}
                     </motion.div>
                  )}
               </AnimatePresence>

               {/* Personalized Strengths & Weaknesses (AI recommendation widget) */}
               <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  
                  {/* Strength Card */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-col gap-3">
                     <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-600">
                        <CheckCircle2 className="w-4 h-4 text-emerald-500" /> Subject Strength
                     </div>
                     <div>
                        <h4 className="text-lg font-black text-slate-800">{mcqStats.strongestSubject}</h4>
                        <p className="text-xs text-slate-500 font-medium mt-1 leading-relaxed">
                           {mcqStats.strongestSubject !== "Calibration pending" 
                              ? `Retention index is outstanding. Your concepts in ${mcqStats.strongestSubject} are solid. Maintain this coverage edge while shifting primary revisions.`
                              : "Answer dynamic MCQ prelims practice to calibrate strongest syllabus areas."
                           }
                        </p>
                     </div>
                     {mcqStats.strongestSubject !== "Calibration pending" && (
                        <div className="mt-1 pt-3 border-t border-slate-100 text-[10px] font-black text-slate-400 tracking-wider uppercase">
                           Accuracy Rating: High-Yield Zone
                        </div>
                     )}
                  </div>

                  {/* Weakness Card & Recommendation */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-3 relative overflow-hidden">
                     <div className="flex flex-col gap-3">
                        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-600">
                           <AlertTriangle className="w-4 h-4 text-amber-500" /> Focus Needed
                        </div>
                        <div>
                           <h4 className="text-lg font-black text-slate-800">{mcqStats.weakestSubject}</h4>
                           <p className="text-xs text-slate-500 font-medium mt-1 leading-relaxed">
                              {mcqStats.weakestSubject !== "Calibration pending"
                                 ? `Your accuracy in ${mcqStats.weakestSubject} requires review. Recommend revising GS notes and practicing diagnostic quizzes.`
                                 : "Calibration parameters pending. Take a prelims test to pinpoint weakness areas."
                              }
                           </p>
                        </div>
                     </div>
                     
                     {mcqStats.weakestSubject !== "Calibration pending" && (
                        <div className="mt-2 p-3 bg-indigo-50/50 border border-indigo-100 rounded-xl">
                           <span className="text-[10px] font-bold text-indigo-700 leading-snug block">
                              💡 <span className="font-extrabold text-indigo-800">Recommendation:</span> Go to Question Bank and attempt a 10-Question quiz on <span className="font-extrabold">{mcqStats.weakestSubject}</span> immediately.
                           </span>
                        </div>
                     )}
                  </div>

               </div>

               {/* Reading Time Section */}
               <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm flex flex-col gap-6">
                  
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                     <div>
                        <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
                           <Clock className="w-4 h-4 text-indigo-500" />
                           Study & Reading Time Analytics
                        </h3>
                        <p className="text-xs text-slate-400 font-medium mt-1">Tracks minutes spent analyzing editorial articles, syllabus documents, and revising notes.</p>
                     </div>
                     
                     <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">Granularity:</span>
                        <select 
                           value={readingTimeRange}
                           onChange={(e) => setReadingTimeRange(e.target.value as 'week' | 'month')}
                           className="bg-slate-50 border border-slate-200 text-xs font-bold text-slate-700 rounded-lg px-3 py-1.5 outline-none focus:border-indigo-500 transition-colors"
                        >
                           <option value="week">Weekly View</option>
                           <option value="month">Monthly View</option>
                        </select>
                     </div>
                  </div>

                  {/* SVG Chart Frame */}
                  <div className="w-full relative bg-slate-50/60 rounded-xl p-4 border border-slate-100">
                     
                     {/* Dashed daily target line reference */}
                     <div className="absolute top-8 left-16 text-[9px] font-bold text-slate-400 flex items-center gap-1.5 z-0">
                        <div className="w-4 h-0.5 border-t-2 border-dashed border-indigo-400/80" />
                        Target: {readingTimeRange === 'week' ? '2.0 hours' : '30.0 hours'} daily calibration
                     </div>

                     <svg viewBox="0 0 500 220" className="w-full h-auto z-10 relative">
                        <defs>
                           <linearGradient id="barGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#4F46E5" />
                              <stop offset="100%" stopColor="#818CF8" />
                           </linearGradient>
                        </defs>

                        {/* Chart Grid Lines */}
                        <line x1="40" y1="30" x2="480" y2="30" stroke="#E2E8F0" strokeWidth="1" strokeDasharray="4 4" />
                        <line x1="40" y1="80" x2="480" y2="80" stroke="#E2E8F0" strokeWidth="1" strokeDasharray="4 4" />
                        <line x1="40" y1="130" x2="480" y2="130" stroke="#E2E8F0" strokeWidth="1" strokeDasharray="4 4" />
                        <line x1="40" y1="180" x2="480" y2="180" stroke="#CBD5E1" strokeWidth="1" />

                        {/* Y-Axis scale label */}
                        <text x="30" y="34" textAnchor="end" className="text-[9px] font-bold fill-slate-400">
                           {readingTimeRange === 'week' ? '3h' : '60h'}
                        </text>
                        <text x="30" y="84" textAnchor="end" className="text-[9px] font-bold fill-slate-400">
                           {readingTimeRange === 'week' ? '2h' : '40h'}
                        </text>
                        <text x="30" y="134" textAnchor="end" className="text-[9px] font-bold fill-slate-400">
                           {readingTimeRange === 'week' ? '1h' : '20h'}
                        </text>
                        <text x="30" y="184" textAnchor="end" className="text-[9px] font-bold fill-slate-400">0h</text>

                        {/* Render Bars Dynamically */}
                        {chartData.map((item, idx) => {
                           const barWidth = readingTimeRange === 'week' ? 36 : 48;
                           const totalBars = chartData.length;
                           const space = (440 - (barWidth * totalBars)) / (totalBars - 1);
                           const x = 40 + idx * (barWidth + space);
                           
                           const maxLimit = readingTimeRange === 'week' ? 3.0 : 60.0;
                           const barHeight = Math.min((item.value / maxLimit) * 150, 150);
                           const y = 180 - barHeight;

                           return (
                              <g key={idx}>
                                 {/* Hover/Display Value */}
                                 <text 
                                    x={x + barWidth / 2} 
                                    y={y - 6} 
                                    textAnchor="middle" 
                                    className="text-[9px] font-black fill-indigo-700"
                                 >
                                    {item.value}h
                                 </text>
                                 
                                 {/* Bar Rectangle */}
                                 <rect 
                                    x={x} 
                                    y={y} 
                                    width={barWidth} 
                                    height={barHeight} 
                                    rx="6" 
                                    fill="url(#barGrad)"
                                    className="transition-all duration-500 ease-out cursor-pointer hover:opacity-90"
                                 />

                                 {/* X Axis Label */}
                                 <text 
                                    x={x + barWidth / 2} 
                                    y="198" 
                                    textAnchor="middle" 
                                    className="text-[10px] font-bold fill-slate-400"
                                 >
                                    {item.label}
                                 </text>
                              </g>
                           );
                        })}
                     </svg>
                  </div>
               </div>

            </div>

            {/* Right Panel: Interactive AI Mentor Chatbot */}
            <div className="w-full lg:w-[420px] shrink-0 border-t lg:border-t-0 lg:border-l border-slate-200 bg-white flex flex-col overflow-hidden h-[600px] lg:h-auto shadow-sm">
               
               {/* Chat Header */}
               <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between shrink-0 bg-white">
                  <div className="flex items-center gap-2.5">
                     <div className="bg-indigo-50 p-2 rounded-lg text-indigo-600">
                        <Bot className="w-4 h-4" />
                     </div>
                     <div>
                        <h2 className="text-sm font-black text-slate-800 leading-tight">AI Strategy Copilot</h2>
                        <span className="text-[9px] font-bold text-emerald-600 uppercase tracking-widest block">Active Mentor Pipeline</span>
                     </div>
                  </div>
                  
                  <span className="text-[10px] font-black text-slate-400 tracking-wider uppercase">
                     Gemini 2.5 Flash
                  </span>
               </div>

               {/* Chat messages */}
               <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50/30 custom-scrollbar" ref={scrollRef}>
                  <AnimatePresence initial={false}>
                     {messages.map((msg, idx) => (
                        <motion.div 
                           key={idx}
                           initial={{ opacity: 0, y: 10 }}
                           animate={{ opacity: 1, y: 0 }}
                           className={`flex gap-3 ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}
                        >
                           <div className={`shrink-0 w-8 h-8 rounded-full flex items-center justify-center border shadow-xs text-xs
                              ${msg.role === 'user' ? 'bg-slate-900 border-slate-700 text-white' : 'bg-gradient-to-br from-indigo-500 to-indigo-700 border-indigo-400 text-white'}
                           `}>
                              {msg.role === 'user' ? <UserIcon className="w-4 h-4"/> : <Bot className="w-4 h-4"/>}
                           </div>
                           
                           <div className={`p-4 rounded-2xl max-w-[85%] text-xs md:text-sm leading-relaxed shadow-xs
                              ${msg.role === 'user' 
                                 ? 'bg-slate-900 text-white rounded-tr-xs' 
                                 : 'bg-white border border-slate-200 text-slate-700 rounded-tl-xs'
                              }
                           `}>
                              {msg.role === 'user' ? msg.parts[0].text : formatAIResponse(msg.parts[0].text)}
                           </div>
                        </motion.div>
                     ))}
                  </AnimatePresence>

                  {/* Typing Loader */}
                  {isGenerating && (
                     <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex gap-3">
                        <div className="shrink-0 w-8 h-8 rounded-full flex items-center justify-center border border-indigo-400 bg-indigo-50 text-indigo-600 shadow-xs">
                           <Loader2 className="w-4 h-4 animate-spin" />
                        </div>
                        <div className="p-4 rounded-2xl bg-white border border-slate-200 text-indigo-600 text-[10px] font-bold tracking-widest uppercase rounded-tl-xs flex items-center gap-1 shadow-xs">
                           Synthesizing AI Response...
                        </div>
                     </motion.div>
                  )}
               </div>

               {/* Error display */}
               {errorParam && (
                  <div className="bg-red-50 text-red-700 p-3 mx-4 mt-2 rounded-xl text-xs font-semibold flex items-center gap-2 border border-red-100">
                     <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
                     <span>{errorParam}</span>
                  </div>
               )}

               {/* Prompt input */}
               <div className="p-4 border-t border-slate-100 bg-white shrink-0">
                  
                  {/* Quick strategy chips */}
                  {messages.length < 2 && (
                     <div className="flex items-center gap-1.5 overflow-x-auto custom-scrollbar pb-3 mb-1">
                        {quickPrompts.map((p, i) => (
                           <button 
                              key={i} 
                              onClick={() => submitPrompt(p)} 
                              disabled={isGenerating} 
                              className="shrink-0 px-3 py-1 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-full text-[10px] font-bold text-slate-600 transition-colors"
                           >
                              {p}
                           </button>
                        ))}
                     </div>
                  )}

                  <div className="relative flex items-center">
                     <input 
                        type="text" 
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && submitPrompt()}
                        disabled={isGenerating}
                        className="w-full bg-slate-50 border border-slate-200 focus:border-indigo-500 focus:bg-white rounded-xl py-3 pl-4 pr-12 outline-none text-xs md:text-sm font-medium placeholder:text-slate-400 disabled:opacity-50 transition-all"
                        placeholder="Ask about strategy, concepts, or schedules..."
                     />
                     <button 
                        onClick={() => submitPrompt()}
                        disabled={isGenerating || !input.trim()}
                        className="absolute right-2 p-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg transition-all shadow active:scale-95 disabled:opacity-50"
                     >
                        <Send className="w-3.5 h-3.5" />
                     </button>
                  </div>
                  
                  <div className="flex items-center justify-center gap-1 text-[8px] font-black uppercase tracking-widest text-slate-400 mt-2">
                     <span>Deducts exactly <span className="text-orange-500">1 AI Credit</span> per query</span>
                  </div>
               </div>

            </div>

         </div>

      </div>
   );
}
