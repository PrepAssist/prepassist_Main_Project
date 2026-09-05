"use client";

import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { FolderUp, File as FileIcon, X, Loader2, BookOpen, UploadCloud, CheckCircle2, PenTool, Type, Image as ImageIcon } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { cacheManager } from "@/lib/cacheManager";
import { saveCloudNote, uploadNoteStorage, CORE_SUBJECTS, OPTIONAL_SUBJECTS, fetchCloudNotes, formatBytes } from "@/lib/cloud_notes";
import { fetchUserProfile } from "@/lib/credits";
import Link from "next/link";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { getApiUrl } from "@/lib/api";
import { sanitizeXrayMarkdown } from "@/lib/normalize-content";

export default function RawNotesPage() {
  const [userId, setUserId] = useState<string>("");
  const [hasCloudNotes, setHasCloudNotes] = useState<boolean>(false);
  const [isVerifying, setIsVerifying] = useState<boolean>(true);
  const [usedStorageBytes, setUsedStorageBytes] = useState<number>(0);
  const [storageLimitBytes, setStorageLimitBytes] = useState<number>(0);
  const [userEmail, setUserEmail] = useState<string>("");
  
  // Staging Setup
  const [stagedFiles, setStagedFiles] = useState<File[]>([]);
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Feeding Integration Modal
  const [activeFile, setActiveFile] = useState<File | null>(null);
  const [pageTitle, setPageTitle] = useState("");
  const [selectedSubject, setSelectedSubject] = useState<string>(CORE_SUBJECTS[0]);
  const [hashtags, setHashtags] = useState("");
  
  // Text Note State
  const [isTextNoteModalOpen, setIsTextNoteModalOpen] = useState(false);
  const [newTextNoteContent, setNewTextNoteContent] = useState("");
  const [newTextNoteTitle, setNewTextNoteTitle] = useState("");
  
  const [isFeeding, setIsFeeding] = useState(false);
  const [feedingStatus, setFeedingStatus] = useState("");
  const [feedSuccess, setFeedSuccess] = useState(false);
  
  // Custom arrays fetched from LocalStorage
  const [optionalSubject, setOptionalSubject] = useState<string | null>(null);
  const [customCoreSubjects, setCustomCoreSubjects] = useState<string[]>([]);

  useEffect(() => {
     const initAuth = async () => {
        const user = await getCurrentUser();
        if (user) {
           setUserId(user.uid);
           setUserEmail(user.email || "");
            // SWR Cache Hydration for profile storage limit
            cacheManager.get<any>(`user_profile_${user.uid}`).then(cachedProfile => {
               if (cachedProfile) {
                  if (cachedProfile.hasCloudNotes) setHasCloudNotes(true);
                  if (cachedProfile.storageUsedBytes !== undefined) setUsedStorageBytes(cachedProfile.storageUsedBytes);
               }
            });
            try {
                const profile = await fetchUserProfile(user.uid);
                cacheManager.set(`user_profile_${user.uid}`, profile);
                
                // Normalize tier to lowercase for a bulletproof check
                const userTier = (profile.tier || 'free').toLowerCase();
                
                // Grant access if tier is pro/ultimate OR if they have the manual add-on
                if (profile.hasCloudNotes || userTier === 'pro' || userTier === 'ultimate') {
                    setHasCloudNotes(true);
                }
                
                let baseLimit = userTier === 'ultimate' ? (2 * 1024 * 1024 * 1024) : (userTier === 'pro' ? (1024 * 1024 * 1024) : 0);
                let extraStorage = profile.storageLimitBytes || (profile.hasCloudNotes ? (1024 * 1024 * 1024) : 0);
                let limit = baseLimit + extraStorage;
                
                if (profile.isUnlimitedStorage) {
                    limit = 100 * 1024 * 1024 * 1024; // 100GB for testing
                    setHasCloudNotes(true);
                }
                
                setStorageLimitBytes(limit);
                
                // Use pre-computed storage metadata instead of dynamic aggregation
                try {
                   setUsedStorageBytes(profile.storageUsedBytes || 0);
                } catch (e) {
                   console.error("Failed to fetch storage usage:", e);
                }
            } catch(e) {
               console.error("[Cloud Vault] Access check failed:", e);
           }
        } else {
           setUserId("local_guest_tracker");
        }
        setIsVerifying(false);
     };
     initAuth();
  }, []);

  useEffect(() => {
    if (userId && userId !== "local_guest_tracker") {
       const storedOpt = localStorage.getItem(`local_optional_${userId}`);
       if (storedOpt) setOptionalSubject(storedOpt);
       
       const storedCore = localStorage.getItem(`local_custom_core_${userId}`);
       if (storedCore) {
          try { setCustomCoreSubjects(JSON.parse(storedCore)); } catch(e) {}
       }
    }
  }, [userId]);

  const allSubjects = [
    { title: "Core Studies", items: [...[CORE_SUBJECTS[0], CORE_SUBJECTS[1], CORE_SUBJECTS[2], CORE_SUBJECTS[3], CORE_SUBJECTS[4], CORE_SUBJECTS[5], CORE_SUBJECTS[6]], ...customCoreSubjects] },
    { title: "Optional Mastery", items: optionalSubject ? [optionalSubject] : [] },
  ];

  const handleDragOver = (e: React.DragEvent) => {
     e.preventDefault();
     setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
     e.preventDefault();
     setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
     e.preventDefault();
     setIsDragOver(false);
     
     if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        let incoming = Array.from(e.dataTransfer.files).filter(f => 
           f.name.endsWith('.pdf') || f.name.endsWith('.doc') || f.name.endsWith('.docx') || f.type.startsWith('image/')
        );
        
        const oversized = incoming.filter(f => f.size > 100 * 1024 * 1024);
        if (oversized.length > 0) {
           alert(`System limits individual uploads to 100MB. Skipped ${oversized.length} oversized document(s).`);
           incoming = incoming.filter(f => f.size <= 100 * 1024 * 1024);
        }
        
        const currentStagedSize = stagedFiles.reduce((acc, f) => acc + f.size, 0);
        const incomingSize = incoming.reduce((acc, f) => acc + f.size, 0);
        
        if (userEmail !== "business8281@gmail.com" && (usedStorageBytes + currentStagedSize + incomingSize) > storageLimitBytes) {
            alert(`Storage Limit Exceeded! You have used ${formatBytes(usedStorageBytes + currentStagedSize)} of your ${formatBytes(storageLimitBytes)} capacity. Please extend your Cloud Vault storage to upload more.`);
            return;
        }
        
        setStagedFiles(prev => [...prev, ...incoming]);
     }
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
     if (e.target.files && e.target.files.length > 0) {
        let incoming = Array.from(e.target.files).filter(f => 
           f.name.endsWith('.pdf') || f.name.endsWith('.doc') || f.name.endsWith('.docx') || f.type.startsWith('image/')
        );

        const oversized = incoming.filter(f => f.size > 100 * 1024 * 1024);
        if (oversized.length > 0) {
           alert(`System limits individual uploads to 100MB. Skipped ${oversized.length} oversized document(s).`);
           incoming = incoming.filter(f => f.size <= 100 * 1024 * 1024);
        }

        const currentStagedSize = stagedFiles.reduce((acc, f) => acc + f.size, 0);
        const incomingSize = incoming.reduce((acc, f) => acc + f.size, 0);
        
        if (userEmail !== "business8281@gmail.com" && (usedStorageBytes + currentStagedSize + incomingSize) > storageLimitBytes) {
            alert(`Storage Limit Exceeded! You have used ${formatBytes(usedStorageBytes + currentStagedSize)} of your ${formatBytes(storageLimitBytes)} capacity. Please extend your Cloud Vault storage to upload more.`);
            return;
        }

        setStagedFiles(prev => [...prev, ...incoming]);
     }
  };

  const createManualTextNote = () => {
    if (!newTextNoteTitle.trim() || !newTextNoteContent.trim()) return alert("Title and Content required for Text Note.");
    
    const blob = new Blob([newTextNoteContent], { type: 'text/plain' });
    const file = new File([blob], `${newTextNoteTitle}.txt`, { type: 'text/plain' });
    
    // Custom properties to bypass storage extraction for manual notes
    (file as any).isTextNote = true;
    (file as any).rawText = newTextNoteContent;
    
    const currentStagedSize = stagedFiles.reduce((acc, f) => acc + f.size, 0);
    if (userEmail !== "business8281@gmail.com" && (usedStorageBytes + currentStagedSize + file.size) > storageLimitBytes) {
        alert(`Storage Limit Exceeded! You have used ${formatBytes(usedStorageBytes + currentStagedSize)} of your ${formatBytes(storageLimitBytes)} capacity. Please extend your Cloud Vault storage to upload more.`);
        return;
    }
    
    setStagedFiles(prev => [...prev, file]);
    setNewTextNoteTitle("");
    setNewTextNoteContent("");
    setIsTextNoteModalOpen(false);
  };

  const openIntegrationModal = (file: File) => {
     setActiveFile(file);
     setPageTitle(file.name.split('.')[0]);
     setHashtags("");
     setFeedSuccess(false);
     setFeedingStatus("");
  };

  const finalizeFeed = async () => {
     if (!activeFile) return;
     if (!pageTitle.trim()) return alert("Title map required securely.");

     setIsFeeding(true);
     setFeedingStatus("Authenticating Blob Data...");
     try {
        let extractedText = "Media Object: Synchronized safely to Cloud Vault.";
        
        if ((activeFile as any).isTextNote) {
           extractedText = (activeFile as any).rawText;
           setFeedingStatus("Syncing Manual Text Nodes...");
        } else if (activeFile.type.startsWith('image/')) {
           setFeedingStatus("Reading Document with Vision AI...");
           try {
              // Convert to base64 for ironclad direct extraction
              const reader = new FileReader();
              const base64Promise = new Promise<string>((resolve) => {
                 reader.onload = () => resolve(reader.result as string);
                 reader.readAsDataURL(activeFile);
              });
              const base64Image = await base64Promise;

              const ocrRes = await fetch('/api/notes/extract-ocr', {
                 method: 'POST',
                 headers: { 'Content-Type': 'application/json' },
                 body: JSON.stringify({ base64Image })
              });
              const ocrData = await ocrRes.json();
              extractedText = ocrRes.ok && ocrData.text 
                 ? sanitizeXrayMarkdown(ocrData.text) 
                 : "AI Vision Extraction failed. Check API connectivity.";
           } catch (ocrErr) {
              console.error("Vision AI Error:", ocrErr);
              extractedText = "Vision Extraction Matrix Failed: Local bytes preserved.";
           }
        } else if (activeFile.name.toLowerCase().endsWith('.docx')) {
            setFeedingStatus("Initializing Structural Analysis...");
            const jobId = `job_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
            const formData = new FormData();
            formData.append("document", activeFile);
            formData.append("job_id", jobId);
            formData.append("note_id", "");
            
            const apiUrl = getApiUrl("");
            fetch(`${apiUrl}/api/extract/advanced/docx`, {
                method: "POST",
                body: formData,
            }).catch(err => console.error("Background DOCX extraction failed:", err));

            extractedText = await new Promise<string>((resolve, reject) => {
               const unsubscribe = onSnapshot(doc(db, "extraction_jobs", jobId), (docSnap) => {
                  if (docSnap.exists()) {
                     const jobData = docSnap.data();
                     if (jobData.status) setFeedingStatus(jobData.status);
                     if (jobData.state === "Completed") {
                        unsubscribe();
                        resolve(sanitizeXrayMarkdown(jobData.extracted_text || ""));
                     } else if (jobData.state === "Failed") {
                        unsubscribe();
                        reject(new Error(jobData.status || "Extraction failed in processing engine"));
                     }
                  }
               });
            });
        } else {
            setFeedingStatus("Initializing Structural Analysis...");
            const jobId = `job_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
            const formData = new FormData();
            formData.append("pdf", activeFile);
            formData.append("job_id", jobId);
            formData.append("note_id", "");
            
            const apiUrl = getApiUrl("");
            fetch(`${apiUrl}/api/extract/advanced/pdf`, {
                method: "POST",
                body: formData,
            }).catch(err => console.error("Background PDF extraction failed:", err));

            extractedText = await new Promise<string>((resolve, reject) => {
               const unsubscribe = onSnapshot(doc(db, "extraction_jobs", jobId), (docSnap) => {
                  if (docSnap.exists()) {
                     const jobData = docSnap.data();
                     if (jobData.status) setFeedingStatus(jobData.status);
                     if (jobData.state === "Completed") {
                        unsubscribe();
                        resolve(sanitizeXrayMarkdown(jobData.extracted_text || ""));
                     } else if (jobData.state === "Failed") {
                        unsubscribe();
                        reject(new Error(jobData.status || "Extraction failed in processing engine"));
                     }
                  }
               });
            });
        }

        setFeedingStatus("Pushing Bytes to Vault Storage...");
        const secureUrl = await uploadNoteStorage(activeFile, userId);

        setFeedingStatus("Synchronizing Cloud Matrices...");
        const processedTags = hashtags.split(',').map(t => t.trim()).filter(Boolean);

        await saveCloudNote({
           userId: userId,
           title: pageTitle,
           subject: selectedSubject,
           categoryType: CORE_SUBJECTS.includes(selectedSubject) ? 'core' : (OPTIONAL_SUBJECTS.includes(selectedSubject) ? 'optional' : 'other'),
           type: (activeFile as any).isTextNote ? 'text' : 'file',
           content: extractedText,
           fileUrl: secureUrl,
           tags: processedTags,
           fileSizeBytes: activeFile.size,
           isStaged: true // Explicitly save to Vault, not Tracker
        });

        setFeedSuccess(true);
        // Update local used storage
        setUsedStorageBytes(prev => prev + activeFile.size);
        
        // Wipe local staged blob safely
        setStagedFiles(prev => prev.filter(f => f !== activeFile));

        setTimeout(() => {
           setActiveFile(null);
           setIsFeeding(false);
        }, 2000);

     } catch(err: any) {
        alert("Failed to securely feed: " + err.message);
        setIsFeeding(false);
     }
  };

  return (
    <div className="min-h-screen bg-[#fdfcfb] text-[#333333] font-sans pb-20 selection:bg-[#f97316]/20">
       <div className="max-w-4xl mx-auto px-6 pt-12">
          
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between mb-8 gap-4">
             <div>
                <h1 className="text-4xl font-serif font-black text-[#2a2a2a] tracking-tight shrink-0 mb-2">Upload to <span className="text-[#f97316]">Cloud</span></h1>
                <p className="text-[#8b5a2b]/80 font-medium text-sm max-w-xl">
                   Drop PDFs, Docs, or Images here to feed them directly into your assigned Cloud database using explicit dynamic hashtags and structural folders.
                </p>
             </div>
          </div>

          {isVerifying ? (
             <div className="w-full p-12 border-2 border-[#e5e0d8] rounded-3xl flex items-center justify-center min-h-[300px]">
                <Loader2 className="w-8 h-8 animate-spin text-[#a89f91]" />
             </div>
          ) : !hasCloudNotes ? (
             <div className="w-full p-12 border-2 border-slate-200 border-dashed rounded-3xl flex flex-col items-center justify-center transition-all bg-gradient-to-br from-slate-50 to-indigo-50/10 min-h-[300px] shadow-sm relative overflow-hidden">
                <div className="absolute top-0 w-full h-1 bg-gradient-to-r from-red-500 to-orange-400"></div>
                <div className="p-4 bg-white rounded-full mb-4 shadow-sm border border-slate-200">
                   <UploadCloud className="w-8 h-8 text-slate-400" />
                </div>
                <h3 className="text-xl font-black text-slate-800 mb-2">Cloud Vault Locked</h3>
                <p className="text-slate-500 font-medium text-sm mb-6 text-center max-w-md">Blob file uploads are physically restricted to 1 GB capacities for Cloud Notes subscribers to protect database stability.</p>
                
                <Link href="/pricing" className="px-8 py-3 bg-indigo-600 border border-indigo-700 text-white font-bold text-sm rounded-xl hover:bg-indigo-700 transition-all shadow-[0_0_20px_rgba(79,70,229,0.3)]">
                   Unlock 1GB Storage Vault for ₹199/mo
                </Link>
             </div>
          ) : (
             <div 
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className={`w-full p-12 border-2 border-dashed rounded-3xl flex flex-col items-center justify-center transition-all bg-[#f3efe9]/40 mb-12 ${isDragOver ? 'border-[#f97316] bg-[#fdf4ed]' : 'border-[#d1c8b8] hover:border-[#f97316]/60'} min-h-[300px] cursor-pointer`}
                onClick={() => (!isDragOver && stagedFiles.length === 0) ? fileInputRef.current?.click() : null}
             >
                <input type="file" ref={fileInputRef} onChange={handleFileInput} className="hidden" multiple accept=".pdf,.doc,.docx,image/*" />
                <div className={`p-4 bg-white rounded-full mb-4 shadow-sm border ${isDragOver ? 'border-[#f97316]/30' : 'border-[#e5e0d8]'}`}>
                   <UploadCloud className={`w-8 h-8 ${isDragOver ? 'text-[#f97316]' : 'text-[#8b5a2b]'}`} />
                </div>
                <h3 className="text-lg font-black text-[#2a2a2a] mb-2">{isDragOver ? "Release to Map Array" : "Drag PDFs, Images, or Docs"}</h3>
                <p className="text-[#8b5a2b] font-medium text-sm mb-6 text-center max-w-sm">Secure universal vault. Drag any resource or create text notes manually below.</p>

                <div className="flex flex-wrap items-center justify-center gap-3">
                   <button onClick={(e) => { e.stopPropagation(); fileInputRef.current?.click(); }} className="px-6 py-2.5 bg-white border border-[#d1c8b8] text-[#2a2a2a] font-bold text-sm rounded-xl hover:bg-[#fdf4ed] hover:text-[#f97316] hover:border-[#f97316]/40 transition-all shadow-sm">
                      Browse Storage
                   </button>
                   <button onClick={(e) => { e.stopPropagation(); setIsTextNoteModalOpen(true); }} className="px-6 py-2.5 bg-[#f97316] text-white font-bold text-sm rounded-xl hover:bg-[#d95f0e] transition-all shadow-sm">
                      + Create Text Note
                   </button>
                </div>
             </div>
          )}

          {stagedFiles.length > 0 && (
             <div className="space-y-4">
                <div className="flex items-center justify-between mb-6 border-b border-[#e5e0d8] pb-4">
                   <h3 className="text-xl font-serif font-black text-[#2a2a2a] flex items-center gap-2">
                       <FolderUp className="w-5 h-5 text-[#f97316]"/> Staged Nodes ({stagedFiles.length})
                   </h3>
                   <button onClick={() => setStagedFiles([])} className="text-xs font-bold text-[#a89f91] uppercase hover:text-red-500 transition-colors">Clear All</button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                   <AnimatePresence>
                      {stagedFiles.map((file, idx) => {
                         const isImage = file.type.startsWith('image/');
                         return (
                            <motion.div 
                               key={`${file.name}-${idx}`} 
                               initial={{opacity:0, scale:0.95}} 
                               animate={{opacity:1, scale:1}} 
                               exit={{opacity:0, scale:0.9}} 
                               className="bg-white border border-[#e5e0d8] rounded-2xl p-5 shadow-sm group hover:border-[#d1c8b8] transition-all flex flex-col justify-between"
                            >
                               <div className="flex items-start justify-between mb-6">
                                  <div className="flex items-start gap-4 flex-1 pr-4">
                                     <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${isImage ? 'bg-indigo-50 border-indigo-100' : 'bg-[#fdf4ed] border-[#f97316]/20'}`}>
                                        {isImage ? <ImageIcon className="w-5 h-5 text-indigo-500" /> : <FileIcon className="w-5 h-5 text-[#f97316]" />}
                                     </div>
                                     <div>
                                        <h4 className="font-bold text-[#2a2a2a] text-[15px] truncate max-w-[180px] sm:max-w-xs">{file.name}</h4>
                                        <p className="text-xs font-medium text-[#8b5a2b]/60 mt-1 uppercase tracking-wider">{(file.size / 1024 / 1024).toFixed(2)} MB</p>
                                     </div>
                                  </div>
                                  <button onClick={() => setStagedFiles(prev => prev.filter((_, i) => i !== idx))} className="text-[#a89f91] hover:text-red-500 transition-colors shrink-0 p-1">
                                     <X className="w-4 h-4"/>
                                  </button>
                               </div>
                               
                               <button 
                                  onClick={() => openIntegrationModal(file)}
                                  className="w-full py-3 bg-[#eef9f0] border border-[#d1e8d5] text-[#2e4a35] rounded-xl font-bold text-sm hover:bg-[#c6eccc] transition-colors flex items-center justify-center gap-2"
                               >
                                  Feed To Cloud Target <BookOpen className="w-4 h-4" />
                               </button>
                            </motion.div>
                         );
                      })}
                   </AnimatePresence>
                </div>
             </div>
          )}

       </div>

       {/* Text Note Creation Modal */}
       <AnimatePresence>
          {isTextNoteModalOpen && (
             <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[60] flex items-center justify-center p-4">
                <motion.div initial={{y:20, scale:0.95}} animate={{y:0, scale:1}} exit={{y:20, scale:0.95}} className="bg-white rounded-3xl w-full max-w-2xl shadow-2xl overflow-hidden border border-slate-200">
                   <div className="p-6 border-b border-slate-100 flex items-center justify-between">
                      <h2 className="text-xl font-serif font-black text-slate-800 flex items-center gap-2">
                         <PenTool className="w-5 h-5 text-[#f97316]"/> Create Manual Note
                      </h2>
                      <button onClick={() => setIsTextNoteModalOpen(false)} className="p-2 hover:bg-slate-50 rounded-xl transition-colors">
                         <X className="w-5 h-5 text-slate-400" />
                      </button>
                   </div>
                   
                   <div className="p-6 space-y-6">
                      <div>
                         <label className="block text-xs font-black text-slate-500 uppercase tracking-widest mb-2">Note Title</label>
                         <input 
                            type="text" 
                            placeholder="e.g. Personal Summary on Polity"
                            value={newTextNoteTitle}
                            onChange={(e) => setNewTextNoteTitle(e.target.value)}
                            className="w-full bg-slate-50 border border-slate-200 rounded-xl py-3 px-4 outline-none focus:bg-white focus:border-[#f97316]/50 font-bold text-slate-800"
                         />
                      </div>

                      <div>
                         <label className="block text-xs font-black text-slate-500 uppercase tracking-widest mb-2">Content Matrix</label>
                         <textarea 
                            rows={8}
                            placeholder="Type your notes here..."
                            value={newTextNoteContent}
                            onChange={(e) => setNewTextNoteContent(e.target.value)}
                            className="w-full bg-slate-50 border border-slate-200 rounded-xl py-4 px-4 outline-none focus:bg-white focus:border-[#f97316]/50 font-medium text-slate-700 resize-none"
                         />
                      </div>

                      <div className="flex gap-3 pt-2">
                         <button onClick={() => setIsTextNoteModalOpen(false)} className="flex-1 py-4 bg-slate-100 text-slate-500 font-bold rounded-2xl hover:bg-slate-200 transition-all">Cancel</button>
                         <button 
                            onClick={createManualTextNote}
                            disabled={!newTextNoteTitle.trim() || !newTextNoteContent.trim()}
                            className="flex-[2] py-4 bg-[#f97316] text-white font-bold rounded-2xl hover:bg-[#d95f0e] transition-all shadow-lg shadow-orange-500/20 disabled:opacity-50"
                         >
                            Add to Staging Array
                         </button>
                      </div>
                   </div>
                </motion.div>
             </motion.div>
          )}
       </AnimatePresence>

       {/* Integration Modal Overlay */}
       <AnimatePresence>
          {activeFile && (
             <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                <motion.div initial={{y:20, scale:0.95}} animate={{y:0, scale:1}} exit={{y:20, scale:0.95}} className="bg-white rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden border border-[#d1c8b8]">
                   <div className="p-6 border-b border-[#e5e0d8] flex items-center justify-between bg-[#fdfcfb]">
                      <h2 className="text-xl font-serif font-black text-[#2a2a2a]">Configure Cloud Node Metadata</h2>
                      <button onClick={() => !isFeeding && setActiveFile(null)} className="p-2 hover:bg-[#f3efe9] rounded-xl transition-colors">
                         <X className="w-5 h-5 text-[#a89f91]" />
                      </button>
                   </div>
                   
                   {!feedSuccess ? (
                      <div className="p-6 space-y-5">
                         <div className="bg-[#fdf4ed] p-4 rounded-xl border border-[#f97316]/20 flex items-center gap-3">
                            <FileIcon className="w-5 h-5 text-[#f97316]"/>
                            <span className="font-bold text-[#8b5a2b] text-sm truncate">{activeFile.name}</span>
                         </div>
                         
                         <div>
                            <label className="block text-xs font-black text-[#8b5a2b] uppercase tracking-widest mb-2">Identifier Map</label>
                            <input 
                               type="text" 
                               value={pageTitle}
                               onChange={(e) => setPageTitle(e.target.value)}
                               className="w-full bg-[#f3efe9] border border-[#e5e0d8] rounded-xl py-3 px-4 outline-none focus:bg-white focus:border-[#f97316]/50 font-bold text-[#2a2a2a]"
                            />
                         </div>

                         <div>
                            <label className="block text-xs font-black text-[#8b5a2b] uppercase tracking-widest mb-2">Hashtag Vectors (Optional)</label>
                            <input 
                               type="text" 
                               value={hashtags}
                               onChange={(e) => setHashtags(e.target.value)}
                               placeholder="#UPSC, #History, #Exam..."
                               className="w-full bg-[#f3efe9] border border-[#e5e0d8] rounded-xl py-3 px-4 outline-none focus:bg-white focus:border-[#f97316]/50 font-medium text-[#2a2a2a]"
                            />
                            <p className="text-[10px] text-[#a89f91] mt-1 font-medium">Tracking tags strictly separated by commas. Used natively for retrieval architectures.</p>
                         </div>

                         <div>
                            <label className="block text-xs font-black text-[#8b5a2b] uppercase tracking-widest mb-2">Subject Folder Pipeline</label>
                            <select 
                               value={selectedSubject} 
                               onChange={(e) => setSelectedSubject(e.target.value)}
                               className="w-full appearance-none bg-[#f3efe9] border border-[#e5e0d8] rounded-xl py-3 px-4 outline-none focus:bg-white focus:border-[#f97316]/50 font-bold text-[#2a2a2a] cursor-pointer"
                            >
                               {allSubjects.map((group, gIdx) => (
                                  <optgroup key={gIdx} label={group.title} className="font-black text-[#a89f91]">
                                     {group.items.map(sub => (
                                        <option key={sub} value={sub} className="text-[#2a2a2a] font-medium">{sub}</option>
                                     ))}
                                  </optgroup>
                               ))}
                            </select>
                         </div>

                         <div className="pt-4 border-t border-[#e5e0d8] flex gap-3">
                            <button onClick={() => setActiveFile(null)} disabled={isFeeding} className="flex-1 py-3 text-[#a89f91] font-bold text-sm bg-gray-50 hover:bg-gray-100 rounded-xl transition-colors shrink-0 border border-gray-200 disabled:opacity-50">
                               Abort Sequence
                            </button>
                            <button onClick={finalizeFeed} disabled={isFeeding || !pageTitle.trim()} className="flex-[2] py-3 bg-[#f97316] text-white font-bold text-sm rounded-xl border border-[#d95f0e] hover:bg-[#d95f0e] transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
                               {isFeeding ? (
                                  <><Loader2 className="w-4 h-4 animate-spin"/> {feedingStatus}</>
                               ) : "Initialize Cloud Feeding"}
                            </button>
                         </div>
                      </div>
                   ) : (
                      <div className="p-12 flex flex-col items-center justify-center text-center">
                         <div className="w-16 h-16 bg-[#eef9f0] border-[4px] border-[#d1e8d5] rounded-full flex items-center justify-center mb-6">
                            <CheckCircle2 className="w-8 h-8 text-[#2e4a35]" />
                         </div>
                         <h3 className="text-2xl font-serif font-black text-[#2e4a35] mb-2">Nodes Feed Successfully!</h3>
                         <p className="text-[#4e7658] font-medium text-sm">Target explicitly secured in Cloud Arrays.</p>
                      </div>
                   )}
                </motion.div>
             </motion.div>
          )}
       </AnimatePresence>

    </div>
  );
}
