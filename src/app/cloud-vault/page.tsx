"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { fetchCloudNotes, deleteCloudNote, bulkUpdateCloudNotes, saveCloudNote, CloudNote, formatBytes } from "@/lib/cloud_notes";
import { db, auth, storage } from "@/lib/firebase";
import { ref, deleteObject } from "firebase/storage";
import { Database, FileText, Download, Trash2, Loader2, ArrowUpRight, Search, Clock, AlertTriangle, Hash, ArrowUpDown, HardDrive, Eye, X, BookOpen, Wand2, Sparkles, CheckCircle2, Coins, Check } from "lucide-react";
import ReactMarkdown from 'react-markdown';
import { doc, onSnapshot, collection, query, where, getDocs, writeBatch, deleteDoc } from "firebase/firestore";
import { normalizeToHTML } from '@/lib/normalize-content';
import { fetchUserProfile, deductCredit } from "@/lib/credits";
import Link from 'next/link';
import { UploadCloud } from "lucide-react";
import remarkGfm from 'remark-gfm';
import rehypeRaw from 'rehype-raw';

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
   
   if (cleanTitle.includes("_")) {
       isSystemGenerated = true;
   }

   if (isSystemGenerated) {
       let subject = "";
       if (cleanTitle.includes(" - ")) {
           const parts = cleanTitle.split(" - ");
           subject = parts[1];
           cleanTitle = parts[0];
       }
       cleanTitle = cleanTitle.replace(/[-_]/g, " "); // Replace underscores/dashes with spaces
       // Title Case
       cleanTitle = cleanTitle.replace(
         /\w\S*/g,
         (txt) => txt.charAt(0).toUpperCase() + txt.substr(1).toLowerCase()
       );
       if (subject) {
           cleanTitle = `${cleanTitle} (${subject})`;
       }
   }
   
   return cleanTitle;
};

export default function CloudVaultManager() {
   const [notes, setNotes] = useState<CloudNote[]>([]);
   const [userId, setUserId] = useState<string | null>(null);
   const [userCredits, setUserCredits] = useState<number>(0);
   const [isLoading, setIsLoading] = useState(true);
   const [isDeleting, setIsDeleting] = useState<string | null>(null);
   const [searchQuery, setSearchQuery] = useState("");
   const [sortBy, setSortBy] = useState<"date" | "size">("date");
   const [categoryFilter, setCategoryFilter] = useState<"all" | "raw" | "tracker">("all");
   const [selectedNote, setSelectedNote] = useState<CloudNote | null>(null);
   const [hasAccess, setHasAccess] = useState<boolean>(true);

   // Selection state
   const [selectedNoteIds, setSelectedNoteIds] = useState<string[]>([]);

   // Segregation & Credits state
   const [segregateTargetNotes, setSegregateTargetNotes] = useState<CloudNote[] | null>(null);
   const [isSegregatingId, setIsSegregatingId] = useState<string | null>(null);
   const [segregationStatus, setSegregationStatus] = useState<string>("");
   const [successResult, setSuccessResult] = useState<{ subjects: string[]; count: number; noteTitle: string } | null>(null);

   // Delete modal state
   const [deleteTargetNotes, setDeleteTargetNotes] = useState<CloudNote[] | null>(null);
   const [isDeletingBulk, setIsDeletingBulk] = useState<boolean>(false);
   const [deleteProgress, setDeleteProgress] = useState<{ current: number; total: number }>({ current: 0, total: 0 });
   const [deleteSuccessResult, setDeleteSuccessResult] = useState<{ count: number; freedBytes: number } | null>(null);
   const [actionError, setActionError] = useState<{ title: string; message: string; isCreditError?: boolean } | null>(null);

   const refreshNotes = async (uid: string) => {
      try {
         const data = await fetchCloudNotes(uid);
         setNotes(data);
      } catch (e) {
         console.error("Failed to hydrate Vault Data.", e);
      }
   };

   useEffect(() => {
      const initVault = async () => {
         const user = auth.currentUser;
         if (!user) {
            window.location.href = "/login";
            return;
         }
         
         const uid = user.uid;
         setUserId(uid);
         setIsLoading(true);

         // Validation & Credits fetch
         try {
             const profile = await fetchUserProfile(uid);
             setUserCredits(profile.credits || 0);
             const userTier = (profile.tier || 'free').toLowerCase();
             
             let granted = false;
             if (profile.hasCloudNotes || userTier === 'pro' || userTier === 'ultimate' || profile.isUnlimitedStorage) {
                 granted = true;
             }
             
             setHasAccess(granted);
             if (!granted) {
                 setIsLoading(false);
                 return;
             }
         } catch (e) {
             console.error("Failed to check user access.", e);
         }
         
         // Safety timeout
         const loadingTimeout = setTimeout(() => setIsLoading(false), 8000);
         
         await refreshNotes(uid);
         setIsLoading(false);
      };
      
      initVault();
   }, []);

   const getWeight = (n: CloudNote) => n.fileSizeBytes || 102400;

   // Checkbox Selection Helpers
   const toggleSelectNote = (id: string) => {
      setSelectedNoteIds(prev => 
         prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
      );
   };

   // High-Performance Single or Bulk Purge of Cloud Notes
   const handleExecuteDeleteNotes = async (targetNotes: CloudNote[]) => {
      if (!targetNotes || targetNotes.length === 0) return;
      
      const validNotes = targetNotes.filter(n => !!n.id);
      if (validNotes.length === 0) return;

      setIsDeletingBulk(true);
      setDeleteProgress({ current: 0, total: validNotes.length });
      setDeleteTargetNotes(null);
      
      let freedSpace = 0;
      let successCount = 0;

      validNotes.forEach(n => { freedSpace += getWeight(n); });

      try {
         // 1. Batch delete from Firestore in chunks of 400 (Firestore maximum batch limit is 500)
         const CHUNK_SIZE = 400;
         for (let i = 0; i < validNotes.length; i += CHUNK_SIZE) {
            const chunk = validNotes.slice(i, i + CHUNK_SIZE);
            const batch = writeBatch(db);
            chunk.forEach(n => {
               if (n.id) {
                  batch.delete(doc(db, "cloud_notes", n.id));
               }
            });
            await batch.commit();
            successCount += chunk.length;
            setDeleteProgress({ current: Math.min(validNotes.length, i + chunk.length), total: validNotes.length });
         }

         // 2. Asynchronously delete storage files in background
         const fileUrlsToDelete = validNotes.map(n => n.fileUrl).filter((url): url is string => !!url && (url.includes("firebasestorage") || url.includes("google")));
         const uniqueFileUrls = Array.from(new Set(fileUrlsToDelete));
         Promise.allSettled(
            uniqueFileUrls.map(async (url) => {
               try {
                  const fileRef = ref(storage, url);
                  await deleteObject(fileRef);
               } catch (e) {}
            })
         ).catch(() => {});

         // 3. Update React state immediately
         const deletedIds = validNotes.map(n => n.id) as string[];
         setNotes(prev => prev.filter(n => !n.id || !deletedIds.includes(n.id)));
         setSelectedNoteIds(prev => prev.filter(id => !deletedIds.includes(id)));

         // 4. Show Sleek In-App Success Modal
         setDeleteSuccessResult({
            count: successCount,
            freedBytes: freedSpace
         });
      } catch (err: any) {
         console.error("Bulk Deletion Error:", err);
         setActionError({
            title: "Purge Failed",
            message: err.message || "Failed to permanently delete selected documents."
         });
      } finally {
         setIsDeletingBulk(false);
      }
   };

   // Execute Single or Bulk PDF Subject Segregation and Auto-Publishing
   const handleExecuteSegregation = async (targetNotes: CloudNote[]) => {
      if (!userId || !targetNotes || targetNotes.length === 0) return;
      
      const totalCost = targetNotes.length * 5;
      if (userCredits < totalCost) {
         setActionError({
            title: "Insufficient AI Credits",
            message: `You need ${totalCost} credits to auto-publish ${targetNotes.length} document(s). Your current balance is ${userCredits} Credits.`,
            isCreditError: true
         });
         return;
      }

      setSegregateTargetNotes(null);
      setIsSegregatingId("active");

      const publishedSubjects: string[] = [];
      let totalPublishedCount = 0;
      let processedCount = 0;

      try {
         for (const note of targetNotes) {
            processedCount++;
            setSegregationStatus(`Auto-Publishing (${processedCount}/${targetNotes.length}): "${formatNoteTitle(note.title)}"...`);

            let segregatedNotes: Array<{ title: string; subject: string; content: string; categoryType?: 'core' | 'optional' | 'other'; tags?: string[] }> = [];

            // 1. Try FastAPI Extractor / segregate-pdf API
            try {
               let res: Response;
               if (note.fileUrl) {
                  res = await fetch("/api/notes/segregate-pdf", {
                     method: "POST",
                     headers: { "Content-Type": "application/json" },
                     body: JSON.stringify({
                        fileUrl: note.fileUrl,
                        pdfTitle: note.title
                     })
                  });
               } else {
                  res = await fetch("/api/notes/segregate-pdf", {
                     method: "POST",
                     headers: { "Content-Type": "application/json" },
                     body: JSON.stringify({
                        rawText: note.content || note.title,
                        pdfTitle: note.title
                     })
                  });
               }

               if (res.ok) {
                  const data = await res.json();
                  if (data.notes && Array.isArray(data.notes) && data.notes.length > 0) {
                     segregatedNotes = data.notes;
                  }
               }
            } catch (fetchErr) {
               console.warn("Segregation API call warning:", fetchErr);
            }

            // 2. Resilient Fallback: If extractor yielded no separate notes, publish directly as structured subject note
            if (segregatedNotes.length === 0) {
               segregatedNotes = [{
                  title: formatNoteTitle(note.title),
                  subject: note.subject || "General Studies",
                  categoryType: note.categoryType || "core",
                  content: note.content || `# ${formatNoteTitle(note.title)}\n\n*(Auto-Published from Cloud Vault)*\n\n${note.fileUrl ? `[View Source Document](${note.fileUrl})` : ''}`,
                  tags: note.tags && note.tags.length > 0 ? note.tags : [(note.subject || 'general').toLowerCase()]
               }];
            }

            // 3. Save each segregated note into Firestore with isStaged: false (Publishes directly to Notes Tracker)
            for (const segNote of segregatedNotes) {
               await saveCloudNote({
                  userId: userId,
                  title: segNote.title,
                  subject: segNote.subject,
                  categoryType: segNote.categoryType || 'core',
                  type: 'text',
                  content: segNote.content,
                  fileUrl: note.fileUrl,
                  tags: segNote.tags || [segNote.subject.toLowerCase()],
                  isStaged: false, // Publishes directly into Notes Tracker!
                  createdAt: Date.now()
               });
               publishedSubjects.push(segNote.subject);
               totalPublishedCount++;
            }
         }

         if (totalPublishedCount > 0) {
            const actualDeduction = processedCount * 5;
            try {
               await deductCredit(userId, actualDeduction, `Cloud Vault Auto-Publish (${processedCount} docs)`);
            } catch (creditErr) {
               console.warn("Credit deduction warning:", creditErr);
            }
            setUserCredits(prev => Math.max(0, prev - actualDeduction));

            await refreshNotes(userId);

            const uniqueSubjects = Array.from(new Set(publishedSubjects));
            setSuccessResult({
               subjects: uniqueSubjects,
               count: totalPublishedCount,
               noteTitle: targetNotes.length === 1 ? formatNoteTitle(targetNotes[0].title) : `${targetNotes.length} Selected Documents`
            });

            const processedIds = targetNotes.map(n => n.id).filter(Boolean) as string[];
            setSelectedNoteIds(prev => prev.filter(id => !processedIds.includes(id)));
         } else {
            setActionError({
               title: "Extraction Incomplete",
               message: "No structured subjects could be extracted from the selected document(s)."
            });
         }
      } catch (err: any) {
         console.error("Segregation Error:", err);
         setActionError({
            title: "Auto-Publish Error",
            message: err.message || "Failed to auto-publish selected document(s) to Notes Tracker."
         });
      } finally {
         setIsSegregatingId(null);
         setSegregationStatus("");
      }
   };

   const totalUploads = notes.length;
   const documentNodesCount = notes.filter(n => n.type === 'file').length;

   let displayedNotes = [...notes];
   if (categoryFilter === "raw") {
      displayedNotes = displayedNotes.filter(n => n.isStaged);
   } else if (categoryFilter === "tracker") {
      displayedNotes = displayedNotes.filter(n => !n.isStaged);
   }

   if (sortBy === "size") {
      displayedNotes.sort((a, b) => getWeight(b) - getWeight(a));
   } else {
      displayedNotes.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
   }

   displayedNotes = displayedNotes.filter(n => 
      n.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
      n.subject.toLowerCase().includes(searchQuery.toLowerCase())
   );

   const displayedIds = displayedNotes.map(n => n.id).filter(Boolean) as string[];
   const isAllSelected = displayedIds.length > 0 && displayedIds.every(id => selectedNoteIds.includes(id));

   const toggleSelectAll = () => {
      if (isAllSelected) {
         setSelectedNoteIds(prev => prev.filter(id => !displayedIds.includes(id)));
      } else {
         setSelectedNoteIds(prev => Array.from(new Set([...prev, ...displayedIds])));
      }
   };

   return (
      <div className="min-h-screen bg-[#fdfcfb] text-slate-800 font-sans pb-24 selection:bg-indigo-500/20">
         
         {/* Hero Header Area */}
         <div className="bg-white border-b border-slate-200">
            <div className="max-w-[1600px] mx-auto px-6 lg:px-10 py-12">
               
               <div className="flex flex-col md:flex-row md:items-end justify-between gap-8">
                  <div className="space-y-4 max-w-3xl">
                     <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-indigo-50 border border-indigo-100 text-indigo-700 text-[10px] font-black uppercase tracking-widest shadow-sm">
                        <Database className="w-3.5 h-3.5" /> User Cloud Array
                     </div>
                     <h1 className="text-4xl md:text-5xl font-extrabold text-slate-900 tracking-tight leading-tight">
                        Secured Data Vault
                     </h1>
                     <p className="text-slate-500 font-medium text-lg leading-relaxed">
                        Complete chronological tracker of every PDF, document, and structural text node in your Vault. Segregate any PDF directly into your Notes Tracker with AI.
                     </p>
                  </div>
                  
                  {/* Quick Metric Dashboard */}
                  <div className="grid grid-cols-3 gap-4 shrink-0 mt-4 md:mt-0">
                     <div className="bg-slate-50 border border-slate-200 p-5 rounded-2xl flex flex-col justify-center min-w-[130px]">
                        <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1">Total Vault Nodes</span>
                        <span className="text-3xl font-black text-slate-900">{totalUploads}</span>
                     </div>
                     <div className="bg-indigo-50 border border-indigo-100 p-5 rounded-2xl flex flex-col justify-center min-w-[130px]">
                        <span className="text-[10px] font-bold uppercase tracking-widest text-indigo-400 mb-1">Physical Blobs (PDF)</span>
                        <span className="text-3xl font-black text-indigo-700">{documentNodesCount}</span>
                     </div>
                     <div className="bg-amber-50 border border-amber-200 p-5 rounded-2xl flex flex-col justify-center min-w-[130px]">
                        <span className="text-[10px] font-bold uppercase tracking-widest text-amber-600 mb-1 flex items-center gap-1">
                           <Coins className="w-3 h-3 text-amber-500" /> AI Credits
                        </span>
                        <span className="text-3xl font-black text-amber-700">{userCredits}</span>
                     </div>
                  </div>
               </div>

            </div>
         </div>

         {/* Tracking Array Console */}
         <div className="max-w-[1600px] mx-auto px-6 lg:px-10 mt-10">
            
            {/* Control Bar */}
            <div className="flex flex-col md:flex-row items-center justify-between gap-4 mb-4 bg-white p-2 md:p-3 rounded-2xl border border-slate-200 shadow-sm">
               <div className="flex items-center gap-2 w-full md:w-auto overflow-x-auto custom-scrollbar px-2">
                  <button 
                     onClick={() => setCategoryFilter("all")}
                     className={`px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest transition-all shrink-0 ${categoryFilter === 'all' ? 'bg-slate-800 text-white shadow-md' : 'bg-transparent text-slate-500 hover:bg-slate-100'}`}
                  >
                     All Data
                  </button>
                  <button 
                     onClick={() => setCategoryFilter("raw")}
                     className={`px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest transition-all shrink-0 ${categoryFilter === 'raw' ? 'bg-indigo-600 text-white shadow-md' : 'bg-transparent text-slate-500 hover:bg-slate-100'}`}
                  >
                     Raw Uploads
                  </button>
                  <button 
                     onClick={() => setCategoryFilter("tracker")}
                     className={`px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest transition-all shrink-0 ${categoryFilter === 'tracker' ? 'bg-emerald-600 text-white shadow-md' : 'bg-transparent text-slate-500 hover:bg-slate-100'}`}
                  >
                     Notes Tracker
                  </button>
               </div>
            </div>

            <div className="flex flex-col md:flex-row items-center justify-between gap-4 mb-8 bg-white p-2 md:p-3 rounded-2xl border border-slate-200 shadow-sm">
               <div className="relative w-full md:w-[400px] flex-1">
                  <Search className="w-5 h-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input 
                     type="text" 
                     placeholder="Query documents by Title or Subject Matrix..."
                     value={searchQuery}
                     onChange={e => setSearchQuery(e.target.value)}
                     className="w-full bg-slate-50 rounded-xl py-3 pl-12 pr-4 text-sm font-medium border-transparent focus:bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 outline-none transition-all placeholder:text-slate-400 text-slate-900"
                  />
               </div>
               
               <div className="flex items-center gap-2 w-full md:w-auto overflow-x-auto custom-scrollbar">
                  <span className="text-xs font-black uppercase tracking-widest text-slate-400 flex items-center gap-2 shrink-0 px-3">
                     <ArrowUpDown className="w-4 h-4"/> Sort Scope:
                  </span>
                  <button 
                     onClick={() => setSortBy("date")}
                     className={`px-4 py-3 rounded-xl text-xs font-black uppercase tracking-widest transition-all shrink-0 ${sortBy === 'date' ? 'bg-indigo-600 text-white shadow-md' : 'bg-slate-50 text-slate-500 hover:bg-slate-100'}`}
                  >
                     Chronology Pipeline
                  </button>
                  <button 
                     onClick={() => setSortBy("size")}
                     className={`px-4 py-3 rounded-xl text-xs font-black uppercase tracking-widest transition-all shrink-0 ${sortBy === 'size' ? 'bg-indigo-600 text-white shadow-md' : 'bg-slate-50 text-slate-500 hover:bg-slate-100'}`}
                  >
                     Memory Weight
                  </button>
               </div>
            </div>

            {/* Bulk Selection Action Toolbar */}
            <AnimatePresence>
               {selectedNoteIds.length > 0 && (
                  <motion.div 
                     initial={{ opacity: 0, y: -10 }}
                     animate={{ opacity: 1, y: 0 }}
                     exit={{ opacity: 0, y: -10 }}
                     className="mb-6 bg-gradient-to-r from-indigo-50/90 via-white to-indigo-50/90 text-slate-800 px-6 py-3.5 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-4 shadow-md border border-indigo-200/80"
                  >
                     <div className="flex items-center gap-3">
                        <button
                           onClick={toggleSelectAll}
                           className={`px-3.5 py-1.5 rounded-xl border text-xs font-bold transition-all flex items-center gap-2 shadow-sm ${
                              isAllSelected 
                                 ? 'bg-indigo-50 border-indigo-300 text-indigo-700' 
                                 : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                           }`}
                        >
                           <div className={`w-4 h-4 rounded border flex items-center justify-center transition-colors shrink-0 ${
                              isAllSelected 
                                 ? 'bg-indigo-600 border-indigo-600 text-white' 
                                 : 'bg-white border-slate-300'
                           }`}>
                              {isAllSelected && <Check className="w-3 h-3 stroke-[3]" />}
                           </div>
                           <span>{isAllSelected ? "Deselect All" : "Select All"}</span>
                        </button>

                        <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border border-indigo-100 text-indigo-900 text-xs font-bold shadow-sm">
                           <span className="w-2 h-2 rounded-full bg-indigo-600 animate-pulse"></span>
                           <strong className="text-indigo-700">{selectedNoteIds.length}</strong> {selectedNoteIds.length === 1 ? 'document' : 'documents'} selected
                        </span>
                     </div>

                     <div className="flex items-center gap-3 w-full sm:w-auto">
                        <button
                           onClick={() => {
                              const targetNotes = notes.filter(n => n.id && selectedNoteIds.includes(n.id));
                              setSegregateTargetNotes(targetNotes);
                           }}
                           className="flex-1 sm:flex-none px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black uppercase tracking-wider rounded-xl transition-all flex items-center justify-center gap-2 shadow-sm"
                        >
                           <Wand2 className="w-4 h-4" /> Auto-Publish ({selectedNoteIds.length})
                        </button>

                        <button
                           onClick={() => {
                              const targetNotes = notes.filter(n => n.id && selectedNoteIds.includes(n.id));
                              setDeleteTargetNotes(targetNotes);
                           }}
                           className="flex-1 sm:flex-none px-5 py-2.5 bg-red-50 hover:bg-red-600 text-red-600 hover:text-white border border-red-200 hover:border-red-600 text-xs font-black uppercase tracking-wider rounded-xl transition-all flex items-center justify-center gap-2 shadow-sm"
                        >
                           <Trash2 className="w-4 h-4" /> Delete ({selectedNoteIds.length})
                        </button>

                        <button
                           onClick={() => setSelectedNoteIds([])}
                           className="text-xs text-slate-500 hover:text-slate-800 font-bold px-3 py-2 transition-colors"
                        >
                           Clear
                        </button>
                     </div>
                  </motion.div>
               )}
            </AnimatePresence>

            {isLoading ? (
               <div className="flex flex-col items-center justify-center h-[40vh]">
                  <Loader2 className="w-10 h-10 text-indigo-500 animate-spin mb-4" />
                  <p className="text-xs font-black tracking-widest text-slate-400 uppercase">Synchronizing with Firebase Vault...</p>
               </div>
            ) : !hasAccess ? (
               <div className="bg-slate-50 border-2 border-dashed border-slate-200 rounded-3xl p-16 flex flex-col items-center justify-center text-center mt-6 relative overflow-hidden">
                  <div className="absolute top-0 w-full h-1 bg-gradient-to-r from-red-500 to-orange-400"></div>
                  <div className="p-4 bg-white rounded-full mb-4 shadow-sm border border-slate-200">
                     <UploadCloud className="w-8 h-8 text-slate-400" />
                  </div>
                  <h3 className="text-2xl font-bold text-slate-900 mb-2">Cloud Vault Locked</h3>
                  <p className="text-slate-500 font-medium mb-6 max-w-md">Free tier accounts do not receive Cloud Vault storage. Unlock the Vault to strictly store your documents, PDFs, and notes natively in Firebase.</p>
                  <Link href="/pricing" className="px-8 py-3 bg-indigo-600 border border-indigo-700 text-white font-bold text-sm rounded-xl hover:bg-indigo-700 transition-all shadow-sm">
                     Unlock 1GB Storage Vault for ₹199
                  </Link>
               </div>
            ) : displayedNotes.length === 0 ? (
               <div className="bg-slate-50 border-2 border-dashed border-slate-200 rounded-3xl p-16 flex flex-col items-center justify-center text-center mt-6">
                  <Database className="w-16 h-16 text-slate-300 mb-6" />
                  <h3 className="text-2xl font-bold text-slate-900 mb-2">Silo is Empty</h3>
                  <p className="text-slate-500 font-medium">You haven't pushed any Raw Notes or PDFs into the Vault Array yet. Or your search query returned zero matches.</p>
               </div>
            ) : (
               <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
                  
                  {/* Table Headers */}
                  <div className="grid grid-cols-12 gap-4 p-6 bg-slate-50 border-b border-slate-100 text-[10px] lg:text-xs font-black uppercase tracking-widest text-slate-400 items-center">
                     <div className="col-span-12 md:col-span-4">Data Payload (Title / Matrix)</div>
                     <div className="col-span-4 md:col-span-2">Format</div>
                     <div className="col-span-4 md:col-span-2">Memory Size</div>
                     <div className="col-span-4 md:col-span-2">Chronology (Time)</div>
                     <div className="col-span-12 md:col-span-2 flex justify-end">Access Controls</div>
                  </div>

                  <div className="divide-y divide-slate-100">
                     <AnimatePresence>
                        {displayedNotes.map((note) => {
                           const isLegacy = !note.fileSizeBytes;
                           const displayedBytes = formatBytes(getWeight(note));
                           const isProcessing = isSegregatingId === note.id;
                           const isChecked = !!(note.id && selectedNoteIds.includes(note.id));

                           return (
                           <motion.div 
                              key={note.id}
                              initial={{ opacity: 0, y: 10 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, height: 0 }}
                              className={`grid grid-cols-12 gap-y-4 md:gap-4 p-6 items-center transition-colors group ${isChecked ? 'bg-indigo-50/40' : 'hover:bg-slate-50'}`}
                           >
                              
                              {/* Root Target Block */}
                              <div className="col-span-12 md:col-span-4 flex items-start gap-3 pr-4">
                                 <input 
                                    type="checkbox" 
                                    checked={isChecked}
                                    onChange={() => note.id && toggleSelectNote(note.id)}
                                    className="w-4 h-4 accent-indigo-600 rounded cursor-pointer shrink-0 mt-3"
                                 />
                                 <div className={`p-3 rounded-xl shrink-0 ${note.type === 'file' ? 'bg-indigo-50 text-indigo-600' : 'bg-emerald-50 text-emerald-600'}`}>
                                    <FileText className="w-5 h-5" />
                                 </div>
                                 <div className="pt-1 overflow-hidden min-w-0">
                                    <h4 className="font-bold text-slate-900 text-base mb-1 truncate" title={formatNoteTitle(note.title)}>{formatNoteTitle(note.title)}</h4>
                                    <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                                       <Hash className="w-3 h-3"/> {note.subject}
                                    </span>
                                 </div>
                              </div>

                              {/* Format Typology */}
                              <div className="col-span-4 md:col-span-2 flex flex-col justify-center">
                                 <span className={`self-start px-3 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-widest border ${note.type === 'file' ? 'bg-white border-slate-200 text-slate-600' : 'bg-slate-800 border-slate-900 text-white'}`}>
                                    {note.type === 'file' ? (note.fileUrl?.toLowerCase().includes('.docx') ? 'DOCX Blob' : 'PDF Blob') : 'Extracted Text'}
                                 </span>
                              </div>

                              {/* Memory Size Injection */}
                              <div className="col-span-4 md:col-span-2 flex flex-col justify-center">
                                 <div className="flex items-center gap-2 text-sm font-black text-slate-700">
                                    <HardDrive className="w-3.5 h-3.5 text-slate-400" />
                                    {displayedBytes}
                                 </div>
                                 {isLegacy && (
                                    <span className="text-[9px] font-black uppercase tracking-widest w-max text-amber-500 bg-amber-50 px-2 py-0.5 rounded border border-amber-200 mt-1.5">
                                       Legacy Node
                                    </span>
                                 )}
                              </div>

                              {/* Injection Timestamp */}
                              <div className="col-span-4 md:col-span-2 flex flex-col justify-center">
                                 <div className="flex items-center gap-2 text-sm font-bold text-slate-700">
                                    <Clock className="w-4 h-4 text-slate-400" />
                                    {note.createdAt ? new Date(note.createdAt).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Archive Era'}
                                 </div>
                                 <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mt-1 pl-6">
                                    {note.createdAt ? new Date(note.createdAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) : '00:00'}
                                 </span>
                              </div>

                              {/* Destructive & Constructive Pipeline Actions */}
                              <div className="col-span-12 md:col-span-2 flex items-center justify-end gap-2 mt-4 md:mt-0">
                                 <button 
                                    onClick={() => setSelectedNote(note)}
                                    className="p-2.5 rounded-xl bg-white border border-slate-200 text-slate-600 hover:text-indigo-600 hover:bg-indigo-50 hover:border-indigo-200 transition-all shadow-sm group-hover:shadow-md outline-none"
                                    title="View Payload Details"
                                 >
                                    <Eye className="w-4 h-4" />
                                 </button>

                                 {note.fileUrl ? (
                                    <a 
                                       href={note.fileUrl} 
                                       target="_blank" 
                                       rel="noopener noreferrer"
                                       className="p-2.5 rounded-xl bg-white border border-slate-200 text-slate-600 hover:text-indigo-600 hover:bg-indigo-50 hover:border-indigo-200 transition-all shadow-sm group-hover:shadow-md outline-none"
                                       title="Download Original Node"
                                    >
                                       <Download className="w-4 h-4" />
                                    </a>
                                 ) : (
                                    <button 
                                       onClick={() => {
                                          const element = document.createElement("a");
                                          const file = new Blob([note.content || ""], {type: 'text/plain'});
                                          element.href = URL.createObjectURL(file);
                                          element.download = `${(note.title || 'extracted-note').replace(/[^a-z0-9]/gi, '_').toLowerCase()}.txt`;
                                          document.body.appendChild(element);
                                          element.click();
                                          document.body.removeChild(element);
                                       }}
                                       className="p-2.5 rounded-xl bg-white border border-slate-200 text-slate-600 hover:text-indigo-600 hover:bg-indigo-50 hover:border-indigo-200 transition-all shadow-sm group-hover:shadow-md outline-none"
                                       title="Download Extracted Text"
                                    >
                                       <Download className="w-4 h-4" />
                                    </button>
                                 )}
                              </div>

                           </motion.div>
                           );
                        })}
                     </AnimatePresence>
                  </div>
               </div>
            )}
         </div>
         
         <div className="max-w-[1600px] mx-auto px-6 lg:px-10 mt-6">
            <div className="flex items-start gap-3 bg-indigo-50 border border-indigo-100 p-4 rounded-xl text-indigo-700/80 text-xs font-medium">
               <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
               <p>Warning: Purging a physical blob natively from the Cloud Vault permanently deletes it from Firebase Data Storage Arrays. AI Extracted texts derived from that blob will remain intact in other system scopes unless manually pruned. Legacy Nodes are mapped at roughly 100KB footprint.</p>
            </div>
         </div>

         {/* Auto-Publish to Notes Tracker Confirmation Modal */}
         <AnimatePresence>
            {segregateTargetNotes && segregateTargetNotes.length > 0 && (
               <motion.div 
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
                  onClick={() => setSegregateTargetNotes(null)}
               >
                  <motion.div 
                     initial={{ opacity: 0, scale: 0.95, y: 20 }}
                     animate={{ opacity: 1, scale: 1, y: 0 }}
                     exit={{ opacity: 0, scale: 0.95, y: 20 }}
                     onClick={e => e.stopPropagation()}
                     className="bg-white rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-200 p-8"
                  >
                     <div className="flex items-center justify-between mb-6">
                        <div className="flex items-center gap-3">
                           <div className="p-3 rounded-2xl bg-indigo-50 text-indigo-600 border border-indigo-100">
                              <Wand2 className="w-6 h-6" />
                           </div>
                           <div>
                              <h3 className="font-extrabold text-slate-900 text-xl">Auto-Publish to Notes Tracker</h3>
                              <span className="text-xs font-medium text-slate-500">AI Subject Segregation Engine</span>
                           </div>
                        </div>
                        <button 
                           onClick={() => setSegregateTargetNotes(null)}
                           className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
                        >
                           <X className="w-5 h-5" />
                        </button>
                     </div>

                     <div className="space-y-4 mb-6">
                        <div className="bg-slate-50 border border-slate-200 p-4 rounded-2xl">
                           <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                              TARGET DOCUMENT{segregateTargetNotes.length > 1 ? `S (${segregateTargetNotes.length})` : ''}
                           </span>
                           {segregateTargetNotes.length === 1 ? (
                              <h4 className="font-bold text-slate-900 text-base mt-1 truncate">
                                 {formatNoteTitle(segregateTargetNotes[0].title)}
                              </h4>
                           ) : (
                              <div className="mt-2 max-h-32 overflow-y-auto space-y-1.5 custom-scrollbar pr-1">
                                 {segregateTargetNotes.map((n, i) => (
                                    <div key={n.id || i} className="text-xs font-bold text-slate-800 bg-white border border-slate-200 px-3 py-1.5 rounded-lg truncate flex items-center justify-between">
                                       <span className="truncate">{formatNoteTitle(n.title)}</span>
                                       <span className="text-[9px] font-black uppercase text-indigo-600 ml-2 shrink-0">{n.subject}</span>
                                    </div>
                                 ))}
                              </div>
                           )}
                        </div>

                        <p className="text-slate-600 text-sm leading-relaxed">
                           Our AI will extract all topics from {segregateTargetNotes.length > 1 ? `these ${segregateTargetNotes.length} documents` : 'this PDF'}, categorize them strictly under predefined subject sections (Polity, Economy, Environment, History, etc.), and publish them automatically to your <strong>Notes Tracker</strong>.
                        </p>

                        <div className="grid grid-cols-2 gap-4">
                           <div className="bg-indigo-50 border border-indigo-100 p-4 rounded-2xl flex flex-col justify-center">
                              <span className="text-[10px] font-black uppercase tracking-widest text-indigo-500 mb-1">Execution Cost</span>
                              <span className="text-2xl font-black text-indigo-700 flex items-center gap-1.5">
                                 <Coins className="w-5 h-5 text-indigo-500" /> {5 * segregateTargetNotes.length} Credits
                              </span>
                              {segregateTargetNotes.length > 1 && (
                                 <span className="text-[10px] font-bold text-indigo-400 mt-0.5">5 Credits × {segregateTargetNotes.length} docs</span>
                              )}
                           </div>
                           <div className="bg-slate-50 border border-slate-200 p-4 rounded-2xl flex flex-col justify-center">
                              <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">Your Balance</span>
                              <span className={`text-2xl font-black ${userCredits >= (5 * segregateTargetNotes.length) ? 'text-emerald-600' : 'text-red-500'} flex items-center gap-1.5`}>
                                 <Coins className="w-5 h-5" /> {userCredits} Credits
                              </span>
                           </div>
                        </div>

                        {userCredits < (5 * segregateTargetNotes.length) && (
                           <div className="bg-red-50 border border-red-200 p-4 rounded-2xl flex items-start gap-3 text-red-700 text-xs font-medium">
                              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                              <div>
                                 <strong>Insufficient AI Credits.</strong> You need {5 * segregateTargetNotes.length} credits to execute subject segregation. Please top up your credits to continue.
                              </div>
                           </div>
                        )}
                     </div>

                     <div className="flex items-center gap-3">
                        <button
                           onClick={() => setSegregateTargetNotes(null)}
                           className="flex-1 py-3.5 px-5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm transition-all"
                        >
                           Cancel
                        </button>

                        {userCredits >= (5 * segregateTargetNotes.length) ? (
                           <button
                              onClick={() => handleExecuteSegregation(segregateTargetNotes)}
                              className="flex-1 py-3.5 px-5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm transition-all shadow-md flex items-center justify-center gap-2"
                           >
                              <Sparkles className="w-4 h-4" /> Confirm (Deduct {5 * segregateTargetNotes.length} Credits)
                           </button>
                        ) : (
                           <Link
                              href="/pricing"
                              className="flex-1 py-3.5 px-5 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-sm transition-all shadow-md text-center"
                           >
                              Recharge Credits →
                           </Link>
                        )}
                     </div>
                  </motion.div>
               </motion.div>
            )}
         </AnimatePresence>

         {/* Delete Confirmation Modal */}
         <AnimatePresence>
            {deleteTargetNotes && deleteTargetNotes.length > 0 && (
               <motion.div 
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
                  onClick={() => setDeleteTargetNotes(null)}
               >
                  <motion.div 
                     initial={{ opacity: 0, scale: 0.95, y: 20 }}
                     animate={{ opacity: 1, scale: 1, y: 0 }}
                     exit={{ opacity: 0, scale: 0.95, y: 20 }}
                     onClick={e => e.stopPropagation()}
                     className="bg-white rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-200 p-8"
                  >
                     <div className="flex items-center justify-between mb-6">
                        <div className="flex items-center gap-3">
                           <div className="p-3 rounded-2xl bg-red-50 text-red-600 border border-red-100">
                              <Trash2 className="w-6 h-6" />
                           </div>
                           <div>
                              <h3 className="font-extrabold text-slate-900 text-xl">Purge from Cloud Vault</h3>
                              <span className="text-xs font-medium text-slate-500">Permanent Storage Removal</span>
                           </div>
                        </div>
                        <button 
                           onClick={() => setDeleteTargetNotes(null)}
                           className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
                        >
                           <X className="w-5 h-5" />
                        </button>
                     </div>

                     <div className="space-y-4 mb-6">
                        <div className="bg-slate-50 border border-slate-200 p-4 rounded-2xl">
                           <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                              TARGET DOCUMENT{deleteTargetNotes.length > 1 ? `S TO PURGE (${deleteTargetNotes.length})` : ' TO PURGE'}
                           </span>
                           {deleteTargetNotes.length === 1 ? (
                              <h4 className="font-bold text-slate-900 text-base mt-1 truncate">
                                 {formatNoteTitle(deleteTargetNotes[0].title)}
                              </h4>
                           ) : (
                              <div className="mt-2 max-h-32 overflow-y-auto space-y-1.5 custom-scrollbar pr-1">
                                 {deleteTargetNotes.map((n, i) => (
                                    <div key={n.id || i} className="text-xs font-bold text-slate-800 bg-white border border-slate-200 px-3 py-1.5 rounded-lg truncate flex items-center justify-between">
                                       <span className="truncate">{formatNoteTitle(n.title)}</span>
                                       <span className="text-[9px] font-black uppercase text-slate-500 ml-2 shrink-0">{formatBytes(getWeight(n))}</span>
                                    </div>
                                 ))}
                              </div>
                           )}
                        </div>

                        <p className="text-slate-600 text-sm leading-relaxed">
                           Are you sure you want to permanently purge {deleteTargetNotes.length > 1 ? `these <strong>${deleteTargetNotes.length} documents</strong>` : 'this document'} from your Cloud Database? This action will free up storage space and is <strong>non-reversible</strong>.
                        </p>

                        <div className="grid grid-cols-2 gap-4">
                           <div className="bg-amber-50 border border-amber-200 p-4 rounded-2xl flex flex-col justify-center">
                              <span className="text-[10px] font-black uppercase tracking-widest text-amber-600 mb-1">Total Freed Space</span>
                              <span className="text-2xl font-black text-amber-800 flex items-center gap-1.5">
                                 <HardDrive className="w-5 h-5 text-amber-600" /> {formatBytes(deleteTargetNotes.reduce((acc, n) => acc + getWeight(n), 0))}
                              </span>
                           </div>
                           <div className="bg-slate-50 border border-slate-200 p-4 rounded-2xl flex flex-col justify-center">
                              <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">Nodes To Delete</span>
                              <span className="text-2xl font-black text-slate-900 flex items-center gap-1.5">
                                 <FileText className="w-5 h-5 text-slate-500" /> {deleteTargetNotes.length} {deleteTargetNotes.length === 1 ? 'Node' : 'Nodes'}
                              </span>
                           </div>
                        </div>
                     </div>

                     <div className="flex items-center gap-3">
                        <button
                           onClick={() => setDeleteTargetNotes(null)}
                           className="flex-1 py-3.5 px-5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm transition-all"
                        >
                           Cancel
                        </button>

                        <button
                           onClick={() => handleExecuteDeleteNotes(deleteTargetNotes)}
                           className="flex-1 py-3.5 px-5 rounded-2xl bg-red-600 hover:bg-red-700 text-white font-bold text-sm transition-all shadow-md flex items-center justify-center gap-2"
                        >
                           <Trash2 className="w-4 h-4" /> Confirm Purge ({deleteTargetNotes.length})
                        </button>
                     </div>
                  </motion.div>
               </motion.div>
            )}
         </AnimatePresence>

         {/* Success Notification Modal / Toast */}
         <AnimatePresence>
            {successResult && (
               <motion.div 
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
               >
                  <motion.div 
                     initial={{ opacity: 0, scale: 0.9, y: 20 }}
                     animate={{ opacity: 1, scale: 1, y: 0 }}
                     exit={{ opacity: 0, scale: 0.9, y: 20 }}
                     className="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200 p-8 text-center"
                  >
                     <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto mb-4 border border-emerald-200">
                        <CheckCircle2 className="w-10 h-10" />
                     </div>
                     
                     <h3 className="font-extrabold text-slate-900 text-2xl mb-2">Segregation Succeeded!</h3>
                     <p className="text-slate-500 text-sm mb-6 leading-relaxed">
                        Published <strong>{successResult.count} subject notes</strong> from <em>"{successResult.noteTitle}"</em> into your Notes Tracker.
                     </p>

                     <div className="bg-slate-50 border border-slate-200 p-4 rounded-2xl mb-6 text-left">
                        <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 block mb-2">Target Subjects Published:</span>
                        <div className="flex flex-wrap gap-2">
                           {successResult.subjects.map((sub, idx) => (
                              <span key={idx} className="px-3 py-1 bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold rounded-lg flex items-center gap-1">
                                 <Check className="w-3 h-3" /> {sub}
                              </span>
                           ))}
                        </div>
                     </div>

                     <div className="flex items-center gap-3">
                        <button
                           onClick={() => setSuccessResult(null)}
                           className="flex-1 py-3.5 px-5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm transition-all"
                        >
                           Close
                        </button>
                        <Link
                           href="/notes-tracker"
                           className="flex-1 py-3.5 px-5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm transition-all shadow-md flex items-center justify-center gap-2"
                        >
                           Open Notes Tracker <ArrowUpRight className="w-4 h-4" />
                        </Link>
                     </div>
                  </motion.div>
               </motion.div>
            )}
         </AnimatePresence>

          {/* Purge Success Modal */}
          <AnimatePresence>
             {deleteSuccessResult && (
                <motion.div 
                   initial={{ opacity: 0 }}
                   animate={{ opacity: 1 }}
                   exit={{ opacity: 0 }}
                   className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
                   onClick={() => setDeleteSuccessResult(null)}
                >
                   <motion.div 
                      initial={{ opacity: 0, scale: 0.9, y: 20 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.9, y: 20 }}
                      onClick={e => e.stopPropagation()}
                      className="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200 p-8 text-center"
                   >
                      <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto mb-4 border border-emerald-200">
                         <CheckCircle2 className="w-10 h-10" />
                      </div>
                      
                      <h3 className="font-extrabold text-slate-900 text-2xl mb-1">Purge Succeeded!</h3>
                      <p className="text-slate-500 text-sm mb-6 leading-relaxed">
                         Successfully purged <strong>{deleteSuccessResult.count} {deleteSuccessResult.count === 1 ? 'document' : 'documents'}</strong> from your Cloud Database.
                      </p>

                      <div className="grid grid-cols-2 gap-3 mb-6">
                         <div className="bg-amber-50 border border-amber-200 p-3.5 rounded-2xl flex flex-col justify-center">
                            <span className="text-[10px] font-black uppercase tracking-widest text-amber-600 mb-1">Freed Space</span>
                            <span className="text-xl font-black text-amber-800 flex items-center justify-center gap-1">
                               <HardDrive className="w-4 h-4 text-amber-600" /> {formatBytes(deleteSuccessResult.freedBytes)}
                            </span>
                         </div>
                         <div className="bg-slate-50 border border-slate-200 p-3.5 rounded-2xl flex flex-col justify-center">
                            <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">Nodes Purged</span>
                            <span className="text-xl font-black text-slate-800 flex items-center justify-center gap-1">
                               <FileText className="w-4 h-4 text-slate-500" /> {deleteSuccessResult.count}
                            </span>
                         </div>
                      </div>

                      <button
                         onClick={() => setDeleteSuccessResult(null)}
                         className="w-full py-3.5 px-5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm transition-all shadow-md"
                      >
                         Done
                      </button>
                   </motion.div>
                </motion.div>
             )}
          </AnimatePresence>

          {/* Action Error / Insufficient Credits Modal */}
          <AnimatePresence>
             {actionError && (
                <motion.div 
                   initial={{ opacity: 0 }}
                   animate={{ opacity: 1 }}
                   exit={{ opacity: 0 }}
                   className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
                   onClick={() => setActionError(null)}
                >
                   <motion.div 
                      initial={{ opacity: 0, scale: 0.9, y: 20 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.9, y: 20 }}
                      onClick={e => e.stopPropagation()}
                      className="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200 p-8 text-center"
                   >
                      <div className="w-16 h-16 bg-red-100 text-red-600 rounded-full flex items-center justify-center mx-auto mb-4 border border-red-200">
                         <AlertTriangle className="w-10 h-10" />
                      </div>
                      
                      <h3 className="font-extrabold text-slate-900 text-2xl mb-1">{actionError.title}</h3>
                      <p className="text-slate-500 text-sm mb-6 leading-relaxed">
                         {actionError.message}
                      </p>

                      <div className="flex items-center gap-3">
                         <button
                            onClick={() => setActionError(null)}
                            className="flex-1 py-3.5 px-5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm transition-all"
                         >
                            Dismiss
                         </button>
                         {actionError.isCreditError && (
                            <Link
                               href="/pricing"
                               className="flex-1 py-3.5 px-5 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-sm transition-all shadow-md text-center"
                            >
                               Recharge Credits →
                            </Link>
                         )}
                      </div>
                   </motion.div>
                </motion.div>
             )}
          </AnimatePresence>

         {/* Auto-Publish Processing overlay */}
         <AnimatePresence>
            {isSegregatingId && (
               <motion.div 
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
               >
                  <div className="bg-white rounded-3xl p-8 shadow-2xl flex flex-col items-center justify-center max-w-sm text-center border border-slate-200">
                     <Loader2 className="w-12 h-12 text-indigo-600 animate-spin mb-4" />
                     <h4 className="font-extrabold text-slate-900 text-lg mb-1">Auto-Publishing Notes</h4>
                     <p className="text-xs font-bold uppercase tracking-widest text-indigo-600">{segregationStatus || "Processing AI Segregation..."}</p>
                     <p className="text-slate-400 text-xs mt-3">Categorizing subjects and creating Notes Tracker entries...</p>
                  </div>
               </motion.div>
            )}
         </AnimatePresence>

         {/* Delete Processing overlay */}
         <AnimatePresence>
            {isDeletingBulk && (
               <motion.div 
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
               >
                  <div className="bg-white rounded-3xl p-8 shadow-2xl flex flex-col items-center justify-center max-w-sm text-center border border-slate-200">
                     <div className="w-14 h-14 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mb-4">
                        <Loader2 className="w-8 h-8 animate-spin" />
                     </div>
                     <h4 className="font-extrabold text-slate-900 text-lg mb-1">Purging from Cloud Vault</h4>
                     <p className="text-xs font-bold uppercase tracking-widest text-red-600">
                        Deleting ({deleteProgress.current} / {deleteProgress.total}) nodes...
                     </p>
                     <p className="text-slate-400 text-xs mt-3">Freeing up cloud storage and removing documents securely...</p>
                  </div>
               </motion.div>
            )}
         </AnimatePresence>

         {/* Payload Viewer Modal */}
         <AnimatePresence>
            {selectedNote && (
               <motion.div 
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm"
                  onClick={() => setSelectedNote(null)}
               >
                  <motion.div 
                     initial={{ opacity: 0, scale: 0.95, y: 20 }}
                     animate={{ opacity: 1, scale: 1, y: 0 }}
                     exit={{ opacity: 0, scale: 0.95, y: 20 }}
                     onClick={e => e.stopPropagation()}
                     className="bg-white rounded-3xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden border border-slate-200"
                  >
                     {/* Header */}
                     <div className="flex items-center justify-between p-6 border-b border-slate-100 bg-slate-50">
                        <div className="flex items-center gap-4 pr-4">
                           <div className={`p-3 rounded-xl shrink-0 ${selectedNote.type === 'file' ? 'bg-indigo-50 text-indigo-600' : 'bg-emerald-50 text-emerald-600'}`}>
                              <FileText className="w-6 h-6" />
                           </div>
                           <div>
                              <h3 className="font-bold text-slate-900 text-lg mb-1">{formatNoteTitle(selectedNote.title) || 'Untitled Node'}</h3>
                              <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                                 <Hash className="w-3 h-3"/> {selectedNote.subject}
                              </span>
                           </div>
                        </div>
                        <button 
                           onClick={() => setSelectedNote(null)}
                           className="p-2 rounded-xl text-slate-400 hover:bg-slate-200 hover:text-slate-600 transition-colors"
                        >
                           <X className="w-6 h-6" />
                        </button>
                     </div>

                     {/* Content Viewer */}
                     <div className="flex-1 overflow-auto p-6 bg-slate-50/50">
                        {selectedNote.type === 'file' && selectedNote.fileUrl && !selectedNote.fileUrl.toLowerCase().includes('.docx') ? (
                           <div className="w-full h-[60vh] md:h-[70vh] rounded-2xl overflow-hidden border border-slate-200 bg-slate-100">
                              <iframe 
                                 src={selectedNote.fileUrl} 
                                 className="w-full h-full" 
                                 title="PDF Viewer"
                              />
                           </div>
                        ) : (
                           <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
                              <div
                                 className="prose max-w-none text-slate-700 font-sans leading-relaxed text-sm [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:mb-4 [&_h1]:text-slate-900 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:mb-3 [&_h2]:text-slate-900 [&_h3]:text-lg [&_h3]:font-bold [&_h3]:mb-2 [&_h3]:text-slate-900 [&_h4]:text-base [&_h4]:font-bold [&_h4]:mb-2 [&_p]:mb-4 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:mb-4 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:mb-4 [&_li]:mb-1 [&_strong]:font-bold [&_strong]:text-slate-900 [&_hr]:my-6"
                                 dangerouslySetInnerHTML={{ __html: normalizeToHTML(selectedNote.content || '') }}
                              />
                           </div>
                        )}
                     </div>
                  </motion.div>
               </motion.div>
            )}
         </AnimatePresence>

      </div>
   );
}
