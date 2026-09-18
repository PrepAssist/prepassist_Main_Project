"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { 
  UploadCloud, CheckCircle2, XCircle, ChevronRight, FileText, Loader2, 
  BrainCircuit, Activity, Globe, Sparkles, BookOpen, Check, ArrowRight, Target, Award,
  RotateCcw, Trash2, Search, Calendar, Clock
} from "lucide-react";
import { 
  saveQuizResult, 
  saveUserTestSeries, 
  fetchUserTestSeries, 
  updateTestSeriesStats, 
  deleteUserTestSeries, 
  TestSeriesItem 
} from "@/lib/quiz";
import { getCurrentUser } from "@/lib/auth";
import { deductCredit } from "@/lib/credits";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { doc, onSnapshot, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { extractQuizAPI, extractQuizChunkedAPI } from "@/lib/api";
import { cacheManager } from "@/lib/cacheManager";
import { extractUPSCKeywords, syncKeywordsToFirestore, recordUserKeywordAttendance } from "@/lib/keywords";

interface QuizOption {
  id: string;
  text: string;
}

interface Question {
  subject?: string;
  questionText: string;
  options: QuizOption[];
  correctOptionId: string;
  explanation: string;
}

const UPSC_TIPS = [
  "Strategy Tip: Linking static concepts with dynamic current affairs is the key to mastering GS Papers.",
  "Did you know? The UPSC syllabus strictly emphasizes 'Governance' and 'Social Justice' in GS-II.",
  "Exam Hack: In Prelims, practice the '3-Sweep Method'—attempt 100% known MCQs first.",
  "Analytical Insight: Focus strictly on the logic behind incorrect options, not just finding the right one."
];

function stripQuestionPrefix(text: string): string {
  if (!text) return "";
  return text
    .replace(/^(?:Question\s*(?:#|\d+|no\.?)*[:.\s-]*|Q\.?\s*\d+[:.\s-]*|\d+[:.)-]\s*)+/i, "")
    .trim();
}

function normalizeCorrectOptionId(rawCorrect: any, options?: QuizOption[]): string {
  if (!rawCorrect && rawCorrect !== 0) return "A";
  const str = String(rawCorrect).trim();
  
  // Direct single letter match
  if (/^[A-Za-z]$/.test(str)) {
    return str.toUpperCase();
  }
  
  // Match prefix or letter in parenthesis: e.g. "(A)", "Option A", "A.", "Ans: A", "[B]"
  const letterMatch = str.match(/(?:^|\b|\(|\[|Option\s*|Ans(?:\.|wer)?[:\s]*)([A-Da-d])(?:\)|\.|\b|\]|$)/i);
  if (letterMatch && letterMatch[1]) {
    return letterMatch[1].toUpperCase();
  }

  // If options array is provided, match against option id or text
  if (options && options.length > 0) {
    const trimmedLower = str.toLowerCase();
    const matchedOpt = options.find(o => 
      (o.id && o.id.trim().toLowerCase() === trimmedLower) ||
      (o.text && o.text.trim().toLowerCase() === trimmedLower)
    );
    if (matchedOpt && matchedOpt.id) {
      return (matchedOpt.id || "").toUpperCase().trim();
    }
  }

  // Fallback: clean non-alphanumeric and take first valid char
  const cleaned = str.replace(/[^A-Za-z]/g, "").toUpperCase();
  if (cleaned.length > 0 && ["A", "B", "C", "D"].includes(cleaned[0])) {
    return cleaned[0];
  }

  return (str || "A").toUpperCase().trim();
}

function formatDate(timestamp: any): string {
  if (!timestamp) return "Recently";
  const date = timestamp?.toDate ? timestamp.toDate() : (timestamp?.seconds ? new Date(timestamp.seconds * 1000) : new Date(timestamp));
  if (isNaN(date.getTime())) return "Recently";
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export default function InteractiveQuizEngine() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const targetQid = searchParams?.get("qid");
  
  // Upload State
  const [file, setFile] = useState<File | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState<"English" | "Hindi">("English");
  const [hasSavedSession, setHasSavedSession] = useState(false);
  const [isCloseModalOpen, setIsCloseModalOpen] = useState(false);
  
  // Quiz Session State
  const [questions, setQuestions] = useState<Question[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [isRevealed, setIsRevealed] = useState(false);
  
  // Analytics
  const [correctCount, setCorrectCount] = useState(0);
  const [wrongCount, setWrongCount] = useState(0);
  const [userAnswers, setUserAnswers] = useState<Record<number, boolean>>({});
  const [isFinished, setIsFinished] = useState(false);
  const [tipIndex, setTipIndex] = useState(0);
  const [abortController, setAbortController] = useState<AbortController | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [insufficientCredits, setInsufficientCredits] = useState(false);
  const [simulatedProgress, setSimulatedProgress] = useState(0);
  const [extractionStatus, setExtractionStatus] = useState<string>("Analyzing document...");

  // User Test Series Library State
  const [testSeriesList, setTestSeriesList] = useState<TestSeriesItem[]>([]);
  const [isLoadingSeries, setIsLoadingSeries] = useState(false);
  const [activeTab, setActiveTab] = useState<"upload" | "library">("upload");
  const [searchQuery, setSearchQuery] = useState("");
  const [currentSeriesId, setCurrentSeriesId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadUserTestSeries = async (uid: string) => {
    setIsLoadingSeries(true);
    try {
      const list = await fetchUserTestSeries(uid);
      setTestSeriesList(list);
    } catch (e) {
      console.error("Failed loading test series library:", e);
    } finally {
      setIsLoadingSeries(false);
    }
  };

  useEffect(() => {
     if (typeof window !== "undefined") {
        const saved = localStorage.getItem("prepAssistActiveQuiz");
        if (saved) setHasSavedSession(true);
     }
     const fetchUser = async () => {
        try {
           const user = await getCurrentUser();
           if (user) {
             setUserId(user.uid);
             loadUserTestSeries(user.uid);
           }
        } catch (authError: any) {
           console.log("Auth Fetch Error:", authError.message);
        }
     };

     fetchUser();
  }, []);

  useEffect(() => {
    if (targetQid) {
      getDoc(doc(db, "question_bank", targetQid))
        .then((docSnap) => {
          if (docSnap.exists()) {
            const data = docSnap.data();
            const qObj: Question = {
              subject: data.subject || "Syllabus Quiz Drill",
              questionText: data.question || "",
              options: [
                { id: "A", text: data.optionA || "Option A" },
                { id: "B", text: data.optionB || "Option B" },
                { id: "C", text: data.optionC || "Option C" },
                { id: "D", text: data.optionD || "Option D" },
              ],
              correctOptionId: normalizeCorrectOptionId(data.correctAnswer || data.correctOptionId || "A"),
              explanation: data.explanation || "Detailed UPSC explanation.",
            };
            setQuestions([qObj]);
            setCurrentIndex(0);
            setSelectedOptionId(null);
            setIsRevealed(false);
            setIsFinished(false);
          }
        })
        .catch(console.error);
    }
  }, [targetQid]);

  useEffect(() => {
     if (isProcessing) {
        setTipIndex(0);
        const interval = setInterval(() => setTipIndex(prev => (prev + 1) % UPSC_TIPS.length), 3500);
        return () => clearInterval(interval);
     }
  }, [isProcessing]);

  const attemptedCount = correctCount + wrongCount;

  const handleResumeSession = () => {
     if (typeof window !== "undefined") {
        const saved = localStorage.getItem("prepAssistActiveQuiz");
        if (saved) {
           const data = JSON.parse(saved);
            const sanitized = (data.questions || []).map((q: any) => {
               const normalizedOpts = (q.options || []).map((o: any) => ({
                 ...o,
                 id: (o.id || "").toUpperCase().trim()
               })).sort((a: any, b: any) => a.id.localeCompare(b.id));

               return {
                  ...q,
                  questionText: stripQuestionPrefix(q.questionText || ""),
                  options: normalizedOpts,
                  correctOptionId: normalizeCorrectOptionId(q.correctOptionId || q.correctAnswer, normalizedOpts)
               };
            });
           setQuestions(sanitized);
           setCurrentIndex(data.currentIndex);
           setCorrectCount(data.correctCount);
           setWrongCount(data.wrongCount);
           setUserAnswers(data.userAnswers || {});
           setHasSavedSession(false);
           setIsRevealed(false);
           setSelectedOptionId(null);
        }
     }
  };

  const handleSaveAndSync = async () => {
     if (typeof window !== "undefined") {
        localStorage.setItem("prepAssistActiveQuiz", JSON.stringify({
           questions, currentIndex, correctCount, wrongCount, userAnswers
        }));
     }

     const finalAttempted = isRevealed ? currentIndex + 1 : currentIndex;
     if (finalAttempted > 0) {
        setIsProcessing(true);
        try {
           const accuracy = Math.round((correctCount / finalAttempted) * 100);
           
           const subjectAnalytics: Record<string, { attempted: number; correct: number; wrong: number }> = {};
           for (let i = 0; i < finalAttempted; i++) {
              const sq = questions[i];
              const sbj = sq.subject || "Unknown";
              if (!subjectAnalytics[sbj]) subjectAnalytics[sbj] = { attempted: 0, correct: 0, wrong: 0 };
              
              const ans = userAnswers[i];
              if (ans !== undefined) {
                 subjectAnalytics[sbj].attempted++;
                 if (ans) subjectAnalytics[sbj].correct++;
                 else subjectAnalytics[sbj].wrong++;
              }
           }

           await saveQuizResult({
              userId: userId || "guest_user",
              source: "PDF Quiz",
              testSeriesId: currentSeriesId || undefined,
              totalQuestions: finalAttempted,
              correctAnswers: correctCount,
              wrongAnswers: wrongCount,
              accuracy,
              subjectAnalytics
           });

           if (userId && currentSeriesId) {
             await updateTestSeriesStats(userId, currentSeriesId, correctCount, accuracy);
             loadUserTestSeries(userId);
           }
        } catch (e) {
           console.error("Partial Sync Failed.");
        } finally {
           setIsProcessing(false);
        }
     }
     
     // Reset UI to Dashboard
     setQuestions([]);
     setCurrentSeriesId(null);
     setIsCloseModalOpen(false);
     setHasSavedSession(true);
  };

  const handleExitWithoutSaving = () => {
     if (typeof window !== "undefined") localStorage.removeItem("prepAssistActiveQuiz");
     
     // Reset UI utterly deleting progress
     setQuestions([]);
     setCurrentSeriesId(null);
     setCorrectCount(0);
     setWrongCount(0);
     setUserAnswers({});
     setIsCloseModalOpen(false);
     setHasSavedSession(false);
  };

  const handleReattempt = (series: TestSeriesItem) => {
    if (!series.questions || series.questions.length === 0) {
      alert("This test series does not have valid questions stored.");
      return;
    }

    const sanitized = (series.questions || []).slice(0, 100).map((q: any) => {
      const normalizedOpts = (q.options || []).map((o: any) => ({
        ...o,
        id: (o.id || "").toUpperCase().trim()
      })).sort((a: any, b: any) => a.id.localeCompare(b.id));

      return {
        ...q,
        questionText: stripQuestionPrefix(q.questionText || ""),
        options: normalizedOpts,
        correctOptionId: normalizeCorrectOptionId(q.correctOptionId || q.correctAnswer, normalizedOpts)
      };
    });

    setQuestions(sanitized);
    setCurrentIndex(0);
    setCorrectCount(0);
    setWrongCount(0);
    setUserAnswers({});
    setIsFinished(false);
    setSelectedOptionId(null);
    setIsRevealed(false);
    setCurrentSeriesId(series.id);

    setSuccessMessage(`Exam Re-attempt Loaded: ${sanitized.length} questions ready!`);
    setTimeout(() => setSuccessMessage(null), 4000);
  };

  const handleDeleteSeries = async (seriesId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!userId) return;
    if (!confirm("Are you sure you want to remove this test series from your library?")) return;
    
    setDeletingId(seriesId);
    try {
      await deleteUserTestSeries(userId, seriesId);
      setTestSeriesList(prev => prev.filter(item => item.id !== seriesId));
      if (currentSeriesId === seriesId) {
        setCurrentSeriesId(null);
      }
    } catch (err) {
      alert("Failed to delete test series.");
    } finally {
      setDeletingId(null);
    }
  };

  // Core Pipeline Execution
  const handleFileUpload = async () => {
     if (!file) return;
     
     const controller = new AbortController();
     setAbortController(controller);
     setIsProcessing(true);
     
     const t0 = performance.now();
     
     try {
       if (!userId) throw new Error("Authentication required to utilize premium PDF Extraction.");
       await deductCredit(userId, 5, "PDF Data Extraction");

       let fileToSend: File | Blob = file;

       // Safety Check for Gateway Payload Limit
       if (file.size > 100 * 1024 * 1024) {
         console.log(`Large PDF detected (${file.size} bytes). Warning: File is very large, proceeding with full upload.`);
       }

        // File-Level Extraction Cache Key
        const fileCacheKey = `pdf_quiz_web_extract_${file.name}_${file.size}_${selectedLanguage}`;
        let results = await cacheManager.get<any[]>(fileCacheKey);

        // Strict 100-Question Enforcement: if cache has > 100, slice; if < 100, discard stale cache and fetch from server
        if (results && results.length > 100) {
          results = results.slice(0, 100);
        }
        if (!results || results.length !== 100) {
          results = null;
          const jobId = `job_${Date.now()}_${Math.random().toString(36).substring(7)}`;
          
          let targetPct = 10;
          let maxAllowedPct = 18; // Bracket ceiling: never jumps ahead of real chunks
          setSimulatedProgress(10);
          setExtractionStatus("Analyzing document...");

          // Real-progress ticker: animates smoothly to targetPct, strictly never creeps above maxAllowedPct
          const progressInterval = setInterval(() => {
            setSimulatedProgress((prev) => {
              if (prev < targetPct) {
                return Math.min(targetPct, prev + 1.2);
              }
              // Ultra-gentle micro-creep only within verified chunk bracket (capped at maxAllowedPct)
              if (prev < maxAllowedPct) {
                return prev + 0.05;
              }
              return prev;
            });
          }, 200);

          let response;
          try {
             response = await extractQuizChunkedAPI(
                file, 
                selectedLanguage, 
                jobId, 
                (pct, status) => {
                   targetPct = pct;
                   // Ceiling strictly bound to actual chunk progress: NEVER reaches 95% until finished!
                   maxAllowedPct = pct >= 100 ? 100 : Math.min(90, pct + 2);
                   setExtractionStatus(status);
                   setSimulatedProgress((prev) => Math.max(prev, pct));
                },
                controller.signal
             );
          } finally {
             clearInterval(progressInterval);
          }

          setSimulatedProgress(100);
          setExtractionStatus("Exam ready!");

          results = (response?.results || []).slice(0, 100);
          if (results && results.length === 100) {
            await cacheManager.set(fileCacheKey, results, 7 * 24 * 60 * 60 * 1000);
          }
        } else {
          setSimulatedProgress(100);
          setExtractionStatus("Exam ready!");
        }

        if (!results || results.length === 0) throw new Error("AI failed to extract questions. Please check the PDF.");
        
        results = results.slice(0, 100).map((q: any) => {
          const normalizedOpts = (q.options || []).map((o: any) => ({
            ...o,
            id: (o.id || "").toUpperCase().trim()
          })).sort((a: any, b: any) => a.id.localeCompare(b.id));

          return {
            ...q,
            questionText: stripQuestionPrefix(q.questionText || ""),
            options: normalizedOpts,
            correctOptionId: normalizeCorrectOptionId(q.correctOptionId || q.correctAnswer, normalizedOpts)
          };
        });
        setQuestions(results);
        setCurrentIndex(0);
        setCorrectCount(0);
        setWrongCount(0);
        setUserAnswers({});
        setIsFinished(false);
        setSelectedOptionId(null);
        setIsRevealed(false);

        // Auto-save test series to user's library in Firestore
        if (userId) {
          try {
            const seriesId = await saveUserTestSeries(userId, {
              title: file.name.replace(/\.pdf$/i, "").replace(/[-_]/g, " "),
              fileName: file.name,
              fileSize: file.size,
              fileHash: fileCacheKey,
              language: selectedLanguage,
              totalQuestions: results.length,
              questions: results,
            });
            setCurrentSeriesId(seriesId);
            loadUserTestSeries(userId);
          } catch (sErr) {
            console.error("Failed to auto-save test series to library:", sErr);
          }
        }

       // Async sync extracted UPSC keywords to Firestore
       try {
         const extractedKeywords = results.flatMap((q: any) => {
           const kws = extractUPSCKeywords(q.questionText || "", (q.options || []).map((o: any) => o.text).join(" "), q.explanation || "", q.subject || file.name);
           return kws.map(kw => ({ keyword: kw, category: q.subject }));
         });
         if (extractedKeywords.length > 0) {
           syncKeywordsToFirestore(extractedKeywords, 'quiz_series').catch(e => console.error("Keyword sync error:", e));
         }
       } catch (kErr) {
         console.warn("Keyword extraction error:", kErr);
       }
       
       const t1 = performance.now();
       const timeTaken = ((t1 - t0) / 1000).toFixed(1);
       setSuccessMessage(`Extraction Complete: ${results.length} questions parsed natively in ${timeTaken} seconds.`);
       setTimeout(() => setSuccessMessage(null), 5000);
       
     } catch (err: any) {
       if (err.name === 'AbortError') {
          console.log("User violently terminated the Extraction Loop.");
       } else if (err.message === "INSUFFICIENT_CREDITS") {
          setInsufficientCredits(true);
       } else {
          alert("CRASH LOG: " + err.message);
       }
     } finally {
       setIsProcessing(false);
       setAbortController(null);
     }
  };

  const handleAbortExtraction = () => {
      if (abortController) {
          abortController.abort();
          setIsProcessing(false);
          setAbortController(null);
      }
  };

  const handleSelectOption = (optionId: string) => {
     if (isRevealed) return; // Prevent changing answer
     const currentQ = questions[currentIndex];
     if (!currentQ) return;

     setSelectedOptionId(optionId);
     setIsRevealed(true);
     
     const normOptId = (optionId || "").toUpperCase().trim();
     const normCorrectId = normalizeCorrectOptionId(currentQ.correctOptionId, currentQ.options);
     const isCorrect = normOptId === normCorrectId;

     setUserAnswers(prev => ({ ...prev, [currentIndex]: isCorrect }));
     
     if (isCorrect) setCorrectCount(prev => prev + 1);
     else setWrongCount(prev => prev + 1);

     // Record attendance on the question's keywords for the user
     if (userId && questions[currentIndex]) {
       const q = questions[currentIndex];
       const kws = extractUPSCKeywords(q.questionText || "", (q.options || []).map((o: any) => o.text).join(" "), q.explanation || "", q.subject);
       if (kws.length > 0) {
         recordUserKeywordAttendance(userId, kws, 'quiz_series').catch(e => console.error("Record keyword attendance error:", e));
       }
     }
  };

  const handeNextQuestion = async () => {
     if (currentIndex === questions.length - 1) {
        // Conclude Quiz & Sync to Cloud
        setIsProcessing(true);
        try {
          const accuracy = Math.round((correctCount / questions.length) * 100);

          const subjectAnalytics: Record<string, { attempted: number; correct: number; wrong: number }> = {};
          for (let i = 0; i < questions.length; i++) {
             const sq = questions[i];
             const sbj = sq.subject || "General Studies";
             if (!subjectAnalytics[sbj]) subjectAnalytics[sbj] = { attempted: 0, correct: 0, wrong: 0 };
             
             const ans = userAnswers[i];
             if (ans !== undefined) {
                subjectAnalytics[sbj].attempted++;
                if (ans) subjectAnalytics[sbj].correct++;
                else subjectAnalytics[sbj].wrong++;
             }
          }

          await saveQuizResult({
            userId: userId || "guest_user",
            source: "PDF Quiz",
            testSeriesId: currentSeriesId || undefined,
            totalQuestions: questions.length,
            correctAnswers: correctCount,
            wrongAnswers: wrongCount,
            accuracy,
            subjectAnalytics
          });

          if (userId && currentSeriesId) {
            await updateTestSeriesStats(userId, currentSeriesId, correctCount, accuracy);
            loadUserTestSeries(userId);
          }
          
          if (typeof window !== "undefined") localStorage.removeItem("prepAssistActiveQuiz");
          setIsFinished(true);
        } catch(e) {
          alert("Failed to sync structural analytics to Firestore.");
        } finally {
          setIsProcessing(false);
        }
     } else {
        setSelectedOptionId(null);
        setIsRevealed(false);
        setCurrentIndex(prev => prev + 1);
     }
  };

  return (
    <div className="min-h-screen bg-white text-slate-900 font-sans overflow-x-hidden selection:bg-indigo-500/30 p-6 md:p-12">
      {/* Insufficient Credits Banner */}
      <AnimatePresence>
        {insufficientCredits && (
          <motion.div 
            initial={{ opacity: 0, y: -20, x: "-50%" }} 
            animate={{ opacity: 1, y: 0, x: "-50%" }} 
            exit={{ opacity: 0, y: -20, x: "-50%" }} 
            className="fixed top-24 left-1/2 z-[100] w-[90%] max-w-[420px] bg-[#212121] text-white p-5 rounded-2xl shadow-2xl border border-white/5 font-sans"
          >
             <div className="flex items-center gap-2 mb-1.5">
                <XCircle className="w-5 h-5 text-white/50" />
                <h3 className="text-[17px] font-bold text-white/90">Insufficient AI Credits</h3>
             </div>
             <p className="text-[14px] text-white/50 mb-6 pl-7 font-medium">
                Your AI credits balance is too low to continue.
             </p>
             <div className="flex items-center gap-3 pl-7 flex-wrap">
                <button onClick={() => setInsufficientCredits(false)} className="px-5 py-2 bg-[#323232] hover:bg-[#3d3d3d] text-white/80 text-sm font-semibold rounded-xl transition-colors shadow-sm">
                   Dismiss
                </button>
                <Link href="/pricing" className="px-5 py-2 bg-[#323232] hover:bg-[#3d3d3d] text-white/80 text-sm font-semibold rounded-xl transition-colors shadow-sm">
                   See Plans
                </Link>
                <Link href="/pricing" className="px-5 py-2 bg-[#0078d4] hover:bg-[#0078d4]/90 text-white text-sm font-semibold rounded-xl transition-colors shadow-sm tracking-wide">
                   Purchase Credits
                </Link>
             </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Structural Glows */}
      <div className="fixed top-0 left-1/4 w-[800px] h-[800px] bg-indigo-500/10 rounded-full blur-[120px] pointer-events-none mix-blend-screen opacity-50"></div>
      <div className="fixed bottom-0 right-1/4 w-[600px] h-[600px] bg-sky-500/5 rounded-full blur-[100px] pointer-events-none mix-blend-screen opacity-50"></div>

      <AnimatePresence>
         {successMessage && (
            <motion.div initial={{opacity:0, y:-20}} animate={{opacity:1, y:0}} exit={{opacity:0, y:-20}} className="fixed top-6 left-1/2 -translate-x-1/2 z-50 bg-emerald-500 text-slate-900 px-6 py-3 rounded-full font-black text-sm uppercase tracking-widest shadow-[0_0_30px_rgba(16,185,129,0.3)] flex items-center gap-3">
               <CheckCircle2 className="w-5 h-5" /> {successMessage}
            </motion.div>
         )}
      </AnimatePresence>

      <div className="max-w-4xl mx-auto relative z-10">
        
        {/* VIEW 1: Document Upload & Library Screen */}
        {questions.length === 0 && !isProcessing && (
          <motion.div initial={{opacity:0, y:20}} animate={{opacity:1, y:0}} className="pt-12 text-center">
             <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 text-xs font-black uppercase tracking-widest mb-6 shadow-2xl">
               <BrainCircuit className="w-4 h-4" /> AI Document Processor
             </div>
             
             <h1 className="text-4xl md:text-5xl font-black tracking-tight mb-4">
               Test Series <span className="bg-clip-text text-transparent bg-gradient-to-r from-indigo-400 to-sky-400">Extractor.</span>
             </h1>
             <p className="text-slate-500 text-base md:text-lg font-medium leading-relaxed max-w-xl mx-auto mb-8">
               Upload test series PDFs or re-attempt previously extracted mock exams with zero credit deduction and instant speed.
             </p>

             {/* Tab Switcher: Upload vs Library */}
             <div className="flex items-center justify-center gap-3 mb-10 flex-wrap">
                <button
                  onClick={() => setActiveTab('upload')}
                  className={`px-6 py-3 rounded-2xl font-bold text-sm transition-all flex items-center gap-2.5 ${activeTab === 'upload' ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30 scale-105' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                >
                  <UploadCloud className="w-4 h-4" /> Upload New Test Series
                </button>
                <button
                  onClick={() => setActiveTab('library')}
                  className={`px-6 py-3 rounded-2xl font-bold text-sm transition-all flex items-center gap-2.5 ${activeTab === 'library' ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30 scale-105' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                >
                  <BookOpen className="w-4 h-4" /> My Attempted Test Series
                  {testSeriesList.length > 0 && (
                    <span className={`px-2 py-0.5 rounded-full text-xs font-black ${activeTab === 'library' ? 'bg-white/20 text-white' : 'bg-indigo-100 text-indigo-700'}`}>
                      {testSeriesList.length}
                    </span>
                  )}
                </button>
             </div>

             {/* TAB 1: Upload New PDF */}
             {activeTab === 'upload' && (
               <div>
                  <div className="max-w-2xl mx-auto mb-10 bg-indigo-500/5 border border-indigo-500/20 rounded-2xl p-6 text-left shadow-[0_0_30px_rgba(99,102,241,0.05)] flex gap-5 items-start">
                   <FileText className="w-8 h-8 text-indigo-500 shrink-0 mt-1" />
                   <div>
                     <h3 className="text-indigo-400 font-black uppercase tracking-widest text-sm mb-2">How It Works</h3>
                     <p className="text-slate-600 text-sm leading-relaxed font-medium">
                       Upload your active PDF securely. The underlying Pipeline utilizes parallel GCP arrays to bypass layout complexity and map valid questions natively. Answer questions exactly as an active exam environment. All metrics uniquely sync to the Progress Dashboard upon termination.
                     </p>
                   </div>
                  </div>

                 <div className="glass rounded-[3rem] p-8 border border-slate-200 shadow-2xl relative overflow-hidden group">
                    <div className="absolute inset-0 bg-indigo-500/5 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none"></div>
                    
                    {/* Language Toggles */}
                    <div className="flex justify-center mb-8 relative z-10">
                       <div className="bg-slate-50 p-1.5 rounded-2xl flex border border-slate-300 shadow-inner">
                          {(["English", "Hindi"] as const).map(lang => (
                            <button
                              key={lang}
                              onClick={() => setSelectedLanguage(lang)}
                              className={`px-8 py-2.5 rounded-xl font-black text-sm transition-all flex items-center gap-2 ${selectedLanguage === lang ? 'bg-indigo-500 text-slate-900 shadow-[0_0_20px_rgba(99,102,241,0.4)]' : 'text-slate-400 hover:text-slate-700'}`}
                            >
                               <Globe className="w-4 h-4" /> {lang} Only
                            </button>
                          ))}
                       </div>
                    </div>

                    <label className="flex flex-col items-center justify-center w-full h-56 border-2 border-dashed border-slate-300 rounded-[2rem] hover:border-indigo-400/50 hover:bg-indigo-500/5 cursor-pointer transition-all relative z-10 bg-slate-50">
                      <input type="file" accept="application/pdf" className="hidden" onChange={(e) => setFile(e.target.files?.[0] || null)} />
                      {file ? (
                        <>
                          <FileText className="w-12 h-12 text-indigo-400 mb-4" />
                          <span className="font-bold text-lg text-slate-900">{file.name}</span>
                          <span className="text-xs font-bold uppercase tracking-widest text-indigo-400/60 mt-2">{(file.size / 1024 / 1024).toFixed(2)} MB Payload Prepared</span>
                        </>
                      ) : (
                        <>
                          <UploadCloud className="w-16 h-16 text-slate-300 mb-6 group-hover:text-indigo-400 transition-colors" />
                          <span className="font-black text-xl text-slate-700">Drag & Drop PDF Routine</span>
                          <span className="text-sm font-medium text-slate-400 mt-2">Converts test series into an exact 100-question UPSC exam session.</span>
                        </>
                      )}
                    </label>

                      <button 
                        onClick={handleFileUpload}
                        disabled={!file}
                        className={`w-full mt-6 py-6 rounded-2xl font-black text-lg transition-colors flex justify-center items-center gap-3 shadow-xl ${file ? 'bg-indigo-500 hover:bg-indigo-600 shadow-indigo-500/20 text-slate-900 cursor-pointer' : 'bg-slate-200 text-slate-400 shadow-none cursor-not-allowed opacity-70'}`}
                      >
                        <BrainCircuit className="w-6 h-6" /> Extract Exact 100-Question Exam
                      </button>
                    
                    {hasSavedSession && (
                      <button 
                        onClick={handleResumeSession} 
                        className="w-full mt-4 py-4 rounded-xl border border-indigo-500/30 text-indigo-400 hover:bg-indigo-500/10 font-bold text-sm transition-colors flex justify-center items-center gap-2"
                      >
                        <Activity className="w-6 h-6" /> Resume Active Session
                      </button>
                    )}

                    {/* Quick Re-attempt Strip for Recent Test Series */}
                    {testSeriesList.length > 0 && (
                       <div className="mt-8 text-left bg-gradient-to-r from-indigo-50/70 via-slate-50 to-indigo-50/30 p-6 rounded-3xl border border-indigo-100 shadow-sm">
                          <div className="flex items-center justify-between mb-4">
                             <div className="flex items-center gap-2">
                                <RotateCcw className="w-4 h-4 text-indigo-600" />
                                <h3 className="text-slate-900 font-black text-sm uppercase tracking-wider">
                                   Recently Attempted Test Series
                                </h3>
                             </div>
                             <button 
                               onClick={() => setActiveTab('library')}
                               className="text-xs font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-1 transition-colors"
                             >
                                View all ({testSeriesList.length}) <ChevronRight className="w-3.5 h-3.5" />
                             </button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                             {testSeriesList.slice(0, 2).map((series) => (
                                <div key={series.id} className="bg-white p-4 rounded-2xl border border-slate-200 flex items-center justify-between gap-3 shadow-sm hover:border-indigo-300 transition-colors">
                                   <div className="min-w-0 flex-1">
                                      <h4 className="text-xs font-bold text-slate-900 truncate mb-1" title={series.title}>
                                         {series.title}
                                      </h4>
                                      <div className="flex items-center gap-2 text-[10px] text-slate-400 font-bold">
                                         <span>{series.totalQuestions || 100} Qs</span>
                                         <span>•</span>
                                         <span>Attempted {series.attemptsCount || 1}x</span>
                                         {series.bestAccuracy ? (
                                            <>
                                               <span>•</span>
                                               <span className="text-emerald-600 font-bold">{series.bestAccuracy}% Acc</span>
                                            </>
                                         ) : null}
                                      </div>
                                   </div>
                                   <button 
                                     onClick={() => handleReattempt(series)}
                                     className="px-3.5 py-2 bg-indigo-50 hover:bg-indigo-600 text-indigo-600 hover:text-white rounded-xl text-xs font-black transition-all shrink-0 flex items-center gap-1.5 shadow-sm cursor-pointer"
                                   >
                                      <RotateCcw className="w-3.5 h-3.5" /> Re-attempt
                                   </button>
                                </div>
                             ))}
                          </div>
                       </div>
                    )}

                    {/* UI Upload Instructions Panel */}
                    <div className="mt-8 text-left bg-slate-50 p-6 rounded-2xl border border-slate-200 shadow-inner">
                       <h3 className="text-slate-900 font-bold text-lg mb-4 flex items-center gap-2">
                          <FileText className="w-5 h-5 text-indigo-400" /> Instructions for optimal extraction:
                       </h3>
                       <ul className="space-y-3 text-slate-500 font-medium text-sm list-disc pl-5">
                          <li>Please ensure the PDF contains MCQs clearly numbered (e.g., Q1, 1.).</li>
                          <li>The system actively auto-translates and physically isolates multi-lingual versions utilizing your Selected Language Toggle.</li>
                          <li>Processing massively dense 100-Question UPSC modules logically executes in about 15-20 seconds. Please do not refresh!</li>
                          <li>Double check your source PDF is completely unencrypted and not strictly password-protected prior to initiating sync routines.</li>
                       </ul>
                    </div>
                 </div>
               </div>
             )}

             {/* TAB 2: My Attempted Test Series Library */}
             {activeTab === 'library' && (
               <div className="text-left space-y-6">
                  {/* Search and Header Bar */}
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-4 bg-slate-50 border border-slate-200 p-4 rounded-2xl">
                     <div className="relative w-full sm:w-80">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                        <input 
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search test series by title or PDF..."
                          className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all font-medium"
                        />
                     </div>
                     <div className="flex items-center gap-3 text-xs font-bold text-slate-500 flex-wrap">
                        <span>Total Test Series: <strong className="text-slate-900">{testSeriesList.length}</strong></span>
                        <span className="text-slate-300">•</span>
                        <span className="inline-flex items-center gap-1.5 text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200">
                           <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Instant Free Re-attempts
                        </span>
                     </div>
                  </div>

                  {isLoadingSeries ? (
                    <div className="flex flex-col items-center justify-center py-20 text-center">
                       <Loader2 className="w-10 h-10 text-indigo-500 animate-spin mb-4" />
                       <p className="text-slate-500 font-semibold text-sm">Loading your test series library...</p>
                    </div>
                  ) : testSeriesList.filter(s => s.title.toLowerCase().includes(searchQuery.toLowerCase()) || s.fileName.toLowerCase().includes(searchQuery.toLowerCase())).length === 0 ? (
                    <div className="bg-slate-50 border-2 border-dashed border-slate-200 rounded-3xl p-12 text-center">
                       <div className="w-16 h-16 bg-indigo-50 rounded-2xl flex items-center justify-center mx-auto mb-4 text-indigo-500">
                          <BookOpen className="w-8 h-8" />
                       </div>
                       <h3 className="text-lg font-bold text-slate-800 mb-1">
                          {searchQuery ? "No matching test series found" : "No Attempted Test Series Yet"}
                       </h3>
                       <p className="text-slate-500 text-sm max-w-md mx-auto mb-6">
                          {searchQuery 
                            ? `No test series matched "${searchQuery}". Try a different search term.` 
                            : "Upload your first UPSC test series PDF to automatically build your interactive re-attempt library."}
                       </p>
                       <button
                         onClick={() => { setSearchQuery(""); setActiveTab("upload"); }}
                         className="px-6 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm rounded-xl transition-all shadow-md shadow-indigo-600/20 inline-flex items-center gap-2 cursor-pointer"
                       >
                          <UploadCloud className="w-4 h-4" /> Upload A Test Series PDF
                       </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                       {testSeriesList
                          .filter(s => s.title.toLowerCase().includes(searchQuery.toLowerCase()) || s.fileName.toLowerCase().includes(searchQuery.toLowerCase()))
                          .map((series) => (
                          <div 
                            key={series.id}
                            className="bg-white border border-slate-200/90 rounded-3xl p-6 shadow-sm hover:shadow-xl hover:border-indigo-300 transition-all duration-300 flex flex-col justify-between group relative overflow-hidden text-left"
                          >
                             <div>
                                <div className="flex items-start justify-between gap-3 mb-4">
                                   <div className="flex items-center gap-3 min-w-0">
                                      <div className="w-11 h-11 bg-indigo-50 border border-indigo-100 rounded-2xl flex items-center justify-center text-indigo-600 shrink-0 shadow-sm group-hover:scale-105 transition-transform">
                                         <FileText className="w-5 h-5" />
                                      </div>
                                      <div className="min-w-0">
                                         <div className="flex items-center gap-2">
                                            <span className="text-[10px] font-black uppercase tracking-widest text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-100">
                                               {series.language || "English"}
                                            </span>
                                            <span className="text-[10px] text-slate-400 font-bold">
                                               {formatDate(series.lastAttemptedAt)}
                                            </span>
                                         </div>
                                      </div>
                                   </div>
                                   <button 
                                     onClick={(e) => handleDeleteSeries(series.id, e)}
                                     disabled={deletingId === series.id}
                                     className="text-slate-300 hover:text-rose-500 p-2 hover:bg-rose-50 rounded-xl transition-colors shrink-0"
                                     title="Remove from Library"
                                   >
                                      {deletingId === series.id ? <Loader2 className="w-4 h-4 animate-spin text-rose-500" /> : <Trash2 className="w-4 h-4" />}
                                   </button>
                                </div>

                                <h4 className="text-base font-black text-slate-900 line-clamp-2 mb-1 group-hover:text-indigo-600 transition-colors">
                                   {series.title}
                                </h4>
                                <p className="text-xs text-slate-400 font-medium truncate mb-5" title={series.fileName}>
                                   {series.fileName}
                                </p>

                                {/* Badges Strip */}
                                <div className="flex flex-wrap items-center gap-2 mb-6">
                                   <span className="inline-flex items-center gap-1 text-xs font-bold bg-slate-100 text-slate-700 px-3 py-1.5 rounded-xl border border-slate-200">
                                      <Target className="w-3.5 h-3.5 text-slate-500" />
                                      {series.totalQuestions || 100} Questions
                                   </span>
                                   <span className="inline-flex items-center gap-1 text-xs font-bold bg-slate-100 text-slate-700 px-3 py-1.5 rounded-xl border border-slate-200">
                                      <Activity className="w-3.5 h-3.5 text-indigo-500" />
                                      Attempted {series.attemptsCount || 1}x
                                   </span>
                                   {series.bestAccuracy !== undefined && series.bestAccuracy > 0 ? (
                                      <span className={`inline-flex items-center gap-1 text-xs font-bold px-3 py-1.5 rounded-xl border ${
                                         series.bestAccuracy >= 60 
                                           ? 'bg-emerald-50 text-emerald-700 border-emerald-200' 
                                           : series.bestAccuracy >= 40 
                                           ? 'bg-amber-50 text-amber-700 border-amber-200' 
                                           : 'bg-rose-50 text-rose-700 border-rose-200'
                                      }`}>
                                         <Award className="w-3.5 h-3.5" />
                                         {series.bestAccuracy}% Best Acc
                                      </span>
                                   ) : (
                                      <span className="inline-flex items-center gap-1 text-xs font-bold bg-slate-50 text-slate-400 px-3 py-1.5 rounded-xl border border-slate-200">
                                         Not Graded Yet
                                      </span>
                                   )}
                                </div>
                             </div>

                             {/* Primary Action Button */}
                             <button
                               onClick={() => handleReattempt(series)}
                               className="w-full py-3.5 px-5 bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-500 hover:to-indigo-600 text-white font-black text-sm rounded-2xl shadow-md shadow-indigo-600/20 hover:shadow-indigo-600/40 flex items-center justify-center gap-2 transition-all group-hover:scale-[1.01] cursor-pointer"
                             >
                                <RotateCcw className="w-4 h-4" /> Re-attempt Quiz (Free)
                             </button>
                          </div>
                       ))}
                    </div>
                  )}
               </div>
             )}
          </motion.div>
        )}

        {/* LOADING STATE - Deep Processing */}
        {isProcessing && !isFinished && (
           <motion.div initial={{opacity:0}} animate={{opacity:1}} className="flex flex-col items-center justify-center h-[70vh] text-center px-4">
              <div className="relative mb-8">
                <div className="absolute inset-0 bg-indigo-500 blur-2xl opacity-20 rounded-full animate-pulse"></div>
                <Loader2 className="w-16 h-16 text-indigo-400 animate-spin relative z-10" />
              </div>
              <h3 className="text-2xl font-black text-slate-800">Compiling UPSC Mock Exam...</h3>
              <p className="text-indigo-600 font-bold uppercase tracking-wider text-xs mt-3 mb-2 animate-pulse">
                {extractionStatus}
              </p>
              <p className="text-slate-400 font-medium text-xs mb-8">
                Formulating full-length test series with verified UPSC Prelims standards.
              </p>
              
              <div className="w-full max-w-md bg-slate-200 rounded-full h-2.5 mb-2 overflow-hidden shadow-inner">
                <div 
                   className="bg-indigo-500 h-2.5 rounded-full transition-all duration-300 ease-out shadow-[0_0_12px_rgba(99,102,241,0.5)]" 
                   style={{ width: `${Math.max(5, Math.min(100, Math.round(simulatedProgress)))}%` }}
                ></div>
              </div>
              <p className="text-indigo-600 font-black mb-10 text-lg">
                {Math.max(5, Math.min(100, Math.round(simulatedProgress)))}%
              </p>
              
              <AnimatePresence mode="wait">
                 <motion.div 
                    key={tipIndex}
                    initial={{opacity: 0, y: 10}} 
                    animate={{opacity: 1, y: 0}} 
                    exit={{opacity: 0, y: -10}}
                    transition={{duration: 0.5}}
                    className="max-w-md bg-slate-100 border border-slate-200 p-6 rounded-2xl shadow-inner text-sm md:text-base font-medium text-slate-700"
                 >
                    <Activity className="w-5 h-5 text-indigo-500 mb-3 mx-auto" />
                    {UPSC_TIPS[tipIndex]}
                 </motion.div>
              </AnimatePresence>

              <button 
                 onClick={handleAbortExtraction}
                 className="mt-12 px-8 py-3 bg-rose-500/10 border border-rose-500/20 text-rose-400 font-black text-sm uppercase tracking-widest rounded-full hover:bg-rose-500/20 transition-all flex items-center gap-2"
              >
                 <XCircle className="w-4 h-4" /> Abort PDF Extraction Process
              </button>
           </motion.div>
        )}

        {/* VIEW 2: Interactive Quiz Mode */}
        {questions.length > 0 && !isProcessing && !isFinished && (
          <motion.div initial={{opacity:0, scale:0.98}} animate={{opacity:1, scale:1}} transition={{duration:0.3}} className="pt-6">
             {/* Header HUD & Progress Bar */}
             <div className="mb-8 space-y-3">
                {/* Top Row: Question Counter, Live Stats & Exit */}
                <div className="flex flex-wrap items-center justify-between gap-4 bg-white/90 backdrop-blur-xl px-6 py-4 rounded-2xl border border-slate-200/80 shadow-sm">
                   {/* Left: Question Counter with Pulse */}
                   <div className="flex items-center gap-3">
                      <span className="relative flex h-2.5 w-2.5">
                         <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-75"></span>
                         <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-indigo-600"></span>
                      </span>
                      <span className="text-xs font-black uppercase tracking-widest text-slate-800">
                         Question <span className="text-indigo-600 text-sm font-extrabold">{currentIndex + 1}</span> of {questions.length}
                      </span>
                   </div>
                   
                   {/* Right: Score Metrics & Close */}
                   <div className="flex items-center gap-3 flex-wrap">
                      <div className="flex items-center gap-2.5 bg-slate-50 border border-slate-200/80 px-3.5 py-1.5 rounded-xl text-xs font-bold">
                         <span className="inline-flex items-center gap-1 text-slate-600">
                            Attempted: <strong className="text-slate-900">{attemptedCount}</strong>
                         </span>
                         <span className="text-slate-300">|</span>
                         <span className="inline-flex items-center gap-1 text-emerald-600">
                            <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                            {correctCount}
                         </span>
                         <span className="text-slate-300">|</span>
                         <span className="inline-flex items-center gap-1 text-rose-600">
                            <span className="w-2 h-2 rounded-full bg-rose-500"></span>
                            {wrongCount}
                         </span>
                         {attemptedCount > 0 && (
                            <>
                               <span className="text-slate-300">|</span>
                               <span className="text-indigo-600 font-extrabold">
                                  {Math.round((correctCount / attemptedCount) * 100)}% Acc
                               </span>
                            </>
                         )}
                      </div>
                      
                      <button 
                         onClick={() => setIsCloseModalOpen(true)}
                         className="p-2 text-slate-400 hover:text-rose-500 hover:bg-rose-50 rounded-xl transition border border-transparent hover:border-rose-100"
                         title="Exit Quiz"
                      >
                         <XCircle className="w-5 h-5" />
                      </button>
                   </div>
                </div>

                {/* Smooth Progress Track with Glow */}
                <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden border border-slate-200/50 p-0.5">
                   <motion.div 
                      initial={{ width: 0 }}
                      animate={{ width: `${((currentIndex + 1) / questions.length) * 100}%` }}
                      transition={{ duration: 0.4, ease: "easeOut" }}
                      className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-purple-500 to-indigo-600 shadow-sm"
                   />
                </div>
             </div>

             {/* Question Card */}
             <div className="bg-white/95 backdrop-blur-2xl rounded-[2.5rem] p-7 md:p-11 border border-slate-200/80 shadow-[0_20px_60px_-15px_rgba(79,70,229,0.08)] relative overflow-hidden">
                {/* Ambient Decorative Accents */}
                <div className="absolute top-0 right-0 w-80 h-80 bg-gradient-to-bl from-indigo-500/10 via-purple-500/5 to-transparent blur-3xl rounded-full pointer-events-none"></div>
                <div className="absolute -bottom-20 -left-20 w-80 h-80 bg-gradient-to-tr from-sky-500/5 via-indigo-500/5 to-transparent blur-3xl rounded-full pointer-events-none"></div>

                {/* Badges strip */}
                <div className="flex flex-wrap items-center justify-between gap-3 mb-7 relative z-10">
                   <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-gradient-to-r from-indigo-600 to-indigo-700 text-white font-black text-xs uppercase tracking-wider rounded-xl shadow-md shadow-indigo-600/20">
                         <Target className="w-3.5 h-3.5" />
                         Q{currentIndex + 1} of {questions.length}
                      </span>
                   </div>
                   <span className="text-[11px] font-bold text-slate-400 uppercase tracking-widest bg-slate-100/80 px-3 py-1 rounded-lg border border-slate-200/60">
                      UPSC Prelims Standard
                   </span>
                </div>

                {/* Question Statement */}
                <h2 className="text-lg md:text-2xl font-extrabold text-slate-900 leading-relaxed md:leading-snug mb-9 whitespace-pre-wrap relative z-10 tracking-tight">
                   {stripQuestionPrefix(questions[currentIndex].questionText)}
                </h2>

                {/* Options List */}
                <div className="space-y-3.5 relative z-10">
                   {(() => {
                      const currentQ = questions[currentIndex];
                      const normCorrectId = normalizeCorrectOptionId(currentQ?.correctOptionId, currentQ?.options);
                      const normSelectedId = (selectedOptionId || "").toUpperCase().trim();

                      return [...(currentQ?.options || [])].sort((a, b) => (a.id || "").localeCompare(b.id || "")).map((opt) => {
                        const normOptId = (opt.id || "").toUpperCase().trim();
                        const isSelected = normSelectedId === normOptId;
                        const isCorrectAnswer = normOptId === normCorrectId;
                        
                        // State styling
                        let containerStyle = "bg-white/90 border-slate-200/90 hover:border-indigo-400 hover:bg-indigo-50/20 hover:shadow-md hover:shadow-indigo-500/5 text-slate-800";
                        let letterBadgeStyle = "bg-slate-100 border-slate-200 text-slate-700 group-hover:bg-indigo-600 group-hover:text-white group-hover:border-indigo-600 group-hover:shadow-md group-hover:shadow-indigo-600/20";
                        let icon: React.ReactNode = (
                           <div className="w-6 h-6 rounded-full border-2 border-slate-300 group-hover:border-indigo-400 flex items-center justify-center transition-colors">
                              <div className="w-2 h-2 rounded-full bg-transparent group-hover:bg-indigo-400/50 transition-colors" />
                           </div>
                        );

                        if (isRevealed) {
                           if (isSelected) {
                              if (isCorrectAnswer) {
                                 containerStyle = "bg-gradient-to-r from-emerald-50 via-emerald-50/80 to-emerald-100/40 border-emerald-500 text-emerald-950 shadow-lg shadow-emerald-500/10 ring-2 ring-emerald-500/20 font-bold";
                                 letterBadgeStyle = "bg-emerald-600 border-emerald-600 text-white shadow-md shadow-emerald-600/30";
                                 icon = (
                                    <div className="flex items-center gap-2">
                                       <span className="text-[11px] font-black uppercase tracking-wider text-emerald-700 bg-emerald-100 px-2.5 py-1 rounded-lg border border-emerald-300 hidden sm:inline-block">
                                          Your Choice
                                       </span>
                                       <div className="w-7 h-7 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-md shadow-emerald-600/30">
                                          <Check className="w-4 h-4 stroke-[3]" />
                                       </div>
                                    </div>
                                 );
                              } else {
                                 containerStyle = "bg-gradient-to-r from-rose-50 via-rose-50/80 to-rose-100/40 border-rose-500 text-rose-950 shadow-lg shadow-rose-500/10 ring-2 ring-rose-500/20 font-semibold";
                                 letterBadgeStyle = "bg-rose-600 border-rose-600 text-white shadow-md shadow-rose-600/30";
                                 icon = (
                                    <div className="flex items-center gap-2">
                                       <span className="text-[11px] font-black uppercase tracking-wider text-rose-700 bg-rose-100 px-2.5 py-1 rounded-lg border border-rose-300 hidden sm:inline-block">
                                          Your Choice
                                       </span>
                                       <div className="w-7 h-7 rounded-full bg-rose-600 text-white flex items-center justify-center shadow-md shadow-rose-600/30">
                                          <XCircle className="w-4 h-4 stroke-[2.5]" />
                                       </div>
                                    </div>
                                 );
                              }
                           } else {
                              containerStyle = "bg-white border-slate-200 text-slate-800 shadow-xs";
                              letterBadgeStyle = "bg-slate-100 border-slate-200 text-slate-700 font-bold";
                              icon = null;
                           }
                        }

                        return (
                           <motion.button 
                             key={opt.id}
                             onClick={() => handleSelectOption(opt.id)}
                             disabled={isRevealed}
                             whileTap={!isRevealed ? { scale: 0.995 } : undefined}
                             className={`group w-full text-left justify-between p-4 md:p-5 rounded-2xl border-2 transition-all duration-200 flex items-center font-medium text-sm md:text-base ${containerStyle}`}
                           >
                             <div className="flex gap-4 items-center text-left flex-1 pr-4">
                               {/* Letter Badge */}
                               <div className={`w-10 h-10 rounded-xl border flex items-center justify-center font-black text-sm shrink-0 transition-all duration-200 ${letterBadgeStyle}`}>
                                 {opt.id}
                               </div>
                               {/* Text */}
                               <span className="flex-1 leading-relaxed font-semibold">
                                 {opt.text}
                               </span>
                             </div>
                             {/* Right Icon / Badge */}
                             <div className="shrink-0">
                               {icon}
                             </div>
                           </motion.button>
                        );
                     });
                   })()}
                </div>

                {/* Explanation Reveal */}
                <AnimatePresence>
                   {isRevealed && (() => {
                      const currentQ = questions[currentIndex];
                      const normCorrectId = normalizeCorrectOptionId(currentQ?.correctOptionId, currentQ?.options);
                      const normSelectedId = (selectedOptionId || "").toUpperCase().trim();
                      const isCorrect = normSelectedId === normCorrectId;
                      const correctOption = currentQ?.options?.find(o => (o.id || "").toUpperCase().trim() === normCorrectId);
                      
                      return (
                      <motion.div 
                        initial={{ opacity: 0, y: 15 }} 
                        animate={{ opacity: 1, y: 0 }} 
                        transition={{ duration: 0.4, ease: "easeOut" }}
                        className="mt-10 overflow-hidden relative z-10"
                      >
                         <div className={`rounded-3xl p-6 md:p-9 border shadow-xl ${
                            isCorrect 
                              ? 'bg-gradient-to-br from-emerald-50/90 via-white to-emerald-50/40 border-emerald-200 shadow-emerald-500/5' 
                              : 'bg-gradient-to-br from-rose-50/90 via-white to-rose-50/40 border-rose-200 shadow-rose-500/5'
                         }`}>
                            {/* Verdict Header */}
                            <div className="flex items-center justify-between gap-4 pb-5 border-b border-slate-200/60 mb-6">
                               <div className="flex items-center gap-3">
                                  <div className={`p-2.5 rounded-2xl ${isCorrect ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30' : 'bg-rose-600 text-white shadow-md shadow-rose-600/30'}`}>
                                     {isCorrect ? <CheckCircle2 className="w-6 h-6" /> : <XCircle className="w-6 h-6" />}
                                  </div>
                                  <div>
                                     <h3 className={`text-base md:text-lg font-black tracking-tight ${isCorrect ? 'text-emerald-800' : 'text-rose-800'}`}>
                                        {isCorrect ? "Brilliant Deduction! That's Correct" : "Incorrect Answer"}
                                     </h3>
                                     <p className="text-xs font-semibold text-slate-500">
                                        Review the conceptual rationale below.
                                     </p>
                                  </div>
                               </div>
                            </div>

                            {/* Correct Option Callout if Wrong */}
                            {!isCorrect && correctOption && (
                               <div className="mb-6 p-4 rounded-2xl bg-white/80 border border-slate-200/80 shadow-sm flex items-start gap-3">
                                  <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white font-black text-xs flex items-center justify-center shrink-0 shadow-sm">
                                     {correctOption.id}
                                  </div>
                                  <div>
                                     <span className="text-[11px] font-black uppercase tracking-wider text-emerald-700 block mb-0.5">Correct Option Statement:</span>
                                     <p className="text-slate-800 font-bold text-sm">
                                        {correctOption.text}
                                     </p>
                                  </div>
                               </div>
                            )}

                            {/* AI Deep Explanation */}
                            <div>
                               <div className="text-slate-700 leading-relaxed text-sm md:text-base font-medium bg-white/60 p-5 rounded-2xl border border-slate-200/60 shadow-inner">
                                  {questions[currentIndex].explanation}
                               </div>
                            </div>
                         </div>
                      </motion.div>
                      );
                   })()}
                </AnimatePresence>
             </div>

             {/* Footer Controls */}
             <AnimatePresence>
               {isRevealed && (
                  <motion.div 
                     initial={{ opacity: 0, y: 20 }} 
                     animate={{ opacity: 1, y: 0 }} 
                     className="mt-8 flex flex-col sm:flex-row items-center justify-between gap-4 bg-white/90 backdrop-blur-xl p-5 rounded-3xl border border-slate-200/80 shadow-lg"
                  >
                     <div className="text-xs text-slate-500 font-semibold text-center sm:text-left">
                        {currentIndex === questions.length - 1 ? (
                           <span className="text-slate-800 font-bold">Final question answered! Ready to generate your performance report.</span>
                        ) : (
                           <span>Progress: <strong className="text-indigo-600">{currentIndex + 1} of {questions.length}</strong> questions completed.</span>
                        )}
                     </div>

                     <button 
                       onClick={handeNextQuestion}
                       className="w-full sm:w-auto px-9 py-4 bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-500 hover:to-indigo-600 text-white rounded-2xl font-black text-base transition-all duration-200 flex items-center justify-center gap-3 shadow-xl shadow-indigo-600/30 hover:shadow-indigo-600/50 hover:scale-[1.02] active:scale-[0.98]"
                     >
                       {currentIndex === questions.length - 1 ? "Submit Exam Matrix" : "Next Question"}
                       <ArrowRight className="w-5 h-5 stroke-[2.5]" />
                     </button>
                  </motion.div>
               )}
             </AnimatePresence>
          </motion.div>
        )}

         {/* VIEW 3: Final Results Matrix */}
        {isFinished && (() => {
           const totalQ = questions.length;
           const percentage = totalQ > 0 ? Math.round((correctCount / totalQ) * 100) : 0;
           
           return (
           <motion.div initial={{opacity:0, scale:0.95}} animate={{opacity:1, scale:1}} className="pt-12 md:pt-16 text-center max-w-4xl mx-auto px-4">
             <div className="w-20 h-20 bg-emerald-50 border border-emerald-200 rounded-3xl flex items-center justify-center mx-auto mb-6 shadow-sm">
                <CheckCircle2 className="w-10 h-10 text-emerald-600" />
             </div>
             
             <h1 className="text-3xl md:text-4xl font-black text-slate-900 tracking-tight mb-2">
               Test Series Completed
             </h1>
             <p className="text-slate-500 text-sm md:text-base font-medium mb-8">
               Here is your performance breakdown and accuracy score for this test paper.
             </p>

             {/* Hero Percentage Card */}
             <div className="max-w-md mx-auto mb-8 p-7 rounded-3xl bg-gradient-to-br from-indigo-50/80 via-white to-sky-50/60 border border-indigo-100 shadow-md">
                <span className="text-xs font-black uppercase tracking-widest text-indigo-600 mb-1 block">
                   Overall Percentage Score
                </span>
                <div className="text-6xl md:text-7xl font-black text-slate-900 tracking-tight my-2">
                   {percentage}<span className="text-3xl md:text-4xl text-indigo-600 font-extrabold">%</span>
                </div>
                <p className="text-sm font-semibold text-slate-600">
                   You answered <strong className="text-emerald-600">{correctCount}</strong> out of <strong className="text-slate-900">{totalQ}</strong> questions correctly
                </p>
                <div className="mt-4 pt-4 border-t border-indigo-100/80 text-xs font-bold">
                   {percentage >= 80 ? (
                      <span className="text-emerald-700 bg-emerald-100/80 px-3 py-1 rounded-full border border-emerald-200">
                         Excellent Performance — Strong Conceptual Mastery
                      </span>
                   ) : percentage >= 60 ? (
                      <span className="text-indigo-700 bg-indigo-100/80 px-3 py-1 rounded-full border border-indigo-200">
                         Good Attempt — Solid Clarity with Minor Revisions Needed
                      </span>
                   ) : percentage >= 40 ? (
                      <span className="text-amber-700 bg-amber-100/80 px-3 py-1 rounded-full border border-amber-200">
                         Fair Attempt — Review Explanations to Strengthen Concepts
                      </span>
                   ) : (
                      <span className="text-rose-700 bg-rose-100/80 px-3 py-1 rounded-full border border-rose-200">
                         Needs Revision — Revisit the Syllabus and Detailed Explanations
                      </span>
                   )}
                </div>
             </div>

             {/* Detailed Metrics Grid */}
             <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-10 max-w-2xl mx-auto">
                <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
                   <h3 className="text-3xl md:text-4xl font-black text-slate-900 mb-1">{totalQ}</h3>
                   <p className="text-xs uppercase tracking-wider font-bold text-slate-500">Total Questions</p>
                </div>
                <div className="bg-white p-6 rounded-2xl border border-emerald-200/80 shadow-xs">
                   <h3 className="text-3xl md:text-4xl font-black text-emerald-600 mb-1">{correctCount}</h3>
                   <p className="text-xs uppercase tracking-wider font-bold text-emerald-700">Correct Answers</p>
                </div>
                <div className="bg-white p-6 rounded-2xl border border-rose-200/80 shadow-xs">
                   <h3 className="text-3xl md:text-4xl font-black text-rose-600 mb-1">{wrongCount}</h3>
                   <p className="text-xs uppercase tracking-wider font-bold text-rose-700">Incorrect Answers</p>
                </div>
             </div>

             {/* Action Buttons */}
             <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
                 <button 
                   onClick={() => router.push('/progress')}
                   className="w-full sm:w-auto px-8 py-4 bg-slate-900 text-white hover:bg-slate-800 rounded-xl font-bold text-sm transition-colors flex justify-center items-center gap-2.5 shadow-md"
                 >
                   <span>View Cumulative Analytics</span>
                   <Activity className="w-4 h-4" />
                 </button>
                 <button 
                   onClick={() => window.location.reload()}
                   className="w-full sm:w-auto px-8 py-4 bg-white text-slate-700 hover:bg-slate-50 border border-slate-200 rounded-xl font-bold text-sm transition-colors flex justify-center items-center gap-2.5 shadow-xs"
                 >
                   Upload Another Test Series
                 </button>
             </div>
           </motion.div>
           );
        })()}

        {/* MODAL: Close Session Confirmation */}
        <AnimatePresence>
           {isCloseModalOpen && (
             <motion.div 
               initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} 
               className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-md p-6"
             >
                <motion.div 
                   initial={{scale:0.95, y:20}} animate={{scale:1, y:0}} exit={{scale:0.95, y:20}}
                   className="bg-white border border-slate-300 p-8 rounded-[2.5rem] shadow-2xl max-w-lg w-full relative overflow-hidden"
                >
                   <div className="absolute top-0 right-0 w-64 h-64 bg-rose-500/10 blur-[80px] rounded-full pointer-events-none"></div>
                   
                   <h2 className="text-3xl font-black text-slate-800 mb-4 tracking-tight">Active Session Halt.</h2>
                   <p className="text-slate-600 font-medium leading-relaxed mb-8">
                      You are about to terminate the active Quiz Session loop. Do you want to explicitly pause your progress locally while syncing your active analytics to the cloud, or permanently discard this session without syncing?
                   </p>

                   <div className="space-y-4">
                      <button 
                         onClick={handleSaveAndSync}
                         className="w-full py-4 px-6 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 hover:bg-emerald-500/20 rounded-2xl font-bold flex items-center justify-between transition-all"
                      >
                         Save Session & Sync Analytics <Activity className="w-5 h-5" />
                      </button>

                      <button 
                         onClick={handleExitWithoutSaving}
                         className="w-full py-4 px-6 bg-rose-500/10 border border-rose-500/20 text-rose-400 hover:bg-rose-500/20 rounded-2xl font-bold flex items-center justify-between transition-all"
                      >
                         Exit without Saving <XCircle className="w-5 h-5" />
                      </button>
                   </div>
                   
                   <div className="mt-8 flex justify-center">
                     <button 
                        onClick={() => setIsCloseModalOpen(false)}
                        className="text-slate-400 hover:text-slate-700 font-bold transition-colors text-sm uppercase tracking-widest"
                     >
                        Abort Halt Request
                     </button>
                   </div>
                </motion.div>
             </motion.div>
           )}
        </AnimatePresence>

      </div>
    </div>
  );
}
