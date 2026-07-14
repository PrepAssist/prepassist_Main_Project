"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { fetchCloudNotes, deleteCloudNote, bulkUpdateCloudNotes, CloudNote, formatBytes, subscribeCloudNotes } from "@/lib/cloud_notes";
import { storage } from "@/lib/firebase";
import { ref, deleteObject } from "firebase/storage";
import { Database, FileText, Download, Trash2, Loader2, ArrowUpRight, Search, Clock, AlertTriangle, Hash, ArrowUpDown, HardDrive, Eye, X } from "lucide-react";
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeRaw from 'rehype-raw';
import { db } from "@/lib/firebase";
import { doc, onSnapshot } from "firebase/firestore";
import { normalizeToHTML } from '@/lib/normalize-content';
import { fetchUserProfile } from "@/lib/credits";
import Link from 'next/link';
import { UploadCloud } from "lucide-react";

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

export const formatNoteTitle = (title: string) => {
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
   const [isLoading, setIsLoading] = useState(true);
   const [isDeleting, setIsDeleting] = useState<string | null>(null);
   const [searchQuery, setSearchQuery] = useState("");
   const [sortBy, setSortBy] = useState<"date" | "size">("date");
   const [categoryFilter, setCategoryFilter] = useState<"all" | "raw" | "tracker">("all");
   const [selectedNote, setSelectedNote] = useState<CloudNote | null>(null);
   const [hasAccess, setHasAccess] = useState<boolean>(true);

   useEffect(() => {
      let unsubscribe: (() => void) | undefined;
      const initVault = async () => {
         const { auth } = await import("@/lib/firebase");
         const user = auth.currentUser;
         if (!user) {
            window.location.href = "/login";
            return;
         }
         
         const uid = user.uid;
         setUserId(uid);
         setIsLoading(true);

         // Validation for Free Users
         try {
             const profile = await fetchUserProfile(uid);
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
         
         // Safety timeout — stop spinner after 8s even if backend is slow
         const loadingTimeout = setTimeout(() => setIsLoading(false), 8000);
         
         try {
            unsubscribe = subscribeCloudNotes(uid, (dbNotes) => {
               clearTimeout(loadingTimeout);
               setNotes(dbNotes);
               setIsLoading(false);
            });
         } catch (e) {
            clearTimeout(loadingTimeout);
            console.error("Failed to subscribe to Vault Data.");
            setIsLoading(false);
         }
      };
      
      initVault();

      return () => {
         if (unsubscribe) unsubscribe();
      };
   }, []);

   const getWeight = (n: CloudNote) => n.fileSizeBytes || 102400;

   const handleDeleteNode = async (note: CloudNote) => {
      if (!confirm("Are you absolutely sure you want to permanently purge this document from your Cloud Database? This is non-reversible.")) return;
      
      setIsDeleting(note.id || "processing");
      
      const freedSpace = getWeight(note);

      try {
         if (note.fileUrl) {
            try {
               if (note.fileUrl.includes("firebasestorage") || note.fileUrl.includes("google")) {
                  // Perform a reference check to see if any other chunks/notes share this file
                  const { collection, query, where, getDocs } = await import("firebase/firestore");
                  const { db } = await import("@/lib/firebase");
                  
                  const qSameFile = query(collection(db, "cloud_notes"), where("fileUrl", "==", note.fileUrl));
                  const snap = await getDocs(qSameFile);
                  
                  // Only delete the physical file if this is the absolute last note using it
                  if (snap.docs.length <= 1) {
                     const fileRef = ref(storage, note.fileUrl);
                     await deleteObject(fileRef);
                  } else {
                     console.log("File is shared by other notes. Skipping physical deletion to preserve access.");
                  }
               }
            } catch (storageError) {
               console.error("Storage Purge Missed/Skipped:", storageError);
            }
         }

         // Delete completely regardless of whether it's staged or not
         await deleteCloudNote(note);
         setNotes(prev => prev.filter(n => n.id !== note.id));

         // Show success metric to user
         if (freedSpace > 0) {
            alert(`Success! You have freed ${formatBytes(freedSpace)} of Cloud Space.`);
         } else {
            alert(`Node purged successfully.`);
         }
      } catch (e: any) {
         alert("Failed to securely purge data: " + e.message);
      }
      
      setIsDeleting(null);
   };

   const totalUploads = notes.length;
   const documentNodesCount = notes.filter(n => n.type === 'file').length;

   // Execution Array: Natively combine filter string with sorting schema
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
                        Complete chronological tracker of every PDF, document, and structural text node you have explicitly injected into our Cloud infrastructure. Total control over your raw data arrays.
                     </p>
                  </div>
                  
                  {/* Quick Metric Dashboard */}
                  <div className="grid grid-cols-2 gap-4 shrink-0 mt-4 md:mt-0">
                     <div className="bg-slate-50 border border-slate-200 p-5 rounded-2xl flex flex-col justify-center min-w-[140px]">
                        <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1">Total Vault Nodes</span>
                        <span className="text-3xl font-black text-slate-900">{totalUploads}</span>
                     </div>
                     <div className="bg-indigo-50 border border-indigo-100 p-5 rounded-2xl flex flex-col justify-center min-w-[140px]">
                        <span className="text-[10px] font-bold uppercase tracking-widest text-indigo-400 mb-1">Physical Blobs (PDF)</span>
                        <span className="text-3xl font-black text-indigo-700">{documentNodesCount}</span>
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
                  <div className="grid grid-cols-12 gap-4 p-6 bg-slate-50 border-b border-slate-100 text-[10px] lg:text-xs font-black uppercase tracking-widest text-slate-400">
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

                           return (
                           <motion.div 
                              key={note.id}
                              initial={{ opacity: 0, y: 10 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, height: 0 }}
                              className="grid grid-cols-12 gap-y-4 md:gap-4 p-6 items-center transition-colors hover:bg-slate-50 group"
                           >
                              
                              {/* Root Target Block */}
                              <div className="col-span-12 md:col-span-4 flex items-start gap-4 pr-4">
                                 <div className={`p-3 rounded-xl shrink-0 ${note.type === 'file' ? 'bg-indigo-50 text-indigo-600' : 'bg-emerald-50 text-emerald-600'}`}>
                                    <FileText className="w-5 h-5" />
                                 </div>
                                 <div className="pt-1 overflow-hidden min-w-0">
                                    <h4 className="font-bold text-slate-900 text-base mb-1 truncate" title={formatNoteTitle(note.title)}>{formatNoteTitle(note.title)}</h4>
                                    <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                                       <Hash className="w-3 h-3"/> {note.subject}
                                    </span>
                                 </div>
                                 
                                 {note.isExtracting && note.jobId && (
                                    <ExtractionProgress jobId={note.jobId} />
                                 )}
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

                                 <button 
                                    onClick={() => handleDeleteNode(note)}
                                    disabled={isDeleting === note.id}
                                    className="p-2.5 rounded-xl bg-white border border-slate-200 text-slate-400 hover:text-red-600 hover:bg-red-50 hover:border-red-200 transition-all shadow-sm group-hover:shadow-md disabled:opacity-50 disabled:cursor-wait"
                                    title="Purge Node Permanently"
                                 >
                                    {isDeleting === note.id ? <Loader2 className="w-4 h-4 animate-spin text-red-500" /> : <Trash2 className="w-4 h-4" />}
                                 </button>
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
