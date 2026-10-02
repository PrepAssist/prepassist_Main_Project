"use client";

// Force fresh Next.js build bundle for notes-tracker

import Link from "next/link";
import { useState, useEffect, useRef } from "react";
import { ArrowLeft, Bell, BellRing, FileText, Camera, Globe, UploadCloud, Plus, File, Search, Loader2, BookOpen, X, XCircle, Star, StarOff, Trash2, ListFilter, EyeOff, AlertCircle, CheckCircle2, Wand2, Sparkles } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeRaw from 'rehype-raw';
import { normalizeToHTML, sanitizeXrayMarkdown } from '@/lib/normalize-content';

import { getCurrentUser } from "@/lib/auth";
import { uploadDocumentAPI, getApiUrl } from "@/lib/api";
import { cacheManager } from "@/lib/cacheManager";
import { 
  CloudNote, fetchCloudNotes, subscribeCloudNotes, saveCloudNote, deleteCloudNote, bulkDeleteCloudNotes, bulkUpdateCloudNotes, uploadNoteStorage,
  CORE_SUBJECTS, OPTIONAL_SUBJECTS, OTHER_SUBJECTS, UpdatePayload
} from "@/lib/cloud_notes";
import { extractSyllabusHashtags } from "@/lib/keywords";
import { deductCredit, fetchUserProfile } from "@/lib/credits";
import { db, auth } from "@/lib/firebase";
import { doc, getDoc, onSnapshot, setDoc, updateDoc } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { getStorage, ref, uploadBytesResumable } from "firebase/storage";

/** Clean raw note content into a plain-text preview string for card snippets.
 *  Strips HTML tags, markdown symbols, literal \n sequences, raw Python dict/JSON syntax. */
function getPlainPreview(content: string | undefined): string {
  if (!content || content.length < 2) return '';
  let t = content;
  // Fix hyphenated line breaks first
  t = t.replace(/-\s*\n\s*/g, '');
  // Unescape literal \n, \t, \r stored from double-escaped JSON
  t = t.replace(/\\n/g, ' ').replace(/\\t/g, ' ').replace(/\\r/g, '');
  // Strip HTML tags
  t = t.replace(/<[^>]*>?/gm, '');
  // Remove raw Python dict / JSON syntax characters: { } [ ] ' "
  t = t.replace(/[{}\[\]]/g, '');
  // Remove Python-style key quoting patterns: 'Key': or "Key":
  t = t.replace(/'([^']{1,80})'\s*:/g, '$1:');
  t = t.replace(/"([^"]{1,80})"\s*:/g, '$1:');
  // Strip leftover markdown symbols
  t = t.replace(/[#*`_>~]/g, '');
  // Collapse multiple spaces/newlines into single space
  t = t.replace(/\s{2,}/g, ' ');
  return t.trim();
}

const ExtractionProgress = ({ jobId }: { jobId: string }) => {
   const [progress, setProgress] = useState(0);
   const [status, setStatus] = useState("Initializing...");
   
   useEffect(() => {
      if (!jobId) return;
      const unsubscribe = onSnapshot(doc(db, "extraction_jobs", jobId), (docSnap) => {
         if (docSnap.exists()) {
            const data = docSnap.data();
            if (data.progress !== undefined) setProgress(data.progress);
            if (data.status) setStatus(data.status);
         }
      });
      return () => unsubscribe();
   }, [jobId]);
   
   return (
      <div className="w-full mt-4 bg-[#f9f7f4] p-4 rounded-xl border border-[#e5e0d8]">
         <div className="flex justify-between items-center mb-2">
            <span className="text-xs font-bold text-[#f97316] uppercase flex items-center gap-2">
               <Loader2 className="w-3 h-3 animate-spin" /> {status}
            </span>
            <span className="text-xs font-bold text-[#8b5a2b]">{progress}%</span>
         </div>
         <div className="w-full bg-[#e5e0d8] rounded-full h-1.5 overflow-hidden">
            <div className="bg-[#f97316] h-1.5 rounded-full transition-all duration-500 ease-out" style={{ width: `${progress}%` }} />
         </div>
      </div>
   );
};

const RichTextEditor = ({ value, onChange, placeholder, className }: { value: string, onChange: (v: string) => void, placeholder: string, className: string }) => {
    const ref = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (ref.current && document.activeElement !== ref.current) {
             ref.current.innerHTML = value || "";
        }
    }, [value]);
    return (
        <div 
           ref={ref}
           contentEditable
           onBlur={(e) => onChange(e.currentTarget.innerHTML)}
           onInput={(e) => onChange(e.currentTarget.innerHTML)}
           className={`${className} overflow-y-auto custom-scrollbar empty:before:content-[attr(data-placeholder)] empty:before:text-gray-400`}
           data-placeholder={placeholder}
           dangerouslySetInnerHTML={{ __html: value || "" }}
           style={{ minHeight: '10rem' }}
        />
    )
};

const parseBoldText = (text: string) => {
   const parts = text.split(/(\*\*.*?\*\*)/g);
   return parts.map((p, i) => 
      p.startsWith('**') && p.endsWith('**') 
         ? <strong key={i} className="font-bold text-[#2a2a2a]">{p.slice(2, -2)}</strong>
         : <span key={i}>{p}</span>
   );
};

const formatCleanSource = (source?: string) => {
   if (!source) return "";
   return source.replace(/\s*\(\d+% MATCH\)/i, '')
                .replace(/\[Global News\]\s*/i, '')
                .replace(/GLOBAL CLOUD VAULT/i, '')
                .replace(/\[Knowledge Base\]\s*/i, '')
                .replace(/\[My Raw Notes\]\s*/i, '')
                .replace(/current_affairs_sync/i, '')
                .trim();
};

const formatUpdateTitle = (title: string, source?: string) => {
   if (!title) return "Untitled";
   const cleanTitle = title.replace(/\[Global Vault\]\s*/i, '').replace(/\[Personal Vault\]\s*/i, '').trim();
   const cleanSource = formatCleanSource(source);
   const isRawNote = (source || "").toLowerCase().includes("raw notes") || (source || "").toLowerCase().includes("vault") || title.toLowerCase().includes("[personal vault]") || title.toLowerCase().includes("vault");

   if (isRawNote) {
      return `CLOUD VAULT - ${cleanTitle}`;
   } else {
      if (cleanSource) {
         return `GLOBAL NEWS - ${cleanTitle} (${cleanSource})`;
      }
      return `GLOBAL NEWS - ${cleanTitle}`;
   }
};

function cleanRawFilenameToTitle(filename: string): string {
   if (!filename) return "Study Note";
   let t = filename.replace(/\.[^/.]+$/, ""); // strip extension
   t = t.replace(/^\[(Extracted|Vault Data)\]\s*/i, "");
   t = t.replace(/[-_]+/g, " ");
   t = t.replace(/[\(\)\[\]\{\}]/g, " ");
   t = t.replace(/\b(19|20)\d{2}\b/g, ""); // strip years like 2026, 2025
   t = t.replace(/\b(book|notes|pdf|document|scanned|converted|download|untitled)\b/gi, "");
   t = t.replace(/\bLakshmikant\b/gi, "Laxmikanth");
   t = t.replace(/\bPolit\b/gi, "Polity");
   t = t.replace(/\s+/g, " ").trim();
   return t.replace(/\w\S*/g, (txt) => txt.charAt(0).toUpperCase() + txt.substring(1).toLowerCase()) || "Study Note";
}

function deriveAiNoteTitleFromContent(content: string, fallbackFilename?: string): string {
   if (!content) return fallbackFilename ? cleanRawFilenameToTitle(fallbackFilename) : "Study Note";

   // Look for prominent Markdown headings (# or ## or ###)
   const headingMatches = content.match(/#{1,3}\s+([^\n#]+)/g);
   if (headingMatches && headingMatches.length > 0) {
      for (const h of headingMatches) {
         let title = h.replace(/^#{1,3}\s+/, "").trim();
         // Strip leading numbers or section identifiers (e.g. "1. ", "A. ", "Chapter 4: ")
         title = title.replace(/^(?:\d+[\.\)]\s*|[A-Z][\.\)]\s*|Chapter\s+\d+[:\-]?\s*|Part\s+[IVXLCDM]+[:\-]?\s*)/i, "").trim();
         // Strip Markdown bold or italics
         title = title.replace(/[\*_`]/g, "").trim();
         if (title.length >= 5 && title.length <= 90) {
            if (fallbackFilename) {
               const fn = fallbackFilename.toLowerCase();
               if ((fn.includes("lakshmikant") || fn.includes("polit")) && !title.toLowerCase().includes("polit")) {
                  return `${title} (Polity)`;
               }
               if (fn.includes("economy") && !title.toLowerCase().includes("economy")) {
                  return `${title} (Economy)`;
               }
               if (fn.includes("history") && !title.toLowerCase().includes("history")) {
                  return `${title} (History)`;
               }
               if (fn.includes("geography") && !title.toLowerCase().includes("geography")) {
                  return `${title} (Geography)`;
               }
            }
            return title;
         }
      }
   }

   // Secondary fallback: Look for bold title line
   const boldMatches = content.match(/\*\*([^*]{5,80})\*\*/g);
   if (boldMatches && boldMatches.length > 0) {
      let candidate = boldMatches[0].replace(/\*\*/g, "").replace(/[:\-]$/, "").trim();
      if (candidate.length >= 5 && candidate.length <= 80) {
         return candidate;
      }
   }

   return fallbackFilename ? cleanRawFilenameToTitle(fallbackFilename) : "Study Note";
}

const formatNoteTitle = (title: string) => {
   if (!title) return "Untitled";
   
   let cleanTitle = title;
   let isSystemGenerated = false;

   if (cleanTitle.startsWith("[Extracted] ")) {
       cleanTitle = cleanTitle.replace("[Extracted] ", "");
       isSystemGenerated = true;
   }
   if (cleanTitle.startsWith("[Vault Data] ")) {
       cleanTitle = cleanTitle.replace("[Vault Data] ", "");
       isSystemGenerated = true;
   }
   
   if (cleanTitle.includes("_") || cleanTitle.includes("(") || cleanTitle.includes(")")) {
       isSystemGenerated = true;
   }

   if (isSystemGenerated) {
       let subject = "";
       if (cleanTitle.includes(" - ")) {
           const parts = cleanTitle.split(" - ");
           subject = parts[1];
           cleanTitle = parts[0];
       }
       cleanTitle = cleanRawFilenameToTitle(cleanTitle);
       if (subject) {
           const cleanSub = subject.replace(/[-_]/g, " ").trim();
           if (!cleanTitle.toLowerCase().includes(cleanSub.toLowerCase())) {
               cleanTitle = `${cleanTitle} (${cleanSub})`;
           }
       }
   }
   
   return cleanTitle;
};

const formatUpdateText = (text: string) => {
   if (!text) return null;
   const cleanText = text.replace(/<[^>]*>?/gm, '');
   return cleanText.split('\n').map((line, idx) => {
      const trimmed = line.trim();
      
      // Headline formats
      if (trimmed.startsWith('### ')) {
         return (
            <strong key={idx} className="block text-base font-black text-[#2a2a2a] mt-4 mb-1.5">
               {trimmed.replace(/^\s*###\s*/, '')}
            </strong>
         );
      }
      if (trimmed.startsWith('## ')) {
         return (
            <strong key={idx} className="block text-lg font-black text-[#2a2a2a] mt-5 mb-2">
               {trimmed.replace(/^\s*##\s*/, '')}
            </strong>
         );
      }
      if (trimmed.startsWith('# ')) {
         return (
            <strong key={idx} className="block text-xl font-black text-[#2a2a2a] mt-6 mb-2.5">
               {trimmed.replace(/^\s*#\s*/, '')}
            </strong>
         );
      }

      // Point-wise formats (e.g. starting with - or * or numbered list like 1.)
      if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
         const cleanLine = trimmed.replace(/^[-*]\s+/, '');
         return (
            <span key={idx} className="flex items-start gap-2 pl-2 min-h-[1.5rem] my-1">
               <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#f97316] shrink-0" />
               <span className="flex-1 text-[#4a4a4a]">{parseBoldText(cleanLine)}</span>
            </span>
         );
      }

      const numberedMatch = trimmed.match(/^(\d+)\.\s+(.*)$/);
      if (numberedMatch) {
         const num = numberedMatch[1];
         const cleanLine = numberedMatch[2];
         return (
            <span key={idx} className="flex items-start gap-2 pl-2 min-h-[1.5rem] my-1">
               <span className="font-bold text-[#f97316] shrink-0">{num}.</span>
               <span className="flex-1 text-[#4a4a4a]">{parseBoldText(cleanLine)}</span>
            </span>
         );
      }

      // Inline bold text parsing (**bold**)
      if (line.includes('**')) {
         return (
            <span key={idx} className="block min-h-[1.5rem] my-0.5 text-[#4a4a4a]">
               {parseBoldText(line)}
            </span>
         );
      }

      return <span key={idx} className="block min-h-[1.5rem] my-0.5 text-[#4a4a4a]">{line}</span>;
   });
};

export default function NotesTracker() {
  const [insufficientCredits, setInsufficientCredits] = useState(false);
  const [userId, setUserId] = useState<string>(""); 
  
  // Core Data State
  const [allNotes, setNotes] = useState<CloudNote[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  
  // View State
  const [activeSubject, setActiveSubject] = useState<string | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [selectedNotes, setSelectedNotes] = useState<string[]>([]);
  const [sortOption, setSortOption] = useState<string>("newest");
  
  // Ingestion State
  const [activeMode, setActiveMode] = useState<'text'|'file'|'camera'|'url'|'langchain'>('text');
  const [aiTopic, setAiTopic] = useState("");
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [viewingNote, setViewingNote] = useState<CloudNote | null>(null);
  const [noteTitle, setNoteTitle] = useState("");
  const [noteContent, setNoteContent] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [activeFile, setActiveFile] = useState<File | null>(null);
  const [cameraImage, setCameraImage] = useState<string | null>(null);
  const [extractionProgress, setExtractionProgress] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);
  const [savingStatus, setSavingStatus] = useState("");
  const [isMerging, setIsMerging] = useState(false);
  const [mergeSuccessData, setMergeSuccessData] = useState<{ noteTitle: string; mergedItems: { title: string; source: string; date: string }[] } | null>(null);
  const [noteTags, setNoteTags] = useState("");
  const [showBlockchainUpdates, setShowBlockchainUpdates] = useState<CloudNote | null>(null);
  const [expandedUpdates, setExpandedUpdates] = useState<Record<string, boolean>>({});
  const [fetchedContents, setFetchedContents] = useState<Record<string, string>>({});
  const [loadingContents, setLoadingContents] = useState<Record<string, boolean>>({});
  const [searchQuery, setSearchQuery] = useState("");
  const [optionalSubject, setOptionalSubject] = useState<string | null>(null);
  const [isOptionalModalOpen, setIsOptionalModalOpen] = useState(false);
  const [customOptional, setCustomOptional] = useState("");
  
  const [customCoreSubjects, setCustomCoreSubjects] = useState<string[]>([]);
  const [isAddCoreModalOpen, setIsAddCoreModalOpen] = useState(false);
  const [newCoreSubject, setNewCoreSubject] = useState("");
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [hasAccess, setHasAccess] = useState<boolean>(true);

  // New States for AI PDF Split
  const [isPdfExtractSplitModalOpen, setIsPdfExtractSplitModalOpen] = useState(false);
  const [extractedSubjectsAlert, setExtractedSubjectsAlert] = useState<string[] | null>(null);
  const [pdfSplitFile, setPdfSplitFile] = useState<File | null>(null);
  const [subjectViewedAt, setSubjectViewedAt] = useState<Record<string, number>>({});

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Unified Subject Array for Grid Display
  const allSubjects = [
    { title: "Core Studies", items: [...[CORE_SUBJECTS[0], CORE_SUBJECTS[1], CORE_SUBJECTS[2], CORE_SUBJECTS[3], CORE_SUBJECTS[4], CORE_SUBJECTS[5], CORE_SUBJECTS[6]], ...customCoreSubjects] },
    { title: "Optional Mastery", items: optionalSubject ? [optionalSubject] : [] },
  ];

  useEffect(() => {
     let unsubscribeUser: (() => void) | undefined;
     const unsubscribeAuth = onAuthStateChanged(auth, async (user) => {
        if (user) {
           setUserId(user.uid);
           try {
             unsubscribeUser = onSnapshot(doc(db, "users", user.uid), (docSnap) => {
                 if (docSnap.exists()) {
                     const profile = docSnap.data();
                     const userTier = (profile.tier || 'free').toLowerCase();
                     let granted = false;
                     if (profile.hasCloudNotes || userTier === 'pro' || userTier === 'ultimate' || profile.isUnlimitedStorage) {
                         granted = true;
                     }
                     setHasAccess(granted);
                     setSubjectViewedAt(profile.subjectViewedAt || {});
                 }
             });
           } catch (e) {
             console.error("Failed to fetch user access tier", e);
           }
        } else {
           setUserId("local_guest_tracker");
           setHasAccess(false);
           if (unsubscribeUser) unsubscribeUser();
        }
        setIsAuthLoading(false);
     });
     
     return () => {
         unsubscribeAuth();
         if (unsubscribeUser) unsubscribeUser();
     };
  }, []);

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    if (userId) {
       setIsLoading(true);
       
       // Instant SWR Cache Hydration
       cacheManager.get<CloudNote[]>(`web_notes_${userId}`).then(cached => {
         if (cached && cached.length > 0) {
           setNotes(cached);
           setIsLoading(false);
         }
       });

       const loadingTimeout = setTimeout(() => setIsLoading(false), 8000);
       unsubscribe = subscribeCloudNotes(userId, (dbNotes) => {
          clearTimeout(loadingTimeout);
          setNotes(dbNotes);
          cacheManager.set(`web_notes_${userId}`, dbNotes);
          setIsLoading(false);
       });
       const storedOpt = localStorage.getItem(`local_optional_${userId}`);
       if (storedOpt) setOptionalSubject(storedOpt);
       
       const storedCore = localStorage.getItem(`local_custom_core_${userId}`);
       if (storedCore) {
          try { setCustomCoreSubjects(JSON.parse(storedCore)); } catch(e) {}
       }
    }
    return () => {
       if (unsubscribe) unsubscribe();
    };
  }, [userId]);

  const loadVault = async () => {
    // Legacy support for non-reactive triggers, intentionally blanked.
  };

  const getNotesForSubject = (subject: string | null) => {
     if (!subject) return [];
     return allNotes.filter(n => {
        if (n.subject !== subject) return false;
        if (n.isStaged) return true;
        const plainText = (n.content || "").replace(/<[^>]*>?/gm, '').replace(/[#*_-]/g, '').trim();
        return plainText.length >= 300;
     });
  };

  const handleSortNotes = (notes: CloudNote[]) => {
     const sorted = [...notes];
     if (sortOption === 'newest') sorted.sort((a,b) => (b.createdAt || 0) - (a.createdAt || 0));
     if (sortOption === 'az') sorted.sort((a,b) => a.title.localeCompare(b.title));
     if (sortOption === 'sync') sorted.sort((a,b) => (b.lastSyncDate || 0) - (a.lastSyncDate || 0));
     if (sortOption === 'starred') sorted.sort((a,b) => (b.isStarred === a.isStarred ? ((b.createdAt || 0) - (a.createdAt || 0)) : (b.isStarred ? 1 : -1)));
     return sorted;
  };

  const activeNotes = handleSortNotes(getNotesForSubject(activeSubject));
  const updateCount = activeNotes.filter(n => n.hasUpdates).length;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
     if (e.target.files && e.target.files[0]) {
        const file = e.target.files[0];
        setActiveFile(file);
        if (!noteTitle || noteTitle === "Untitled" || noteTitle.includes("_")) {
           setNoteTitle(cleanRawFilenameToTitle(file.name));
        }
     }
  };

  const handleCameraUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
     const file = e.target.files?.[0];
     if (!file) return;
     const reader = new FileReader();
     reader.onloadend = () => setCameraImage(reader.result as string);
     reader.readAsDataURL(file);
  };

  const executeExtractionCall = async (endpoint: string, payload: any) => {
     if (userId === "local_guest_tracker") return alert("Secure Authentication Required.");
     const jobId = `job_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
     const tempNoteId = `temp_${Date.now()}`;
     
     const title = activeMode === 'url' ? sourceUrl.split('/').pop() || sourceUrl : 'OCR Extraction';
     
     const notePayload: CloudNote = {
        id: tempNoteId,
        userId: userId,
        title: `[Extracting] ${title}`,
        subject: activeSubject || "Processing",
        categoryType: "core",
        type: activeMode,
        content: "AI is analyzing this document...",
        isExtracting: true,
        jobId: jobId,
        createdAt: Date.now()
     };

     try {
        await saveCloudNote(notePayload);
        setIsEditorOpen(false);
        setNoteTitle(""); setNoteContent(""); setActiveFile(null); setCameraImage(null); setSourceUrl(""); setNoteTags("");

        const { getAuth } = await import("firebase/auth");
        const { app: fbApp } = await import("@/lib/firebase");
        const token = await getAuth(fbApp).currentUser?.getIdToken();
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (token) headers['Authorization'] = `Bearer ${token}`;

        fetch(endpoint, {
           method: 'POST',
           headers,
           body: JSON.stringify({ ...payload, jobId, noteId: tempNoteId })
        }).catch(err => console.error("Background extraction failed:", err));
        
     } catch (err: any) {
        alert("Failed to initialize background extraction.");
     }
  };

  const toggleNoteSelection = (e: React.MouseEvent, noteId: string) => {
     e.stopPropagation();
     if (selectedNotes.includes(noteId)) {
        setSelectedNotes(selectedNotes.filter(id => id !== noteId));
     } else {
        setSelectedNotes([...selectedNotes, noteId]);
     }
  };

  const handleBulkAction = async (action: 'delete' | 'disable' | 'star') => {
     if (selectedNotes.length === 0) return;
     setIsProcessing(true);
     try {
        if (action === 'delete') {
           await bulkDeleteCloudNotes(userId, selectedNotes);
        } else if (action === 'disable') {
           await bulkUpdateCloudNotes(userId, selectedNotes, { disableUpdates: true });
        } else if (action === 'star') {
           // Ensure all selected are starred
           await bulkUpdateCloudNotes(userId, selectedNotes, { isStarred: true });
        }
        await loadVault();
        setSelectedNotes([]);
     } catch(e) {
        alert("Bulk operation failed.");
     } finally {
        setIsProcessing(false);
     }
  };

  const executeMerge = async (noteItem: CloudNote) => {
      if (userId === "local_guest_tracker") return alert("Secure Authentication Required. Please login to execute AI merging sequences natively.");
      setIsMerging(true);
      
      try {
          await deductCredit(userId, 0.5, "Notes RAG Pipeline Merging");
      } catch (err: any) {
          setIsMerging(false);
          if (err.message === "INSUFFICIENT_CREDITS") setInsufficientCredits(true);
          else alert("Ledger execution blocked: " + err.message);
          return;
      }

      try {
          const isNoteMerged = !!(noteItem.isMerged || noteItem.lastMergedTimestamp || (noteItem.mergedSources && noteItem.mergedSources.length > 0));
          const validUpdates = (noteItem.updatesList || []).filter(u => {
             if (isNoteMerged) {
                const isVault = u.type === 'vault' ||
                  (u.source || '').toLowerCase().includes('raw notes') ||
                  (u.source || '').toLowerCase().includes('user upload') ||
                  (u.source || '').toLowerCase().includes('vault') ||
                  (u.title || '').toLowerCase().includes('[personal vault]') ||
                  (u.title || '').includes('[Vault Data]');
                if (isVault) return false;
             }
             return true;
          });

          const res = await fetch("/api/notes/merge-updates", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ existingContent: noteItem.content, updates: validUpdates })
          });

          const data = await res.json();
          if (!res.ok) throw new Error(data.error || data.detail || "Failed to merge note updates");

          const incomingIds = validUpdates.map(u => u.id).filter(Boolean) as string[];
          const newIgnored = [...(noteItem.ignoredUpdateIds || []), ...incomingIds];

           // Capture merged items for success popup before clearing (include excerpt, full content, and imageUrl for expandable cards)
           const updatesList = validUpdates;
           const mergedItems = [];
           for (let i = 0; i < updatesList.length; i++) {
              const u = updatesList[i];
              const updateKey = `blockchain-${u.id || i}`;
              let fullContent = u.content || fetchedContents[updateKey] || "";

              if (!fullContent && u.id) {
                 try {
                    const isVault = u.type === 'vault' || 
                                    (u.source && u.source.toLowerCase().includes("raw notes")) || 
                                    (u.title && u.title.toLowerCase().includes("[personal vault]")) || 
                                    (u.title && u.title.includes("[Vault Data]")) ||
                                    (u.source && u.source.includes("Cloud Vault"));
                    const primaryCollection = isVault ? "cloud_notes" : "current_affairs";
                    const fallbackCollection = isVault ? "current_affairs" : "cloud_notes";
                    
                    let docSnap = await getDoc(doc(db, primaryCollection, u.id));
                    if (!docSnap.exists()) {
                       docSnap = await getDoc(doc(db, fallbackCollection, u.id));
                    }
                    if (docSnap.exists()) {
                       fullContent = docSnap.data().content || "";
                    }
                 } catch (err) {
                    console.error("Failed to pre-fetch content for merge:", err);
                 }
              }

              if (!fullContent) {
                 fullContent = u.excerpt || "";
              }

              mergedItems.push({
                  id: u.id || "",
                  title: u.title,
                  source: u.source,
                  type: u.type || "",
                  date: u.date,
                  excerpt: u.excerpt,
                  content: fullContent,
                  imageUrl: u.imageUrl || ""
              });
           }

           // Accumulate mergedSources permanently on the note (append to any previous merges)
           const previousSources = noteItem.mergedSources || [];
           const allMergedSources = [...previousSources, ...mergedItems];

          // Re-extract updated syllabus tags for the newly expanded merged note
          let mergedTagList = (noteItem.tags || []).filter((t: any) => typeof t === 'string');
          try {
             const autoTags = extractSyllabusHashtags(noteItem.title, data.mergedText, noteItem.subject);
             if (autoTags.length > 0) {
                const cleanAutoTags = autoTags.filter((t: any) => typeof t === 'string').map(t => t.replace(/^#/, '').toLowerCase().trim());
                mergedTagList = Array.from(new Set([...mergedTagList, ...cleanAutoTags]));
             }
          } catch (tagErr) {
             console.warn("Could not re-extract syllabus tags on merge:", tagErr);
          }

          // Use updateDoc directly to avoid saveCloudNote re-running the RAG pipeline,
          // which would overwrite content/updatesList/hasUpdates with stale data.
          const mergeTimestamp = Date.now();
          await updateDoc(doc(db, "cloud_notes", noteItem.id!), {
              content: data.mergedText,
              hasUpdates: false,
              updatesList: [],
              ignoredUpdateIds: Array.from(new Set(newIgnored)),
              mergedSources: allMergedSources,
              tags: mergedTagList,
              isMerged: true,
              lastMergedTimestamp: mergeTimestamp,
              lastSyncDate: mergeTimestamp,
              lastRAGSyncDate: mergeTimestamp
          });

          // Re-trigger background Pinecone vectorization so the vector index updates with new facts
          try {
             const { getAuth } = await import("firebase/auth");
             const { app: fbApp } = await import("@/lib/firebase");
             const token = await getAuth(fbApp).currentUser?.getIdToken();
             if (token) {
                fetch('/api/notes/vectorize', {
                   method: 'POST',
                   headers: {
                      'Content-Type': 'application/json',
                      'Authorization': `Bearer ${token}`
                   },
                   body: JSON.stringify({ noteId: noteItem.id })
                }).catch(err => console.warn("Background re-vectorization trigger failed:", err));
             }
          } catch (vecErr) {
             console.warn("Could not dispatch background vectorization:", vecErr);
          }

          await loadVault();
          setShowBlockchainUpdates(null);
          if (viewingNote && viewingNote.id === noteItem.id) setViewingNote(null);

          // Show success popup
          setMergeSuccessData({ noteTitle: noteItem.title || 'Untitled Note', mergedItems });
      } catch (err: any) {
          alert("Merge Engine Crash: " + err.message);
      } finally {
          setIsMerging(false);
      }
   };

  const handleToggleExpand = async (update: UpdatePayload, uniqueKey: string) => {
     if (expandedUpdates[uniqueKey]) {
        setExpandedUpdates(prev => ({ ...prev, [uniqueKey]: false }));
        return;
     }

     setExpandedUpdates(prev => ({ ...prev, [uniqueKey]: true }));

     if (!update.content && !fetchedContents[uniqueKey] && update.id) {
        setLoadingContents(prev => ({ ...prev, [uniqueKey]: true }));
        try {
           const isVault = update.type === 'vault' || 
                           update.source?.toLowerCase().includes("raw notes") || 
                           update.title?.toLowerCase().includes("[personal vault]") || 
                           update.title?.includes("[Vault Data]");
                           
           const primaryCollection = isVault ? "cloud_notes" : "current_affairs";
           const fallbackCollection = isVault ? "current_affairs" : "cloud_notes";
           
           let docSnap = await getDoc(doc(db, primaryCollection, update.id));
           if (!docSnap.exists()) {
              docSnap = await getDoc(doc(db, fallbackCollection, update.id));
           }

           if (docSnap.exists()) {
              const data = docSnap.data();
              const fullContent = data.content || data.text || data.excerpt || "";
              setFetchedContents(prev => ({ ...prev, [uniqueKey]: fullContent }));
           } else {
              setFetchedContents(prev => ({ ...prev, [uniqueKey]: "Content no longer available." }));
           }
        } catch (err) {
           console.error("Failed to fetch full update content:", err);
           setFetchedContents(prev => ({ ...prev, [uniqueKey]: "Failed to load content." }));
        } finally {
           setLoadingContents(prev => ({ ...prev, [uniqueKey]: false }));
        }
     }
  };

   const executeIgnore = async (noteItem: CloudNote) => {
      setIsMerging(true);
      try {
          const incomingIds = (noteItem.updatesList || []).map(u => u.id).filter(Boolean) as string[];
          const newIgnored = [...(noteItem.ignoredUpdateIds || []), ...incomingIds];
          const currentTimestamp = Date.now();

          await updateDoc(doc(db, "cloud_notes", noteItem.id!), {
              hasUpdates: false,
              updatesList: [],
              ignoredUpdateIds: Array.from(new Set(newIgnored)),
              lastIgnoredTimestamp: currentTimestamp,
              lastSyncDate: currentTimestamp,
              lastRAGSyncDate: currentTimestamp
          });
          setShowBlockchainUpdates(null);
          if (viewingNote && viewingNote.id === noteItem.id) {
              setViewingNote(prev => prev ? {
                  ...prev,
                  hasUpdates: false,
                  updatesList: [],
                  ignoredUpdateIds: Array.from(new Set(newIgnored)),
                  lastIgnoredTimestamp: currentTimestamp
              } : null);
          }
      } catch (err) {
          alert("Ignore Sync Failed.");
      } finally {
          setIsMerging(false);
      }
   };

   const executeIgnoreSingle = async (noteItem: CloudNote, updateToIgnore: any, index: number) => {
      try {
          const updateId = updateToIgnore.id;
          const newList = (noteItem.updatesList || []).filter((_, i) => i !== index);
          const currentTimestamp = Date.now();
          const newIgnored = updateId 
              ? Array.from(new Set([...(noteItem.ignoredUpdateIds || []), updateId]))
              : (noteItem.ignoredUpdateIds || []);

          await updateDoc(doc(db, "cloud_notes", noteItem.id!), {
              hasUpdates: newList.length > 0,
              updatesList: newList,
              ignoredUpdateIds: newIgnored,
              lastIgnoredTimestamp: currentTimestamp,
              lastSyncDate: currentTimestamp,
              lastRAGSyncDate: currentTimestamp
          });

          if (newList.length === 0) {
              setShowBlockchainUpdates(null);
          } else {
              setShowBlockchainUpdates({
                  ...noteItem,
                  hasUpdates: newList.length > 0,
                  updatesList: newList,
                  ignoredUpdateIds: newIgnored
              });
          }
          if (viewingNote && viewingNote.id === noteItem.id) {
              setViewingNote(prev => prev ? {
                  ...prev,
                  hasUpdates: newList.length > 0,
                  updatesList: newList,
                  ignoredUpdateIds: newIgnored
              } : null);
          }
      } catch (err) {
          console.error("Failed to ignore single update:", err);
      }
   };

  const extractPDFContent = async () => {
     if (!activeFile) return alert("Select a PDF first.");
     if (userId === "local_guest_tracker") return alert("Secure Authentication Required. Please login to use AI Evaluation Arrays.");

     setIsProcessing(true);
     setSavingStatus("Initializing Structural Analysis...");

     try {
        await deductCredit(userId, 3, "CloudVault Insight Extract");
     } catch (creditErr: any) {
        setIsProcessing(false);
        setSavingStatus("");
        if (creditErr.message === "INSUFFICIENT_CREDITS") {
           setInsufficientCredits(true);
        } else {
           alert("Ledger validation failed natively.");
        }
        return;
     }

     try {
        const jobId = `job_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
        
        // 1. Upload to Firebase Storage
        const { documentId } = await uploadDocumentAPI(activeFile);
        
        // 2. Start Background Job
        const formData = new FormData();
        formData.append("pdf", activeFile);
        formData.append("job_id", jobId);
        formData.append("note_id", "");
        
        const apiUrl = getApiUrl("");
        fetch(`${apiUrl}/api/extract/advanced/pdf`, {
            method: "POST",
            body: formData,
        }).catch(err => console.error("Background extraction failed:", err));
        
        // Wait for extraction to complete via Firestore snapshot
        const unsubscribe = onSnapshot(doc(db, "extraction_jobs", jobId), (docSnap) => {
            if (docSnap.exists()) {
                const data = docSnap.data();
                setSavingStatus(data.status || "Extracting...");
                setExtractionProgress(data.progress || 0);
                if (data.state === "Completed") {
                    if (data.extracted_text) {
                        const cleaned = sanitizeXrayMarkdown(data.extracted_text);
                        setNoteContent(cleaned);
                        const aiTitle = data.extracted_title || data.title || deriveAiNoteTitleFromContent(cleaned, cleanRawFilenameToTitle(activeFile.name));
                        if (aiTitle) {
                           setNoteTitle(aiTitle);
                        }
                    }
                    setIsProcessing(false);
                    setExtractionProgress(0);
                    unsubscribe();
                } else if (data.state === "Failed") {
                    alert("Extraction Failed: " + data.status);
                    setIsProcessing(false);
                    setExtractionProgress(0);
                    unsubscribe();
                }
            }
        });
     } catch (err: any) {
        alert("PDF Extraction Failed: " + err.message);
        setIsProcessing(false);
        setExtractionProgress(0);
     }
  };

  
  const extractDOCXContent = async () => {
     if (!activeFile) return alert("Select a DOCX first.");
     if (userId === "local_guest_tracker") return alert("Secure Authentication Required.");

     setIsProcessing(true);
     setSavingStatus("Initializing Structural Analysis...");

     try {
        await deductCredit(userId, 3, "CloudVault Insight Extract");
     } catch (creditErr: any) {
        setIsProcessing(false);
        setSavingStatus("");
        if (creditErr.message === "INSUFFICIENT_CREDITS") {
           setInsufficientCredits(true);
        } else {
           alert("Ledger validation failed natively.");
        }
        return;
     }

     try {
        const jobId = `job_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
        
        // 1. Upload to Firebase Storage
        const { documentId } = await uploadDocumentAPI(activeFile);
        
        // 2. Start Background Job
        const formData = new FormData();
        formData.append("document", activeFile);
        formData.append("job_id", jobId);
        formData.append("note_id", "");
        
        const apiUrl = getApiUrl("");
        fetch(`${apiUrl}/api/extract/advanced/docx`, {
            method: "POST",
            body: formData,
        }).catch(err => console.error("Background extraction failed:", err));
        
        // Wait for extraction to complete via Firestore snapshot
        const unsubscribe = onSnapshot(doc(db, "extraction_jobs", jobId), (docSnap) => {
            if (docSnap.exists()) {
                const data = docSnap.data();
                setSavingStatus(data.status || "Extracting...");
                setExtractionProgress(data.progress || 0);
                if (data.state === "Completed") {
                    if (data.extracted_text) {
                        const cleaned = sanitizeXrayMarkdown(data.extracted_text);
                        setNoteContent(cleaned);
                        const aiTitle = data.extracted_title || data.title || deriveAiNoteTitleFromContent(cleaned, cleanRawFilenameToTitle(activeFile.name));
                        if (aiTitle) {
                           setNoteTitle(aiTitle);
                        }
                    }
                    setIsProcessing(false);
                    setExtractionProgress(0);
                    unsubscribe();
                } else if (data.state === "Failed") {
                    alert("Extraction Failed: " + data.status);
                    setIsProcessing(false);
                    setExtractionProgress(0);
                    unsubscribe();
                }
            }
        });
     } catch (err: any) {
        alert("DOCX Extraction Failed: " + err.message);
        setIsProcessing(false);
        setExtractionProgress(0);
     }
  };


  
  const extractDocument = async () => {
     if (!activeFile) return alert("Select a document first.");
     const ext = activeFile.name.toLowerCase().split('.').pop();
     switch(ext) {
         case 'pdf':
             return await extractPDFContent();
         case 'docx':
         case 'doc':
             return await extractDOCXContent();
         default:
             alert(`Unsupported file type: ${ext}`);
     }
  };


  const executePdfMultiExtract = async () => {
     if (!pdfSplitFile) return alert("Select a PDF first.");
     if (userId === "local_guest_tracker") return alert("Secure Authentication Required.");

     setIsProcessing(true);
     setSavingStatus("Checking extraction cache...");

     // Check File-Level PDF Split Cache
     const splitCacheKey = `pdf_split_cache_${userId}_${pdfSplitFile.name}_${pdfSplitFile.size}`;
     let data = await cacheManager.get<any>(splitCacheKey);
     let chunks = data?.chunks;

     const formatPdfSplitCredits = (fileSizeBytes: number) => {
        const mb = fileSizeBytes / (1024 * 1024);
        if (mb >= 1.0) {
           const formattedMB = mb.toFixed(1);
           const credits = Math.max(1, Math.round(mb));
           return {
              sizeText: `${formattedMB} MB`,
              credits,
              badgeText: `${formattedMB} MB · ${credits} Credit${credits > 1 ? 's' : ''} Required`,
              buttonText: `${credits} Credit${credits > 1 ? 's' : ''} for ${formattedMB} MB`
           };
        } else {
           const formattedKB = Math.round(fileSizeBytes / 1024);
           return {
              sizeText: `${formattedKB} KB`,
              credits: 1,
              badgeText: `${formattedKB} KB · 1 Credit Required`,
              buttonText: `1 Credit for ${formattedKB} KB`
           };
        }
     };

     const creditInfo = formatPdfSplitCredits(pdfSplitFile.size);

     if (!chunks || Object.keys(chunks).length === 0) {
        try {
           await deductCredit(userId, creditInfo.credits, `AI Multi-Subject PDF Split (${creditInfo.sizeText})`);
        } catch (creditErr: any) {
           setIsProcessing(false);
           setSavingStatus("");
           if (creditErr.message === "INSUFFICIENT_CREDITS") setInsufficientCredits(true);
           else alert("Ledger validation failed.");
           return;
        }

        try {
           // Generate a job_id so backend can push real progress to Firestore
           const splitJobId = `split_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
           setSavingStatus("Uploading to AI Engine...");            
           // Subscribe to real backend progress via Firestore with resilience for slow/dropping networks across India
            const { doc: fsDoc, onSnapshot: fsOnSnapshot } = await import("firebase/firestore");
            const { db: fsDb } = await import("@/lib/firebase");
            const jobRef = fsDoc(fsDb, "extraction_jobs", splitJobId);

            let firestoreChunks: any = null;
            let firestoreError: string | null = null;
            let resolveFirestoreJob: ((c: any) => void) | null = null;
            let rejectFirestoreJob: ((err: Error) => void) | null = null;

            const firestorePromise = new Promise<any>((resolve, reject) => {
               resolveFirestoreJob = resolve;
               rejectFirestoreJob = reject;
            });

            const unsubSplitProgress = fsOnSnapshot(jobRef, (snap) => {
               if (!snap.exists()) return;
               const d = snap.data();
               if (d?.status) setSavingStatus(`${d.status}${typeof d.progress === 'number' ? ` (${d.progress}%)` : ''}`);
               if (d?.state === "Completed" && d?.chunks && Object.keys(d.chunks).length > 0) {
                  firestoreChunks = d.chunks;
                  if (resolveFirestoreJob) resolveFirestoreJob(d.chunks);
               } else if (d?.state === "Failed") {
                  firestoreError = d?.status || "AI extraction failed on server.";
                  if (rejectFirestoreJob) rejectFirestoreJob(new Error(firestoreError || "AI extraction failed on server."));
               }
            });

            const formData = new FormData();
            formData.append("pdf", pdfSplitFile);
            formData.append("job_id", splitJobId);
            const combinedSubjects = [...CORE_SUBJECTS, ...(customCoreSubjects || [])];
            formData.append("allowed_subjects", combinedSubjects.join(", "));

            abortControllerRef.current = new AbortController();
            const apiUrl = getApiUrl("");

            try {
               const httpPromise = fetch(`${apiUrl}/api/extract/advanced/pdf-split`, {
                  method: "POST",
                  body: formData,
                  signal: abortControllerRef.current.signal
               }).then(async (res) => {
                  if (!res.ok) {
                     const errData = await res.json().catch(() => ({}));
                     throw new Error(errData.detail || `Server returned status ${res.status}`);
                  }
                  return await res.json();
               });

               // Wait for either direct HTTP response or real-time Firestore completion payload
               try {
                  const result = await Promise.race([httpPromise, firestorePromise]);
                  if (result?.chunks) {
                     chunks = result.chunks;
                  } else if (typeof result === "object" && !result.chunks) {
                     chunks = result;
                  }
               } catch (raceErr: any) {
                  // If HTTP request dropped/timed out but user hasn't cancelled and Firestore is still active, wait on Firestore
                  if (abortControllerRef.current?.signal.aborted) {
                     throw raceErr;
                  }
                  console.warn("[Notes Tracker] HTTP fetch connection dropped or proxy timed out. Falling back to persistent Firestore extraction channel...", raceErr);
                  setSavingStatus("Network proxy reconnecting... waiting for AI completion via secure cloud channel...");
                  const fsFallbackResult = await Promise.race([
                     firestorePromise,
                     new Promise((_, reject) => setTimeout(() => reject(new Error("Extraction timed out after connection drop.")), 300_000))
                  ]);
                  chunks = (fsFallbackResult as any)?.chunks || fsFallbackResult;
               }
            } finally {
               unsubSplitProgress();
            }

            data = { chunks };

            if (data && chunks && Object.keys(chunks).length > 0) {
              await cacheManager.set(splitCacheKey, data, 7 * 24 * 60 * 60 * 1000);
            }
        } catch (err: any) {
           setIsProcessing(false);
           setSavingStatus("");
           alert(err.message || "Failed to split PDF");
           return;
        }
     } else {
        setSavingStatus("Loaded split chunks from instant cache!");
     }

     if (!chunks || Object.keys(chunks).length === 0) {
        setIsProcessing(false);
        setSavingStatus("");
        return alert("AI could not extract any Core Subject information from this document.");
     }

     let fileUrl = "";
     try {
        setSavingStatus("Uploading Source PDF to Vault Storage...");
        fileUrl = await Promise.race([
           uploadNoteStorage(pdfSplitFile, userId),
           new Promise<string>((_, reject) => setTimeout(() => reject(new Error("Upload timeout")), 12000))
        ]).catch(() => "");
     } catch (uploadErr) {
        console.warn("Failed to upload physical file, proceeding without it.");
     }

     try {
        setSavingStatus("Creating & Vectorizing Extracted Subject Notes...");
        const newNotes: CloudNote[] = [];
        for (const subject of Object.keys(chunks)) {
           const content = sanitizeXrayMarkdown(chunks[subject]);
           const smartSubjectTitle = deriveAiNoteTitleFromContent(content, `${cleanRawFilenameToTitle(pdfSplitFile.name)} - ${subject}`);
           const title = `[Extracted] ${smartSubjectTitle}`;
           
           const notePayload: CloudNote = {
              userId,
              title,
              subject,
              categoryType: 'core',
              type: 'text',
              content,
              fileUrl,
              fileSizeBytes: pdfSplitFile.size,
              sourceUrl: "",
              tags: []
           };
           await saveCloudNote(notePayload);
           newNotes.push(notePayload);
        }
        setNotes(prev => [...newNotes, ...prev]);
        
        await loadVault();
        setIsPdfExtractSplitModalOpen(false);
        setPdfSplitFile(null);
        setExtractedSubjectsAlert(Object.keys(chunks));
     } catch (err: any) {
        if (err.name === 'AbortError') {
           console.log("Extraction aborted safely.");
        } else {
           alert("PDF Extraction Failed: " + err.message);
        }
     } finally {
        setIsProcessing(false);
        setSavingStatus("");
     }
  };

  const saveToTracker = async () => {
      if (!noteTitle || !activeSubject) return alert("Title and explicit subject mapping require parameters.");
      setIsProcessing(true);
      
      try {
         let secureUrl = "";
         if (activeMode === 'file' && activeFile) {
            setSavingStatus("Pushing Document to Vault Storage...");
            secureUrl = await uploadNoteStorage(activeFile, userId);
         }

         setSavingStatus("Analyzing Global Updates (DB Map)...");
         
         const processedTags = noteTags.split(',').map(t => t.trim()).filter(Boolean);
         const notePayload: CloudNote = {
            userId,
            title: noteTitle,
            subject: activeSubject,
            categoryType: 'core',
            type: activeMode,
            content: noteContent || "Data Encrypted",
            fileUrl: secureUrl,
            fileSizeBytes: activeFile ? activeFile.size : undefined,
            sourceUrl: activeMode === 'url' ? sourceUrl : "",
            tags: processedTags
         };

         await saveCloudNote(notePayload);
         setNotes(prev => [notePayload, ...prev]);
         
         setSavingStatus("Finalizing Vault Arrays...");
         await loadVault();
         
         setIsEditorOpen(false);
         setNoteTitle(""); setNoteContent(""); setActiveFile(null); setCameraImage(null); setSourceUrl(""); setNoteTags(""); setAiTopic("");
      } catch (err) {
         alert("Tracker Sync Failed.");
      } finally {
         setIsProcessing(false);
         setSavingStatus("");
      }
  };

  const handleCancelEditor = () => {
      if (abortControllerRef.current) abortControllerRef.current.abort();
      setIsEditorOpen(false);
      setNoteTags(""); setAiTopic(""); setNoteTitle(""); setNoteContent(""); setActiveFile(null); setCameraImage(null); setSourceUrl("");
  };

  const startIngestion = (mode: 'text'|'file'|'camera'|'url'|'langchain') => {
      setIsAddModalOpen(false);
      setActiveMode(mode);
      setIsEditorOpen(true);
  };

  const executeLangChainNoteGeneration = async () => {
      if (!aiTopic.trim()) return alert("Please enter a target UPSC topic for LangChain RAG generation.");
      setIsProcessing(true);
      setSavingStatus("Invoking LangChain RAG Engine...");
      try {
          const { marked } = await import('marked');
          const res = await fetch("/api/notes/generate", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                  topic: aiTopic.trim(),
                  subject: activeSubject || undefined
              })
          });

          const data = await res.json();
          if (!res.ok) throw new Error(data.error || data.detail || "LangChain Note Generation Failed");

          setNoteTitle(data.title || aiTopic.trim());
          setNoteContent(marked.parse(data.markdownContext || "") as string);
          if (!noteTags) {
              const tagSubject = activeSubject ? activeSubject.replace(/\s+/g, '') : 'UPSC';
              setNoteTags(`#${tagSubject}, #LangChainRAG`);
          }
      } catch (err: any) {
          alert("LangChain Generation Error: " + err.message);
      } finally {
          setIsProcessing(false);
          setSavingStatus("");
      }
  };


  const filteredGlobalNotes = handleSortNotes(searchQuery.trim() ? allNotes.filter(n => {
     if (!n.isStaged) {
        const plainText = (n.content || "").replace(/<[^>]*>?/gm, '').replace(/[#*_-]/g, '').trim();
        if (plainText.length < 300) return false;
     }
     const q = searchQuery.toLowerCase();
     return (
        n.title.toLowerCase().includes(q) ||
        n.subject.toLowerCase().includes(q) ||
        n.content.toLowerCase().includes(q) ||
        (n.tags && Array.isArray(n.tags) && n.tags.some(t => typeof t === 'string' && t.toLowerCase().includes(q)))
     );
  }) : []);

  if (isLoading) {
     return <div className="min-h-screen bg-[#fdfcfb] flex items-center justify-center">


      <Loader2 className="w-10 h-10 animate-spin text-[#8b5a2b]"/>
    </div>;
  }

  return (
    <div className="min-h-screen bg-[#fdfcfb] text-[#333333] font-sans selection:bg-[#f97316]/20 pb-20">
       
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
       <div className="max-w-4xl mx-auto px-6 pt-12">
          
          <AnimatePresence mode="wait">
          {!hasAccess ? (
             <motion.div key="locked" initial={{opacity:0, y:10}} animate={{opacity:1, y:0}} exit={{opacity:0, y:-10}} className="pt-20">
                <div className="w-full p-16 border-2 border-slate-200 border-dashed rounded-3xl flex flex-col items-center justify-center transition-all bg-gradient-to-br from-slate-50 to-indigo-50/10 min-h-[400px] shadow-sm relative overflow-hidden text-center">
                   <div className="absolute top-0 w-full h-1 bg-gradient-to-r from-red-500 to-orange-400"></div>
                   <div className="p-5 bg-white rounded-full mb-6 shadow-sm border border-slate-200">
                      <UploadCloud className="w-10 h-10 text-slate-400" />
                   </div>
                   <h3 className="text-3xl font-black text-slate-800 mb-4 tracking-tight">Cloud Vault Locked</h3>
                   <p className="text-slate-500 font-medium text-base mb-8 max-w-md">Free tier accounts do not receive Cloud Vault access. Unlock the Vault to strictly store your documents, PDFs, and notes natively in Firebase.</p>
                   
                   <Link href="/pricing" className="px-8 py-3.5 bg-indigo-600 border border-indigo-700 text-white font-bold text-sm rounded-xl hover:bg-indigo-700 transition-all shadow-sm">
                      Unlock 1GB Storage Vault for ₹199
                   </Link>
                </div>
             </motion.div>
          ) : !activeSubject ? (
             // --- GRID VIEW ---
             <motion.div key="grid" initial={{opacity:0, y:10}} animate={{opacity:1, y:0}} exit={{opacity:0, y:-10}}>
                <div className="flex flex-col md:flex-row items-start md:items-center justify-between mb-8 gap-4">
                   <h1 className="text-4xl font-serif font-black text-[#2a2a2a] tracking-tight shrink-0">Notes Tracker</h1>
                   <div className="w-full md:w-96 relative group">
                      <Search className="w-5 h-5 text-[#8b5a2b] absolute left-4 top-1/2 -translate-y-1/2"/>
                      <input 
                         type="text" 
                         value={searchQuery}
                         onChange={(e) => setSearchQuery(e.target.value)}
                         placeholder="Search Subjects, Topics, or #Hashtags..." 
                         className="w-full bg-[#f3efe9] border border-[#e5e0d8] rounded-full py-3 pl-12 pr-6 outline-none focus:bg-white focus:border-[#f97316]/50 transition-all font-medium text-sm text-[#2a2a2a]"
                      />
                      {searchQuery && (
                         <button onClick={() => setSearchQuery("")} className="absolute right-4 top-1/2 -translate-y-1/2 text-[#8b5a2b] font-bold text-[10px] uppercase">Clear</button>
                      )}
                   </div>
                </div>



                <div className="mb-10 bg-[#fef2f2] border border-[#ef4444]/20 p-4 rounded-xl flex items-center gap-3">
                   <AlertCircle className="w-5 h-5 text-[#ef4444] shrink-0" />
                   <p className="text-[#991b1b] text-sm font-bold">
                      Do not Upload the Current Affairs summary into the Cloud Core as the Admin has uploaded it already natively.
                   </p>
                </div>

                {searchQuery.trim() ? (
                   <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pb-12">
                      {filteredGlobalNotes.length === 0 ? (
                         <div className="col-span-full py-12 text-center text-[#a89f91] font-medium text-sm">No notes bound to this Hash/Sequence.</div>
                      ) : (
                         filteredGlobalNotes.map((note, index) => (
                            <div key={note.id ? `global-${note.id}-${index}` : `global-${index}`} onClick={(e) => { 
                               if ((e.target as HTMLElement).tagName.toLowerCase() === 'input') return;
                               if ((e.target as HTMLElement).closest('button')) return;
                               setActiveSubject(note.subject); 
                               setViewingNote(note); 
                            }} className={`bg-[#fdfbf7] ${selectedNotes.includes(note.id!) ? 'border-2 border-[#f97316] shadow-md' : 'border border-[#d1c8b8]'} rounded-xl p-6 relative shadow-sm hover:shadow-lg transition-all group flex flex-col cursor-pointer`}>
                               {/* Checkbox */}
                               <div className="absolute top-4 left-4 z-10">
                                   <input 
                                      type="checkbox" 
                                      checked={selectedNotes.includes(note.id!)}
                                      onChange={(e) => toggleNoteSelection(e as any, note.id!)}
                                      onClick={(e) => e.stopPropagation()}
                                      className="w-5 h-5 accent-[#f97316] cursor-pointer"
                                   />
                               </div>

                               {note.hasUpdates ? (
                                  <div className="absolute top-4 right-4 bg-emerald-500/10 border border-emerald-500/60 px-4 py-1.5 rounded-full text-[10px] font-black uppercase text-emerald-600 flex items-center gap-1.5 shadow-sm transition-colors animate-pulse">
                                     <BellRing className="w-3 h-3"/> UPDATES
                                  </div>
                               ) : note.disableUpdates ? (
                                  <div className="absolute top-4 right-4 bg-[#fee2e2] border border-[#ef4444]/30 px-3 py-1 rounded-full text-xs font-bold text-[#ef4444] flex items-center gap-1 shadow-sm opacity-90">
                                     <EyeOff className="w-3 h-3"/> DISABLED
                                  </div>
                               ) : (
                                  <div className="absolute top-4 right-4 bg-[#f3efe9] border border-[#d1c8b8]/30 px-3 py-1 rounded-full text-xs font-bold text-[#a89f91] flex items-center gap-1 shadow-sm opacity-60">
                                     <Bell className="w-3 h-3"/> NO UPDATES
                                  </div>
                               )}
                               
                               <div className="flex gap-2 items-center mb-3 pr-24 mt-4 w-full">
                                  {note.isStarred && <Star className="w-5 h-5 text-[#f97316] fill-[#f97316] shrink-0" />}
                                  <h4 className="text-xl font-serif font-bold text-[#2a2a2a] group-hover:text-[#f97316] transition-colors truncate">{formatNoteTitle(note.title)}</h4>
                                  {note.isStaged && (
                                     <span className="px-2 py-0.5 bg-purple-50 text-purple-700 border border-purple-200/60 rounded text-[10px] font-bold tracking-wide shrink-0">
                                        Cloud Vault
                                     </span>
                                  )}
                               </div>
                               
                               <p className="text-[#666666] text-sm leading-relaxed mb-6 whitespace-pre-wrap flex-1 line-clamp-3 overflow-hidden">
                                  {note.type === 'file' && !note.isExtracting ? (note.content && note.content.length > 5 ? getPlainPreview(note.content) : "Native file payload attached safely retaining original bytes entirely.") : getPlainPreview(note.content)}
                               </p>
                               
                               {note.isExtracting && note.jobId && (
                                  <div className="mb-4 w-full">
                                     <ExtractionProgress jobId={note.jobId} />
                                  </div>
                               )}

                               <div className="flex items-center justify-between border-t border-[#e5e0d8] pt-4 mt-auto">
                                  <span className="flex items-center gap-2 text-xs font-bold text-[#8b5a2b] bg-[#f3efe9] px-3 py-1.5 rounded-md">
                                     <BookOpen className="w-3 h-3"/> {note.subject}
                                  </span>
                                  <div className="flex items-center gap-4">
                                     <div className="flex flex-col text-right pr-2">
                                        <span className="text-[11px] font-bold text-[#8b5a2b]">
                                           Created: {note.createdAt ? new Date(note.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric'}) : 'Today'}
                                        </span>
                                        {note.lastSyncDate && (
                                           <span className="text-[10px] font-medium text-[#a89f91]">
                                              Synced: {new Date(note.lastSyncDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric'})}
                                           </span>
                                        )}
                                     </div>
                                     <button onClick={async (e) => { e.stopPropagation(); await deleteCloudNote(note); await loadVault(); }} className="text-[#a89f91] hover:text-red-500 transition-colors" title="Delete Note">
                                        <Trash2 className="w-4 h-4"/>
                                     </button>
                                     {note.hasUpdates && (
                                        <button onClick={(e) => { e.stopPropagation(); setShowBlockchainUpdates(note); }} className="text-xs font-black text-emerald-500 underline underline-offset-2 hover:text-emerald-400 transition-colors relative z-10 block px-1">
                                           See Updates
                                        </button>
                                     )}
                                  </div>
                               </div>
                            </div>
                         ))
                      )}
                   </div>
                ) : (
                   allSubjects.map((group, idx) => (
                   <div key={idx} className="mb-10">
                      <div className="flex items-center justify-between mb-4">
                         <h3 className="text-sm font-black uppercase tracking-widest text-[#a89f91]">{group.title}</h3>
                         {group.title === "Core Studies" && (
                            <button onClick={() => setIsPdfExtractSplitModalOpen(true)} className="flex items-center gap-2 px-3 py-1.5 bg-[#fdf4ed] hover:bg-[#f97316]/20 border border-[#f97316]/30 text-[#d95f0e] rounded-lg text-xs font-bold transition-all shadow-sm">
                               <FileText className="w-3.5 h-3.5"/>
                               Extract PDF
                            </button>
                         )}
                      </div>
                       <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                         {group.items.length === 0 && group.title === "Optional Mastery" && (
                            <button onClick={() => setIsOptionalModalOpen(true)} className="p-6 bg-[#fdf4ed] border-2 border-dashed border-[#f97316]/30 rounded-2xl flex items-center justify-center gap-3 text-[#f97316] font-bold hover:bg-[#fdfcfb] transition-all min-h-[120px] col-span-full md:col-span-1 shadow-sm">
                               <Plus className="w-5 h-5"/> Configure Optional Track
                            </button>
                         )}
                         {group.items.map(subject => {
                            const notesCount = getNotesForSubject(subject).length;
                            const hUpdates = getNotesForSubject(subject).reduce((acc, n) => {
                               if (n.hasUpdates) return acc + 1;
                               return acc;
                            }, 0);
                            const isCustomCore = customCoreSubjects.includes(subject) && group.title === "Core Studies";
                            return (
                               <div 
                                 key={subject} 
                                 className="relative group p-6 bg-white border border-[#e5e0d8] rounded-2xl transition-all flex items-start justify-between overflow-hidden hover:shadow-xl hover:border-[#d1c8b8]"
                               >
                                  <div className="flex-1 cursor-pointer pr-4" onClick={() => setActiveSubject(subject)}>
                                     <h4 className="text-xl font-serif font-bold text-[#2a2a2a] mb-1 group-hover:text-[#f97316] transition-colors">{subject}</h4>
                                     <p className="text-[#8b5a2b]/60 text-sm font-medium">{notesCount} Structural Notes</p>
                                  </div>
                                  <div className="flex items-center gap-3">
                                     {hUpdates > 0 && (
                                        <span className="w-8 h-8 rounded-full bg-[#fdf4ed] text-[#f97316] text-xs font-black flex items-center justify-center shrink-0 border border-[#f97316]/20">
                                           {hUpdates}
                                        </span>
                                     )}
                                     {isCustomCore && (
                                        <button 
                                           onClick={(e) => {
                                              e.stopPropagation();
                                              const updated = customCoreSubjects.filter(s => s !== subject);
                                              setCustomCoreSubjects(updated);
                                              try { localStorage.setItem(`local_custom_core_${userId}`, JSON.stringify(updated)); } catch(e) {}
                                           }}
                                           className="p-2 opacity-0 group-hover:opacity-100 bg-[#fdf4ed] hover:bg-[#f97316]/20 text-[#d95f0e] rounded-md transition-all shrink-0"
                                           title="Delete Custom Folder"
                                        >
                                           <X className="w-4 h-4"/>
                                        </button>
                                     )}
                                  </div>
                               </div>
                            )
                         })}
                         {group.title === "Core Studies" && (
                            <button onClick={() => setIsAddCoreModalOpen(true)} className="p-6 bg-[#f3efe9]/50 border-2 border-dashed border-[#d1c8b8] rounded-2xl flex items-center justify-center gap-3 text-[#a89f91] font-bold hover:bg-[#fdfcfb] hover:border-[#f97316]/30 hover:text-[#f97316] transition-all min-h-[120px] shadow-sm">
                               <Plus className="w-5 h-5"/> Add Subject
                            </button>
                         )}
                      </div>
                   </div>
                 ))
                )}
              </motion.div>
          ) : (
             // --- DETAIL SUBJECT VIEW ---
             <motion.div key="detail" initial={{opacity:0, x:20}} animate={{opacity:1, x:0}} exit={{opacity:0, x:-20}}>
                
                {/* Header Row */}
                <div className="flex flex-col md:flex-row md:items-center justify-between border-b border-[#e5e0d8] pb-6 mb-8 gap-4">
                   <div className="flex items-center gap-4">
                      <button onClick={() => setActiveSubject(null)} className="p-2 hover:bg-[#f3efe9] rounded-xl transition-colors">
                         <ArrowLeft className="w-6 h-6 text-[#2a2a2a]" />
                      </button>
                      <h2 className="text-3xl font-serif font-bold text-[#2a2a2a]">{activeSubject}</h2>
                      <div className="relative">
                         {updateCount > 0 ? <BellRing className="w-6 h-6 text-[#f97316]" /> : <Bell className="w-6 h-6 text-[#a89f91]" />}
                         {updateCount > 0 && (
                            <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#f97316] text-white text-[10px] font-black flex items-center justify-center animate-bounce border-2 border-[#fdfcfb]">
                               {updateCount}
                            </span>
                         )}
                      </div>
                   </div>
                   <div className="relative shrink-0 w-full md:w-auto">
                      <ListFilter className="w-5 h-5 text-[#8b5a2b] absolute left-3 top-1/2 -translate-y-1/2"/>
                      <select 
                         value={sortOption} 
                         onChange={(e) => setSortOption(e.target.value)}
                         className="w-full md:w-auto appearance-none bg-[#f3efe9] border border-[#e5e0d8] rounded-xl py-3 pl-10 pr-8 outline-none focus:bg-white focus:border-[#f97316]/50 transition-all font-medium text-sm text-[#2a2a2a] cursor-pointer"
                      >
                         <option value="newest">Newest & Date</option>
                         <option value="az">Ascending (A-Z)</option>
                         <option value="sync">Last Synced</option>
                         <option value="starred">Starred Priority</option>
                      </select>
                   </div>
                </div>

                {/* Sub Header Badge */}
                <div className="mb-6">
                   <span className="px-3 py-1 bg-[#fdf4ed] text-[#8b5a2b] border border-[#f97316]/20 rounded-md text-xs font-bold flex items-center inline-flex gap-2">
                      <BookOpen className="w-3 h-3"/> Tracker Core Matrix
                   </span>
                </div>

                {/* Intelligent Update Alerts Panel */}
                <div className="p-6 bg-[#eef9f0] border border-[#d1e8d5] rounded-xl mb-8 flex flex-col md:flex-row md:items-start justify-between gap-6 shadow-sm">
                   <div className="space-y-4 flex-1">
                      <div>
                         <h4 className="text-lg font-bold text-[#2e4a35]">Update Alerts</h4>
                         <p className="text-[#4e7658] text-sm">Choose which ingestion engines trigger active notifications.</p>
                      </div>
                      <div className="space-y-3">
                         <label className="flex items-center gap-3 cursor-pointer group">
                            <input type="checkbox" defaultChecked className="w-5 h-5 accent-[#f97316] rounded" />
                            <span className="text-[#8b5a2b] text-sm font-medium group-hover:text-[#f97316] transition-colors">New PDF Uploaded Cross-Ref</span>
                         </label>
                         <label className="flex items-center gap-3 cursor-pointer group">
                            <input type="checkbox" defaultChecked className="w-5 h-5 accent-[#f97316] rounded" />
                            <span className="text-[#8b5a2b] text-sm font-medium group-hover:text-[#f97316] transition-colors">Daily Current Affairs Scrapes</span>
                         </label>
                         <label className="flex items-center gap-3 cursor-pointer group">
                            <input type="checkbox" defaultChecked className="w-5 h-5 accent-[#f97316] rounded" />
                            <span className="text-[#8b5a2b] text-sm font-medium group-hover:text-[#f97316] transition-colors">Vision AI Structural Vectors</span>
                         </label>
                      </div>
                   </div>
                   <button className="px-4 py-2 bg-[#c6eccc] text-[#2e4a35] rounded-full text-xs font-bold shadow-sm whitespace-nowrap">
                      Receive Updates
                   </button>
                </div>

                {/* Add a Note Dashed Trigger */}
                {!isEditorOpen && (
                   <button onClick={() => setIsAddModalOpen(true)} className="w-full py-6 border-2 border-dashed border-[#d1c8b8] rounded-xl text-[#a89f91] hover:text-[#8b5a2b] hover:border-[#8b5a2b] hover:bg-[#f3efe9] transition-all flex items-center justify-center gap-3 font-medium mb-8">
                      <Plus className="w-5 h-5"/> + Add a Node Vector
                   </button>
                )}

                {/* Editor Surface */}
                {isEditorOpen && (
                   <div className="mb-8 bg-white border border-[#e5e0d8] rounded-2xl overflow-hidden shadow-2xl animate-in zoom-in-95 duration-200">
                      <div className="p-4 border-b border-[#e5e0d8] bg-[#fdfcfb]">
                         <div className="flex items-center justify-between mb-3">
                            <input type="text" value={noteTitle} onChange={e=>setNoteTitle(e.target.value)} placeholder="Note Title Identifier..." className="text-xl font-serif font-bold text-[#2a2a2a] outline-none bg-transparent w-full"/>
                            <button onClick={saveToTracker} disabled={isProcessing} className="px-5 py-2 bg-[#f97316] text-white rounded-lg text-sm font-bold flex items-center gap-2 hover:bg-[#d95f0e] transition-colors whitespace-nowrap disabled:opacity-50 ml-4 min-w-[160px] justify-center">
                               {isProcessing ? (
                                  <><Loader2 className="w-4 h-4 animate-spin"/> {savingStatus || "Processing"}</>
                               ) : "Save to Notes"}
                            </button>
                            <button onClick={handleCancelEditor} className="px-4 py-2 text-[#8b5a2b] font-bold text-sm ml-2 hover:bg-[#f3efe9] rounded-md transition-colors">Cancel</button>
                         </div>
                         <input type="text" value={noteTags} onChange={e=>setNoteTags(e.target.value)} placeholder="Hashtags (comma separated e.g. #Economy, #UPSC)" className="w-full text-sm font-medium text-[#8b5a2b] outline-none bg-transparent border-t border-dashed border-[#e5e0d8] pt-3"/>
                      </div>

                      <div className="p-6">
                         {activeMode === 'file' && (
                            <div className="space-y-4">
                               <div className="flex flex-col md:flex-row gap-4">
                                  <div className="bg-[#f3efe9] rounded-xl p-6 text-center border-2 border-dashed border-[#d1c8b8] flex-1">
                                     <input type="file" ref={fileInputRef} onChange={handleFileUpload} className="hidden" accept=".pdf,.doc,.docx" />
                                     {activeFile ? (
                                        <div className="font-bold text-[#8b5a2b]"><File className="w-8 h-8 mx-auto mb-2 text-[#f97316]"/> {activeFile.name} Attached</div>
                                     ) : (
                                        <button onClick={()=>fileInputRef.current?.click()} className="text-[#8b5a2b] font-bold text-sm hover:text-[#f97316] transition-colors"><UploadCloud className="w-8 h-8 mx-auto mb-2"/> Upload Local PDF/Document</button>
                                     )}
                                  </div>
                                  {activeFile?.name.toLowerCase().endsWith('.docx') || activeFile?.name.toLowerCase().endsWith('.doc') ? (
                                    <button onClick={extractDOCXContent} disabled={!activeFile || isProcessing} className="px-6 py-4 bg-[#eef9f0] text-[#2e4a35] border border-[#d1e8d5] rounded-xl font-bold flex flex-col items-center justify-center gap-2 disabled:opacity-50 hover:bg-[#c6eccc] transition-colors min-w-[160px]">
                                       {isProcessing ? (
                                           <><Loader2 className="animate-spin w-6 h-6"/> {extractionProgress}%</>
                                       ) : (
                                           <><Wand2 className="w-6 h-6"/> Extract DOCX</>
                                       )}
                                    </button>
                                  ) : (
                                    <button onClick={extractPDFContent} disabled={!activeFile || isProcessing} className="px-6 py-4 bg-[#eef9f0] text-[#2e4a35] border border-[#d1e8d5] rounded-xl font-bold flex flex-col items-center justify-center gap-2 disabled:opacity-50 hover:bg-[#c6eccc] transition-colors min-w-[160px]">
                                       {isProcessing ? (
                                           <><Loader2 className="animate-spin w-6 h-6"/> {extractionProgress}%</>
                                       ) : (
                                           <><FileText className="w-6 h-6 text-[#2e4a35]"/> Extract Content</>
                                       )}
                                    </button>
                                  )}
                               </div>
                               {isProcessing && (
                                   <div className="w-full bg-[#f3efe9] rounded-full h-1.5 overflow-hidden mb-4">
                                       <div className="bg-[#f97316] h-1.5 rounded-full transition-all duration-300 ease-out" style={{ width: `${extractionProgress}%` }} />
                                   </div>
                               )}
                               <RichTextEditor value={noteContent} onChange={setNoteContent} placeholder="Extracted AI PDF text will map here for your explicit review and modification before syncing..." className="w-full h-40 bg-[#fdfcfb] border border-[#e5e0d8] rounded-xl p-4 text-[#333] font-sans text-sm outline-none focus:border-[#f97316]/50" />
                            </div>
                         )}

                         {activeMode === 'camera' && (
                            <div className="space-y-4">
                               <div className="flex gap-4">
                                  <input type="file" ref={cameraInputRef} onChange={handleCameraUpload} className="hidden" accept="image/*" capture="environment" />
                                  <button onClick={()=>cameraInputRef.current?.click()} className="px-4 py-2 bg-[#f3efe9] text-[#8b5a2b] rounded-lg font-bold text-sm flex items-center gap-2 border border-[#e5e0d8] hover:border-[#d1c8b8]">
                                     <Camera className="w-4 h-4"/> Select Image Map
                                  </button>
                                  <button onClick={() => executeExtractionCall('/api/notes/extract-ocr', { base64Image: cameraImage })} disabled={!cameraImage || isProcessing} className="px-4 py-2 bg-[#f97316] text-white rounded-lg font-bold text-sm flex items-center gap-2 disabled:opacity-30">
                                     {isProcessing ? <Loader2 className="animate-spin w-4 h-4"/> : "Decode Vision OCR"}
                                  </button>
                               </div>
                               {cameraImage && <div className="p-2 border border-[#e5e0d8] rounded-xl bg-gray-50"><img src={cameraImage} className="max-h-48 object-contain mx-auto rounded-lg"/></div>}
                               <RichTextEditor value={noteContent} onChange={setNoteContent} placeholder="OCR Mapping resolves here..." className="w-full h-48 bg-[#fdfcfb] border border-[#e5e0d8] rounded-xl p-4 text-[#333] font-sans text-sm outline-none focus:border-[#f97316]/50" />
                            </div>
                         )}

                         {activeMode === 'url' && (
                            <div className="space-y-4">
                               <div className="flex gap-4">
                                  <input type="url" value={sourceUrl} onChange={e=>setSourceUrl(e.target.value)} placeholder="https:// target..." className="flex-1 bg-[#fdfcfb] border border-[#e5e0d8] rounded-lg px-4 font-medium text-sm outline-none focus:border-[#f97316]/50" />
                                  <button onClick={() => executeExtractionCall('/api/notes/extract-url', { url: sourceUrl })} disabled={!sourceUrl || isProcessing} className="px-6 py-3 bg-[#f97316] text-white rounded-lg font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-30">
                                     {isProcessing ? <Loader2 className="animate-spin w-4 h-4"/> : "Scrape DOM"}
                                  </button>
                               </div>
                               <RichTextEditor value={noteContent} onChange={setNoteContent} placeholder="HTML structurally translates here..." className="w-full h-48 bg-[#fdfcfb] border border-[#e5e0d8] rounded-xl p-4 text-[#333] font-sans text-sm outline-none focus:border-[#f97316]/50" />
                            </div>
                         )}

                         {activeMode === 'text' && (
                             <RichTextEditor value={noteContent} onChange={setNoteContent} placeholder="Write absolute mastery..." className="w-full h-64 bg-transparent outline-none text-[#333] font-medium text-base" />
                         )}

                         {activeMode === 'langchain' && (
                            <div className="space-y-4">
                               <div className="p-4 bg-[#fdf4ed] border border-[#f97316]/20 rounded-xl mb-2">
                                  <div className="flex items-center gap-2 text-[#f97316] font-bold text-sm mb-1">
                                     <Sparkles className="w-4 h-4" /> LangChain RAG Notes Generator
                                  </div>
                                  <p className="text-xs text-[#8b5a2b]">
                                     Extracts relevant vector context from your Vault & knowledge base and synthesizes an exhaustive, structured study note using LangChain.
                                  </p>
                               </div>
                               <div className="flex gap-3">
                                  <input 
                                     type="text" 
                                     value={aiTopic} 
                                     onChange={e => setAiTopic(e.target.value)} 
                                     placeholder="Enter UPSC Topic (e.g. Basic Structure Doctrine, Green Hydrogen, Article 370)..." 
                                     className="flex-1 bg-[#fdfcfb] border border-[#e5e0d8] rounded-xl px-4 py-3 text-sm outline-none focus:border-[#f97316]"
                                     onKeyDown={e => { if (e.key === 'Enter') executeLangChainNoteGeneration(); }}
                                  />
                                  <button 
                                     onClick={executeLangChainNoteGeneration} 
                                     disabled={!aiTopic.trim() || isProcessing} 
                                     className="px-6 py-3 bg-[#f97316] hover:bg-[#d95f0e] text-white rounded-xl font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-40 transition-all shrink-0"
                                  >
                                     {isProcessing ? <Loader2 className="animate-spin w-4 h-4" /> : <><Sparkles className="w-4 h-4"/> Generate via LangChain</>}
                                  </button>
                               </div>
                               <RichTextEditor value={noteContent} onChange={setNoteContent} placeholder="Generated LangChain study note will populate here for review & edits..." className="w-full h-64 bg-[#fdfcfb] border border-[#e5e0d8] rounded-xl p-4 text-[#333] font-sans text-sm outline-none focus:border-[#f97316]/50" />
                            </div>
                         )}
                      </div>
                   </div>
                )}

                {/* Display Notes Array */}
                {!isEditorOpen && (
                   <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pb-12">
                      {activeNotes.length === 0 ? (
                         <div className="col-span-full py-12 text-center text-[#a89f91] font-medium text-sm">Target nodes explicitly empty.</div>
                      ) : (
                         activeNotes.map((note, index) => (
                            <div key={note.id ? `note-${note.id}-${index}` : `note-${index}`} onClick={(e) => { 
                               if ((e.target as HTMLElement).tagName.toLowerCase() === 'input') return;
                               if ((e.target as HTMLElement).closest('button')) return;
                               setViewingNote(note); 
                            }} className={`bg-[#fdfbf7] ${selectedNotes.includes(note.id!) ? 'border-2 border-[#f97316] shadow-md' : 'border border-[#d1c8b8]'} rounded-xl p-6 relative shadow-sm hover:shadow-lg transition-all group flex flex-col cursor-pointer`}>
                               {/* Checkbox */}
                               <div className="absolute top-4 left-4 z-10">
                                   <input 
                                      type="checkbox" 
                                      checked={selectedNotes.includes(note.id!)}
                                      onChange={(e) => toggleNoteSelection(e as any, note.id!)}
                                      onClick={(e) => e.stopPropagation()}
                                      className="w-5 h-5 accent-[#f97316] cursor-pointer"
                                   />
                               </div>

                               {note.hasUpdates ? (
                                  <div className="absolute top-4 right-4 bg-emerald-500/10 border border-emerald-500/60 px-4 py-1.5 rounded-full text-[10px] font-black uppercase text-emerald-600 flex items-center gap-1.5 shadow-sm transition-colors animate-pulse">
                                     <BellRing className="w-3 h-3"/> UPDATES
                                  </div>
                               ) : note.disableUpdates ? (
                                  <div className="absolute top-4 right-4 bg-[#fee2e2] border border-[#ef4444]/30 px-3 py-1 rounded-full text-xs font-bold text-[#ef4444] flex items-center gap-1 shadow-sm opacity-90">
                                     <EyeOff className="w-3 h-3"/> DISABLED
                                  </div>
                               ) : (
                                  <div className="absolute top-4 right-4 bg-[#f3efe9] border border-[#d1c8b8]/30 px-3 py-1 rounded-full text-xs font-bold text-[#a89f91] flex items-center gap-1 shadow-sm opacity-60">
                                     <Bell className="w-3 h-3"/> NO UPDATES
                                  </div>
                               )}
                               
                               <div className="flex gap-2 items-center mb-3 pr-24 mt-4 w-full">
                                  {note.isStarred && <Star className="w-5 h-5 text-[#f97316] fill-[#f97316] shrink-0" />}
                                  <h4 className="text-xl font-serif font-bold text-[#2a2a2a] group-hover:text-[#f97316] transition-colors truncate">{formatNoteTitle(note.title)}</h4>
                                  {note.isStaged && (
                                     <span className="px-2 py-0.5 bg-purple-50 text-purple-700 border border-purple-200/60 rounded text-[10px] font-bold tracking-wide shrink-0">
                                        Cloud Vault
                                     </span>
                                  )}
                               </div>
                               
                               <p className="text-[#666666] text-sm leading-relaxed mb-6 line-clamp-3 overflow-hidden flex-1">
                                  {note.type === 'file' ? (note.content && note.content.length > 5 ? getPlainPreview(note.content) : "Native file payload attached safely retaining original bytes entirely.") : getPlainPreview(note.content)}
                               </p>

                               <div className="flex items-center justify-between border-t border-[#e5e0d8] pt-4 mt-auto">
                                  <span className="flex items-center gap-2 text-xs font-bold text-[#8b5a2b] bg-[#f3efe9] px-3 py-1.5 rounded-md">
                                     {note.type === 'file' && <File className="w-3 h-3"/>}
                                     {note.type === 'camera' && <Camera className="w-3 h-3"/>}
                                     {note.type === 'url' && <Globe className="w-3 h-3"/>}
                                     {note.type === 'text' && <FileText className="w-3 h-3"/>}
                                     {note.type === 'langchain' && <Sparkles className="w-3 h-3 text-[#f97316]"/>}
                                     {note.type === 'langchain' ? 'LANGCHAIN RAG' : note.type.toUpperCase()}
                                  </span>
                                  <div className="flex items-center gap-4">
                                     <div className="flex flex-col text-right pr-2">
                                        <span className="text-[11px] font-bold text-[#8b5a2b]">
                                           Created: {note.createdAt ? new Date(note.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric'}) : 'Today'}
                                        </span>
                                        {note.lastSyncDate && (
                                           <span className="text-[10px] font-medium text-[#a89f91]">
                                              Synced: {new Date(note.lastSyncDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric'})}
                                           </span>
                                        )}
                                     </div>
                                     <button onClick={async (e) => { e.stopPropagation(); await deleteCloudNote(note); await loadVault(); }} className="text-[#a89f91] hover:text-red-500 transition-colors" title="Delete Note">
                                        <Trash2 className="w-4 h-4"/>
                                     </button>
                                     {note.hasUpdates && (
                                        <button onClick={(e) => { e.stopPropagation(); setShowBlockchainUpdates(note); }} className="text-xs font-black text-[#10b981] underline underline-offset-2 hover:text-[#059669] transition-colors relative z-10 block px-2">
                                           See Updates
                                        </button>
                                     )}
                                  </div>
                               </div>
                            </div>
                         ))
                      )}
                   </div>
                )}
             </motion.div>
          )}
          </AnimatePresence>
        </div>{/* END main max-w-4xl container */}

        {/* Merge Success Popup */}
        <AnimatePresence>
          {mergeSuccessData && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
              onClick={() => setMergeSuccessData(null)}
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.85, y: 30 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.85, y: 30 }}
                transition={{ type: 'spring', stiffness: 300, damping: 25 }}
                onClick={e => e.stopPropagation()}
                className="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden border border-emerald-100"
              >
                {/* Green Header */}
                <div className="bg-gradient-to-br from-emerald-500 to-emerald-600 p-6 text-white">
                  <div className="flex items-center gap-3 mb-3">
                    <div className="w-10 h-10 rounded-2xl bg-white/20 flex items-center justify-center shrink-0">
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                      </svg>
                    </div>
                    <div>
                      <p className="text-xs font-bold uppercase tracking-widest text-emerald-100">AI Merge Complete</p>
                      <h3 className="font-black text-lg leading-tight">{mergeSuccessData.noteTitle}</h3>
                    </div>
                  </div>
                  <p className="text-emerald-100 text-sm font-medium">
                    {mergeSuccessData.mergedItems.length} source{mergeSuccessData.mergedItems.length !== 1 ? 's' : ''} successfully synthesized into your note.
                  </p>
                </div>

                {/* Merged Items List */}
                <div className="p-5">
                  <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-3">Sources Integrated</p>
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {mergeSuccessData.mergedItems.map((item, i) => (
                      <motion.div
                        key={i}
                        initial={{ opacity: 0, x: -10 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: i * 0.06 }}
                        className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100"
                      >
                        <div className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0 mt-0.5 text-[10px] font-black">
                          {i + 1}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-800 leading-tight truncate">{item.title}</p>
                          <p className="text-[11px] text-slate-400 mt-0.5 font-medium">{item.source} · {item.date}</p>
                        </div>
                      </motion.div>
                    ))}
                  </div>

                  <button
                    onClick={() => setMergeSuccessData(null)}
                    className="mt-4 w-full py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white font-black text-sm uppercase tracking-widest transition-colors shadow-lg shadow-emerald-200"
                  >
                    Done
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

       {/* Addition Modal Array */}
       <AnimatePresence>
          {isAddModalOpen && (
             <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                <motion.div initial={{scale:0.95}} animate={{scale:1}} exit={{scale:0.95}} className="bg-[#fdfcfb] rounded-3xl w-full max-w-xl overflow-hidden shadow-2xl">
                   <div className="p-6 border-b border-[#e5e0d8] flex items-center justify-between">
                      <h3 className="text-xl font-serif font-bold text-[#2a2a2a]">Ingestion Core Matrix</h3>
                      <button onClick={() => setIsAddModalOpen(false)} className="text-[#8b5a2b] hover:text-[#2a2a2a] transition-colors font-bold text-sm">Close</button>
                   </div>
                   <div className="p-6 grid grid-cols-2 gap-4">
                      
                      <button onClick={() => startIngestion('file')} className="p-6 border border-[#e5e0d8] rounded-2xl flex flex-col items-center justify-center gap-3 hover:bg-[#eef9f0] hover:border-[#d1e8d5] transition-all group">
                         <div className="w-12 h-12 rounded-full bg-[#e5e0d8] group-hover:bg-[#c6eccc] flex items-center justify-center transition-colors">
                            <UploadCloud className="w-6 h-6 text-[#2a2a2a] group-hover:text-[#2e4a35]" />
                         </div>
                         <div className="text-center">
                            <h4 className="font-bold text-[#2a2a2a] text-sm">Local Array</h4>
                            <p className="text-xs text-[#8b5a2b]/60 mt-1">Upload PDF / Doc</p>
                         </div>
                      </button>

                      <button onClick={() => startIngestion('url')} className="p-6 border border-[#e5e0d8] rounded-2xl flex flex-col items-center justify-center gap-3 hover:bg-[#fdf4ed] hover:border-[#f97316]/30 transition-all group">
                         <div className="w-12 h-12 rounded-full bg-[#e5e0d8] group-hover:bg-[#f97316]/20 flex items-center justify-center transition-colors">
                            <Globe className="w-6 h-6 text-[#2a2a2a] group-hover:text-[#f97316]" />
                         </div>
                         <div className="text-center">
                            <h4 className="font-bold text-[#2a2a2a] text-sm">Parse Web</h4>
                            <p className="text-xs text-[#8b5a2b]/60 mt-1">URL Native Scrape</p>
                         </div>
                      </button>

                      <button onClick={() => startIngestion('text')} className="p-6 border border-[#e5e0d8] rounded-2xl flex flex-col items-center justify-center gap-3 hover:bg-[#f3efe9] hover:border-[#d1c8b8] transition-all group">
                         <div className="w-12 h-12 rounded-full bg-[#e5e0d8] group-hover:bg-[#d1c8b8] flex items-center justify-center transition-colors">
                            <FileText className="w-6 h-6 text-[#2a2a2a]" />
                         </div>
                         <div className="text-center">
                            <h4 className="font-bold text-[#2a2a2a] text-sm">Construct Text</h4>
                            <p className="text-xs text-[#8b5a2b]/60 mt-1">Manual MD Entry</p>
                         </div>
                      </button>

                      <button onClick={() => startIngestion('camera')} className="p-6 border border-[#e5e0d8] rounded-2xl flex flex-col items-center justify-center gap-3 hover:bg-[#fdf4ed] hover:border-[#f97316]/30 transition-all group">
                         <div className="w-12 h-12 rounded-full bg-[#e5e0d8] group-hover:bg-[#f97316]/20 flex items-center justify-center transition-colors">
                            <Camera className="w-6 h-6 text-[#2a2a2a] group-hover:text-[#f97316]" />
                         </div>
                         <div className="text-center">
                            <h4 className="font-bold text-[#2a2a2a] text-sm">Vision Camera</h4>
                            <p className="text-xs text-[#8b5a2b]/60 mt-1">AI Handwrite OCR</p>
                         </div>
                      </button>
                      
                      <button onClick={() => startIngestion('langchain')} className="p-6 border-2 border-[#f97316]/40 bg-[#fdf4ed] rounded-2xl flex flex-col items-center justify-center gap-3 hover:bg-[#f97316]/10 hover:border-[#f97316] transition-all group col-span-2 shadow-sm">
                         <div className="w-12 h-12 rounded-full bg-[#f97316]/20 group-hover:bg-[#f97316]/30 flex items-center justify-center transition-colors">
                            <Sparkles className="w-6 h-6 text-[#f97316]" />
                         </div>
                         <div className="text-center">
                            <h4 className="font-bold text-[#f97316] text-sm flex items-center gap-1.5 justify-center">LangChain AI RAG</h4>
                            <p className="text-xs text-[#8b5a2b] mt-0.5 font-medium">Synthesize Study Notes via LangChain</p>
                         </div>
                      </button>

                   </div>
                </motion.div>
             </motion.div>
          )}
       </AnimatePresence>

        {/* AI PDF Split Modal */}
        <AnimatePresence>
           {isPdfExtractSplitModalOpen && (
              <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                 <motion.div initial={{scale:0.95}} animate={{scale:1}} exit={{scale:0.95}} className="bg-[#fdfcfb] rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl">
                    <div className="p-6 border-b border-[#e5e0d8] flex items-center justify-between">
                       <h3 className="text-xl font-serif font-bold text-[#2a2a2a]">AI Multi-Subject PDF Extract</h3>
                       <button onClick={() => {setIsPdfExtractSplitModalOpen(false); setPdfSplitFile(null);}} className="text-[#8b5a2b] hover:text-[#2a2a2a] transition-colors font-bold text-sm">Close</button>
                    </div>
                    <div className="p-8">
                       <p className="text-sm text-[#8b5a2b]/80 mb-4 font-medium">Upload a comprehensive PDF. The AI will analyze the contents, chunk the data, and automatically map everything into Core Subjects as individual notes.</p>
                       
                       <div className="flex justify-end mb-3">
                          <div className="inline-flex items-center gap-2 text-xs font-medium text-[#8b5a2b] bg-[#fdf4ed] border border-[#f97316]/25 px-3 py-1 rounded-full shadow-2xs">
                             <Sparkles className="w-3.5 h-3.5 text-[#f97316] shrink-0" />
                             <span><strong>Optimization Tip:</strong> Compress your PDF before uploading to conserve credits.</span>
                          </div>
                       </div>
                       
                       <div className="bg-[#f3efe9] rounded-xl p-8 text-center border-2 border-dashed border-[#d1c8b8] mb-6 relative hover:bg-[#fdfcfb] transition-colors">
                          <input type="file" onChange={(e) => e.target.files && setPdfSplitFile(e.target.files[0])} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10" accept=".pdf" />
                          {pdfSplitFile ? (
                             (() => {
                                 const mb = pdfSplitFile.size / (1024 * 1024);
                                 const isMB = mb >= 1.0;
                                 const sizeText = isMB ? `${mb.toFixed(1)} MB` : `${Math.round(pdfSplitFile.size / 1024)} KB`;
                                 const credits = isMB ? Math.max(1, Math.round(mb)) : 1;
                                 return (
                                    <div className="font-bold text-[#8b5a2b] flex flex-col items-center">
                                       <File className="w-10 h-10 mb-2 text-[#f97316]"/>
                                       <span className="truncate max-w-xs">{pdfSplitFile.name}</span>
                                       <span className="text-xs text-[#f97316] font-black mt-2 bg-[#f97316]/10 px-3 py-1.5 rounded-full border border-[#f97316]/30 flex items-center gap-1">
                                          {sizeText} · {credits} Credit{credits > 1 ? 's' : ''} Required
                                       </span>
                                    </div>
                                 );
                              })()
                          ) : (
                             <div className="text-[#8b5a2b] font-bold text-sm flex flex-col items-center">
                                <UploadCloud className="w-10 h-10 mb-2 text-[#2a2a2a]"/>
                                Click or drag PDF here (1 Credit per MB, min 1 Credit)
                             </div>
                          )}
                       </div>
                       <button onClick={executePdfMultiExtract} disabled={!pdfSplitFile || isProcessing} className="w-full px-6 py-4 bg-[#f97316] hover:bg-[#d95f0e] text-white rounded-xl font-black text-sm flex items-center justify-center gap-2 disabled:opacity-50 transition-colors shadow-lg shadow-[#f97316]/20">
                          {isProcessing ? (
                              <><Loader2 className="animate-spin w-5 h-5"/> {savingStatus || "Processing..."}</>
                          ) : pdfSplitFile ? (
                              (() => {
                                 const mb = pdfSplitFile.size / (1024 * 1024);
                                 const isMB = mb >= 1.0;
                                 const sizeText = isMB ? `${mb.toFixed(1)} MB` : `${Math.round(pdfSplitFile.size / 1024)} KB`;
                                 const credits = isMB ? Math.max(1, Math.round(mb)) : 1;
                                 return <><FileText className="w-5 h-5"/> Run AI PDF Split Engine ({credits} Credit{credits > 1 ? 's' : ''} for {sizeText})</>;
                              })()
                          ) : (
                              <><FileText className="w-5 h-5"/> Select a PDF Document</>
                          )}
                       </button>
                    </div>
                 </motion.div>
              </motion.div>
           )}
        </AnimatePresence>

       {/* View Note Modal */}
       <AnimatePresence>
          {viewingNote && (
             <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} className="fixed inset-0 bg-black/40 backdrop-blur-sm flex justify-end z-50">
                <motion.div initial={{x:"100%"}} animate={{x:0}} exit={{x:"100%"}} transition={{type:"spring", damping:25, stiffness:200}} className="bg-[#fdfcfb] w-full max-w-2xl h-full shadow-2xl flex flex-col border-l border-[#e5e0d8]">
                   
                   <div className="p-8 border-b border-[#e5e0d8] flex items-start justify-between bg-white shrink-0">
                      <div className="pr-12">
                         <h2 className="text-3xl font-serif font-black text-[#2a2a2a] mb-3 leading-tight">{formatNoteTitle(viewingNote.title)}</h2>
                         <div className="flex flex-wrap items-center gap-3">
                            <span className="px-3 py-1 bg-[#eef9f0] text-[#2e4a35] rounded font-bold text-xs uppercase tracking-wider">{viewingNote.subject}</span>
                            <span className="text-sm font-medium text-[#8b5a2b]">{viewingNote.createdAt ? new Date(viewingNote.createdAt).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric'}) : 'Today'}</span>
                            
                            {viewingNote.fileUrl && (
                               <a href={viewingNote.fileUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs font-black text-[#f97316] hover:text-[#d95f0e] bg-[#fdf4ed] px-3 py-1 rounded-md transition-colors">
                                  <File className="w-3 h-3"/> Download Native File
                               </a>
                            )}
                            {viewingNote.type === 'url' && viewingNote.sourceUrl && (
                               <a href={viewingNote.sourceUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs font-black text-[#f97316] hover:text-[#d95f0e] bg-[#fdf4ed] px-3 py-1 rounded-md transition-colors">
                                  <Globe className="w-3 h-3"/> View Source URL
                               </a>
                            )}
                         </div>
                      </div>
                      <button onClick={() => setViewingNote(null)} className="p-3 bg-[#f3efe9] text-[#2a2a2a] rounded-full hover:bg-[#e5e0d8] hover:text-[#f97316] transition-colors shrink-0 absolute top-8 right-8">
                         <Plus className="w-6 h-6 rotate-45"/>
                      </button>
                   </div>

                   <div className="p-8 overflow-y-auto w-full custom-scrollbar flex-1 bg-[#fdfcfb]">
                      {viewingNote.isExtracting && viewingNote.jobId && (
                         <div className="mb-8 w-full">
                            <ExtractionProgress jobId={viewingNote.jobId} />
                         </div>
                      )}
                      
                      <div
                         className="prose prose-orange max-w-none text-slate-800 font-sans leading-relaxed text-[15px] md:text-base [&_h1]:text-xl md:[&_h1]:text-2xl [&_h1]:font-serif [&_h1]:font-black [&_h1]:mb-3 [&_h1]:mt-6 [&_h1]:text-slate-900 [&_h1]:border-b [&_h1]:border-slate-200 [&_h1]:pb-2 [&_h2]:text-base md:[&_h2]:text-lg [&_h2]:font-serif [&_h2]:font-bold [&_h2]:mb-2 [&_h2]:mt-5 [&_h2]:text-slate-900 [&_h2]:tracking-tight [&_h3]:text-[15px] md:[&_h3]:text-base [&_h3]:font-bold [&_h3]:mb-1.5 [&_h3]:mt-3.5 [&_h3]:text-slate-800 [&_h3]:tracking-tight [&_h4]:text-sm [&_h4]:font-bold [&_h4]:mb-1 [&_h4]:mt-2.5 [&_h4]:text-slate-700 [&_p]:mb-3.5 [&_p]:leading-relaxed [&_p]:text-slate-700 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:mb-3.5 [&_ul]:space-y-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:mb-3.5 [&_ol]:space-y-1 [&_li]:leading-relaxed [&_li]:text-slate-700 [&_strong]:font-bold [&_strong]:text-slate-900 [&_blockquote]:border-l-4 [&_blockquote]:border-[#f97316] [&_blockquote]:pl-4 [&_blockquote]:italic [&_blockquote]:bg-orange-50/50 [&_blockquote]:py-2 [&_blockquote]:rounded-r-lg [&_hr]:my-5 [&_hr]:border-slate-200"
                         dangerouslySetInnerHTML={{ __html: normalizeToHTML(viewingNote.content) }}
                      />

                       {/* Permanent Merged Sources Section */}
                       {viewingNote.mergedSources && viewingNote.mergedSources.length > 0 && (
                          <div className="mt-10 pt-8 border-t-2 border-dashed border-emerald-200">
                             <p className="text-[10px] font-black uppercase tracking-widest text-emerald-600 mb-4 flex items-center gap-2">
                                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                                Document Composed From · {viewingNote.mergedSources.length} source{viewingNote.mergedSources.length !== 1 ? 's' : ''}
                             </p>
                             <div className="space-y-2">
                                {viewingNote.mergedSources.map((src, i) => {
                                   const key = `merged-src-${i}`;
                                   const isOpen = !!expandedUpdates[key];
                                   const isVault = src.type === 'vault' || (src.title || "").toLowerCase().includes("vault") || (src.source || "").toLowerCase().includes("vault") || (src.source || "").toLowerCase().includes("raw notes");
                                   return (
                                      <div key={i} className={`border ${isVault ? 'border-violet-100' : 'border-emerald-100'} rounded-xl overflow-hidden`}>
                                         {/* Header row — always visible */}
                                         <button
                                            onClick={() => setExpandedUpdates(prev => ({ ...prev, [key]: !isOpen }))}
                                            className={`w-full flex items-center gap-3 ${isVault ? 'bg-violet-50 hover:bg-violet-100' : 'bg-emerald-50 hover:bg-emerald-100'} transition-colors px-4 py-3 text-left`}
                                         >
                                            <span className={`w-5 h-5 rounded-full ${isVault ? 'bg-violet-200 text-violet-700' : 'bg-emerald-200 text-emerald-700'} text-[10px] font-black flex items-center justify-center shrink-0`}>{i + 1}</span>
                                            <div className="flex-1 min-w-0">
                                               <p className="text-sm font-bold text-slate-800 leading-tight truncate">{formatUpdateTitle(src.title, src.source)}</p>
                                               <p className="text-[11px] text-slate-500 mt-0.5">{formatCleanSource(src.source)} · {src.date}</p>
                                            </div>
                                            <svg className={`w-4 h-4 ${isVault ? 'text-violet-500' : 'text-emerald-500'} shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7"/></svg>
                                         </button>
                                          {/* Expandable content/excerpt */}
                                          {isOpen && (() => {
                                             const isFullOpen = !!expandedUpdates[key + "-full"];
                                             const fullText = src.content || src.excerpt || "";
                                             const shortText = src.excerpt || src.content || "";
                                             const hasFullContent = fullText.length > 200;
                                             return (
                                                <div className={`px-5 py-4 ${isVault ? 'bg-[#f8f5fa]' : 'bg-[#f9f7f4]'} border-t ${isVault ? 'border-violet-100' : 'border-emerald-100'} space-y-3`}>
                                                   <div className="flex items-center gap-2">
                                                      {isVault ? (
                                                         <span className="text-[10px] font-black bg-violet-100 text-violet-700 px-2 py-0.5 rounded-full border border-violet-200">RAW NOTES</span>
                                                      ) : (
                                                         <span className="text-[10px] font-black bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full border border-emerald-200">GLOBAL NEWS</span>
                                                      )}
                                                      <span className={`text-[10px] font-black text-[#a89f91] uppercase tracking-widest bg-white border ${isVault ? 'border-violet-100' : 'border-emerald-100'} px-2 py-0.5 rounded ml-auto`}>
                                                         Date: {src.date}
                                                      </span>
                                                   </div>
                                                   <div className="bg-white p-5 rounded-2xl border border-[#d1c8b8] shadow-sm mb-4">
                                                      <div className="text-[#4a4a4a] text-sm font-medium leading-relaxed whitespace-pre-wrap break-words font-sans">
                                                         {formatUpdateText(
                                                            isFullOpen ? fullText : (shortText.length > 200 ? shortText.substring(0, 200) + "..." : shortText)
                                                         ) || (
                                                            <span className="text-xs text-slate-400 italic">No content available for this source.</span>
                                                         )}
                                                      </div>
                                                      {hasFullContent && (
                                                         <button 
                                                            onClick={() => setExpandedUpdates(prev => ({ ...prev, [key + "-full"]: !isFullOpen }))}
                                                            className="text-xs font-black text-[#f97316] hover:text-[#d95f0e] transition-colors underline underline-offset-2 mt-4 block cursor-pointer"
                                                         >
                                                            {isFullOpen ? "Show Less" : "Read Full Content"}
                                                         </button>
                                                      )}
                                                   </div>

                                                   {src.imageUrl && !src.imageUrl.toLowerCase().endsWith('.pdf') ? (
                                                      <div className="mb-4">
                                                         <img src={src.imageUrl} alt={src.title} className="w-full h-64 object-cover rounded-xl border border-[#e5e0d8] shadow-sm" />
                                                      </div>
                                                   ) : (
                                                      (src.source?.toLowerCase().includes("vault") || src.source?.toLowerCase().includes("raw notes") || src.title.toLowerCase().includes("[personal vault]") || src.title.includes("[Vault Data]")) && (!src.excerpt || src.excerpt.includes("Note:")) && (
                                                         <div className="mb-4 p-8 bg-[#f3efe9] rounded-xl border border-dashed border-[#d1c8b8] flex flex-col items-center justify-center gap-3">
                                                            <div className="w-12 h-12 bg-white rounded-full flex items-center justify-center shadow-sm">
                                                               <FileText className="w-6 h-6 text-[#f97316]" />
                                                            </div>
                                                            <p className="text-xs font-bold text-[#8b5a2b]">Staged Vault Document</p>
                                                         </div>
                                                      )
                                                   )}

                                                   <div className="pt-4 border-t border-dashed border-[#e5e0d8] flex items-center gap-2">
                                                      <span className="text-[10px] font-black text-[#a89f91] uppercase tracking-widest bg-[#f3efe9] px-2 py-1 rounded">Source: {formatCleanSource(src.source) || "Global Database"}</span>
                                                   </div>
                                                </div>
                                             );
                                          })()}
                                      </div>
                                   );
                                })}
                             </div>
                          </div>
                       )}
                      
                      {/* Appended Global Updates internally within Modal */}
                      {(() => {
                        const isNoteMerged = !!(viewingNote.isMerged || viewingNote.lastMergedTimestamp || (viewingNote.mergedSources && viewingNote.mergedSources.length > 0));
                        const validUpdates = (viewingNote.updatesList || []).filter(u => {
                          if (isNoteMerged) {
                            const isVault = u.type === 'vault' ||
                              (u.source || '').toLowerCase().includes('raw notes') ||
                              (u.source || '').toLowerCase().includes('user upload') ||
                              (u.source || '').toLowerCase().includes('vault') ||
                              (u.title || '').toLowerCase().includes('[personal vault]') ||
                              (u.title || '').includes('[Vault Data]');
                            if (isVault) return false;
                          }
                          return true;
                        });

                        if (!viewingNote.hasUpdates || validUpdates.length === 0) return null;

                        return (
                         <div className="mt-16 pt-8 border-t-2 border-dashed border-[#f97316]/30">
                            <div className="bg-[#fdf4ed] rounded-2xl p-6 border border-[#f97316]/20">
                               <h4 className="text-sm font-black text-[#f97316] uppercase tracking-widest mb-6 flex items-center gap-2">
                                  <BellRing className="w-5 h-5"/> Global Synchronized Updates
                               </h4>
                               <div className="space-y-4">
                                   {validUpdates.map((update, originalIndex) => ({ update, originalIndex })).sort((a, b) => {
                                      const isAVault = a.update.type === 'vault' || a.update.source?.toLowerCase().includes("vault") || a.update.source?.toLowerCase().includes("raw notes") || a.update.title.toLowerCase().includes("[personal vault]") || a.update.title.includes("[Vault Data]");
                                      const isBVault = b.update.type === 'vault' || b.update.source?.toLowerCase().includes("vault") || b.update.source?.toLowerCase().includes("raw notes") || b.update.title.toLowerCase().includes("[personal vault]") || b.update.title.includes("[Vault Data]");
                                      if (isAVault && !isBVault) return -1;
                                      if (!isAVault && isBVault) return 1;
                                      return 0;
                                   }).map(({ update, originalIndex: idx }) => {
                                      const updateKey = `viewing-${update.id || idx}`;
                                      const isExpanded = !!expandedUpdates[updateKey];
                                      const isRaw = update.type === 'vault' || (update.source || "").toLowerCase().includes("raw notes") || (update.source || "").toLowerCase().includes("vault") || (update.title || "").toLowerCase().includes("[personal vault]");
                                      return (
                                         <div key={idx} className="bg-white p-5 rounded-xl border border-[#f97316]/10 shadow-sm relative overflow-hidden">
                                            <div className={`absolute top-0 left-0 w-1 h-full ${isRaw ? 'bg-violet-400' : 'bg-[#f97316]/60'}`}></div>
                                            <div className="flex justify-between items-start mb-2 pl-3">
                                               <div className="flex-1 pr-4">
                                                  {isRaw ? (
                                                     <span className="text-[10px] font-black bg-violet-100 text-violet-700 px-2 py-0.5 rounded-full border border-violet-200 mb-1 inline-block">RAW NOTES</span>
                                                  ) : (
                                                     <span className="text-[10px] font-black bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full border border-emerald-200 mb-1 inline-block">GLOBAL NEWS</span>
                                                  )}
                                                  <h5 className="text-base font-bold text-[#2a2a2a] leading-tight">{formatUpdateTitle(update.title, update.source)}</h5>
                                               </div>
                                               <span className="text-xs font-black text-white bg-[#f97316] px-2 py-1 rounded shadow-sm shrink-0">{update.date}</span>
                                            </div>
                                            <div className="text-[#8b5a2b]/90 text-sm font-medium leading-relaxed pl-3 mb-2">
                                               {loadingContents[updateKey] ? (
                                                  <div className="flex items-center gap-2 py-2 text-orange-500/80 font-bold">
                                                     <Loader2 className="w-4 h-4 animate-spin" />
                                                     <span>Loading full update content...</span>
                                                  </div>
                                               ) : (
                                                  <div className="text-[#4a4a4a] text-sm font-medium leading-relaxed whitespace-pre-wrap break-words font-sans">
                                                     {(() => {
                                                        const rawText = isExpanded 
                                                           ? (update.content || fetchedContents[updateKey] || update.excerpt || "") 
                                                           : ((update.excerpt || "").length > 300 ? (update.excerpt || "").substring(0, 300) + "..." : (update.excerpt || ""));
                                                        const cleanText = rawText.trim() === "..." ? "" : rawText;
                                                        return formatUpdateText(cleanText) || (
                                                           <span className="text-xs text-slate-400 italic font-normal">Detailed context analysis synchronized from global news archives. Click 'Read Full Content' to expand full article text.</span>
                                                        );
                                                     })()}
                                                  </div>
                                               )}
                                            </div>
                                            
                                            {update.id && (
                                               <button 
                                                  onClick={() => handleToggleExpand(update, updateKey)}
                                                  className="ml-3 text-xs font-black text-[#f97316] hover:text-[#d95f0e] transition-colors underline underline-offset-2 mb-3 cursor-pointer"
                                               >
                                                  {isExpanded ? "Show Less" : "Read Full Content"}
                                               </button>
                                            )}

                                            {update.imageUrl && (
                                               <div className="mt-3 pl-3">
                                                  <img src={update.imageUrl} alt={update.title} className="w-full h-40 object-cover rounded-lg border border-[#f97316]/10" />
                                               </div>
                                            )}
                                            <div className="mt-3 pt-3 border-t border-[#e5e0d8] pl-3">
                                               <span className="text-xs font-bold text-[#a89f91] uppercase tracking-wider">Source: {formatCleanSource(update.source) || "Global Database"}</span>
                                            </div>
                                         </div>
                                      );
                                   })}
                               </div>
                               <div className="mt-6 pt-4 border-t border-[#f97316]/20 flex flex-col sm:flex-row items-center justify-between gap-4">
                                  <div>
                                     <p className="text-[10px] font-black uppercase text-[#8b5a2b] tracking-widest mb-1">Action Cost</p>
                                     <p className="text-xs font-bold text-[#f97316] bg-white border border-[#f97316]/20 px-3 py-1 rounded-md inline-block">0.5 AI Credits</p>
                                  </div>
                                  <div className="flex items-center gap-3">
                                     <button onClick={() => executeIgnore(viewingNote)} disabled={isMerging} className="px-5 py-2.5 bg-[#f3efe9] hover:bg-[#e5e0d8] text-[#8b5a2b] rounded-xl font-black text-xs uppercase tracking-widest transition-all">
                                        Ignore All
                                     </button>
                                     <button onClick={() => executeMerge(viewingNote)} disabled={isMerging} className="px-6 py-2.5 bg-[#10b981] hover:bg-[#059669] text-white rounded-xl font-black text-xs uppercase tracking-widest transition-all shadow-[0_0_20px_rgba(16,185,129,0.3)] disabled:opacity-50 flex items-center gap-2">
                                        {isMerging ? <Loader2 className="w-4 h-4 animate-spin"/> : "Summarize & Merge Updates"}
                                     </button>
                                  </div>
                               </div>
                            </div>
                         </div>
                       );
                     })()}
                   </div>

                </motion.div>
             </motion.div>
          )}
       </AnimatePresence>

       {/* Global Updates Blockchain Modal */}
       <AnimatePresence>
          {showBlockchainUpdates && (
             <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} className="fixed inset-0 bg-black/60 backdrop-blur-md flex items-center justify-center z-50 p-6 pt-16">
                <motion.div initial={{scale:0.95, y:20}} animate={{scale:1, y:0}} className="bg-[#fdfcfb] rounded-3xl w-full max-w-4xl max-h-[85vh] overflow-hidden shadow-2xl relative flex flex-col border border-[#e5e0d8]">
                    <div className="p-6 border-b border-[#e5e0d8] bg-white shrink-0 flex items-center justify-between">
                       <div>
                          <h2 className="text-2xl font-serif font-black text-[#2a2a2a] mb-0 leading-tight">{formatNoteTitle(showBlockchainUpdates.title)}</h2>
                          <p className="text-xs font-bold text-[#f97316] uppercase tracking-[0.2em] mb-2 mt-1">Laya Updates Synchronization</p>
                          <p className="text-[11px] font-medium text-[#a89f91]">Global Current Affairs strictly mapping to: <span className="text-[#8b5a2b] font-bold">{(showBlockchainUpdates.tags || []).filter((t: any) => typeof t === 'string').join(', ') || "No Tags"}</span></p>
                       </div>
                      <button onClick={() => setShowBlockchainUpdates(null)} className="p-3 bg-[#f3efe9] text-[#2a2a2a] rounded-full hover:bg-[#e5e0d8] hover:text-[#f97316] transition-colors">
                         <Plus className="w-6 h-6 rotate-45"/>
                      </button>
                   </div>
                   
                   <div className="p-8 overflow-y-auto w-full custom-scrollbar flex-1 bg-[#fdfcfb]">
                      <div className="relative pl-6 border-l-4 border-[#e5e0d8] space-y-12">
                          {(showBlockchainUpdates.updatesList || []).filter(u => {
                             const isMerged = !!(showBlockchainUpdates.isMerged || showBlockchainUpdates.lastMergedTimestamp || (showBlockchainUpdates.mergedSources && showBlockchainUpdates.mergedSources.length > 0));
                             if (isMerged) {
                               const isVault = u.type === 'vault' ||
                                 (u.source || '').toLowerCase().includes('raw notes') ||
                                 (u.source || '').toLowerCase().includes('user upload') ||
                                 (u.source || '').toLowerCase().includes('vault') ||
                                 (u.title || '').toLowerCase().includes('[personal vault]') ||
                                 (u.title || '').includes('[Vault Data]');
                               if (isVault) return false;
                             }
                             return true;
                          }).map((update, originalIndex) => ({ update, originalIndex })).sort((a, b) => {
                             const isAVault = a.update.type === 'vault' || a.update.source?.toLowerCase().includes("vault") || a.update.source?.toLowerCase().includes("raw notes") || a.update.title.toLowerCase().includes("[personal vault]") || a.update.title.includes("[Vault Data]");
                             const isBVault = b.update.type === 'vault' || b.update.source?.toLowerCase().includes("vault") || b.update.source?.toLowerCase().includes("raw notes") || b.update.title.toLowerCase().includes("[personal vault]") || b.update.title.includes("[Vault Data]");
                             if (isAVault && !isBVault) return -1;
                             if (!isAVault && isBVault) return 1;
                             return 0;
                          }).map(({ update, originalIndex: idx }) => {
                             const updateKey = `blockchain-${update.id || idx}`;
                             const isExpanded = !!expandedUpdates[updateKey];
                             return (
                                <div key={idx} className="relative">
                                   {/* Chain Element */}
                                   <div className="absolute -left-[37px] top-4 w-6 h-6 rounded-full bg-[#f97316] border-4 border-[#fdfcfb] shadow-sm flex items-center justify-center">
                                      <div className="w-1.5 h-1.5 bg-white rounded-full"></div>
                                   </div>
                                   
                                   <div className="bg-white p-6 rounded-2xl border border-[#d1c8b8] shadow-sm hover:shadow-md hover:border-[#f97316]/40 transition-all">
                                      <div className="flex justify-between items-start mb-3">
                                         <h5 className="text-xl font-bold text-[#2a2a2a] leading-tight pr-4">{formatUpdateTitle(update.title, update.source)}</h5>
                                         <span className="text-xs font-black text-white bg-[#2a2a2a] px-3 py-1 rounded shadow-sm shrink-0 whitespace-nowrap">{update.date}</span>
                                      </div>
                                      <div className="flex items-center gap-2 mb-3">
                                         {(update.type === 'vault' || (update.title || "").toLowerCase().includes("vault") || (update.source || "").toLowerCase().includes("raw notes")) ? (
                                            <span className="text-[10px] font-black bg-violet-100 text-violet-700 px-2 py-0.5 rounded-full border border-violet-200">RAW NOTES</span>
                                         ) : (
                                            <span className="text-[10px] font-black bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full border border-emerald-200">GLOBAL NEWS</span>
                                         )}
                                         <button 
                                            onClick={(e) => {
                                               e.stopPropagation();
                                               executeIgnoreSingle(showBlockchainUpdates, update, idx);
                                            }}
                                            className="ml-auto text-[#a89f91] hover:text-red-500 transition-colors cursor-pointer"
                                            title="Ignore this update"
                                         >
                                            <XCircle className="w-4 h-4" />
                                         </button>
                                      </div>

                                      <div className="bg-[#f9f7f4] p-5 rounded-xl border border-[#e5e0d8] mb-4 shadow-inner">
                                         {loadingContents[updateKey] ? (
                                            <div className="flex items-center gap-2 py-2 text-orange-500/80 font-bold">
                                               <Loader2 className="w-4 h-4 animate-spin" />
                                               <span>Loading full update content...</span>
                                            </div>
                                         ) : (
                                            <div className="text-[#4a4a4a] text-sm font-medium leading-relaxed whitespace-pre-wrap break-words font-sans">
                                               {formatUpdateText(
                                                  isExpanded 
                                                     ? (update.content || fetchedContents[updateKey] || update.excerpt || "") 
                                                     : ((update.excerpt || "").length > 300 ? (update.excerpt || "").substring(0, 300) + "..." : (update.excerpt || ""))
                                               )}
                                            </div>
                                         )}
                                      </div>
                                      
                                      {update.id && (
                                         <button 
                                            onClick={() => handleToggleExpand(update, updateKey)}
                                            className="text-xs font-black text-[#f97316] hover:text-[#d95f0e] transition-colors underline underline-offset-2 mb-4 cursor-pointer"
                                         >
                                            {isExpanded ? "Show Less" : "Read Full Content"}
                                         </button>
                                      )}
                                      
                                      {update.imageUrl && !update.imageUrl.toLowerCase().endsWith('.pdf') ? (
                                         <div className="mb-4">
                                            <img src={update.imageUrl} alt={update.title} className="w-full h-64 object-cover rounded-xl border border-[#e5e0d8] shadow-sm" />
                                         </div>
                                      ) : (
                                         (update.source?.toLowerCase().includes("vault") || update.source?.toLowerCase().includes("raw notes") || update.title.toLowerCase().includes("[personal vault]") || update.title.includes("[Vault Data]")) && (!update.excerpt || update.excerpt.includes("Note:")) && (
                                            <div className="mb-4 p-8 bg-[#f3efe9] rounded-xl border border-dashed border-[#d1c8b8] flex flex-col items-center justify-center gap-3">
                                               <div className="w-12 h-12 bg-white rounded-full flex items-center justify-center shadow-sm">
                                                  <FileText className="w-6 h-6 text-[#f97316]" />
                                               </div>
                                               <p className="text-xs font-bold text-[#8b5a2b]">Staged Vault Document</p>
                                            </div>
                                         )
                                      )}
                                      <div className="pt-4 border-t border-dashed border-[#e5e0d8] flex items-center gap-2">
                                         <span className="text-[10px] font-black text-[#a89f91] uppercase tracking-widest bg-[#f3efe9] px-2 py-1 rounded">Source: {formatCleanSource(update.source) || "Global Database"}</span>
                                      </div>
                                   </div>
                                </div>
                             );
                          })}
                      </div>
                   </div>

                   {/* Embedded Summarization Control Core */}
                   <div className="p-6 border-t border-[#e5e0d8] bg-white shrink-0 flex items-center justify-between mt-auto">
                      <div className="text-left">
                         <p className="text-[10px] font-black uppercase text-[#8b5a2b] tracking-widest mb-1.5">Action Cost</p>
                         <p className="text-xs font-bold text-[#f97316] bg-[#fdf4ed] border border-[#f97316]/20 px-3 py-1.5 rounded-md inline-block">0.5 AI Credits</p>
                      </div>
                      <div className="flex items-center gap-3">
                         <button onClick={() => executeIgnore(showBlockchainUpdates)} disabled={isMerging} className="px-6 py-3.5 bg-[#f3efe9] hover:bg-[#e5e0d8] text-[#8b5a2b] rounded-xl font-black text-xs uppercase tracking-widest transition-all">
                            Ignore All
                         </button>
                         <button onClick={() => executeMerge(showBlockchainUpdates)} disabled={isMerging} className="px-8 py-3.5 bg-[#10b981] hover:bg-[#059669] text-white rounded-xl font-black text-sm uppercase tracking-widest transition-all shadow-[0_0_20px_rgba(16,185,129,0.3)] disabled:opacity-50 flex items-center gap-2">
                            {isMerging ? <Loader2 className="w-5 h-5 animate-spin"/> : "Summarize & Merge Updates"}
                         </button>
                      </div>
                   </div>
                </motion.div>
             </motion.div>
          )}
       </AnimatePresence>

       {/* Optional Subject Selection Modal */}
       <AnimatePresence>
          {isOptionalModalOpen && (
             <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} className="fixed inset-0 bg-black/60 backdrop-blur-md flex items-center justify-center z-50 p-6 pt-16">
                <motion.div initial={{scale:0.95, y:20}} animate={{scale:1, y:0}} exit={{scale:0.95, y:20}} className="bg-[#fdfcfb] rounded-3xl w-full max-w-xl overflow-hidden shadow-2xl relative flex flex-col border border-[#e5e0d8]">
                   <div className="p-6 border-b border-[#e5e0d8] bg-white shrink-0 flex items-center justify-between">
                      <div>
                         <h2 className="text-2xl font-serif font-black text-[#2a2a2a] mb-1">Select Optional Subject</h2>
                         <p className="text-sm font-medium text-[#a89f91]">You can only configure one explicitly tracked Optional natively.</p>
                      </div>
                      <button onClick={() => {setIsOptionalModalOpen(false); setCustomOptional("")}} className="p-3 bg-[#f3efe9] text-[#2a2a2a] rounded-full hover:bg-[#e5e0d8] hover:text-[#f97316] transition-colors">
                         <Plus className="w-6 h-6 rotate-45"/>
                      </button>
                   </div>
                   
                   <div className="p-6 overflow-y-auto max-h-[50vh] custom-scrollbar grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#fdfcfb]">
                      {OPTIONAL_SUBJECTS.map(sub => (
                         <button 
                            key={sub}
                            onClick={() => {
                               try { localStorage.setItem(`local_optional_${userId}`, sub); } catch(e) {}
                               setOptionalSubject(sub);
                               setIsOptionalModalOpen(false);
                            }}
                            className="p-4 border border-[#e5e0d8] rounded-xl text-left hover:border-[#f97316] hover:bg-[#fdf4ed] transition-colors font-bold text-[#2a2a2a] text-sm flex items-center justify-between group"
                         >
                            {sub}
                            {optionalSubject === sub && <div className="w-2 h-2 rounded-full bg-[#f97316]"></div>}
                         </button>
                      ))}
                      
                      {optionalSubject && !OPTIONAL_SUBJECTS.includes(optionalSubject) && (
                         <button 
                            disabled
                            className="p-4 border-2 border-[#f97316] bg-[#fdf4ed] rounded-xl text-left font-black text-[#f97316] text-sm flex items-center justify-between"
                         >
                            {optionalSubject}
                            <div className="w-2 h-2 rounded-full bg-[#f97316]"></div>
                         </button>
                      )}
                   </div>

                   <div className="p-6 border-t border-[#e5e0d8] bg-white flex flex-col gap-3">
                      <p className="text-xs font-black text-[#8b5a2b] uppercase tracking-widest">+ Others (Custom Structure)</p>
                      <div className="flex gap-3">
                         <input 
                            type="text" 
                            value={customOptional}
                            onChange={(e) => setCustomOptional(e.target.value)}
                            placeholder="Type unique Subject..." 
                            className="flex-1 bg-[#f3efe9] border border-[#e5e0d8] rounded-xl px-4 font-medium text-sm outline-none focus:bg-white focus:border-[#f97316]/50"
                         />
                         <button 
                            disabled={!customOptional.trim()}
                            onClick={() => {
                               const fmt = customOptional.trim();
                               try { localStorage.setItem(`local_optional_${userId}`, fmt); } catch(e) {}
                               setOptionalSubject(fmt);
                               setIsOptionalModalOpen(false);
                               setCustomOptional("");
                            }}
                            className="px-6 py-3 bg-[#2a2a2a] text-white rounded-xl font-bold text-sm disabled:opacity-30 hover:bg-[#f97316] transition-colors whitespace-nowrap"
                         >
                            Map Custom
                         </button>
                      </div>
                   </div>
                </motion.div>
             </motion.div>
          )}
       </AnimatePresence>

       {/* Add Core Subject Modal */}
       <AnimatePresence>
          {isAddCoreModalOpen && (
             <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} className="fixed inset-0 bg-black/60 backdrop-blur-md flex items-center justify-center z-50 p-6 pt-16">
                <motion.div initial={{scale:0.95, y:20}} animate={{scale:1, y:0}} exit={{scale:0.95, y:20}} className="bg-[#fdfcfb] rounded-3xl w-full max-w-sm overflow-hidden shadow-2xl relative flex flex-col border border-[#e5e0d8]">
                   <div className="p-6 border-b border-[#e5e0d8] bg-white shrink-0 flex items-center justify-between">
                      <h2 className="text-xl font-serif font-black text-[#2a2a2a]">New Core Folder</h2>
                      <button onClick={() => {setIsAddCoreModalOpen(false); setNewCoreSubject("")}} className="p-2 bg-[#f3efe9] text-[#2a2a2a] rounded-full hover:bg-[#e5e0d8] hover:text-[#f97316] transition-colors">
                         <Plus className="w-5 h-5 rotate-45"/>
                      </button>
                   </div>
                   <div className="p-6 bg-[#fdfcfb]">
                      <label className="text-xs font-black text-[#a89f91] uppercase tracking-widest block mb-2">Subject Name</label>
                      <input 
                         type="text" 
                         value={newCoreSubject}
                         onChange={(e) => setNewCoreSubject(e.target.value)}
                         placeholder="e.g. Internal Security" 
                         className="w-full bg-[#f3efe9] border border-[#e5e0d8] rounded-xl px-4 py-3 font-medium text-sm outline-none focus:bg-white focus:border-[#f97316]/50 mb-4"
                      />
                      <button 
                         disabled={!newCoreSubject.trim()}
                         onClick={() => {
                            const val = newCoreSubject.trim();
                            if(val && !customCoreSubjects.includes(val) && !CORE_SUBJECTS.includes(val)) {
                               const updated = [...customCoreSubjects, val];
                               setCustomCoreSubjects(updated);
                               try { localStorage.setItem(`local_custom_core_${userId}`, JSON.stringify(updated)); } catch(e) {}
                            }
                            setIsAddCoreModalOpen(false);
                            setNewCoreSubject("");
                         }}
                         className="w-full py-3 bg-[#2a2a2a] text-white rounded-xl font-bold text-sm disabled:opacity-30 hover:bg-[#f97316] transition-colors"
                      >
                         Create Folder
                      </button>
                   </div>
                </motion.div>
             </motion.div>
          )}
       </AnimatePresence>

       {/* PDF Extraction Success Modal */}
       <AnimatePresence>
          {extractedSubjectsAlert && extractedSubjectsAlert.length > 0 && (
             <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} className="fixed inset-0 bg-black/60 backdrop-blur-md flex items-center justify-center z-50 p-6">
               <motion.div initial={{scale:0.95, y:20}} animate={{scale:1, y:0}} exit={{scale:0.95, y:20}} className="bg-[#fdfcfb] rounded-3xl w-full max-w-md overflow-hidden shadow-2xl relative flex flex-col border border-[#e5e0d8] p-8 text-center">
                  <div className="w-16 h-16 bg-[#f3efe9] rounded-full flex items-center justify-center mx-auto mb-4 border border-[#d1c8b8]">
                     <CheckCircle2 className="w-8 h-8 text-[#10b981]" />
                  </div>
                  <h2 className="text-2xl font-serif font-black text-[#2a2a2a] mb-2">Extraction Complete</h2>
                  <p className="text-sm font-medium text-[#8b5a2b] mb-6">Your PDF was successfully analyzed. The information was chunked and automatically saved into the following Core Studies in your Tracker:</p>
                  
                  <div className="flex flex-wrap gap-2 justify-center mb-8">
                     {extractedSubjectsAlert.map(subj => (
                        <span key={subj} className="px-3 py-1.5 bg-[#fdf4ed] text-[#f97316] font-black text-[11px] uppercase tracking-widest rounded-lg border border-[#f97316]/20">
                           {subj}
                        </span>
                     ))}
                  </div>

                  <button onClick={() => setExtractedSubjectsAlert(null)} className="w-full py-3.5 bg-[#2a2a2a] text-white font-black text-xs uppercase tracking-widest rounded-xl hover:bg-[#f97316] transition-colors shadow-lg shadow-black/10">
                     Acknowledge
                  </button>
               </motion.div>
             </motion.div>
          )}
       </AnimatePresence>

       {/* Floating Bulk Action Bar */}
       <AnimatePresence>
          {selectedNotes.length > 0 && (
             <motion.div 
               initial={{opacity:0, y:50}} 
               animate={{opacity:1, y:0}} 
               exit={{opacity:0, y:50}}
               className="fixed bottom-8 left-1/2 -translate-x-1/2 bg-[#2a2a2a] text-white px-6 py-4 rounded-full shadow-2xl flex items-center gap-6 z-50 border border-white/10"
             >
                <div className="flex items-center gap-2">
                   <span className="w-6 h-6 rounded-full bg-[#f97316] text-[10px] font-black flex items-center justify-center shrink-0">
                      {selectedNotes.length}
                   </span>
                   <span className="text-sm font-bold opacity-80 uppercase tracking-wider">Selected</span>
                </div>
                <div className="w-px h-6 bg-white/20"></div>
                <div className="flex items-center gap-2">
                   <button onClick={() => handleBulkAction('delete')} disabled={isProcessing} className="p-2 hover:bg-white/10 rounded-full transition-colors text-white hover:text-red-400 group" title="Delete Selected">
                      <Trash2 className="w-5 h-5 group-hover:scale-110 transition-transform"/>
                   </button>
                   <button onClick={() => handleBulkAction('disable')} disabled={isProcessing} className="p-2 hover:bg-white/10 rounded-full transition-colors text-white hover:text-orange-400 group" title="Disable Updates">
                      <EyeOff className="w-5 h-5 group-hover:scale-110 transition-transform"/>
                   </button>
                   <button onClick={() => handleBulkAction('star')} disabled={isProcessing} className="p-2 hover:bg-white/10 rounded-full transition-colors text-white hover:text-yellow-400 group" title="Star Required Focus">
                      <Star className="w-5 h-5 group-hover:scale-110 transition-transform"/>
                   </button>
                </div>
                <div className="w-px h-6 bg-white/20"></div>
                <button onClick={() => setSelectedNotes([])} className="p-2 hover:bg-white/10 rounded-full transition-colors text-white/50 hover:text-white" title="Unselect All">
                   <X className="w-5 h-5"/>
                </button>
             </motion.div>
          )}
       </AnimatePresence>

    </div>
  );
}
