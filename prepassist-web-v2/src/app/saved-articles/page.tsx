"use client";

import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Bookmark, Globe, ArrowRight, Link as LinkIcon, Trash2, X, XCircle, FileText, Loader2, BookOpen, Plus, Search, CheckCircle2 } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { fetchSavedWebsites, addSavedWebsite, deleteSavedWebsite, markSavedWebsiteExtracted, SavedWebsite } from "@/lib/saved_articles";
import { saveCloudNote, CORE_SUBJECTS, OPTIONAL_SUBJECTS } from "@/lib/cloud_notes";

export default function SavedArticlesPage() {
  const [userId, setUserId] = useState<string>("");
  const [websites, setWebsites] = useState<SavedWebsite[]>([]);
  const [newUrl, setNewUrl] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  // Extraction Modal State
  const [activeSite, setActiveSite] = useState<SavedWebsite | null>(null);
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractedContent, setExtractedContent] = useState<string | null>(null);
  const [pageTitle, setPageTitle] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [showPreview, setShowPreview] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Saving to Notes State
  const [selectedSubject, setSelectedSubject] = useState<string>("None");
  const [isSavingToNotes, setIsSavingToNotes] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [optionalSubject, setOptionalSubject] = useState<string | null>(null);
  const [customCoreSubjects, setCustomCoreSubjects] = useState<string[]>([]);

  useEffect(() => {
    const initAuth = async () => {
       const user = await getCurrentUser();
       if (user) {
          setUserId(user.uid);
       } else {
          setUserId("local_guest_tracker");
       }
    };
    initAuth();
  }, []);

  useEffect(() => {
    if (userId && userId !== "local_guest_tracker") {
       loadSavedSites();
       
       const storedOpt = localStorage.getItem(`local_optional_${userId}`);
       if (storedOpt) setOptionalSubject(storedOpt);
       
       const storedCore = localStorage.getItem(`local_custom_core_${userId}`);
       if (storedCore) {
          try { setCustomCoreSubjects(JSON.parse(storedCore)); } catch(e) {}
       }
    }
  }, [userId]);

  const loadSavedSites = async () => {
     const data = await fetchSavedWebsites(userId);
     setWebsites(data);
  };

  const handleSaveWebsite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUrl.trim()) return;

    let urlToSave = newUrl.trim();
    if (!urlToSave.startsWith('http')) {
       urlToSave = 'https://' + urlToSave;
    }

    try {
       setIsAdding(true);
       await addSavedWebsite(urlToSave, userId);
       setNewUrl("");
       await loadSavedSites();
    } catch(err) {
       console.error(err);
    } finally {
       setIsAdding(false);
    }
  };

  const handleDelete = async (id: string, e: React.MouseEvent) => {
     e.stopPropagation();
     await deleteSavedWebsite(id, userId);
     await loadSavedSites();
  };

  const openExtractionModal = async (site: SavedWebsite) => {
     setActiveSite(site);
     setExtractedContent(null);
     setErrorMsg("");
     setShowPreview(false);
     setSavedSuccess(false);

     if (site.isExtracted) {
        setExtractedContent(site.content || "Notice: This article was extracted previously, but the raw text was not cached locally. If you need the text again, please re-add the URL and extract it.");
        setPageTitle(site.title || site.domain);
        setIsExtracting(false);
        return;
     }

     setIsExtracting(true);
     
     // Abort previous extraction if running
     if (abortControllerRef.current) {
         abortControllerRef.current.abort();
     }
     abortControllerRef.current = new AbortController();

     try {
       const res = await fetch("/api/notes/extract-url", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: site.url }),
          signal: abortControllerRef.current.signal
       });
       
       const data = await res.json();
       
       if (!res.ok) {
          throw new Error(data.error || "Failed to extract website mapping natively.");
       }

       setExtractedContent(data.text);
       setPageTitle(data.pageTitle || site.domain);
       
       // Immediately cache the extracted content so we don't extract again if closed
       await markSavedWebsiteExtracted(site.id, data.text);
       await loadSavedSites();
     } catch(err: any) {
       if (err.name === 'AbortError') {
           console.log("Extraction aborted by user");
           return;
       }
       setErrorMsg(err.message || "Failed to ping website extraction LLM.");
     } finally {
       setIsExtracting(false);
     }
  };

  const handleSaveToNotesTracker = async () => {
     if (!extractedContent || !activeSite) return;
     
     try {
        setIsSavingToNotes(true);
        await saveCloudNote({
           userId: userId,
           title: "Extracted: " + (pageTitle || activeSite.domain),
           subject: selectedSubject,
           categoryType: CORE_SUBJECTS.includes(selectedSubject) ? 'core' : (OPTIONAL_SUBJECTS.includes(selectedSubject) ? 'optional' : 'other'),
           type: 'url',
           content: extractedContent,
           sourceUrl: activeSite.url,
           tags: [activeSite.domain.split('.')[0]]
        });
        await markSavedWebsiteExtracted(activeSite.id, extractedContent);
        await loadSavedSites();
        setSavedSuccess(true);
        setTimeout(() => {
           setActiveSite(null);
        }, 2000);
     } catch (err) {
        console.error("Failed to save to Notes", err);
        alert("Failed to securely save to Notes Tracker.");
     } finally {
        setIsSavingToNotes(false);
     }
  };

  const filteredWebsites = websites.filter(site => 
     site.title?.toLowerCase().includes(searchQuery.toLowerCase()) || 
     site.domain.toLowerCase().includes(searchQuery.toLowerCase()) ||
     site.url.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-[#fdfcfb] text-[#333333] font-sans pb-20 selection:bg-[#f97316]/20">
       
       <div className="max-w-4xl mx-auto px-6 pt-12 relative z-10 w-full mb-32">
          
          {/* Header Section */}
          <motion.div initial={{opacity:0, y:-10}} animate={{opacity:1, y:0}} className="mb-12">
             <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#fdf4ed] border border-[#f97316]/20 text-[#f97316] text-[10px] font-black uppercase tracking-widest mb-6 shadow-sm">
                <Bookmark className="w-3.5 h-3.5" /> Bookmarks Tracking Hub
             </div>
             <h1 className="text-4xl font-serif font-black text-[#2a2a2a] tracking-tight mb-4 leading-tight">
               Saved Articles Vault
             </h1>
             <p className="text-[#8b5a2b]/80 text-base max-w-2xl font-medium leading-relaxed">
               Share or paste external editorial blogs or URLs here. Extensively parse them through LLM endpoints into raw readable Markdown natively tracking tightly against your active subjects.
             </p>
          </motion.div>

          <div className="grid lg:grid-cols-12 gap-8">
              
             {/* Left Column: Form & Search */}
             <div className="lg:col-span-12 space-y-6">
                
                {/* Save Input Controller */}
                <div className="bg-white p-6 md:p-8 rounded-3xl border border-[#e5e0d8] shadow-sm relative overflow-hidden">
                   <div className="absolute top-0 left-0 w-1 h-full bg-[#f97316]"></div>
                   <h3 className="text-lg font-black text-[#2a2a2a] mb-4 flex items-center gap-2 font-serif">
                      <Plus className="w-5 h-5 text-[#f97316]"/> Add New Resource URL
                   </h3>
                   <form onSubmit={handleSaveWebsite} className="flex flex-col md:flex-row gap-4">
                      <div className="relative flex-1">
                         <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                            <LinkIcon className="w-5 h-5 text-[#8b5a2b]" />
                         </div>
                         <input 
                            type="text" 
                            disabled={isAdding}
                            value={newUrl}
                            onChange={(e) => setNewUrl(e.target.value)}
                            placeholder="https://news.example.com/article-slug" 
                            className="w-full bg-[#f3efe9] border border-[#e5e0d8] rounded-2xl py-4 pl-12 pr-4 text-[#2a2a2a] placeholder-[#a89f91] focus:bg-white focus:border-[#f97316]/50 outline-none transition-all font-medium text-sm"
                         />
                      </div>
                      <button 
                         type="submit" 
                         disabled={isAdding || !newUrl.trim()}
                         className="md:w-48 flex items-center justify-center gap-2 py-4 bg-[#f97316] hover:bg-[#ea580c] text-white font-bold rounded-2xl transition-all shadow-md disabled:opacity-50"
                      >
                         {isAdding ? <Loader2 className="w-5 h-5 animate-spin"/> : <><Bookmark className="w-4 h-4"/> Secure Bookmark</>}
                      </button>
                   </form>
                </div>

                {/* Search Bar */}
                <div className="relative max-w-lg mb-8 pt-4">
                   <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none pt-4">
                      <Search className="w-5 h-5 text-[#8b5a2b]" />
                   </div>
                   <input 
                      type="text" 
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search saved resources or domains..." 
                      className="w-full bg-[#f3efe9] border border-[#e5e0d8] rounded-full py-3.5 pl-12 pr-4 text-[#2a2a2a] placeholder-[#a89f91] outline-none transition-all focus:bg-white focus:border-[#f97316]/50 font-medium text-sm"
                   />
                </div>
             </div>

             {/* Right Column: Bookmarks Grid */}
             <div className="lg:col-span-12 mt-4">
                {filteredWebsites.length === 0 ? (
                   <motion.div initial={{opacity:0}} animate={{opacity:1}} className="flex flex-col items-center justify-center h-64 border-2 border-dashed border-[#e5e0d8] rounded-3xl bg-white/50">
                      <Bookmark className="w-10 h-10 text-[#a89f91] mb-3" />
                      <p className="font-bold text-[#a89f91] text-sm">No Bookmarks Found in Vault.</p>
                   </motion.div>
                ) : (
                   <div className="grid sm:grid-cols-2 lg:grid-cols-2 gap-5">
                      <AnimatePresence>
                         {filteredWebsites.map((site) => (
                            <motion.div 
                               initial={{ opacity: 0, scale: 0.95 }} 
                               animate={{ opacity: 1, scale: 1 }} 
                               exit={{ opacity: 0, scale: 0.95 }} 
                               key={site.id} 
                               onClick={() => openExtractionModal(site)}
                               className="group p-6 rounded-2xl bg-white border border-[#e5e0d8] hover:border-[#f97316]/30 transition-colors shadow-sm relative overflow-hidden flex flex-col justify-between cursor-pointer"
                            >
                               <div className="relative z-10">
                                  <div className="flex items-center justify-between mb-4">
                                     <div className="flex items-center gap-1.5 px-3 py-1 bg-[#fdf4ed] rounded-lg border border-[#f97316]/20 w-fit">
                                        <Globe className="w-3.5 h-3.5 text-[#f97316]" />
                                        <span className="text-[10px] font-black uppercase tracking-widest text-[#8b5a2b]">{site.domain}</span>
                                     </div>
                                     <button onClick={(e) => handleDelete(site.id, e)} className="p-2 text-[#a89f91] hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors">
                                        <Trash2 className="w-4 h-4"/>
                                     </button>
                                  </div>
                                  <h4 className="font-bold text-[#2a2a2a] text-lg mb-2 line-clamp-2 leading-tight pr-4 font-serif">
                                     {site.title || site.domain}
                                  </h4>
                                  <p className="text-[#8b5a2b]/60 text-xs truncate font-medium">{site.url}</p>
                               </div>

                               <div className="mt-6 relative z-10 border-t border-[#e5e0d8] pt-4">
                                  {site.isExtracted ? (
                                     <button 
                                        onClick={(e) => { e.stopPropagation(); openExtractionModal(site); }}
                                        className="w-full flex items-center justify-center gap-2 py-3 bg-[#10b981]/10 text-[#10b981] text-sm font-bold rounded-xl border border-[#10b981]/20 hover:bg-[#10b981]/20 transition-colors"
                                     >
                                        <CheckCircle2 className="w-4 h-4"/> Extracted
                                     </button>
                                  ) : (
                                     <button 
                                        onClick={(e) => { e.stopPropagation(); openExtractionModal(site); }}
                                        className="w-full flex items-center justify-center gap-2 py-3 bg-[#fdf4ed] hover:bg-[#f97316] hover:text-white text-[#f97316] text-sm font-bold rounded-xl transition-colors border border-[#f97316]/20"
                                     >
                                        <FileText className="w-4 h-4"/> Extract Content
                                     </button>
                                  )}
                               </div>
                            </motion.div>
                         ))}
                      </AnimatePresence>
                   </div>
                )}
             </div>

          </div>
       </div>

       {/* Extraction Modal / Pop Window */}
       <AnimatePresence>
          {activeSite && (
             <motion.div 
               initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
               className="fixed inset-0 z-50 flex items-center justify-center px-4 py-6 md:p-12 bg-black/40 backdrop-blur-sm"
             >
                <div className="absolute inset-0" onClick={() => {
                     if (!isSavingToNotes) {
                         abortControllerRef.current?.abort();
                         setActiveSite(null);
                     }
                }} />
                <motion.div 
                  initial={{ scale: 0.95, y: 20 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.95, y: 20 }}
                  className="relative w-full max-w-4xl h-[85vh] bg-[#fdfcfb] border border-[#e5e0d8] shadow-2xl rounded-3xl overflow-hidden flex flex-col z-10"
                >
                   {/* Modal Header */}
                   <div className="px-6 py-5 border-b border-[#e5e0d8] bg-white flex items-center justify-between shrink-0">
                       <div className="flex items-center gap-3 w-full md:w-3/4">
                          <div className="w-10 h-10 bg-[#fdf4ed] rounded-full flex items-center justify-center border border-[#f97316]/20 shrink-0">
                             <BookOpen className="w-5 h-5 text-[#f97316]"/>
                          </div>
                          <div className="flex-1 w-full">
                             {extractedContent ? (
                                <input 
                                   type="text"
                                   value={pageTitle}
                                   onChange={(e) => setPageTitle(e.target.value)}
                                   className="w-full font-bold text-[#2a2a2a] font-serif text-lg leading-tight bg-transparent border-b border-[#e5e0d8] focus:border-[#f97316] outline-none"
                                   placeholder="Note title..."
                                />
                             ) : (
                                <h3 className="font-bold text-[#2a2a2a] font-serif text-lg leading-tight truncate max-w-[200px] md:max-w-md">{pageTitle || activeSite.domain}</h3>
                             )}
                             <p className="text-[#8b5a2b]/60 text-xs font-bold uppercase tracking-widest mt-1">{activeSite.domain}</p>
                          </div>
                       </div>
                       <button 
                          type="button"
                          onClick={() => {
                              abortControllerRef.current?.abort();
                              setActiveSite(null);
                          }}
                         disabled={isSavingToNotes}
                         className="p-2 bg-[#f3efe9] hover:bg-gray-200 hover:text-gray-900 text-[#8b5a2b] rounded-full transition-colors disabled:opacity-50"
                      >
                         <X className="w-5 h-5" />
                      </button>
                   </div>

                   {/* Content Area */}
                   <div className="flex-1 flex flex-col overflow-hidden relative bg-[#fdfcfb] text-[#333333]">
                      {extractedContent && !isExtracting && (
                         <div className="px-6 md:px-10 py-3 bg-[#f3efe9]/50 border-b border-[#e5e0d8] flex items-center justify-between shrink-0">
                            <span className="text-xs font-black uppercase tracking-widest text-[#8b5a2b]/80">Extracted Content</span>
                            <div className="flex bg-[#e5e0d8] p-1 rounded-lg">
                               <button 
                                  onClick={() => setShowPreview(false)}
                                  className={`px-3 py-1 text-xs font-bold rounded-md transition-colors ${!showPreview ? 'bg-white shadow-sm text-[#f97316]' : 'text-[#8b5a2b]/60 hover:text-[#2a2a2a]'}`}
                               >
                                  Edit
                               </button>
                               <button 
                                  onClick={() => setShowPreview(true)}
                                  className={`px-3 py-1 text-xs font-bold rounded-md transition-colors ${showPreview ? 'bg-white shadow-sm text-[#f97316]' : 'text-[#8b5a2b]/60 hover:text-[#2a2a2a]'}`}
                               >
                                  Preview
                               </button>
                            </div>
                         </div>
                      )}
                      
                      <div className="flex-1 overflow-y-auto custom-scrollbar p-6 md:p-10 relative">
                         {isExtracting ? (
                            <div className="absolute inset-0 flex flex-col items-center justify-center p-8 text-center bg-[#fdfcfb]/80 backdrop-blur-sm z-10">
                               <div className="relative">
                                  <div className="w-16 h-16 border-4 border-[#f97316]/20 border-t-[#f97316] rounded-full animate-spin"></div>
                               </div>
                               <h4 className="mt-6 text-xl font-black text-[#2a2a2a] font-serif">Scraping Resource</h4>
                               <p className="text-[#8b5a2b]/80 text-sm mt-2 max-w-sm font-medium">Neural language models are parsing the HTML DOM and transforming unstructured data strictly into Markdown...</p>
                            </div>
                         ) : errorMsg ? (
                            <div className="flex flex-col items-center justify-center h-full text-center">
                               <XCircle className="w-16 h-16 text-red-500/40 mb-4" />
                               <h4 className="text-xl font-bold text-red-500 font-serif">{errorMsg}</h4>
                            </div>
                         ) : extractedContent ? (
                            showPreview ? (
                               <div className="prose prose-orange max-w-none prose-p:leading-relaxed prose-headings:text-[#2a2a2a] prose-headings:font-serif">
                                  <pre className="font-sans whitespace-pre-wrap text-[15px] text-[#333333] leading-7 font-medium">{extractedContent}</pre>
                               </div>
                            ) : (
                               <textarea 
                                  value={extractedContent}
                                  onChange={(e) => setExtractedContent(e.target.value)}
                                  className="w-full h-full min-h-[300px] bg-transparent border-none outline-none resize-none font-sans text-[15px] text-[#333333] leading-7 font-medium"
                                  placeholder="Extracted content will appear here..."
                               />
                            )
                         ) : null}
                      </div>
                   </div>

                   {/* Footer Tools: Save to Notes */}
                   <div className="px-6 py-5 border-t border-[#e5e0d8] bg-white shrink-0">
                      <AnimatePresence mode="wait">
                         {savedSuccess ? (
                            <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} className="w-full py-4 bg-green-50 border border-green-200 text-green-600 font-bold rounded-xl flex items-center justify-center gap-2 shadow-sm">
                               <CheckCircle2 className="w-5 h-5" /> Embedded to Notes Vault Successfully!
                            </motion.div>
                         ) : !isExtracting && extractedContent && !errorMsg ? (
                            <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} className="flex flex-col md:flex-row items-center gap-4">
                               <div className="w-full md:w-auto flex flex-col items-start gap-1">
                                  <label className="text-[11px] font-black uppercase tracking-widest text-[#8b5a2b]/80 pl-2">Select Destination Folder</label>
                                  <select 
                                     value={selectedSubject} 
                                     onChange={(e) => setSelectedSubject(e.target.value)}
                                     className="w-full md:w-64 bg-[#f3efe9] border border-[#e5e0d8] rounded-xl px-4 py-3 text-sm font-bold text-[#2a2a2a] outline-none focus:bg-white focus:border-[#f97316]/50"
                                  >
                                  <optgroup label="Core Headquarters">
                                    <option value="None">None</option>
                                    {CORE_SUBJECTS.map(s => <option key={s} value={s}>{s}</option>)}
                                    {customCoreSubjects.map(s => <option key={s} value={s}>{s}</option>)}
                                  </optgroup>
                                  {optionalSubject && (
                                     <optgroup label="Optional Mastery">
                                        <option value={optionalSubject}>{optionalSubject}</option>
                                     </optgroup>
                                  )}
                               </select>
                               </div>

                               <button 
                                  onClick={handleSaveToNotesTracker}
                                  disabled={isSavingToNotes}
                                  className="w-full md:flex-1 py-3.5 bg-[#f97316] hover:bg-[#ea580c] text-white font-black text-sm uppercase tracking-widest rounded-xl transition-all shadow-md flex items-center justify-center gap-2 disabled:opacity-50"
                               >
                                  {isSavingToNotes ? <Loader2 className="w-4 h-4 animate-spin"/> : <Bookmark className="w-4 h-4"/> }
                                  {isSavingToNotes ? "Encrypting to Vault..." : "Save to Notes Tracker"}
                               </button>
                            </motion.div>
                         ) : <div></div>}
                      </AnimatePresence>
                   </div>
                </motion.div>
             </motion.div>
          )}
       </AnimatePresence>

    </div>
  );
}
