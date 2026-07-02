"use client";

import { useState, use, useEffect } from "react";
import XrayDrawer from "@/components/XrayDrawer";
import { UploadCloud, ScanSearch, Loader2, Bot, FileText, Image as ImageIcon, Info, History, Database, Wand2, X, Network, Target } from "lucide-react";
import Image from "next/image";
import { getCurrentUser, getAuthToken } from "@/lib/auth";
import { db } from "@/lib/firebase";
import { collection, query, orderBy, onSnapshot, doc, setDoc } from "firebase/firestore";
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

  // Interactive Sentence-Level States
  const [isPageModalOpen, setIsPageModalOpen] = useState(false);
  const [pageRangeInput, setPageRangeInput] = useState("");
  const [activeSentence, setActiveSentence] = useState<any | null>(null);
  const [isSentenceModalOpen, setIsSentenceModalOpen] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState<"DEPTH" | "HISTORY" | "PRELIMS" | "CURRENT" | "REFERENCES">("DEPTH");

  // Dictionary States
  const [activeWord, setActiveWord] = useState<any | null>(null);
  const [isWordModalOpen, setIsWordModalOpen] = useState(false);

  // Capitalize subject dynamically
  const displaySubject = subject.charAt(0).toUpperCase() + subject.slice(1);

  // Load Real-time Firebase Extraction History
  useEffect(() => {
     let unsub = () => {};
     const loadHistory = async () => {
        const user = await getCurrentUser();
        if (user) {
           const q = query(collection(db, "users", user.uid, "xray_history"), orderBy("createdAt", "desc"));
           unsub = onSnapshot(q, (snap) => {
              const docs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
              // Client-side filtering deliberately avoids Firebase Composite Index requirements
              setHistory(docs.filter((d: any) => d.subject === displaySubject));
           });
        }
     };
     loadHistory();
     return () => unsub();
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
            // Note: This returns a File/Blob that acts identically to the original File
            file = await imageCompression(file, options) as File;
         } catch (error) {
            console.warn("Client-side Image compression failed, proceeding with original:", error);
         }
      }

      setSelectedFile(file);
      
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
    
    try {
      const user = await getCurrentUser();
      if (!user) {
         alert("Secure User Token missing. Please reload your dashboard.");
         setIsUploading(false);
         return;
      }
      const userId = user.uid;

      const jobId = `job_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

      // Stage the page filter if it exists
      if (selectedFile.type === "application/pdf" && pageRangeInput.trim()) {
         await setDoc(doc(db, 'xray_jobs', jobId), {
            pageFilter: pageRangeInput.trim(),
            status: 'STAGED',
            userId
         });
      }

      const storage = getStorage();
      const fileExt = selectedFile.name.split('.').pop();
      const storageRef = ref(storage, `xray-uploads/${userId}/${displaySubject}/${jobId}.${fileExt}`);
      
      const uploadTask = uploadBytesResumable(storageRef, selectedFile);
      await new Promise((resolve, reject) => {
         uploadTask.on('state_changed', null, error => reject(error), () => resolve(true));
      });

      const data = await new Promise<any>((resolve, reject) => {
         const unsubscribe = onSnapshot(doc(db, 'xray_jobs', jobId), (docSnap) => {
            if (docSnap.exists()) {
               const jobData = docSnap.data();
               if (jobData.status === 'COMPLETE') {
                  unsubscribe();
                  resolve(jobData.results);
               } else if (jobData.status === 'FAILED') {
                  unsubscribe();
                  reject(new Error(jobData.error || "Agent Engine failed in Cloud Function"));
               }
            }
         });
      });

      if (data) {
        setParsedData(data);
        if (!data.sentences) {
           setIsDrawerOpen(true);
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

  const renderSentenceWithWords = (sentObj: any) => {
     const text = sentObj.text;
     if (!parsedData || !parsedData.dictionary || parsedData.dictionary.length === 0) {
        return text;
     }

     const dictWords = [...parsedData.dictionary].sort((a, b) => b.word.length - a.word.length);
     const escapedWords = dictWords.map(d => d.word.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&'));
     const regex = new RegExp(`\\b(${escapedWords.join('|')})\\b`, 'gi');

     const parts = text.split(regex);
     if (parts.length === 1) {
        return text;
     }

     return parts.map((part: string, i: number) => {
        const matchedWord = dictWords.find(d => d.word.toLowerCase() === part.toLowerCase());
        if (matchedWord) {
           return (
              <span 
                 key={i}
                 onClick={(e) => {
                    e.stopPropagation();
                    setActiveWord(matchedWord);
                    setIsWordModalOpen(true);
                 }}
                 className="text-sky-600 font-bold bg-sky-50 px-1 rounded hover:bg-sky-100 cursor-pointer underline transition-all duration-150 relative inline-block mx-0.5"
                 title={`Dictionary definition for ${matchedWord.word}`}
              >
                 {part}
              </span>
           );
        }
        return part;
     });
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
           {/* Upload Array */}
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

           {/* Preview Array */}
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

        {/* Interactive Sentence-Level Highlights Workspace */}
        {parsedData && parsedData.sentences && (
          <div className="bg-slate-50 border border-slate-200 rounded-3xl p-8 mt-10 shadow-sm relative overflow-hidden">
             <div className="absolute top-0 right-0 w-64 h-64 bg-indigo-55/5 rounded-full blur-3xl"></div>
             
             <div className="flex items-center justify-between border-b border-slate-200 pb-4 mb-6">
                <h3 className="text-xl font-black text-slate-800 flex items-center gap-2">
                   <Bot className="w-5 h-5 text-indigo-500" />
                   Interactive X-Ray Text Sheet
                </h3>
                <button 
                   onClick={() => {
                      setParsedData(null);
                      setSelectedFile(null);
                      setFilePreview(null);
                      setPageRangeInput("");
                   }}
                   className="text-xs font-bold text-rose-500 hover:text-rose-600 bg-rose-50 px-3 py-1.5 rounded-lg border border-rose-100 transition-colors"
                >
                   Reset Workspace
                </button>
             </div>

             {/* Main split workspace */}
             <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                {/* Left column: Original Source View */}
                <div className="flex flex-col gap-4">
                   <span className="text-xs font-black tracking-widest text-slate-400 uppercase">Original Document Source</span>
                   <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-center relative overflow-hidden h-[400px]">
                      {filePreview ? (
                         <div className="w-full h-full relative">
                            <Image src={filePreview} alt="Original Page" fill className="object-contain" />
                         </div>
                      ) : (
                         <div className="flex flex-col items-center justify-center text-slate-400 gap-4">
                            <FileText className="w-16 h-16 text-indigo-200 animate-bounce" />
                            <span className="font-bold text-xs uppercase tracking-widest text-slate-400">PDF E-Book Source Staged</span>
                            {pageRangeInput && (
                               <span className="bg-indigo-50 text-indigo-600 text-[10px] font-black px-2.5 py-1.5 rounded border border-indigo-100 max-w-xs text-center truncate">
                                  Pages Target: {pageRangeInput}
                               </span>
                            )}
                         </div>
                      )}
                   </div>
                </div>

                {/* Right column: Interactive sentence viewer */}
                <div className="flex flex-col gap-4">
                   <div className="flex items-center justify-between">
                      <span className="text-xs font-black tracking-widest text-slate-400 uppercase">Interactive Sheet Layer</span>
                      <span className="text-[10px] font-black text-indigo-600 bg-indigo-50 px-2 py-1 rounded border border-indigo-100 flex items-center gap-1 animate-pulse">
                         Click yellow sentences / blue words
                      </span>
                   </div>
                   
                   <div className="bg-white border border-slate-200 rounded-2xl p-6 h-[400px] overflow-y-auto shadow-inner leading-loose text-slate-700 text-base md:text-lg font-serif animate-in fade-in duration-200">
                      {parsedData.sentences.map((sentObj: any, idx: number) => (
                         <span 
                            key={idx}
                            onClick={() => {
                               setActiveSentence(sentObj);
                               setIsSentenceModalOpen(true);
                               setActiveSubTab("DEPTH");
                            }}
                            className="inline cursor-pointer bg-yellow-100 hover:bg-yellow-200 border-b-2 border-yellow-300 transition-all mx-1 px-1 py-0.5 rounded text-slate-800"
                            title="Click for UPSC Analysis"
                         >
                            {renderSentenceWithWords(sentObj)}
                         </span>
                      ))}
                   </div>
                </div>
             </div>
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
                             <span className="text-emerald-500 text-[10px] font-black uppercase tracking-widest flex items-center gap-1"><Database className="w-3 h-3"/> Library Match</span>
                          ) : (
                             <span className="text-fuchsia-500 text-[10px] font-black uppercase tracking-widest flex items-center gap-1"><Wand2 className="w-3 h-3"/> Deep AI Synthesis</span>
                          )}
                       </div>
                       
                       <p className="text-sm font-semibold text-slate-700 mb-6 italic line-clamp-3 leading-relaxed">"{item.sentenceExtracted || 'Uploaded Payload'}"</p>
                       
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
      />

      {/* PDF Page Selection Modal */}
      {isPageModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[150] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-8 max-w-md w-full shadow-2xl border border-slate-100 relative overflow-hidden animate-in fade-in zoom-in duration-200">
             <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-500/10 rounded-full blur-3xl"></div>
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
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[200] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl border border-slate-100 relative overflow-hidden animate-in fade-in zoom-in duration-200">
             {/* Modal Header */}
             <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50 relative overflow-hidden flex-shrink-0">
                <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-500/10 rounded-full blur-3xl"></div>
                <div>
                   <h3 className="text-xl font-black text-slate-800 flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-indigo-500 animate-pulse"></span>
                      UPSC Sentence X-Ray
                   </h3>
                   <p className="text-xs font-bold text-slate-400 mt-1 uppercase tracking-widest">Master Mentor Synthesis</p>
                </div>
                <button 
                   onClick={() => {
                      setIsSentenceModalOpen(false);
                      setActiveSentence(null);
                   }}
                   className="p-2 bg-white rounded-full hover:bg-slate-200 transition-colors shadow-sm"
                >
                   <X className="w-5 h-5 text-slate-600" />
                </button>
             </div>

             {/* Sentence Quote Block */}
             <div className="px-6 py-4 bg-indigo-900 text-white flex-shrink-0">
                <span className="text-[10px] font-black tracking-widest text-indigo-300 uppercase mb-1 block">Selected Sentence Context</span>
                <p className="text-indigo-50 font-serif leading-relaxed italic text-sm md:text-base">
                   &quot;{activeSentence.text}&quot;
                </p>
             </div>

             {/* Tab Navigation */}
             <div className="flex px-6 pt-4 gap-4 border-b border-slate-100 overflow-x-auto whitespace-nowrap scrollbar-hide flex-shrink-0">
                <button 
                   onClick={() => setActiveSubTab("DEPTH")}
                   className={`pb-3 font-bold text-sm tracking-wide transition-colors relative ${activeSubTab === "DEPTH" ? "text-indigo-600" : "text-slate-400 hover:text-slate-600"}`}
                >
                   <div className="flex items-center gap-1.5"><Network className="w-4 h-4"/> Context Depth</div>
                   {activeSubTab === "DEPTH" && <div className="absolute bottom-0 left-0 w-full h-[3px] bg-indigo-600 rounded-t-full" />}
                </button>
                <button 
                   onClick={() => setActiveSubTab("HISTORY")}
                   className={`pb-3 font-bold text-sm tracking-wide transition-colors relative ${activeSubTab === "HISTORY" ? "text-indigo-600" : "text-slate-400 hover:text-slate-600"}`}
                >
                   <div className="flex items-center gap-1.5"><History className="w-4 h-4"/> History</div>
                   {activeSubTab === "HISTORY" && <div className="absolute bottom-0 left-0 w-full h-[3px] bg-indigo-600 rounded-t-full" />}
                </button>
                <button 
                   onClick={() => setActiveSubTab("PRELIMS")}
                   className={`pb-3 font-bold text-sm tracking-wide transition-colors relative ${activeSubTab === "PRELIMS" ? "text-indigo-600" : "text-slate-400 hover:text-slate-600"}`}
                >
                   <div className="flex items-center gap-1.5"><Target className="w-4 h-4"/> Expected Prelims</div>
                   {activeSubTab === "PRELIMS" && <div className="absolute bottom-0 left-0 w-full h-[3px] bg-indigo-600 rounded-t-full" />}
                </button>
                <button 
                   onClick={() => setActiveSubTab("CURRENT")}
                   className={`pb-3 font-bold text-sm tracking-wide transition-colors relative ${activeSubTab === "CURRENT" ? "text-indigo-600" : "text-slate-400 hover:text-slate-600"}`}
                >
                   <div className="flex items-center gap-1.5"><Bot className="w-4 h-4"/> Current Affairs</div>
                   {activeSubTab === "CURRENT" && <div className="absolute bottom-0 left-0 w-full h-[3px] bg-indigo-600 rounded-t-full" />}
                </button>
                <button 
                   onClick={() => setActiveSubTab("REFERENCES")}
                   className={`pb-3 font-bold text-sm tracking-wide transition-colors relative ${activeSubTab === "REFERENCES" ? "text-indigo-600" : "text-slate-400 hover:text-slate-600"}`}
                >
                   <div className="flex items-center gap-1.5"><FileText className="w-4 h-4"/> Sources & References</div>
                   {activeSubTab === "REFERENCES" && <div className="absolute bottom-0 left-0 w-full h-[3px] bg-indigo-600 rounded-t-full" />}
                </button>
             </div>

             {/* Tab Content Panel */}
             <div className="flex-1 overflow-y-auto p-6 min-h-[250px]">
                {activeSubTab === "DEPTH" && (
                   <div className="space-y-2 animate-in fade-in duration-200">
                      <h4 className="text-sm font-black text-slate-800 uppercase tracking-widest text-indigo-700 mb-2">Contextual Depth & Analytical Breakdown</h4>
                      <p className="text-slate-700 leading-relaxed font-medium whitespace-pre-line">{activeSentence.context_depth}</p>
                   </div>
                )}
                {activeSubTab === "HISTORY" && (
                   <div className="space-y-2 animate-in fade-in duration-200">
                      <h4 className="text-sm font-black text-slate-800 uppercase tracking-widest text-amber-700 mb-2">Historical Background & Static Linkages</h4>
                      <p className="text-slate-700 leading-relaxed font-medium whitespace-pre-line">{activeSentence.history}</p>
                   </div>
                )}
                {activeSubTab === "PRELIMS" && (
                   <div className="bg-amber-50/50 border border-amber-200 rounded-2xl p-6 space-y-2 animate-in fade-in duration-200">
                      <h4 className="text-xs font-black text-amber-800 uppercase tracking-widest mb-3 flex items-center gap-2">
                         <Target className="w-4 h-4" /> Practice Prelims MCQ (At least 5 Questions)
                      </h4>
                      <p className="text-slate-800 leading-relaxed font-bold whitespace-pre-line text-sm md:text-base">{activeSentence.prelims_practice}</p>
                   </div>
                )}
                {activeSubTab === "CURRENT" && (
                   <div className="space-y-2 animate-in fade-in duration-200">
                      <h4 className="text-sm font-black text-slate-850 uppercase tracking-widest text-sky-700 mb-2">Recent Current Affairs On Context</h4>
                      <p className="text-slate-700 leading-relaxed font-medium whitespace-pre-line">{activeSentence.current_affairs}</p>
                   </div>
                )}
                {activeSubTab === "REFERENCES" && (
                   <div className="space-y-2 animate-in fade-in duration-200">
                      <h4 className="text-sm font-black text-slate-850 uppercase tracking-widest text-emerald-700 mb-2">References and External Materials</h4>
                      <p className="text-slate-700 leading-relaxed font-medium whitespace-pre-line text-sm">{activeSentence.references}</p>
                   </div>
                )}
             </div>
          </div>
        </div>
      )}

      {/* Dictionary Definition Pop-up Modal */}
      {isWordModalOpen && activeWord && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[250] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-8 max-w-sm w-full shadow-2xl border border-slate-100 relative overflow-hidden animate-in fade-in zoom-in duration-200">
             <div className="absolute top-0 right-0 w-32 h-32 bg-sky-500/10 rounded-full blur-3xl"></div>
             
             <div className="flex items-center justify-between border-b pb-3 mb-4">
                <h4 className="text-xl font-black text-slate-800 flex items-center gap-2">
                   <Bot className="w-5 h-5 text-sky-500" />
                   UPSC Dictionary
                </h4>
                <button 
                   onClick={() => {
                      setIsWordModalOpen(false);
                      setActiveWord(null);
                   }}
                   className="p-1.5 hover:bg-slate-100 rounded-full transition-colors"
                >
                   <X className="w-4 h-4 text-slate-500" />
                </button>
             </div>

             <div className="space-y-3">
                <span className="text-xs font-black tracking-widest text-sky-600 uppercase">Term</span>
                <h5 className="text-2xl font-bold text-slate-900 leading-tight">{activeWord.word}</h5>
                
                <span className="text-xs font-black tracking-widest text-slate-400 uppercase pt-2 block">Definition & Meaning</span>
                <p className="text-slate-700 leading-relaxed font-medium text-sm bg-slate-50 p-4 rounded-xl border border-slate-100">
                   {activeWord.meaning}
                </p>
             </div>

             <button 
                onClick={() => {
                   setIsWordModalOpen(false);
                   setActiveWord(null);
                }}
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
