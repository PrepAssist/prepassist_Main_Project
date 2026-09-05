"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Calendar as CalendarIcon, FileText, ChevronRight, Hash, X, ChevronLeft, Loader2, BookOpen, LayoutGrid, List } from "lucide-react";
import { fetchAffairsByDate, fetchRecentCurrentAffairs, CurrentAffair } from "@/lib/currentAffairs";
import { sanitizeXrayMarkdown } from "@/lib/normalize-content";


// Formatter to securely inject bold headings, lists, and structural readability 
const StructuralContentElement = ({ content }: { content: string }) => {
   if (!content) return null;
   const cleanContent = sanitizeXrayMarkdown(content);
   const lines = cleanContent.split('\n');

   return (
      <div className="w-full space-y-3">
         {lines.map((line, i) => {
            const trimmed = line.trim();
            if (trimmed.startsWith('### ')) return <h3 key={i} className="text-base md:text-lg font-bold text-slate-900 mt-6 mb-2">{trimmed.replace('### ', '')}</h3>;
            if (trimmed.startsWith('## ')) return <h2 key={i} className="text-lg md:text-xl font-bold text-slate-900 mt-7 mb-3">{trimmed.replace('## ', '')}</h2>;
            if (trimmed.startsWith('# ')) return <h1 key={i} className="text-xl md:text-2xl font-bold text-slate-900 mt-8 mb-4">{trimmed.replace('# ', '')}</h1>;
            
            // Empty returns trigger breaks naturally
            if (trimmed.length === 0) return <div key={i} className="h-1" />;

            const isBullet = trimmed.startsWith('* ') || trimmed.startsWith('- ');
            const cleanLine = isBullet ? trimmed.substring(2) : line;

            // Process inline bolding triggers via **Text** mappings
            const parts = cleanLine.split(/(\*\*.*?\*\*)/g);
            const lineContent = parts.map((p, j) => {
               if (p.startsWith('**') && p.endsWith('**')) {
                  return <strong key={j} className="font-bold text-slate-900">{p.slice(2, -2)}</strong>;
               }
               return p;
            });

            if (isBullet) {
               return (
                  <div key={i} className="flex items-start gap-2.5 text-slate-700 text-sm md:text-base leading-[1.6] pl-2">
                     <span className="text-indigo-500 font-bold text-lg leading-none mt-0.5">•</span>
                     <div>{lineContent}</div>
                  </div>
               );
            }

            return (
               <p key={i} className="text-slate-700 text-sm md:text-base leading-[1.6] font-normal mb-3">
                  {lineContent}
               </p>
            );
         })}
      </div>
   );
};

export default function DailyNewsUserPanel() {
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [selectedSource, setSelectedSource] = useState<string>("All");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [articles, setArticles] = useState<CurrentAffair[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeArticleIndex, setActiveArticleIndex] = useState<number | null>(null);
  const [hasMounted, setHasMounted] = useState(false);

  const filteredArticles = selectedSource === "All" ? articles : articles.filter(a => a.source.toLowerCase() === selectedSource.toLowerCase());

  useEffect(() => {
    // Set to today's date on initial mount to avoid SSR hydration mismatch
    setSelectedDate(new Date().toISOString().split('T')[0]);
    setHasMounted(true);
  }, []);

  useEffect(() => {
    if (hasMounted) {
      loadArticles(selectedDate);
    }
  }, [selectedDate, hasMounted]);

  const loadArticles = async (date: string) => {
    setIsLoading(true);
    console.log(`[daily-news] loadArticles triggered for date: "${date}"`);
    try {
      let data = [];
      
      if (!date) {
         console.log("[daily-news] Date is empty. Fetching 200 most recent articles globally.");
         data = await fetchRecentCurrentAffairs(200);
      } else {
         console.log(`[daily-news] Fetching articles strictly for date: ${date}`);
         data = await fetchAffairsByDate(date);
         
         // Optional: if you want a fallback when the user selects a date with NO data, 
         // you can enable this, but it will mask the "empty" UI state.
         // if (data.length === 0) {
         //   console.log("[daily-news] No data found for this date. Falling back to recent 10.");
         //   data = await fetchRecentCurrentAffairs(10);
         // }
      }
      
      console.log(`[daily-news] Successfully fetched ${data.length} articles.`);
      setArticles(data);
    } catch (error) {
      console.error("[daily-news] Critical Load Failure:", error);
    } finally {
      setIsLoading(false);
    }
  };



  return (
    <div className="min-h-screen bg-[#fdfcfb] text-slate-800 font-sans overflow-x-hidden selection:bg-indigo-500/20">
       
       <div className="relative max-w-7xl mx-auto px-6 py-8 lg:py-12 flex flex-col gap-8">
          
          {/* Professional Header Section */}
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-2">
             <div className="space-y-2">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-indigo-50 border border-indigo-100 text-indigo-600 text-[10px] font-bold uppercase tracking-widest shadow-sm mb-2">
                   <BookOpen className="w-3 h-3" /> Live Syllabus Integration
                </div>
                <h1 className="text-3xl md:text-5xl font-extrabold text-slate-900 tracking-tight">
                   Daily News Analysis
                </h1>
                <p className="text-slate-500 font-medium md:text-lg max-w-2xl">
                   UPSC-focused editorial extractions. Currently showing strictly <span className="text-indigo-600 font-bold">Live Data</span> for <span className="text-indigo-600 font-black px-2 py-1 bg-indigo-50 rounded-lg">
                      {selectedDate ? new Date(selectedDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) : "Most Recent Updates"}
                   </span>.
                </p>
             </div>
             
             {/* Layout Controller (Top Right Corner via flex-end) */}
             <div className="flex items-center bg-white border border-slate-200 shadow-sm rounded-xl p-1 shrink-0">
                <button 
                  onClick={() => setViewMode("grid")}
                  className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-bold transition-all ${viewMode === 'grid' ? 'bg-slate-100 text-indigo-600 shadow-inner' : 'text-slate-400 hover:text-slate-700 hover:bg-slate-50'}`}
                >
                  <LayoutGrid className="w-4 h-4"/> Grid
                </button>
                <button 
                  onClick={() => setViewMode("list")}
                  className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-bold transition-all ${viewMode === 'list' ? 'bg-slate-100 text-indigo-600 shadow-inner' : 'text-slate-400 hover:text-slate-700 hover:bg-slate-50'}`}
                >
                  <List className="w-4 h-4"/> List
                </button>
             </div>
          </div>
          
          {/* Filter Row: Mirroring the physical placement but with premium styling */}
          <div className="flex flex-col lg:flex-row items-stretch gap-4 w-full border-t border-slate-200 pt-8 mt-2">
            
            {/* Date Selection Card */}
            <div className="bg-white border border-slate-200 shadow-sm rounded-2xl p-5 flex flex-col justify-center min-w-[300px] shrink-0">
               <label className="flex items-center gap-2 text-slate-500 text-[10px] font-bold uppercase tracking-widest mb-3">
                  <CalendarIcon className="w-4 h-4 text-indigo-500" /> 1. Select Target Date
               </label>
               <input 
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="w-full bg-slate-50 text-slate-900 font-semibold rounded-xl px-4 py-3 border border-slate-200 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 outline-none transition-all shadow-inner"
               />
            </div>

            {/* Publication Source Cards */}
            <div className="flex flex-1 gap-4 overflow-x-auto custom-scrollbar pb-2 lg:pb-0">
               {["All", "The Hindu", "Times of India", "PIB Release"].map((source) => {
                  const isActive = selectedSource === source;
                  return (
                     <button
                        key={source}
                        onClick={() => setSelectedSource(source)}
                        className={`min-w-[160px] flex-1 rounded-2xl p-5 flex flex-col justify-center items-start transition-all duration-200 border text-left
                           ${isActive 
                              ? 'bg-indigo-600 border-indigo-600 shadow-lg shadow-indigo-600/20 text-white translate-y-[-2px]' 
                              : 'bg-white border-slate-200 shadow-sm text-slate-600 hover:border-slate-300 hover:shadow-md hover:bg-slate-50'
                           }
                        `}
                     >
                        <span className={`text-xs uppercase tracking-widest font-black mb-1 ${isActive ? 'text-indigo-200' : 'text-slate-400'}`}>
                           Publication
                        </span>
                        <span className={`font-bold text-sm md:text-base ${isActive ? 'text-white' : 'text-slate-800'}`}>
                           {source}
                        </span>
                     </button>
                  );
               })}
            </div>
          </div>

          {/* Article Feed Layout Array */}
          <div className="w-full relative z-10 mt-4">
            {isLoading ? (
               <div className="flex flex-col items-center justify-center h-[40vh] opacity-70">
                  <Loader2 className="w-10 h-10 text-indigo-500 animate-spin mb-4" />
                  <p className="font-bold tracking-widest uppercase text-xs text-slate-400">Loading analysis...</p>
               </div>
            ) : filteredArticles.length === 0 ? (
               <motion.div initial={{opacity:0}} animate={{opacity:1}} className="flex flex-col items-center justify-center h-[40vh] text-center border-2 border-dashed border-slate-200 rounded-3xl bg-slate-50/50">
                  <FileText className="w-12 h-12 text-slate-300 mb-4" />
                  <h3 className="text-xl font-bold text-slate-600">No Articles Found</h3>
                  <p className="text-slate-400 mt-2 font-medium text-sm">Please select a different date or publication source.</p>
               </motion.div>
            ) : (
               <div className={viewMode === "grid" ? "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6" : "flex flex-col gap-6"}>
                 <AnimatePresence mode="popLayout">
                    {filteredArticles.map((article, idx) => (
                      <motion.article 
                        key={article.id}
                        initial={{opacity: 0, scale: viewMode === 'grid' ? 0.98 : 1, y: viewMode === 'list' ? 20 : 0}}
                        animate={{opacity: 1, scale: 1, y: 0}}
                        transition={{delay: idx * 0.05, duration: 0.3}}
                        className={`group ${viewMode === 'grid' ? 'h-full' : ''}`}
                      >
                         <div className={`bg-white rounded-[1.5rem] border border-slate-200/80 shadow-sm transition-all duration-300 hover:shadow-md flex ${viewMode === 'grid' ? 'flex-col h-full p-6' : 'flex-col md:flex-row p-6 md:px-8 md:py-6 items-center gap-6'}`}>
                           
                           {/* List View Structural Spacer OR Grid Metas */}
                           <div className={`flex flex-col gap-3 ${viewMode === 'list' ? 'md:w-1/4 shrink-0 border-r border-slate-100 pr-6' : ''}`}>
                              <div className="flex items-center">
                                 <span className="bg-slate-100/70 text-slate-500 px-2.5 py-1 rounded text-[10px] font-black uppercase tracking-wider">
                                   {article.source}
                                 </span>
                              </div>
                              
                              <div className="flex flex-wrap items-center gap-2">
                                 {article.tags?.slice(0,3).map((tag, i) => (
                                   <span key={i} className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-blue-600 bg-blue-50/80 px-2.5 py-1 rounded-md">
                                      <span className="text-blue-400/80">#</span> {tag}
                                   </span>
                                 ))}
                              </div>
                           </div>

                           {/* Article Preview Core */}
                           <div className={`flex flex-col flex-1 ${viewMode === 'list' ? '' : 'mt-4'}`}>
                              <h2 className="text-lg md:text-xl font-bold text-slate-900 leading-[1.4] mb-3 group-hover:text-blue-600 transition-colors">
                                 {article.title}
                              </h2>

                              {viewMode === "grid" && (
                                 <div className="text-[15px] text-slate-500 mb-6 line-clamp-3 leading-relaxed">
                                    {sanitizeXrayMarkdown(article.content || "")?.replace(/(\*\*|#)/g, '') || "No content summary available."}
                                 </div>
                              )}
                           </div>

                           {/* Action Hooks */}
                           <div className={`${viewMode === 'grid' ? 'mt-auto pt-6 border-t border-slate-100/60' : 'md:w-[200px] shrink-0'}`}>
                              <button 
                                onClick={() => setActiveArticleIndex(idx)}
                                className={`flex items-center justify-center gap-2 bg-transparent hover:bg-slate-50 text-slate-700 rounded-xl font-bold text-sm transition-colors border border-slate-200 ${viewMode === 'grid' ? 'w-full py-3' : 'w-full py-4 text-base'}`}
                              >
                                Read Full Analysis <ChevronRight className="w-4 h-4 text-slate-400"/>
                              </button>
                           </div>

                         </div>
                      </motion.article>
                    ))}
                 </AnimatePresence>
               </div>
            )}
          </div>
       </div>

       {/* Ultimate Immersive "Big Window" Reading Frame */}
       <AnimatePresence>
         {activeArticleIndex !== null && (
           <motion.div 
             initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
             className="fixed inset-0 z-50 flex items-center justify-center p-0 md:p-6 bg-slate-900/40 backdrop-blur-md"
           >
             <motion.div 
               initial={{ scale: 0.98, y: 30 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.98, y: 30 }}
               className="relative w-full h-full md:w-[96vw] md:h-[96vh] max-w-[1600px] bg-white border border-slate-200 shadow-2xl md:rounded-[2.5rem] flex flex-col overflow-hidden"
             >
                {/* Massive Header Engine */}
                <div className="p-4 md:px-8 md:py-5 border-b border-slate-100 flex items-center justify-between bg-white z-10 shrink-0">
                   <div className="flex flex-wrap items-center gap-3">
                     <span className="bg-indigo-50 text-indigo-600 px-4 py-2 rounded-xl text-[10px] md:text-xs font-black uppercase tracking-widest border border-indigo-100 shadow-sm">
                       {filteredArticles[activeArticleIndex].source}
                     </span>
                     <span className="bg-slate-50 text-slate-500 px-4 py-2 rounded-xl text-[10px] md:text-xs font-black uppercase tracking-widest border border-slate-200">
                       {filteredArticles[activeArticleIndex].publishDate}
                     </span>
                   </div>
                   <button 
                     onClick={() => setActiveArticleIndex(null)}
                     className="p-3 bg-slate-50 hover:bg-slate-100 rounded-full text-slate-400 hover:text-slate-600 border border-slate-200 transition-colors shadow-sm"
                   >
                     <X className="w-5 h-5 md:w-6 md:h-6" />
                   </button>
                </div>

                {/* Immense Reading Scroll Envelope */}
                <div className="p-5 md:p-8 lg:px-16 overflow-y-auto custom-scrollbar flex-1 bg-white relative">
                   <div className="max-w-[1000px] mx-auto">
                     
                     <h2 className="text-xl md:text-2xl lg:text-3xl font-extrabold text-slate-900 leading-snug mb-4 tracking-tight">
                        {filteredArticles[activeArticleIndex].title}
                     </h2>
                     
                     <div className="flex flex-wrap items-center gap-2 mb-6 pb-4 border-b border-slate-100">
                       {filteredArticles[activeArticleIndex].tags?.map((tag, i) => (
                         <span key={i} className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest bg-slate-50 text-slate-600 px-4 py-2 rounded-lg border border-slate-200">
                            <Hash className="w-4 h-4 text-slate-400"/> {tag}
                         </span>
                       ))}
                     </div>

                     <div className="prose-none max-w-none pb-10">
                        {/* Dynamic Render Mapping for bolding and structure */}
                        <StructuralContentElement content={filteredArticles[activeArticleIndex].content} />
                     </div>

                   </div>
                </div>

                {/* Massive Footer Controls */}
                <div className="p-4 md:p-8 border-t border-slate-100 bg-slate-50 flex items-center justify-between shrink-0 shadow-[0_-10px_40px_rgba(0,0,0,0.03)] z-10">
                   <button 
                     onClick={() => setActiveArticleIndex(Math.max(0, activeArticleIndex - 1))}
                     disabled={activeArticleIndex === 0}
                     className="flex items-center gap-3 px-6 py-4 rounded-xl font-bold transition-all disabled:opacity-30 disabled:cursor-not-allowed hover:bg-white text-slate-700 border border-slate-200 bg-white shadow-sm disabled:shadow-none text-base"
                   >
                     <ChevronLeft className="w-5 h-5"/> <span className="hidden sm:block">Previous Analysis</span>
                   </button>

                   <span className="text-xs md:text-sm font-black tracking-widest text-slate-400 uppercase bg-white px-5 py-3 rounded-xl border border-slate-200 shadow-inner">
                     MAP {activeArticleIndex + 1} OF {filteredArticles.length}
                   </span>

                   <button 
                     onClick={() => setActiveArticleIndex(Math.min(filteredArticles.length - 1, activeArticleIndex + 1))}
                     disabled={activeArticleIndex === filteredArticles.length - 1}
                     className="flex items-center gap-3 px-6 py-4 rounded-xl font-bold transition-all disabled:opacity-30 disabled:cursor-not-allowed hover:bg-white text-slate-700 border border-slate-200 bg-white shadow-sm disabled:shadow-none text-base"
                   >
                     <span className="hidden sm:block">Next Analysis</span> <ChevronRight className="w-5 h-5"/>
                   </button>
                </div>
             </motion.div>
           </motion.div>
         )}
       </AnimatePresence>
    </div>
  );
}
