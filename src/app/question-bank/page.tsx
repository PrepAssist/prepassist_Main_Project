"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { fetchQuestions, Question } from "@/lib/questions";
import { formatUPSC } from "@/lib/formatUPSC";
import { Loader2, ListChecks, ChevronRight, ChevronLeft, CheckCircle2, XCircle, FileText, BrainCircuit, Lock, X, Zap, History, BarChart2 } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { fetchUserProfile } from "@/lib/credits";
import { db } from "@/lib/firebase";
import { doc, getDoc, setDoc, updateDoc, onSnapshot, collection, query, where, limit, getDocs, getCountFromServer, startAfter } from "firebase/firestore";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { extractUPSCKeywords, recordUserKeywordAttendance, syncKeywordsToFirestore } from "@/lib/keywords";

export default function UserQuestionBank() {
  const searchParams = useSearchParams();
  const targetQid = searchParams?.get("qid");
  const [questions, setQuestions] = useState<Question[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [isRevealed, setIsRevealed] = useState(false);

  const [userId, setUserId] = useState<string>("");
  const [userTier, setUserTier] = useState<string>("free");
  const [attemptCount, setAttemptCount] = useState<number>(0);
  const [isLockedOut, setIsLockedOut] = useState<boolean>(false);
  const [activeLanguage, setActiveLanguage] = useState<"English" | "Hindi">("English");
  const [solvedTimestamps, setSolvedTimestamps] = useState<Record<string, number>>({});
  const [revealedAnswers, setRevealedAnswers] = useState<Record<string, boolean>>({});
  const [initialSolvedCount, setInitialSolvedCount] = useState<number>(0);
  const [showAnalytics, setShowAnalytics] = useState(false);

  const [lastDocSnapshot, setLastDocSnapshot] = useState<any>(null);
  const [hasMore, setHasMore] = useState(true);
  const [loadingNext, setLoadingNext] = useState(false);

  const [selectedDateQuestions, setSelectedDateQuestions] = useState<Question[] | null>(null);
  const [loadingHistoryQuestions, setLoadingHistoryQuestions] = useState(false);
  const [selectedDateStr, setSelectedDateStr] = useState<string | null>(null);
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({});
  const [totalQuestionsCount, setTotalQuestionsCount] = useState<number | null>(null);

  const fetchInitialQuestions = async (currentRevealed: Record<string, boolean>) => {
    setIsLoading(true);
    setCurrentIndex(0);
    try {
      const countQuery = query(
        collection(db, "question_bank"),
        where("language", "==", activeLanguage)
      );
      getCountFromServer(countQuery).then(snap => {
        setTotalQuestionsCount(snap.data().count);
      }).catch(err => console.error("Failed to fetch count:", err));
      
      let loadedQuestions: Question[] = [];
      let tempLastDocSnapshot: any = null;
      let tempHasMore = true;

      let currentQuery = query(
        collection(db, "question_bank"),
        where("language", "==", activeLanguage),
        limit(50)
      );

      while (loadedQuestions.length < 15 && tempHasMore) {
        const querySnapshot = await getDocs(currentQuery);
        const fetched = querySnapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        })) as Question[];

        if (querySnapshot.docs.length > 0) {
          tempLastDocSnapshot = querySnapshot.docs[querySnapshot.docs.length - 1];
        } else {
          tempLastDocSnapshot = null;
        }
        tempHasMore = querySnapshot.docs.length === 50;

        const unsolved = fetched.filter(q => !currentRevealed[q.id!]);
        loadedQuestions = [...loadedQuestions, ...unsolved];

        if (targetQid) {
          try {
            const targetSnap = await getDoc(doc(db, "question_bank", targetQid));
            if (targetSnap.exists()) {
              const targetQ = { id: targetSnap.id, ...targetSnap.data() } as Question;
              loadedQuestions = [targetQ, ...loadedQuestions.filter(q => q.id !== targetQid)];
            }
          } catch (e) {
            console.error("Failed to load target question from qid:", e);
          }
        }

        if (tempHasMore && tempLastDocSnapshot) {
          currentQuery = query(
            collection(db, "question_bank"),
            where("language", "==", activeLanguage),
            startAfter(tempLastDocSnapshot),
            limit(50)
          );
        } else {
          break;
        }
      }

      setQuestions(loadedQuestions);
      setLastDocSnapshot(tempLastDocSnapshot);
      setHasMore(tempHasMore);
    } catch (err) {
      console.error("Failed to fetch initial questions:", err);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchNextPage = async () => {
    if (!lastDocSnapshot || loadingNext || !hasMore) return;
    setLoadingNext(true);
    try {
      let loadedQuestions: Question[] = [];
      let tempLastDocSnapshot = lastDocSnapshot;
      let tempHasMore: boolean = hasMore;

      let currentQuery = query(
        collection(db, "question_bank"),
        where("language", "==", activeLanguage),
        startAfter(tempLastDocSnapshot),
        limit(50)
      );

      while (loadedQuestions.length < 15 && tempHasMore) {
        const querySnapshot = await getDocs(currentQuery);
        const fetched = querySnapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        })) as Question[];

        if (querySnapshot.docs.length > 0) {
          tempLastDocSnapshot = querySnapshot.docs[querySnapshot.docs.length - 1];
        }
        tempHasMore = querySnapshot.docs.length === 50;

        const unsolved = fetched.filter(q => !solvedTimestamps[q.id!]);
        loadedQuestions = [...loadedQuestions, ...unsolved];

        if (tempHasMore) {
          currentQuery = query(
            collection(db, "question_bank"),
            where("language", "==", activeLanguage),
            startAfter(tempLastDocSnapshot),
            limit(50)
          );
        } else {
          break;
        }
      }

      if (loadedQuestions.length > 0) {
        setQuestions(prev => [...prev, ...loadedQuestions]);
        setLastDocSnapshot(tempLastDocSnapshot);
        setCurrentIndex(prev => prev + 1);
        setSelectedOption(null);
        setIsRevealed(false);
      } else {
        alert("You have reached the end of the question bank.");
      }
      setHasMore(tempHasMore);
    } catch (err) {
      console.error("Failed to fetch next page:", err);
    } finally {
      setLoadingNext(false);
    }
  };

  const handleViewDateQuestions = async (blockTs: number, dateStr: string) => {
    setLoadingHistoryQuestions(true);
    setSelectedDateStr(dateStr);
    try {
      const ids = Object.keys(solvedTimestamps).filter(qid => {
        const ts = solvedTimestamps[qid];
        const date = new Date(ts);
        date.setHours(0, 0, 0, 0);
        return date.getTime() === blockTs;
      });

      const qList = await Promise.all(
        ids.map(async (id) => {
          const docRef = doc(db, "question_bank", id);
          const docSnap = await getDoc(docRef);
          if (docSnap.exists()) {
            return { id: docSnap.id, ...docSnap.data() } as Question;
          }
          return null;
        })
      );
      
      setSelectedDateQuestions(qList.filter(q => q !== null) as Question[]);
    } catch (err) {
      console.error("Failed to fetch history questions:", err);
    } finally {
      setLoadingHistoryQuestions(false);
    }
  };

  useEffect(() => {
    let mounted = true;
    let unsubscribeProgress = () => {};

    const init = async () => {
      setIsLoading(true);

      const user = await getCurrentUser();
      let currentUid = "";
      if (user) {
         currentUid = user.uid;
         if (mounted) setUserId(user.uid);
         try {
            const profile = await fetchUserProfile(user.uid);
            if (mounted) setUserTier(profile.tier || 'free');

            if (profile.tier === 'free') {
               const dateKey = new Date().toISOString().split('T')[0];
               const localKey = `qbank_attempts_${dateKey}_${user.uid}`;
               const count = parseInt(localStorage.getItem(localKey) || '0');
               if (mounted) {
                  setAttemptCount(count);
                  if (count >= 20) setIsLockedOut(true);
               }
            }
         } catch(e) {}
      }
      
      let pastRevealed: Record<string, boolean> = {};
      let pastTimestamps: Record<string, number> = {};
      let pastSelected: Record<string, string> = {};
      
      if (currentUid) {
         const progressRef = doc(db, "users", currentUid, "progress", "questionBank");
         const progressSnap = await getDoc(progressRef);
         if (progressSnap.exists()) {
             const progressData = progressSnap.data();
             if (progressData.revealedAnswers) pastRevealed = progressData.revealedAnswers;
             if (progressData.solvedTimestamps) pastTimestamps = progressData.solvedTimestamps;
             if (progressData.selectedOptions) pastSelected = progressData.selectedOptions;
             
             // Fix legacy bug: missing timestamps for revealed answers
             let patched = false;
             for (const qid of Object.keys(pastRevealed)) {
                 if (!pastTimestamps[qid]) {
                     pastTimestamps[qid] = Date.now();
                     patched = true;
                 }
             }
             if (patched) {
                 await setDoc(progressRef, { solvedTimestamps: pastTimestamps }, { merge: true }).catch(() => {});
             }
         }

         unsubscribeProgress = onSnapshot(progressRef, (snap) => {
            if (snap.exists() && mounted) {
                const progressData = snap.data();
                setSolvedTimestamps(progressData.solvedTimestamps || {});
                setSelectedOptions(progressData.selectedOptions || {});
                setRevealedAnswers(progressData.revealedAnswers || {});
            }
         });
      }

      if (mounted) {
         setSolvedTimestamps(pastTimestamps);
         setSelectedOptions(pastSelected);
         setRevealedAnswers(pastRevealed);
         setInitialSolvedCount(Object.keys(pastRevealed).length);
         setSelectedOption(null);
         setIsRevealed(false);
         await fetchInitialQuestions(pastRevealed);
      }
    };

    init();
    return () => {
      mounted = false;
      unsubscribeProgress();
    };
  }, [activeLanguage, userId]);

  const handleSelect = (option: string) => {
     if (isRevealed) return;
     setSelectedOption(option);
  };

  const handleReveal = async () => {
     if (!selectedOption) return;

     if (userTier === 'free') {
        const dateKey = new Date().toISOString().split('T')[0];
        const localKey = `qbank_attempts_${dateKey}_${userId}`;
        const currentCount = parseInt(localStorage.getItem(localKey) || '0');
        
        if (currentCount >= 20) {
           setIsLockedOut(true);
           return;
        } else {
           localStorage.setItem(localKey, (currentCount + 1).toString());
           setAttemptCount(currentCount + 1);
        }
     }

     setIsRevealed(true);
     const now = Date.now();
     setSolvedTimestamps(prev => ({ ...prev, [questions[currentIndex].id!]: now }));
     setRevealedAnswers(prev => ({ ...prev, [questions[currentIndex].id!]: true }));
     
     const currentQ = questions[currentIndex];
     if (userId && currentQ) {
         try {
             const progressRef = doc(db, "users", userId, "progress", "questionBank");
             await setDoc(progressRef, {
                 revealedAnswers: { [currentQ.id!]: true },
                 selectedOptions: { [currentQ.id!]: selectedOption },
                 solvedTimestamps: { [currentQ.id!]: now }
             }, { merge: true });

             // Async keyword attendance tracking (Prelims Unlimited)
             const kws = currentQ.keywords && currentQ.keywords.length > 0
               ? currentQ.keywords
               : extractUPSCKeywords(currentQ.question || "", `${currentQ.optionA} ${currentQ.optionB} ${currentQ.optionC} ${currentQ.optionD}`, currentQ.explanation || "", undefined, 3);
             
             if (kws.length > 0) {
               recordUserKeywordAttendance(userId, kws, 'prelims_unlimited').catch(console.error);
             }
         } catch(e) {
             console.error("Failed to save progress", e);
         }
     }
  };

  const handleNext = async () => {
     if (currentIndex < questions.length - 1) {
        setCurrentIndex(prev => prev + 1);
        setSelectedOption(null);
        setIsRevealed(false);
     } else {
        if (hasMore) {
           await fetchNextPage();
        } else {
           alert("You have reached the end of the question bank.");
        }
     }
  };

  if (isLoading) {
     return (
        <div className="min-h-[80vh] flex flex-col items-center justify-center text-indigo-500 bg-white">
           <div className="relative">
              <div className="absolute inset-0 bg-indigo-500 blur-2xl opacity-20 rounded-full"></div>
              <Loader2 className="w-16 h-16 animate-spin relative z-10" />
           </div>
           <p className="mt-8 font-black uppercase tracking-widest text-indigo-400">Synchronizing Question Bank...</p>
        </div>
     );
  }

  const currentQ = questions.length > 0 ? questions[currentIndex] : null;
  const isCorrect = currentQ ? selectedOption === currentQ.correctAnswer : false;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 font-sans p-6 md:p-12 relative z-10 selection:bg-indigo-500/20">
       
       <div className="max-w-4xl mx-auto">
         {/* UI Header */}
         <header className="mb-12 flex flex-col md:flex-row md:items-end justify-between gap-6">
           <motion.div initial={{opacity:0, y:-10}} animate={{opacity:1, y:0}}>
             <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-emerald-50 border border-emerald-200 text-emerald-600 text-[10px] font-black uppercase tracking-widest rounded-full mb-4">
                <BrainCircuit className="w-4 h-4" /> Adaptive Quiz Engine
             </div>
             <h1 className="text-4xl md:text-5xl font-black text-slate-900 tracking-tight leading-tight mb-4">
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-indigo-500 to-cyan-500">Prelims Unlimited</span> Question Bank
             </h1>
             <p className="text-slate-500 mt-2 text-base font-medium leading-relaxed max-w-xl">
               Sharpen your analytical execution against manually verified array datasets compiled strictly by PrepAssist Administrations.
             </p>
           </motion.div>

            <motion.div initial={{opacity:0}} animate={{opacity:1}} transition={{delay: 0.1}} className="flex items-center gap-3">
               <button 
                  onClick={async () => {
                     const ok = window.confirm("Are you sure you want to reset all question progress? This will clear your options and scores.");
                     if (!ok) return;
                     setIsLoading(true);
                     if (userId) {
                        try {
                           const progressRef = doc(db, "users", userId, "progress", "questionBank");
                           await updateDoc(progressRef, {
                              revealedAnswers: {},
                              selectedOptions: {},
                              solvedTimestamps: {}
                           });
                        } catch(e) {}
                     }
                     setRevealedAnswers({});
                     setSelectedOptions({});
                     setSolvedTimestamps({});
                     setCurrentIndex(0);
                     setInitialSolvedCount(0);
                     setIsLoading(false);
                     alert("Your question bank progress has been reset.");
                  }} 
                  className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-black bg-rose-50 text-rose-600 border border-rose-100 hover:bg-rose-100 transition-all h-12 shadow-sm"
               >
                  <History className="w-4 h-4" /> Reset
               </button>
               <button onClick={() => setShowAnalytics(true)} className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-black bg-indigo-50 text-indigo-600 border border-indigo-100 hover:bg-indigo-100 transition-all h-12 shadow-sm">
                  <History className="w-4 h-4" /> History
               </button>
               <div className="flex bg-white border border-slate-200 rounded-2xl p-1 shrink-0 shadow-sm backdrop-blur-xl h-12">
                 <button onClick={() => setActiveLanguage("English")} className={`px-5 py-1.5 rounded-xl text-sm font-black transition-all ${activeLanguage === 'English' ? 'bg-indigo-500 text-white shadow-lg' : 'text-slate-400 hover:text-slate-700'}`}>
                    ENG Mode
                 </button>
                 <button onClick={() => setActiveLanguage("Hindi")} className={`px-5 py-1.5 rounded-xl text-sm font-black transition-all ${activeLanguage === 'Hindi' ? 'bg-indigo-500 text-white shadow-lg' : 'text-slate-400 hover:text-slate-700'}`}>
                    HIN Mode
                 </button>
               </div>
            </motion.div>
         </header>

         {questions.length === 0 ? (
            <div className="min-h-[50vh] flex flex-col items-center justify-center p-6 text-center bg-white border border-slate-200 rounded-3xl shadow-[0_20px_50px_rgba(0,0,0,0.05)]">
               <div className="w-24 h-24 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center mb-6">
                  <ListChecks className="w-10 h-10 text-slate-300" />
               </div>
               <h2 className="text-3xl font-black text-slate-400 mb-4">Repository Empty</h2>
               <p className="text-slate-500 font-medium max-w-sm border-b pb-6 border-slate-200">No active nodes have been permanently injected into the global {activeLanguage} arrays by administrators yet.</p>
               <button onClick={() => setActiveLanguage(activeLanguage === "English" ? "Hindi" : "English")} className="mt-8 px-8 py-3 bg-indigo-50 text-indigo-500 font-bold rounded-xl border border-indigo-100 hover:bg-indigo-500 hover:text-white transition-colors">Switch back to {activeLanguage === "English" ? "Hindi" : "English"}</button>
            </div>
         ) : (
           <>
              {/* Progress Tracker */}
              <div className="mb-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                 <div className="flex flex-col">
                    <span className="text-slate-400 text-xs font-black uppercase tracking-widest mb-1">Completion Array</span>
                    <span className="text-2xl font-black text-slate-900">{initialSolvedCount + currentIndex + 1} <span className="text-slate-300 text-lg">/ {totalQuestionsCount !== null ? totalQuestionsCount : questions.length}</span></span>
                 </div>
                 
                 <div className="flex-1 sm:max-w-md bg-slate-200 h-2 rounded-full overflow-hidden relative">
                    <div 
                       className="bg-emerald-500 h-full transition-all duration-500 shadow-[0_0_10px_rgba(16,185,129,0.3)]"
                       style={{ width: `${((initialSolvedCount + currentIndex + 1) / (totalQuestionsCount !== null ? totalQuestionsCount : Math.max(questions.length, 1))) * 100}%` }}
                    />
                 </div>
              </div>

             {/* The Active Question Terminal */}
             <AnimatePresence mode="wait">
            {isLockedOut ? (
               <motion.div 
                 initial={{ opacity: 0, scale: 0.95 }}
                 animate={{ opacity: 1, scale: 1 }}
                 className="bg-white border-2 border-rose-200 rounded-3xl p-10 md:p-16 shadow-[0_30px_60px_rgba(225,29,72,0.1)] text-center relative overflow-hidden"
               >
                 <div className="absolute top-0 w-full h-2 bg-gradient-to-r from-rose-500 to-orange-400 left-0"></div>
                 <div className="w-24 h-24 bg-rose-50 rounded-full flex items-center justify-center mx-auto mb-6 shadow-sm border border-rose-100">
                    <Lock className="w-10 h-10 text-rose-500" />
                 </div>
                 <h2 className="text-3xl md:text-4xl font-black text-slate-900 tracking-tight mb-4">Recharge Limit Exhausted.</h2>
                 <p className="text-slate-500 font-medium text-lg max-w-xl mx-auto leading-relaxed mb-8">
                    Your UPSC Basic Tier is strictly capped at <span className="text-rose-500 font-bold">20 Free Question Attempts</span> per day to protect engine stabilization. You have completely exhausted your daily execution allowance.
                 </p>
                 <Link href="/pricing" className="inline-flex py-4 px-10 bg-indigo-600 hover:bg-indigo-700 text-white font-black text-lg rounded-xl shadow-[0_0_25px_rgba(79,70,229,0.3)] transition-all items-center gap-3">
                    <BrainCircuit className="w-5 h-5"/> Upgrade to Pro (Unlimited)
                 </Link>
               </motion.div>
            ) : currentQ ? (
             <motion.div 
               key={currentQ.id}
               initial={{ opacity: 0, x: 20 }}
               animate={{ opacity: 1, x: 0 }}
               exit={{ opacity: 0, x: -20 }}
               transition={{ duration: 0.3 }}
               className="bg-white border border-slate-200 rounded-3xl p-6 md:p-8 shadow-[0_20px_50px_rgba(0,0,0,0.05)]"
             >
              <h2 className="text-lg md:text-xl font-bold leading-relaxed text-slate-900 mb-6 whitespace-pre-wrap">
                 {formatUPSC(currentQ?.question || "")}
              </h2>

              <div className="space-y-3 mb-6">
                 {[
                   { id: 'A', text: currentQ?.optionA || "" },
                   { id: 'B', text: currentQ?.optionB || "" },
                   { id: 'C', text: currentQ?.optionC || "" },
                   { id: 'D', text: currentQ?.optionD || "" },
                 ].map((opt) => {
                   const isSelected = selectedOption === opt.id;
                   const isActuallyCorrect = currentQ?.correctAnswer === opt.id;
                   
                   let styleClass = "border-slate-200 bg-slate-50 hover:bg-slate-100 hover:border-slate-300 text-slate-600";
                   
                   if (isRevealed) {
                      if (isActuallyCorrect) styleClass = "border-emerald-500 bg-emerald-50 text-emerald-700 shadow-[0_0_20px_rgba(16,185,129,0.1)]";
                      else if (isSelected && !isActuallyCorrect) styleClass = "border-rose-300 bg-rose-50 text-rose-600";
                      else styleClass = "border-slate-100 bg-white text-slate-300 opacity-60";
                   } else if (isSelected) {
                      styleClass = "border-indigo-500 bg-indigo-50 text-indigo-700 shadow-[0_0_20px_rgba(99,102,241,0.1)]";
                   }

                   return (
                     <button 
                       key={opt.id}
                       onClick={() => handleSelect(opt.id)}
                       disabled={isRevealed}
                       className={`w-full text-left p-4 rounded-xl border-2 transition-all duration-300 flex items-start gap-4 group ${styleClass}`}
                     >
                       <div className={`w-7 h-7 rounded-full shrink-0 flex items-center justify-center text-xs font-black transition-colors ${isRevealed && isActuallyCorrect ? 'bg-emerald-500 text-white' : isRevealed && isSelected && !isActuallyCorrect ? 'bg-rose-500 text-white' : isSelected ? 'bg-indigo-500 text-white' : 'bg-slate-200 text-slate-500 group-hover:bg-slate-300 group-hover:text-slate-700'}`}>
                          {opt.id}
                       </div>
                       <span className={`font-semibold text-base leading-snug mt-0.5 ${isRevealed && isActuallyCorrect ? 'text-emerald-800' : isRevealed && isSelected ? 'text-rose-700' : isSelected ? 'text-indigo-900' : 'text-slate-700'}`}>{opt.text}</span>
                       
                       {isRevealed && isActuallyCorrect && <CheckCircle2 className="w-6 h-6 ml-auto text-emerald-500" />}
                       {isRevealed && isSelected && !isActuallyCorrect && <XCircle className="w-6 h-6 ml-auto text-rose-500" />}
                     </button>
                   );
                 })}
              </div>

              {/* Verification / Progress Controls */}
              {!isRevealed ? (
                 <button 
                   onClick={handleReveal}
                   disabled={!selectedOption}
                   className="w-full py-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 font-black text-lg text-white transition-all disabled:opacity-30 disabled:hover:bg-indigo-600 shadow-lg shadow-indigo-500/20"
                 >
                    Lock Answer & Verify
                 </button>
              ) : (
                 <motion.div initial={{opacity:0, height:0}} animate={{opacity:1, height:'auto'}} className="overflow-hidden">
                     <div className={`p-6 rounded-2xl mb-6 border ${isCorrect ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-800'}`}>
                        <h3 className={`text-[10px] font-black uppercase tracking-widest mb-3 flex items-center gap-2 ${isCorrect ? 'text-emerald-500' : 'text-rose-500'}`}>
                           <FileText className="w-4 h-4"/> Institutional Explanation
                        </h3>
                        <p className="font-semibold text-sm leading-relaxed whitespace-pre-wrap opacity-90">
                           {currentQ?.explanation || ""}
                        </p>
                     </div>
                     
                     {/* Navigation Row */}
                     <div className="flex items-center justify-between mt-8 pt-6 border-t border-slate-100">
                        <button
                           onClick={() => {
                              if (currentIndex > 0) {
                                 setCurrentIndex(currentIndex - 1);
                                 setSelectedOption(null);
                                 setIsRevealed(false);
                              }
                           }}
                           disabled={currentIndex === 0}
                           className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-sm border transition-all ${currentIndex === 0 ? 'bg-slate-50 text-slate-300 border-slate-100 cursor-not-allowed' : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-700 shadow-sm'}`}
                        >
                           <ChevronLeft className="w-4 h-4"/> Back
                        </button>

                        <span className="text-slate-400 text-xs font-black uppercase tracking-widest">
                           Question {initialSolvedCount + currentIndex + 1} of {totalQuestionsCount !== null ? totalQuestionsCount : questions.length}
                        </span>

                        <button
                           onClick={handleNext}
                           disabled={loadingNext}
                           className="flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm rounded-xl shadow-md transition-all disabled:opacity-50"
                        >
                           {loadingNext ? <Loader2 className="w-4 h-4 animate-spin"/> : <>{currentIndex < questions.length - 1 ? 'Next' : 'Load More'} <ChevronRight className="w-4 h-4"/></>}
                        </button>
                     </div>
                  </motion.div>
               )}
             </motion.div>
            ) : null}
          </AnimatePresence>
          </>
         )}
       </div>

       <AnimatePresence>
          {showAnalytics && (
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm"
            >
              <motion.div
                initial={{ scale: 0.95, y: 20 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0.95, y: 20 }}
                className="bg-white rounded-3xl p-6 md:p-8 shadow-2xl w-full max-w-xl max-h-[85vh] flex flex-col"
              >
                <div className="flex items-center justify-between mb-6">
                  <div className="flex items-center gap-3">
                    {selectedDateQuestions ? (
                      <button onClick={() => setSelectedDateQuestions(null)} className="p-2 hover:bg-slate-100 rounded-full transition-colors mr-1">
                        <ChevronLeft className="w-5 h-5 text-slate-700" />
                      </button>
                    ) : (
                      <BarChart2 className="w-6 h-6 text-indigo-500"/>
                    )}
                    <h2 className="text-2xl font-black text-slate-900">
                      {selectedDateQuestions ? "Solved Items" : "Daily Analytics"}
                    </h2>
                  </div>
                  <div className="flex items-center gap-3">
                    {!selectedDateQuestions && (
                      <span className="bg-indigo-100 text-indigo-600 px-3 py-1 rounded-full text-xs font-bold">Total {Object.keys(solvedTimestamps).length} Solved</span>
                    )}
                    <button onClick={() => { setShowAnalytics(false); setSelectedDateQuestions(null); }} className="p-2 bg-slate-100 hover:bg-slate-200 rounded-full transition-colors">
                      <X className="w-5 h-5 text-slate-500" />
                    </button>
                  </div>
                </div>
                
                <div className="overflow-y-auto pr-2 flex-1 space-y-4">
                  {loadingHistoryQuestions ? (
                    <div className="flex flex-col items-center justify-center py-12">
                      <Loader2 className="w-10 h-10 animate-spin text-indigo-500 mb-4" />
                      <p className="text-slate-400 font-bold uppercase tracking-widest text-xs">Loading Question Data...</p>
                    </div>
                  ) : selectedDateQuestions ? (
                    selectedDateQuestions.length === 0 ? (
                      <p className="text-slate-400 font-medium text-center py-8">No solved items for this date.</p>
                    ) : (
                      selectedDateQuestions.map((item, idx) => {
                        const isCorrect = selectedOptions[item.id!] === item.correctAnswer;
                        return (
                          <div key={item.id} className="border border-slate-200 rounded-2xl p-5 bg-slate-50 relative overflow-hidden">
                            <div className="flex items-center justify-between mb-4">
                              <span className="text-slate-400 text-[10px] font-black uppercase tracking-widest">Question {idx + 1}</span>
                              <span className={`px-2.5 py-1 text-[9px] font-black uppercase tracking-wider rounded-md ${isCorrect ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                                {isCorrect ? 'Correct' : 'Incorrect'}
                              </span>
                            </div>
                            <p className="font-bold text-slate-800 text-sm leading-relaxed mb-4 whitespace-pre-wrap">{formatUPSC(item.question)}</p>
                            
                            <div className="space-y-2 mb-4">
                              {['A', 'B', 'C', 'D'].map(key => {
                                const optText = item[`option${key}` as keyof Question];
                                const isSel = selectedOptions[item.id!] === key;
                                const isAns = item.correctAnswer === key;
                                
                                let sClass = "border-slate-200 bg-white text-slate-600";
                                if (isAns) {
                                  sClass = "border-emerald-500 bg-emerald-50 text-emerald-700 font-bold shadow-sm";
                                } else if (isSel) {
                                  sClass = "border-rose-300 bg-rose-50 text-rose-600 font-bold";
                                }

                                return (
                                  <div key={key} className={`flex items-start gap-3 p-3 border rounded-xl text-xs ${sClass}`}>
                                    <div className={`w-5 h-5 rounded-full shrink-0 flex items-center justify-center text-[10px] font-black ${isAns ? 'bg-emerald-500 text-white' : isSel ? 'bg-rose-500 text-white' : 'bg-slate-200 text-slate-500'}`}>
                                      {key}
                                    </div>
                                    <span className="leading-snug mt-0.5">{optText}</span>
                                  </div>
                                );
                              })}
                            </div>

                            <div className="p-4 bg-white border border-slate-200 rounded-xl">
                              <h5 className="text-[9px] font-black text-indigo-500 uppercase tracking-widest mb-1">Explanation</h5>
                              <p className="text-slate-600 text-xs leading-relaxed whitespace-pre-wrap opacity-95">{item.explanation}</p>
                            </div>
                          </div>
                        );
                      })
                    )
                  ) : (
                    Object.keys(solvedTimestamps).length === 0 ? (
                      <p className="text-slate-400 font-medium text-center py-8">No questions solved yet.</p>
                    ) : (
                      (() => {
                        const timestamps = Object.values(solvedTimestamps).sort((a, b) => b - a);
                        const blocks: Record<number, number> = {};
                        timestamps.forEach(ts => {
                          const date = new Date(ts);
                          date.setHours(0, 0, 0, 0);
                          const blockStart = date.getTime();
                          blocks[blockStart] = (blocks[blockStart] || 0) + 1;
                        });

                        return Object.keys(blocks).sort((a, b) => Number(b) - Number(a)).map(blockTs => {
                          const date = new Date(Number(blockTs));
                          const dateStr = date.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
                          return (
                            <button 
                              key={blockTs} 
                              onClick={() => handleViewDateQuestions(Number(blockTs), dateStr)}
                              className="w-full text-left flex items-center justify-between p-4 rounded-2xl bg-slate-50 hover:bg-slate-100 border border-slate-200 transition-all group"
                            >
                              <div>
                                <h4 className="font-bold text-slate-900 text-lg group-hover:text-indigo-600 transition-colors">{blocks[Number(blockTs)]} Questions Solved</h4>
                                <p className="text-slate-500 text-sm font-medium">{dateStr}</p>
                              </div>
                              <div className="w-10 h-10 rounded-full bg-indigo-50 flex items-center justify-center group-hover:bg-indigo-100 transition-colors">
                                <ChevronRight className="w-5 h-5 text-indigo-500"/>
                              </div>
                            </button>
                          );
                        });
                      })()
                    )
                  )}
                </div>
              </motion.div>
            </motion.div>
          )}
       </AnimatePresence>
    </div>
  );
}
