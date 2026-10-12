"use client";

import { useState, use, useEffect, useRef, useMemo } from "react";
import XrayDrawer from "@/components/XrayDrawer";
import InteractiveMCQList from "@/components/InteractiveMCQList";
import { PdfHighlightCanvas } from "@/components/xray/PdfHighlightCanvas";
import { UploadCloud, ScanSearch, Loader2, Bot, FileText, Image as ImageIcon, Info, History, Database, Wand2, X, Network, Target, CheckCircle2, BookOpen, TrendingUp, Globe, Leaf, Cpu, HelpCircle } from "lucide-react";
import Image from "next/image";
import { getCurrentUser, getAuthToken } from "@/lib/auth";
import { cacheManager } from "@/lib/cacheManager";
import { deductCredit } from "@/lib/credits";
import { getExtractorApiUrl } from "@/lib/extractor-url";
import { db } from "@/lib/firebase";
import { collection, query, orderBy, onSnapshot, doc, setDoc, addDoc, serverTimestamp } from "firebase/firestore";
import { getStorage, ref, uploadBytesResumable } from "firebase/storage";
import imageCompression from 'browser-image-compression';

interface XRayReaderProps {
  params: Promise<{
    subject: string;
  }>;
}

export default function XRayDynamicSubjectPage({ params }: XRayReaderProps) {
  const { subject } = use(params);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [parsedData, setParsedData] = useState<any | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [history, setHistory] = useState<any[]>([]);
  const [showSuccess, setShowSuccess] = useState(false);

  // Interactive Sentence-Level States
  const [isPageModalOpen, setIsPageModalOpen] = useState(false);
  const [pageRangeInput, setPageRangeInput] = useState("");
  const [activeSentence, setActiveSentence] = useState<any | null>(null);
  const [isSentenceModalOpen, setIsSentenceModalOpen] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState<"DEPTH" | "HISTORY" | "PRELIMS" | "CURRENT" | "REFERENCES">("DEPTH");
  const [isSentenceLoading, setIsSentenceLoading] = useState(false);

  // Dictionary States
  const [activeWord, setActiveWord] = useState<any | null>(null);
  const [isWordModalOpen, setIsWordModalOpen] = useState(false);

  // Ref to scroll to extracted text sheet
  const sheetRef = useRef<HTMLDivElement>(null);

  // Capitalize subject dynamically
  const displaySubject = subject.charAt(0).toUpperCase() + subject.slice(1);

  // Clear states when switching between different agents/subjects to prevent stale overlays
  useEffect(() => {
    setParsedData(null);
    setSelectedFile(null);
    setFilePreview(null);
    setShowSuccess(false);
    setPageRangeInput("");
    setActiveSentence(null);
    setIsSentenceModalOpen(false);
    setActiveWord(null);
    setIsWordModalOpen(false);
    setIsSentenceLoading(false);
  }, [subject]);

  // Dynamic tab configuration based on active subject/agent
  const getHistoryTabConfig = () => {
    const s = subject.toLowerCase();
    if (s === "polity") {
      return { icon: <BookOpen className="w-3.5 h-3.5" />, label: "Polity Static" };
    }
    if (s === "economy") {
      return { icon: <TrendingUp className="w-3.5 h-3.5" />, label: "Economy Static" };
    }
    if (s === "geography") {
      return { icon: <Globe className="w-3.5 h-3.5" />, label: "Geography Static" };
    }
    if (s === "environment") {
      return { icon: <Leaf className="w-3.5 h-3.5" />, label: "Environment Static" };
    }
    if (s === "science") {
      return { icon: <Cpu className="w-3.5 h-3.5" />, label: "Science Static" };
    }
    return { icon: <History className="w-3.5 h-3.5" />, label: "History" };
  };

  const getHistoryHeaderLabel = () => {
    const s = subject.toLowerCase();
    if (s === "polity") return "Constitutional Evolution & Static Linkages";
    if (s === "economy") return "Economic Background & Static Linkages";
    if (s === "geography") return "Geographical Context & Static Linkages";
    if (s === "environment") return "Environmental Context & Static Linkages";
    if (s === "science") return "Scientific Background & Static Linkages";
    return "Historical Background & Static Linkages";
  };

  // Real-time Active X-Ray Session Sync Helper
  const syncActiveSession = async (payload: any) => {
    try {
      const user = await getCurrentUser();
      if (user) {
        const activeRef = doc(db, "users", user.uid, "xray_active_session", displaySubject.toLowerCase());
        await setDoc(activeRef, {
          subject: displaySubject,
          documentTitle: payload?.document_title || "Document Analysis",
          payload: payload,
          updatedAt: serverTimestamp(),
          updatedBy: "web"
        });
      }
    } catch (err) {
      console.warn("Active session sync error:", err);
    }
  };

  // Load Real-time Firebase Extraction History & Active Session Sync
  useEffect(() => {
    let unsubHistory = () => { };
    let unsubActive = () => { };

    const loadHistoryAndSession = async () => {
      const user = await getCurrentUser();
      if (user) {
        // 1. History SWR Cache
        cacheManager.get<any[]>(`xray_history_${user.uid}_${displaySubject}`).then(cached => {
          if (cached && cached.length > 0) setHistory(cached);
        });

        // 2. Real-time History Listener
        const q = query(collection(db, "users", user.uid, "xray_history"), orderBy("createdAt", "desc"));
        unsubHistory = onSnapshot(q, (snap) => {
          const docs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
          const filtered = docs.filter((d: any) => d.subject === displaySubject);
          setHistory(filtered);
          cacheManager.set(`xray_history_${user.uid}_${displaySubject}`, filtered);
        });

        // 3. Real-time Active Session Sync across Web & Mobile
        const activeDocRef = doc(db, "users", user.uid, "xray_active_session", displaySubject.toLowerCase());
        unsubActive = onSnapshot(activeDocRef, (docSnap) => {
          if (docSnap.exists()) {
            const data = docSnap.data();
            if (data && data.payload) {
              setParsedData(data.payload);
              setShowSuccess(true);
              if (data.payload.activeSentence !== undefined) {
                setActiveSentence(data.payload.activeSentence);
                setIsSentenceModalOpen(!!data.payload.activeSentence);
                if (data.payload.activeSubTab) {
                  const tab = data.payload.activeSubTab === "STATIC" ? "HISTORY" : data.payload.activeSubTab;
                  setActiveSubTab(tab);
                }
              }
              if (data.payload.activeWord !== undefined) {
                setActiveWord(data.payload.activeWord);
                setIsWordModalOpen(!!data.payload.activeWord);
              }
            } else if (data && data.payload === null) {
              setParsedData(null);
              setSelectedFile(null);
              setFilePreview(null);
              setShowSuccess(false);
              setActiveSentence(null);
              setIsSentenceModalOpen(false);
              setActiveWord(null);
              setIsWordModalOpen(false);
            }
          }
        });
      }
    };

    loadHistoryAndSession();
    return () => {
      unsubHistory();
      unsubActive();
    };
  }, [displaySubject]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      let file = e.target.files[0];

      if (file.type === "application/pdf" && file.size > 100 * 1024 * 1024) {
        alert("Architecture Limit: Maximum allowed PDF size is 100MB. Please upload a smaller snippet or page.");
        return;
      }

      if (file.type.startsWith("image/")) {
        try {
          const options = {
            maxSizeMB: 1,
            maxWidthOrHeight: 1920,
            useWebWorker: true
          };
          file = await imageCompression(file, options) as File;
        } catch (error) {
          console.warn("Client-side Image compression failed, proceeding with original:", error);
        }
      }

      setSelectedFile(file);
      setParsedData(null);
      setShowSuccess(false);

      if (file.type.startsWith("image/")) {
        const reader = new FileReader();
        reader.onloadend = () => {
          setFilePreview(reader.result as string);
        };
        reader.readAsDataURL(file);
      } else {
        setFilePreview(null);
      }
    }
  };

  const triggerCrewAIEngine = async () => {
    if (!selectedFile) return;
    setIsUploading(true);
    setParsedData(null);
    setShowSuccess(false);

    try {
      const user = await getCurrentUser();
      if (!user) {
        alert("Secure User Token missing. Please reload your dashboard.");
        setIsUploading(false);
        return;
      }
      const userId = user.uid;

      // File-Level Extraction Cache Key
      const fileCacheKey = `xray_file_web_analysis_${userId}_${selectedFile.name}_${selectedFile.size}_${displaySubject}`;
      const cachedData = await cacheManager.get<any>(fileCacheKey);
      if (cachedData) {
        // Cache-bust: if cached data has no blue_highlights, it's stale — delete and re-process
        const hasValidBlues = Array.isArray(cachedData.blue_highlights) && cachedData.blue_highlights.length > 0;
        if (!hasValidBlues) {
          await cacheManager.remove(fileCacheKey);
          console.log("[X-Ray Cache] Stale cache (empty blue_highlights) cleared. Re-processing fresh.");
        } else {
          console.log("[X-Ray Cache] Serving from cache. blue_highlights:", JSON.stringify(cachedData.blue_highlights));
          setParsedData(cachedData);
          if (!cachedData.sentences) {
            setIsDrawerOpen(true);
          } else {
            setShowSuccess(true);
          }
          setIsUploading(false);
          return;
        }
      }

      try {
        await deductCredit(userId, 5, `X-Ray Reading Analysis (${displaySubject})`);
      } catch (err: any) {
        setIsUploading(false);
        if (err.message === "INSUFFICIENT_CREDITS") {
          alert("Insufficient AI Credits. Please purchase more credits in the Billing Panel.");
        } else {
          alert("Credit ledger transaction failure.");
        }
        return;
      }

      // Direct Extractor Microservice Processing
      const token = await getAuthToken().catch(() => null);
      const formData = new FormData();
      formData.append("file", selectedFile);
      if (subject) formData.append("subject", subject);
      if (pageRangeInput && pageRangeInput.trim()) {
        formData.append("pages", pageRangeInput.trim());
      }
      formData.append("force_refresh", "true"); // Bypass backend SHA-256 disk cache for re-testing

      // Use NEXT_PUBLIC_API_URL to construct the direct Python API URL.
      // Fallback to localhost if not set (for local dev without .env).
      const baseUrl = getExtractorApiUrl();
      const directUrl = `${baseUrl.replace(/\/+$/, '')}/xray/process-file`;

      const res = await fetch(directUrl, {
        method: "POST",
        headers: {
          ...(token ? { "Authorization": `Bearer ${token}` } : { "Authorization": "Bearer dev-bypass-token" }),
        },
        body: formData,
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || errJson.detail || "X-Ray Processing Error");
      }

      const data = await res.json();

      if (data) {
        // DEBUG: Log exactly what backend returns for highlights
        console.log("[X-Ray Debug] blue_highlights:", JSON.stringify(data.blue_highlights));
        console.log("[X-Ray Debug] yellow_highlights:", JSON.stringify(data.yellow_highlights));
        console.log("[X-Ray Debug] dictionary:", JSON.stringify(data.dictionary));
        
        setParsedData(data);
        cacheManager.set(fileCacheKey, data, 7 * 24 * 60 * 60 * 1000);
        syncActiveSession(data);

        // Save to Firebase History
        try {
          const historyRef = collection(db, "users", userId, "xray_history");
          await addDoc(historyRef, {
            subject: displaySubject,
            sentenceExtracted: data.document_title || "Full Document Extraction",
            payload: data,
            matchFound: false,
            createdAt: serverTimestamp()
          });
        } catch (err) {
          console.error("Firebase history write failed:", err);
        }

        if (!data.sentences) {
          setIsDrawerOpen(true);
        } else {
          setIsDrawerOpen(false);
          setShowSuccess(true);
          setTimeout(() => {
            sheetRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
          }, 300);
          setTimeout(() => setShowSuccess(false), 5000);
        }
      }
    } catch (e: any) {
      console.error(e);
      alert(e.message || "Network Error pinging Agent Interface.");
    } finally {
      setIsUploading(false);
    }
  };

  const openHistoryItem = (itemPayload: any) => {
    setParsedData(itemPayload);
    syncActiveSession(itemPayload);
    if (itemPayload && !itemPayload.sentences) {
      setIsDrawerOpen(true);
    }
  };

  const handleExecuteClick = () => {
    if (selectedFile?.type === "application/pdf") {
      setIsPageModalOpen(true);
    } else {
      triggerCrewAIEngine();
    }
  };

  // Pre-compute ONCE which sentence index each dictionary word should be highlighted in.
  // This is stable across re-renders so blue words never vanish when modals open.
  const wordHighlightMap = useMemo(() => {
    // Map: sentenceIndex -> array of word keys to highlight in that sentence
    const map = new Map<number, string[]>();
    if (!parsedData?.sentences || !parsedData?.dictionary) return map;
    const seenWords = new Set<string>();
    parsedData.sentences.forEach((sentObj: any, idx: number) => {
      const wordsHere: string[] = [];
      parsedData.dictionary.forEach((d: any) => {
        const key = d.word.toLowerCase();
        if (!seenWords.has(key)) {
          const escaped = d.word.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
          const rx = new RegExp(`\\b${escaped}\\b`, 'i');
          if (rx.test(sentObj.text || '')) {
            seenWords.add(key);
            wordsHere.push(key);
          }
        }
      });
      if (wordsHere.length > 0) map.set(idx, wordsHere);
    });
    return map;
  }, [parsedData]);

  const renderSentenceWithWords = (sentObj: any, sentIdx: number) => {
    const text = sentObj.text || '';
    if (!parsedData?.dictionary?.length) return text;

    // Only highlight words that belong to THIS sentence index
    const wordsForThisSentence = wordHighlightMap.get(sentIdx);
    if (!wordsForThisSentence || wordsForThisSentence.length === 0) return text;

    const dictWords = parsedData.dictionary.filter((d: any) =>
      wordsForThisSentence.includes(d.word.toLowerCase())
    ).sort((a: any, b: any) => b.word.length - a.word.length);

    const escapedWords = dictWords.map((d: any) => d.word.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&'));
    const regex = new RegExp(`\\b(${escapedWords.join('|')})\\b`, 'gi');
    const parts = text.split(regex);
    if (parts.length === 1) return text;

    return parts.map((part: string, i: number) => {
      const matchedWord = dictWords.find((d: any) => d.word.toLowerCase() === part.toLowerCase());
      if (matchedWord) {
        return (
          <span
            key={i}
            onClick={(e) => {
              e.stopPropagation();
              setActiveWord(matchedWord);
              setIsWordModalOpen(true);
            }}
            className="text-sky-600 font-bold bg-sky-50 px-1 rounded hover:bg-sky-100 cursor-pointer underline transition-all duration-150 inline-block mx-0.5"
            title={`Dictionary: ${matchedWord.word}`}
          >
            {part}
          </span>
        );
      }
      return part;
    });
  };

  // Parse inline markdown: **bold**, *italic*, `code`
  function InteractiveMCQCard({
    idx,
    questionText,
    options,
    answerText,
    explanationText,
    parseInline
  }: {
    idx: number;
    questionText: string;
    options: { letter: string; text: string }[];
    answerText: string;
    explanationText: string;
    parseInline: (t: string) => any;
  }) {
    const [selectedOption, setSelectedOption] = useState<string | null>(null);
    const [showAnswer, setShowAnswer] = useState<boolean>(false);

    const correctLetterMatch = answerText.match(/\b([A-D])\b/i) || answerText.match(/[\(\[]?([A-D])[\)\]\.]/i);
    const correctLetter = correctLetterMatch ? correctLetterMatch[1].toUpperCase() : null;

    const handleSelectOption = (letter: string) => {
      setSelectedOption(letter);
      setShowAnswer(true);
    };

    return (
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm hover:shadow-md transition-all duration-200">
        {/* Question Header */}
        <div className="bg-slate-50 px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-4">
          <div className="flex gap-3 items-start">
            <span className="bg-indigo-600 text-white text-xs font-black px-2.5 py-1 rounded-lg flex-shrink-0">
              Q{idx + 1}
            </span>
            <p className="font-bold text-slate-800 text-sm md:text-[15px] leading-relaxed">
              {parseInline(questionText)}
            </p>
          </div>
        </div>

        {/* Options List */}
        {options.length > 0 && (
          <div className="px-6 py-4 bg-white grid grid-cols-1 gap-2.5">
            {[...(options || [])].sort((a, b) => (a.letter || "").localeCompare(b.letter || "")).map((opt, oi) => {
              const isSelected = selectedOption === opt.letter;
              const isCorrect = correctLetter && opt.letter === correctLetter;

              let btnStyle = "bg-slate-50 hover:bg-indigo-50/50 border-slate-200 text-slate-700 hover:border-indigo-300";
              let badgeStyle = "bg-slate-200 text-slate-700";

              if (showAnswer) {
                if (isCorrect) {
                  btnStyle = "bg-emerald-50 border-emerald-500 text-emerald-900 font-semibold ring-2 ring-emerald-200";
                  badgeStyle = "bg-emerald-600 text-white font-bold";
                } else if (isSelected && !isCorrect) {
                  btnStyle = "bg-rose-50 border-rose-400 text-rose-900 ring-2 ring-rose-200";
                  badgeStyle = "bg-rose-600 text-white font-bold";
                }
              } else if (isSelected) {
                btnStyle = "bg-indigo-50 border-indigo-400 text-indigo-900 ring-2 ring-indigo-200";
                badgeStyle = "bg-indigo-600 text-white";
              }

              return (
                <button
                  key={oi}
                  type="button"
                  onClick={() => handleSelectOption(opt.letter)}
                  className={`w-full text-left justify-start flex gap-3 items-start border rounded-xl px-4 py-3 transition-all duration-150 cursor-pointer ${btnStyle}`}
                >
                  <span className={`text-xs font-black w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 transition-colors ${badgeStyle}`}>
                    {opt.letter}
                  </span>
                  <span className="text-sm md:text-[14.5px] leading-relaxed font-medium pt-0.5 text-left flex-1">
                    {parseInline(opt.text)}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Show Answer Toggle / Answer & Explanation Box */}
        {(answerText || explanationText) && (
          <div className="px-6 py-4 bg-slate-50 border-t border-slate-100">
            {!showAnswer ? (
              <button
                type="button"
                onClick={() => setShowAnswer(true)}
                className="text-xs font-bold text-indigo-600 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-4 py-2 rounded-xl transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <HelpCircle className="w-3.5 h-3.5" /> Reveal Correct Answer & Explanation
              </button>
            ) : (
              <div className="space-y-3">
                {answerText && (
                  <div className="flex items-center gap-2 font-bold text-sm bg-emerald-50 border border-emerald-200 px-4 py-2.5 rounded-xl text-emerald-900 shadow-xs">
                    <span className="bg-emerald-600 text-white text-[10px] uppercase font-black px-1.5 py-0.5 rounded">
                      Correct Answer
                    </span>
                    <span>{parseInline(answerText)}</span>
                  </div>
                )}
                {explanationText && (
                  <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
                    <p className="text-xs font-black text-slate-400 uppercase tracking-wider mb-1">Explanation</p>
                    <p className="text-slate-600 text-sm leading-relaxed italic">
                      {parseInline(explanationText)}
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  const parseInline = (text: string): React.ReactNode[] => {
    if (!text) return [];
    const parts: React.ReactNode[] = [];
    const rx = /\*\*(.+?)\*\*|\*(.+?)\*|`(.+?)`/g;
    let last = 0;
    let m: RegExpExecArray | null;
    let ki = 0;
    while ((m = rx.exec(text)) !== null) {
      if (m.index > last) parts.push(text.slice(last, m.index));
      if (m[1] !== undefined) parts.push(<strong key={ki++} className="font-black text-slate-900">{m[1]}</strong>);
      else if (m[2] !== undefined) parts.push(<em key={ki++} className="italic text-slate-600">{m[2]}</em>);
      else if (m[3] !== undefined) parts.push(<code key={ki++} className="bg-slate-100 text-indigo-700 px-1 rounded text-xs font-mono">{m[3]}</code>);
      last = m.index + m[0].length;
    }
    if (last < text.length) parts.push(text.slice(last));
    return parts;
  };

  // Render Prelims MCQs — handles any AI output format robustly and builds interactive MCQ cards
  const renderPrelims = (text: string) => {
    if (!text) return <p className="text-slate-400 italic">No questions generated.</p>;

    // Split text into individual question blocks.
    const raw = text.replace(/\r\n/g, '\n');
    const splitter = /(?=(?:^|\n|\s{2,})(?:Q(?:uestion)?[\s.]?\d+[.:)]|\d{1,2}[.):]\s))/gi;
    let blocks = raw.split(splitter).map(s => s.trim()).filter(s => s.length > 15);

    // Fallback if no question prefixes match
    if (blocks.length <= 1) {
      blocks = raw.split(/(?=[A-Z][^.!?]+\?\s*(?:\n|\(a\)|a\)|A\)| a\.))/g)
        .map(s => s.trim()).filter(s => s.length > 15);
    }

    if (blocks.length === 0) {
      return (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 text-slate-700 text-sm whitespace-pre-line">
          {raw}
        </div>
      );
    }

    return (
      <div className="space-y-6">
        {blocks.map((block, idx) => {
          const answerSplitter = /(?=\b(?:Answer|Correct(?:\s+(?:Answer|Option))?|Key)\s*[:\-]\s*)/i;
          const [beforeAns, afterAns] = block.split(answerSplitter);

          let answerText = "";
          let explanationText = "";

          if (afterAns) {
            const explanationSplitter = /(?=\b(?:Explanation)\s*[:\-]\s*)/i;
            const [ansPart, expPart] = afterAns.split(explanationSplitter);
            answerText = ansPart ? ansPart.replace(/^(?:Answer|Correct(?:\s+(?:Answer|Option))?|Key)\s*[:\-]\s*/i, '').trim() : "";
            explanationText = expPart ? expPart.replace(/^(?:Explanation)\s*[:\-]\s*/i, '').trim() : "";
          }

          const optionSplitter = /(?=\([a-dA-D]\)\s)|(?=(?:^|\n)\s*[a-dA-D][\).]\s)/gm;
          const optionParts = beforeAns.split(optionSplitter).map(s => s.trim()).filter(Boolean);

          let questionText = block;
          const options: { letter: string; text: string }[] = [];

          if (optionParts.length > 0) {
            questionText = optionParts[0].replace(/^(?:Q(?:uestion)?[\s.]?\d+[.:)]|\d{1,2}[.):]\s*)/i, '').trim();
            optionParts.slice(1).forEach((optStr) => {
              const match = optStr.match(/^[\(\[]?([a-dA-D])[\)\]\.\s:]+(.*)$/i);
              if (match) {
                options.push({
                  letter: match[1].toUpperCase(),
                  text: match[2].trim()
                });
              } else {
                options.push({
                  letter: "•",
                  text: optStr
                });
              }
            });
            options.sort((a, b) => a.letter.localeCompare(b.letter));
          }

          return (
            <InteractiveMCQCard
              key={idx}
              idx={idx}
              questionText={questionText}
              options={options}
              answerText={answerText}
              explanationText={explanationText}
              parseInline={parseInline}
            />
          );
        })}
      </div>
    );
  };



  // Pre-process MCQ text: inject newlines before question/option/answer patterns
  // so renderReadableText can format them as lists instead of a paragraph blob
  const formatMCQText = (text: string): string => {
    if (!text) return '';
    let t = text;
    // Newline before question numbers: Q1., Q 1., Question 1:, 1., 1), **1.** etc
    t = t.replace(/(?<!^)(?:\s)(?=(?:Q(?:uestion)?\s*\.?\s*)?\d{1,2}[.):\s])/gi, '\n');
    // Newline before lettered options: (a), (b), a), b), A., B., (A), a. etc
    t = t.replace(/(?<!^)\s(?=\(?[a-dA-D][).:]\s)/g, '\n');
    // Newline before Answer/Correct/Key/Explanation labels
    t = t.replace(/(?<!^)\s(?=(?:Answer|Correct(?:\s+(?:Answer|Option))?|Key|Explanation)\s*[:\-])/gi, '\n');
    // Collapse multiple newlines
    t = t.replace(/\n{3,}/g, '\n\n');
    return t;
  };

  // Render any text content — supports **bold**, *italic*, bullet/numbered lists, headers, blockquotes
  const renderReadableText = (text: any) => {
    if (!text) return <p className="text-slate-400 italic">No information available.</p>;

    let strText = "";
    if (typeof text === "string") {
      strText = text;
    } else if (typeof text === "object") {
      strText = text.text || text.deep_dive || text.context_depth || text.history || text.current_affairs || JSON.stringify(text, null, 2);
    } else {
      strText = String(text);
    }

    if (!strText || !strText.trim()) {
      return <p className="text-slate-400 italic">No information available.</p>;
    }

    let lines = [];
    if (Array.isArray(text)) {
      lines = text.map(item => String(item));
    } else {
      lines = strText.split('\n');
    }

    return (
      <div className="space-y-3">
        {lines.map((line, i) => {
          const trimmed = line.trim();
          if (!trimmed) return <div key={i} className="h-1.5" />;

          // Heading: ### or ## or #
          if (/^#{1,3}\s/.test(trimmed)) {
            return (
              <p key={i} className="font-black text-slate-900 text-sm md:text-[15px] uppercase tracking-wider mt-4 mb-1.5 border-b border-indigo-100 pb-1 flex items-center gap-2">
                <span className="w-1.5 h-3.5 bg-indigo-600 rounded-full inline-block"></span>
                {trimmed.replace(/^#+\s/, '')}
              </p>
            );
          }

          // Blockquote: > ...
          if (/^>\s*/.test(trimmed)) {
            return (
              <div key={i} className="bg-indigo-50/60 border-l-4 border-indigo-500 px-4 py-2.5 rounded-r-xl my-2 text-slate-700 italic text-sm leading-relaxed">
                {parseInline(trimmed.replace(/^>\s*/, ''))}
              </div>
            );
          }

          // Bullet point: -, *, •, or ◆
          if (/^[-*•◆]\s/.test(trimmed)) {
            return (
              <div key={i} className="flex gap-2.5 items-start pl-1">
                <span className="text-indigo-500 mt-1 text-[10px] flex-shrink-0">◆</span>
                <p className="text-slate-700 leading-relaxed text-sm font-medium">{parseInline(trimmed.replace(/^[-*•◆]\s/, ''))}</p>
              </div>
            );
          }

          // Numbered list: 1., 2), etc.
          if (/^\d+[.):]\s/.test(trimmed)) {
            const num = trimmed.match(/^(\d+)/)?.[1];
            return (
              <div key={i} className="flex gap-2.5 items-start pl-1">
                <span className="text-white bg-indigo-600 font-black text-[10px] w-4 h-4 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5 shadow-xs">{num}</span>
                <p className="text-slate-700 leading-relaxed text-sm font-medium">{parseInline(trimmed.replace(/^\d+[.):] ?/, ''))}</p>
              </div>
            );
          }

          // Plain paragraph with inline markdown
          return <p key={i} className="text-slate-700 leading-relaxed text-sm font-normal">{parseInline(trimmed)}</p>;
        })}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-white p-6 md:p-10">
      <div className="w-full space-y-8">

        <header className="flex flex-col gap-2">
          <div className="flex items-center gap-4">
            <div className="bg-indigo-600 p-4 rounded-3xl shadow-lg shadow-indigo-200 ring-4 ring-white relative overflow-hidden">
              <div className="absolute top-0 right-0 w-8 h-8 bg-white/20 rounded-full blur-xl"></div>
              <Bot className="w-10 h-10 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="bg-indigo-100 text-indigo-700 uppercase tracking-widest text-[10px] font-black px-2 py-1 rounded border border-indigo-200">
                  Smart Scanner Tool
                </span>
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              </div>
              <h1 className="text-4xl font-black text-slate-900 tracking-tight">
                {displaySubject} X-Ray Matrix
              </h1>
              <p className="text-slate-500 font-medium mt-1">Upload a snapshot of any textbook page to receive an instant, highly detailed mentorship analysis.</p>
            </div>
          </div>
        </header>

        {/* Dynamic Instructional / Concept Module */}
        <section className="bg-gradient-to-br from-indigo-900 via-indigo-800 to-indigo-950 border border-white/10 rounded-3xl p-8 relative overflow-hidden text-white shadow-xl shadow-indigo-900/20">
          <div className="absolute top-0 right-[-10%] w-96 h-96 bg-indigo-500/20 rounded-full blur-3xl"></div>
          <div className="absolute bottom-0 left-[-10%] w-64 h-64 bg-sky-500/20 rounded-full blur-3xl"></div>

          <h2 className="text-lg font-black tracking-widest uppercase text-indigo-300 flex items-center gap-2 mb-4 relative z-10">
            <Info className="w-5 h-5 text-indigo-400" /> How to Use the X-Ray Reader
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 relative z-10 text-sm leading-relaxed text-indigo-100/80">
            <div className="space-y-4">
              <p className="font-bold text-white text-base">This tool is specifically designed to demystify complex paragraphs from your standard NCERT and Advanced UPSC textbooks.</p>
              <ul className="space-y-3 list-none">
                <li className="flex gap-3">
                  <ScanSearch className="w-5 h-5 text-indigo-400 flex-shrink-0" />
                  <span><strong className="text-white">Step 1: Capture Source Material.</strong> Simply take a clear smartphone photo of the exact book page you are reading, or isolate a snippet from a standard PDF document.</span>
                </li>
                <li className="flex gap-3">
                  <Database className="w-5 h-5 text-sky-400 flex-shrink-0" />
                  <span><strong className="text-white">Step 2: Intelligent Extraction.</strong> Our advanced semantic system will read the dense text perfectly and compare it dynamically against verified reference materials to find the exact context of what you are studying.</span>
                </li>
              </ul>
            </div>
            <div className="space-y-4 border-l-2 border-indigo-500/30 pl-6 border-dashed bg-white/5 rounded-2xl p-6 backdrop-blur-sm border-r border-y">
              <div className="flex items-center gap-2 text-rose-300 font-black mb-2 uppercase tracking-widest text-xs">
                <Wand2 className="w-4 h-4" /> The Master Mentor Concept
              </div>
              <p>Sometimes, textbook paragraphs lack broad context. The X-Ray Matrix engine connects static text to dynamic <strong>Current Affairs</strong>, dives deeply into the <strong>Historical Background</strong>, and generates actionable <strong>Prelims Practice</strong> questions.</p>
              <p>If explicit notes matching your snippet are missing from our centralized library, our highly advanced AI Assistant seamlessly steps in to comprehensively write the analysis from scratch, ensuring you never miss a study beat!</p>
            </div>
          </div>
        </section>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mt-8">
          {/* Upload Area */}
          <div className="bg-white border border-slate-200 shadow-sm rounded-3xl p-12 flex flex-col items-center justify-center text-center transition-all hover:bg-slate-50 hover:border-indigo-300 group">
            <div className="bg-slate-50 p-6 rounded-full mb-6 relative border border-slate-100 group-hover:bg-indigo-50 transition-colors">
              <div className="absolute -top-1 -right-1 bg-white p-1 rounded-full shadow-sm">
                <ImageIcon className="w-4 h-4 text-indigo-400" />
              </div>
              <UploadCloud className="w-12 h-12 text-slate-400 group-hover:text-indigo-500 transition-colors" />
            </div>

            <h3 className="text-2xl font-bold text-slate-800 mb-2">Deploy Source Material</h3>
            <p className="text-slate-500 max-w-sm mx-auto mb-8 font-medium">Accepts standard PDF references or photographic Camera Snippets (.jpg, .png)</p>

            <label className="relative cursor-pointer bg-slate-900 hover:bg-slate-800 transition-colors shadow-lg shadow-slate-900/20 text-white px-8 py-4 rounded-2xl font-bold flex items-center gap-2">
              <input type="file" accept="application/pdf,image/*" className="hidden" onChange={handleFileUpload} />
              {selectedFile ? selectedFile.name : "Select Image or PDF Document"}
            </label>

            {selectedFile && (
              <button
                onClick={handleExecuteClick}
                disabled={isUploading}
                className="mt-6 w-full max-w-xs bg-indigo-600 hover:bg-indigo-700 text-white px-12 py-4 rounded-2xl font-bold shadow-xl shadow-indigo-200 transition-all flex justify-center items-center gap-2 relative overflow-hidden"
              >
                {isUploading && <div className="absolute top-0 left-0 w-full h-full bg-indigo-700/50 animate-pulse"></div>}
                {isUploading ? <Loader2 className="w-5 h-5 animate-spin relative z-10" /> : <ScanSearch className="w-5 h-5 relative z-10" />}
                <span className="relative z-10">{isUploading ? "Constructing Matrix (-5 AI Credits)..." : "Execute Analysis"}</span>
              </button>
            )}
          </div>

          {/* Preview Area */}
          <div className="bg-slate-100 border border-slate-200 rounded-3xl p-8 flex flex-col items-center justify-center shadow-inner relative overflow-hidden h-[500px]">
            {filePreview ? (
              <div className="w-full h-full relative rounded-xl overflow-hidden border border-slate-200 bg-white shadow-sm">
                <div className="absolute top-4 left-4 bg-white/90 backdrop-blur px-3 py-1.5 rounded-lg text-xs font-bold text-indigo-600 shadow-sm flex items-center gap-2 z-10 border border-indigo-100">
                  <ScanSearch className="w-3 h-3 text-emerald-500" /> Target Isolated
                </div>
                <Image src={filePreview} alt="Target Document" fill className="object-contain p-4" />
              </div>
            ) : selectedFile && selectedFile.type === "application/pdf" ? (
              <div className="w-full h-full bg-white rounded-xl border border-slate-200 flex flex-col items-center justify-center text-slate-400 gap-4 shadow-sm relative overflow-hidden">
                <div className="absolute top-0 right-0 w-32 h-32 bg-slate-50 rounded-bl-full"></div>
                <FileText className="w-16 h-16 text-slate-300 relative z-10" />
                <span className="font-bold tracking-widest uppercase text-xs relative z-10">PDF Document Staged</span>
              </div>
            ) : (
              <div className="w-full h-full bg-white/50 rounded-xl border border-dashed border-slate-300 flex flex-col items-center justify-center text-slate-400 gap-4">
                <ImageIcon className="w-8 h-8 text-slate-300" />
                <span className="font-bold tracking-widest uppercase text-[10px] text-slate-400 text-center px-8">Image Preview Window</span>
              </div>
            )}
          </div>
        </div>

        {/* SUCCESS BANNER */}
        {showSuccess && (
          <div className="flex items-center gap-3 bg-emerald-50 border border-emerald-200 rounded-2xl px-6 py-4 shadow-sm animate-in fade-in duration-300">
            <CheckCircle2 className="w-6 h-6 text-emerald-500 flex-shrink-0" />
            <div>
              <p className="font-black text-emerald-800 text-sm">✅ Extraction Complete — Your X-Ray Analysis is Ready!</p>
              <p className="text-emerald-600 text-xs mt-0.5 font-medium">Scroll down to see the highlighted text sheet. Click any <span className="bg-yellow-100 border-b border-yellow-400 px-0.5">yellow sentence</span> for UPSC analysis or any <span className="text-sky-600 underline">blue word</span> for its meaning.</p>
            </div>
          </div>
        )}

        {/* STEP 3: Full-Width Extracted Text Sheet */}
        {parsedData && parsedData.sentences && (
          <div className="mt-6 scroll-mt-8" ref={sheetRef}>
            {/* Sheet Header */}
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-2xl font-black text-slate-800 flex items-center gap-3">
                  <BookOpen className="w-6 h-6 text-indigo-500" />
                  Extracted Text — Interactive Sheet
                </h3>
                <p className="text-slate-500 text-sm mt-1 font-medium">
                  Click any <span className="bg-yellow-100 border-b-2 border-yellow-400 px-1 rounded text-slate-800 font-bold">yellow sentence</span> for detailed UPSC analysis
                  &nbsp;·&nbsp; Click any <span className="text-sky-600 font-bold bg-sky-50 px-1 rounded underline">blue word</span> for dictionary meaning
                </p>
              </div>
              <button
                onClick={() => {
                  setParsedData(null);
                  setSelectedFile(null);
                  setFilePreview(null);
                  setPageRangeInput("");
                  setShowSuccess(false);
                  syncActiveSession(null);
                }}
                className="text-xs font-bold text-rose-500 hover:text-rose-600 bg-rose-50 px-4 py-2 rounded-xl border border-rose-100 transition-colors flex-shrink-0"
              >
                Reset
              </button>
            </div>

            {/* Newspaper Broadsheet Sheet Canvas — Matching Image 1 */}
            <PdfHighlightCanvas
              extractedText={parsedData.extracted_text || parsedData.plain_text || ""}
              documentTitle={parsedData.document_title || "How can States use disaster funds for heatwaves?"}
              sentences={parsedData.sentences}
              dictionary={parsedData.dictionary}
              yellowHighlights={parsedData.yellow_highlights}
              blueHighlights={parsedData.blue_highlights}
              onSentenceClick={async (sentObj) => {
                setActiveSentence(sentObj);
                setIsSentenceModalOpen(true);
                setActiveSubTab("DEPTH");
                syncActiveSession({
                  ...parsedData,
                  activeSentence: sentObj,
                  activeSubTab: "DEPTH",
                  activeWord: null,
                });

                const p = sentObj.payload;
                if (!p || (!p.deep_dive && !p.context_depth)) {
                  setIsSentenceLoading(true);
                  try {
                    const allSentences = [...(parsedData?.sentences || [])];
                    const sIdx = allSentences.findIndex((s: any) => s.text === sentObj.text);
                    let localWindow = "";

                    if (sIdx !== -1) {
                      const start = Math.max(0, sIdx - 3);
                      const end = Math.min(allSentences.length, sIdx + 4);
                      localWindow = allSentences.slice(start, end).map((s: any) => s.text).join(" ");
                    } else {
                      const fullText = parsedData?.extracted_text || parsedData?.plain_text || "";
                      const pos = fullText.indexOf(sentObj.text);
                      if (pos !== -1) {
                        const start = Math.max(0, pos - 400);
                        const end = Math.min(fullText.length, pos + sentObj.text.length + 400);
                        localWindow = fullText.slice(start, end);
                      } else {
                        localWindow = sentObj.text;
                      }
                    }

                    const heading = sentObj.section_heading || null;

                    const res = await fetch("/api/xray-query", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        sentence: sentObj.text,
                        subject: subject,
                        local_context: localWindow,
                        section_heading: heading
                      })
                    });

                    if (res.ok) {
                      const data = await res.json();
                      const updatedSent = { ...sentObj, payload: data };
                      setActiveSentence(updatedSent);
                      if (sIdx !== -1) {
                        allSentences[sIdx] = updatedSent;
                      } else {
                        allSentences.push(updatedSent);
                      }
                      setParsedData({ ...parsedData, sentences: [...allSentences] });
                      syncActiveSession({
                        ...parsedData,
                        sentences: [...allSentences],
                        activeSentence: updatedSent,
                        activeSubTab: "DEPTH",
                        activeWord: null,
                      });
                    }
                  } catch (fetchErr) {
                    console.error("On-demand X-Ray query error:", fetchErr);
                  } finally {
                    setIsSentenceLoading(false);
                  }
                }
              }}
              onWordClick={(wordObj) => {
                setActiveWord(wordObj);
                setIsWordModalOpen(true);
                syncActiveSession({
                  ...parsedData,
                  activeWord: wordObj,
                  activeSentence: null,
                });
              }}
            />
          </div>
        )}

        {/* Dynamic Firebase Ledger Subsystem */}
        <section className="pt-8 border-t border-slate-200">
          <h3 className="text-xl font-black text-slate-800 flex items-center gap-2 mb-6">
            <History className="w-6 h-6 text-indigo-500" />
            Historical Synthesis Cache
          </h3>

          {history.length === 0 ? (
            <div className="bg-slate-100 rounded-3xl p-12 text-center text-slate-500 font-medium flex flex-col items-center gap-4">
              <History className="w-12 h-12 text-slate-300" />
              <p>No historical {displaySubject} models mapped in your Firebase ledger yet.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {history
                .filter(item => {
                  const text = (item.sentenceExtracted || "").toLowerCase();
                  const sentences = item.payload?.sentences || [];
                  return !text.includes("does not contain") &&
                    !text.includes("failed") &&
                    !text.includes("fallback") &&
                    !text.includes("error") &&
                    sentences.length > 0;
                })
                .slice(0, 4)
                .map((item, idx) => (
                  <div key={item.id} className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm hover:shadow-lg transition-all flex flex-col group cursor-pointer hover:border-indigo-300" onClick={() => openHistoryItem(item.payload)}>
                    <div className="flex items-center justify-between mb-4">
                      <span className="text-[10px] font-black uppercase tracking-widest bg-slate-100 text-slate-500 px-2 py-1 rounded">
                        {item.createdAt ? new Date(item.createdAt.toDate()).toLocaleDateString() : 'Just Now'}
                      </span>
                      {item.matchFound ? (
                        <span className="text-emerald-500 text-[10px] font-black uppercase tracking-widest flex items-center gap-1"><Database className="w-3 h-3" />Library Match</span>
                      ) : (
                        <span className="text-fuchsia-500 text-[10px] font-black uppercase tracking-widest flex items-center gap-1"><Wand2 className="w-3 h-3" />Deep AI Synthesis</span>
                      )}
                    </div>

                    <h4 className="text-sm font-black text-slate-800 mb-2 italic line-clamp-2 leading-relaxed">
                      "{(item.sentenceExtracted || 'Uploaded Payload').replace(/[*#_`]/g, '')}"
                    </h4>

                    {item.payload?.sentences ? (
                      <div className="flex flex-col gap-3 mb-6">
                        <p className="text-xs text-slate-500 line-clamp-2 leading-snug font-medium">
                          {(item.payload.extracted_text || "Document content extracted and processed successfully by the Deep AI Engine.").replace(/[*#_`]/g, '').substring(0, 180)}
                        </p>

                        <div className="flex items-center gap-2">
                          <span className="bg-yellow-100 text-yellow-800 text-[10px] font-bold px-2 py-1 rounded-md flex items-center gap-1 shadow-sm">
                            <Target className="w-3 h-3" />
                            {item.payload.yellow_highlights?.length || 0} Key Insights
                          </span>
                          <span className="bg-blue-100 text-blue-800 text-[10px] font-bold px-2 py-1 rounded-md flex items-center gap-1 shadow-sm">
                            <BookOpen className="w-3 h-3" />
                            {item.payload.dictionary?.length || 0} Dictionary Terms
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="mb-6"></div>
                    )}

                    <div className="mt-auto pt-4 border-t border-slate-50">
                      <span className="text-xs font-bold text-indigo-600 group-hover:text-indigo-500 flex items-center gap-1">
                        Re-Launch {item.payload?.sentences ? "Interactive View" : "Drawer"} &rarr;
                      </span>
                    </div>
                  </div>
                ))}
            </div>
          )}
        </section>
      </div>

      <XrayDrawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        targetSentence="Historical X-Ray Verification Matrix"
        externalData={parsedData}
        subject={subject}
      />

      {/* PDF Page Selection Modal */}
      {isPageModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[150] flex items-center justify-center p-4" onClick={() => setIsPageModalOpen(false)}>
          <div className="bg-white rounded-3xl p-8 max-w-md w-full shadow-2xl border border-slate-100 relative overflow-hidden animate-in fade-in zoom-in duration-200" onClick={e => e.stopPropagation()}>
            <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none"></div>
            <h3 className="text-2xl font-black text-slate-800 mb-2 flex items-center gap-2">
              <FileText className="w-6 h-6 text-indigo-600" />
              Specify Pages Target
            </h3>
            <p className="text-slate-500 text-sm mb-6 font-medium">
              Enter the exact page numbers you want to extract and analyze with X-Ray. (Leave blank to process the whole document)
            </p>
            <input
              type="text"
              value={pageRangeInput}
              onChange={(e) => setPageRangeInput(e.target.value)}
              placeholder="e.g. 5-7, 10, or leave empty"
              className="w-full px-4 py-3 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium text-slate-700 placeholder-slate-400 mb-6 bg-slate-50"
            />
            <div className="flex gap-4">
              <button
                onClick={() => {
                  setIsPageModalOpen(false);
                  setSelectedFile(null);
                }}
                className="flex-1 py-3 bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold rounded-xl transition-all"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  setIsPageModalOpen(false);
                  triggerCrewAIEngine();
                }}
                className="flex-1 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl transition-all shadow-lg shadow-indigo-200"
              >
                Proceed
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sentence Analysis Pop-up Modal */}
      {isSentenceModalOpen && activeSentence && (
        <div
          className="fixed inset-0 bg-slate-900/70 backdrop-blur-sm z-[200] flex items-center justify-center p-4"
          onClick={() => { setIsSentenceModalOpen(false); setActiveSentence(null); if (parsedData) syncActiveSession({ ...parsedData, activeSentence: null }); }}
        >
          <div
            className="bg-white rounded-3xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-100 relative animate-in fade-in zoom-in duration-200"
            onClick={e => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50 rounded-t-3xl relative overflow-hidden flex-shrink-0">
              <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none"></div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-indigo-500 animate-pulse"></span>
                  <h3 className="text-xl font-black text-slate-900 tracking-tight">
                    UPSC Sentence X-Ray
                  </h3>
                  {parsedData?.document_title && (
                    <span className="bg-indigo-100/90 text-indigo-700 text-[11px] font-bold px-2.5 py-0.5 rounded-lg border border-indigo-200 max-w-[220px] md:max-w-[320px] truncate shadow-xs" title={parsedData.document_title}>
                      📄 {parsedData.document_title}
                    </span>
                  )}
                </div>
                <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Master Mentor Synthesis &amp; Static Linkages</p>
              </div>
              <button
                onClick={() => { setIsSentenceModalOpen(false); setActiveSentence(null); if (parsedData) syncActiveSession({ ...parsedData, activeSentence: null }); }}
                className="p-2 bg-white rounded-full hover:bg-rose-50 hover:text-rose-500 transition-colors shadow-sm border border-slate-100 z-10"
              >
                <X className="w-5 h-5 text-slate-600" />
              </button>
            </div>

            {/* Sentence Quote Block */}
            <div className="px-6 py-4 bg-indigo-900 text-white flex-shrink-0">
              <span className="text-[10px] font-black tracking-widest text-indigo-300 uppercase mb-1 block">Selected Sentence</span>
              <p className="text-indigo-50 font-serif leading-relaxed italic text-sm md:text-base">
                &quot;{activeSentence.text}&quot;
              </p>
            </div>

            {/* Tab Navigation */}
            <div className="flex px-4 pt-3 gap-1 border-b border-slate-100 overflow-x-auto flex-shrink-0 bg-white">
              {([
                { key: "DEPTH", icon: <Network className="w-3.5 h-3.5" />, label: "Context Depth" },
                { key: "HISTORY", icon: getHistoryTabConfig().icon, label: getHistoryTabConfig().label },
                { key: "PRELIMS", icon: <Target className="w-3.5 h-3.5" />, label: "Prelims MCQs" },
                { key: "CURRENT", icon: <Bot className="w-3.5 h-3.5" />, label: "Current Affairs" },
                { key: "REFERENCES", icon: <FileText className="w-3.5 h-3.5" />, label: "References" },
              ] as const).map(tab => (
                <button
                  key={tab.key}
                  onClick={() => {
                    setActiveSubTab(tab.key);
                    if (parsedData && activeSentence) {
                      syncActiveSession({
                        ...parsedData,
                        activeSentence,
                        activeSubTab: tab.key === "HISTORY" ? "STATIC" : tab.key
                      });
                    }
                  }}
                  className={`pb-2.5 px-3 font-bold text-xs tracking-wide transition-colors relative whitespace-nowrap flex items-center gap-1.5 rounded-t-lg ${activeSubTab === tab.key
                      ? "text-indigo-600 bg-indigo-50"
                      : "text-slate-400 hover:text-slate-600"
                    }`}
                >
                  {tab.icon}{tab.label}
                  {activeSubTab === tab.key && <div className="absolute bottom-0 left-0 w-full h-[2px] bg-indigo-600 rounded-t-full" />}
                </button>
              ))}
            </div>
            {isSentenceLoading ? (
              <div className="flex-1 flex flex-col items-center justify-center p-12 min-h-[220px] text-slate-400 space-y-3 bg-white rounded-b-3xl">
                <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
                <p className="text-xs font-bold text-slate-600 tracking-wide uppercase">Synthesizing Dual-Grounded X-Ray Insights...</p>
              </div>
            ) : (() => {
              const p = activeSentence?.payload || activeSentence || {};
              const deepText = p.deep_dive || p.context_depth || parsedData?.deep_dive;
              const historyText = p.history || parsedData?.history;
              const prelimsText = p.prelims_practice || parsedData?.prelims_practice;
              const currentText = p.current_affairs || parsedData?.current_affairs;
              const refText = p.references || parsedData?.references;

              return (
                <div className="flex-1 overflow-y-auto p-6 min-h-[200px] bg-white rounded-b-3xl">
                  {activeSubTab === "DEPTH" && (
                    <div className="animate-in fade-in duration-200 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-indigo-100">
                        <h4 className="text-xs font-black text-indigo-700 uppercase tracking-widest flex items-center gap-2">
                          <Network className="w-3.5 h-3.5" /> Contextual Depth &amp; Analytical Breakdown
                        </h4>
                        <span className="bg-indigo-100 text-indigo-700 text-[10px] font-bold px-2.5 py-0.5 rounded-full border border-indigo-200">
                          Cross-Source Deep Synthesis
                        </span>
                      </div>
                      {renderReadableText(deepText)}
                    </div>
                  )}
                  {activeSubTab === "HISTORY" && (
                    <div className="animate-in fade-in duration-200 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-amber-100">
                        <h4 className="text-xs font-black text-amber-700 uppercase tracking-widest flex items-center gap-2">
                          {getHistoryTabConfig().icon} {getHistoryHeaderLabel()}
                        </h4>
                        <span className="bg-amber-100 text-amber-800 text-[10px] font-bold px-2.5 py-0.5 rounded-full border border-amber-200">
                          Static Foundations &amp; Authorities
                        </span>
                      </div>
                      {renderReadableText(historyText)}
                    </div>
                  )}
                  {activeSubTab === "PRELIMS" && (
                    <div className="animate-in fade-in duration-200 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-amber-100">
                        <h4 className="text-xs font-black text-amber-800 uppercase tracking-widest flex items-center gap-2">
                          <Target className="w-3.5 h-3.5" /> Expected Prelims MCQ (1 Question)
                        </h4>
                        <span className="bg-amber-100 text-amber-800 text-[10px] font-bold px-2.5 py-0.5 rounded-full border border-amber-200">
                          Statement-Based Active Recall
                        </span>
                      </div>
                      <InteractiveMCQList rawInput={prelimsText} />
                    </div>
                  )}
                  {activeSubTab === "CURRENT" && (
                    <div className="animate-in fade-in duration-200 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-sky-100">
                        <h4 className="text-xs font-black text-sky-700 uppercase tracking-widest flex items-center gap-2">
                          <Bot className="w-3.5 h-3.5" /> Recent Current Affairs &amp; Daily CA Matches
                        </h4>
                        <div className="flex items-center gap-1.5 text-[10px] font-bold">
                          <span className="bg-sky-100 text-sky-700 px-2.5 py-0.5 rounded-full border border-sky-200">
                            📰 Daily News &amp; PIB
                          </span>
                          <span className="bg-indigo-100 text-indigo-700 px-2.5 py-0.5 rounded-full border border-indigo-200">
                            ✍️ Editorial Blogs
                          </span>
                        </div>
                      </div>
                      {renderReadableText(currentText)}
                    </div>
                  )}
                  {activeSubTab === "REFERENCES" && (
                    <div className="animate-in fade-in duration-200 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-emerald-100">
                        <h4 className="text-xs font-black text-emerald-700 uppercase tracking-widest flex items-center gap-2">
                          <FileText className="w-3.5 h-3.5" /> References &amp; External Materials
                        </h4>
                        <span className="bg-emerald-100 text-emerald-800 text-[10px] font-bold px-2.5 py-0.5 rounded-full border border-emerald-200">
                          Authoritative Citations &amp; Reports
                        </span>
                      </div>
                      {renderReadableText(refText)}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* Dictionary Definition Pop-up Modal */}
      {isWordModalOpen && activeWord && (
        <div
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[250] flex items-center justify-center p-4"
          onClick={() => { setIsWordModalOpen(false); setActiveWord(null); if (parsedData) syncActiveSession({ ...parsedData, activeWord: null }); }}
        >
          <div className="bg-white rounded-3xl p-8 max-w-md w-full shadow-2xl border border-slate-100 relative overflow-hidden animate-in fade-in zoom-in duration-200" onClick={e => e.stopPropagation()}>
            <div className="absolute top-0 right-0 w-32 h-32 bg-sky-500/10 rounded-full blur-3xl pointer-events-none"></div>

            <div className="flex items-center justify-between border-b pb-3 mb-4">
              <h4 className="text-xl font-black text-slate-800 flex items-center gap-2">
                <Bot className="w-5 h-5 text-sky-500" />
                UPSC Dictionary
              </h4>
              <button
                onClick={() => { setIsWordModalOpen(false); setActiveWord(null); if (parsedData) syncActiveSession({ ...parsedData, activeWord: null }); }}
                className="p-1.5 hover:bg-slate-100 rounded-full transition-colors"
              >
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>

            <div className="space-y-3">
              <span className="text-xs font-black tracking-widest text-sky-600 uppercase">Term</span>
              <h5 className="text-2xl font-bold text-slate-900 leading-tight">{activeWord.word}</h5>

              <span className="text-xs font-black tracking-widest text-slate-400 uppercase pt-2 block">Definition &amp; Meaning</span>
              <p className="text-slate-700 leading-relaxed font-medium text-sm bg-slate-50 p-4 rounded-xl border border-slate-100">
                {activeWord.meaning}
              </p>
            </div>

            <button
              onClick={() => { setIsWordModalOpen(false); setActiveWord(null); if (parsedData) syncActiveSession({ ...parsedData, activeWord: null }); }}
              className="mt-6 w-full py-3 bg-sky-600 hover:bg-sky-700 text-white font-bold rounded-xl transition-all shadow-lg shadow-sky-200"
            >
              Close Definition
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
