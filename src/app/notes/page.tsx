"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { 
  Search, BookOpen, 
  ArrowLeft, FileText, ChevronRight, 
  RefreshCw, X, Maximize2, Minimize2, BookMarked,
  Check, Hash, Layers, Filter, ChevronDown,
  Download, Loader2
} from "lucide-react";
import PrepAssistPdfTemplateSheet, { downloadNoteAsPdf } from "@/components/notes/PrepAssistPdfTemplateSheet";
import PdfViewer from "@/components/notes/PdfViewer";
import { 
  AdminNoteItem, NOTE_SUBJECTS, fetchNotes, 
  incrementNoteView, formatBytes, calculateReadTime,
  extractTableOfContents, renderMarkdownWithAnchors
} from "@/lib/notes-system";

export default function StudentNotesPage() {
  const [notes, setNotes] = useState<AdminNoteItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSubject, setSelectedSubject] = useState<string>("All Subjects");
  const [activeNote, setActiveNote] = useState<AdminNoteItem | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fontSize, setFontSize] = useState<"sm" | "base" | "lg" | "xl">("base");
  const [copiedLink, setCopiedLink] = useState(false);
  const [isHelpful, setIsHelpful] = useState<boolean | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);

  const articleTopRef = useRef<HTMLDivElement>(null);

  const loadPublishedNotes = async () => {
    setIsLoading(true);
    try {
      const data = await fetchNotes(true); // publishedOnly = true
      setNotes(data);
    } catch (err) {
      console.error("Failed to load student notes:", err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadPublishedNotes();
  }, []);

  const handleOpenNote = (note: AdminNoteItem) => {
    setActiveNote(note);
    setIsHelpful(null);
    incrementNoteView(note.id);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleCloseViewer = () => {
    setActiveNote(null);
    setIsFullscreen(false);
  };

  const handleCopyLink = () => {
    if (typeof window !== "undefined") {
      navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    }
  };

  const handleDownload = async () => {
    if (!activeNote || isDownloading) return;
    setIsDownloading(true);
    try {
      if ((activeNote.contentType === "pdf" || activeNote.pdfUrl) && activeNote.pdfUrl) {
        const res = await fetch(activeNote.pdfUrl);
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = activeNote.fileName || `${activeNote.title}.pdf`;
        a.click();
        URL.revokeObjectURL(url);
      } else {
        await downloadNoteAsPdf(activeNote);
      }
    } catch (err) {
      console.error("Direct PDF download failed:", err);
    } finally {
      setIsDownloading(false);
    }
  };

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notes.filter((n) => {
      const matchesSearch = 
        !q ||
        n.title.toLowerCase().includes(q) ||
        n.subject.toLowerCase().includes(q) ||
        (n.description || '').toLowerCase().includes(q) ||
        (n.keywords || []).some((k) => k.toLowerCase().includes(q));

      const matchesSubject = 
        selectedSubject === "All Subjects" || n.subject === selectedSubject;

      return matchesSearch && matchesSubject;
    });
  }, [notes, searchQuery, selectedSubject]);

  // Current active note content and Table of Contents
  const activeContent = activeNote?.content || "";
  const tableOfContents = useMemo(() => {
    if (!activeContent) return [];
    return extractTableOfContents(activeContent);
  }, [activeContent]);

  const effectiveTakeaways = activeNote?.keyTakeaways || [];

  // Font size class mapping
  const fontSizeClasses = {
    sm: "text-xs md:text-sm prose-p:text-xs md:prose-p:text-sm",
    base: "text-sm md:text-base prose-p:text-sm md:prose-p:text-base",
    lg: "text-base md:text-lg prose-p:text-base md:prose-p:text-lg",
    xl: "text-lg md:text-xl prose-p:text-lg md:prose-p:text-xl",
  };

  return (
    <div className={`-mx-4 md:-mx-8 -mt-6 -mb-40 md:-mb-20 px-4 md:px-8 ${activeNote ? "pt-2 pb-6" : "py-8"} min-h-screen bg-[#faf7f0] text-slate-900`}>
      <div className="max-w-[1520px] mx-auto font-sans pb-16">
        
        {/* ========================================================================= */}
        {/* VIEW 1: INTERACTIVE BLOG ARTICLE STUDIO (STUDENT READER)                  */}
        {/* ========================================================================= */}
        <AnimatePresence mode="wait">
          {activeNote ? (
            <motion.div
              key="blog-reader"
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              className={`space-y-3 ${isFullscreen ? 'fixed inset-0 z-[150] bg-[#faf7f0] p-3 md:p-5 overflow-y-auto' : ''}`}
            >
              <div ref={articleTopRef} />

              {/* Sticky Top Action Bar (Legacy HTML notes only) */}
              {!(activeNote.contentType === "pdf" || Boolean(activeNote.pdfUrl)) && (
              <div className="no-print print:hidden sticky top-2 z-40 bg-white/95 backdrop-blur-xl rounded-[6px] px-3 py-2 border border-[#e5dcce] shadow-sm flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    onClick={handleCloseViewer}
                    title="Back to Notes Catalogue"
                    className="p-2 rounded-[6px] bg-[#faf7f2] hover:bg-white border border-[#e5dcce] text-amber-600 hover:text-amber-700 transition"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>

                  <span className="text-[11px] font-black uppercase tracking-wider text-amber-700 truncate">
                    {activeNote.subject}
                  </span>
                </div>

                {/* Reader Tools Bar (Icons Only) */}
                <div className="flex items-center gap-1.5 shrink-0">
                  {/* Fullscreen Toggle */}
                  <button
                    onClick={() => setIsFullscreen(!isFullscreen)}
                    className="p-2 rounded-[6px] bg-[#faf7f2] hover:bg-white border border-[#e5dcce] text-slate-700 transition"
                    title={isFullscreen ? "Exit Focus Mode" : "Focus Reading Mode"}
                  >
                    {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              )}

              {/* Main Article Container Layout */}
              {(activeNote.contentType === "pdf" || Boolean(activeNote.pdfUrl)) && activeNote.pdfUrl ? (
                <div className="w-full">
                  <PdfViewer
                    pdfUrl={activeNote.pdfUrl}
                    fileName={activeNote.fileName}
                    title={activeNote.title}
                    pageCount={activeNote.pageCount}
                    showDownload={false}
                    showFullscreen={true}
                    onBack={handleCloseViewer}
                  />
                </div>
              ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                
                {/* LEFT/CENTER COLUMN: LEGACY TEMPLATE */}
                <div className="lg:col-span-8 xl:col-span-9 space-y-8 flex justify-center w-full">
                    <PrepAssistPdfTemplateSheet
                      note={activeNote}
                      fontSize={fontSize}
                      isHelpful={isHelpful}
                      onHelpfulToggle={setIsHelpful}
                      onScrollToTop={() => articleTopRef.current?.scrollIntoView({ behavior: "smooth" })}
                      showToolbar={false}
                    />
                </div>

                {/* RIGHT COLUMN: STICKY SIDEBAR */}
                <div className="no-print print:hidden lg:col-span-4 xl:col-span-3 space-y-6 lg:sticky lg:top-24">
                  
                  {/* Table of Contents Box */}
                  {tableOfContents.length > 0 && (
                    <div className="bg-white rounded-[6px] p-6 border border-[#e5dcce] shadow-sm space-y-4">
                      <div className="flex items-center gap-2 text-amber-700 font-black text-xs uppercase tracking-wider pb-2 border-b border-[#e5dcce]">
                        <Hash className="w-4 h-4 text-amber-600" />
                        <span>Table of Contents</span>
                      </div>
                      <nav className="space-y-1.5 max-h-[50vh] overflow-y-auto no-scrollbar">
                        {tableOfContents.map((item) => (
                          <a
                            key={item.id}
                            href={`#${item.id}`}
                            onClick={(e) => {
                              e.preventDefault();
                              const el = document.getElementById(item.id);
                              if (el) {
                                el.scrollIntoView({ behavior: "smooth" });
                              }
                            }}
                            className={`block text-xs leading-relaxed transition py-1 rounded-[4px] ${
                              item.level === 1 
                                ? 'font-black text-slate-900 hover:text-amber-700' 
                                : item.level === 2
                                ? 'pl-3 font-semibold text-slate-700 hover:text-amber-700'
                                : 'pl-6 font-medium text-slate-500 hover:text-slate-800'
                            }`}
                          >
                            {item.title}
                          </a>
                        ))}
                      </nav>
                    </div>
                  )}

                  {/* Document Quick Specs Box */}
                  <div className="bg-white rounded-[6px] p-6 border border-[#e5dcce] shadow-sm space-y-4">
                    <div className="flex items-center gap-2 text-indigo-700 font-black text-xs uppercase tracking-wider pb-2 border-b border-[#e5dcce]">
                      <FileText className="w-4 h-4 text-indigo-600" />
                      <span>Document Specs</span>
                    </div>

                    <div className="space-y-2.5 text-xs">
                      <div className="flex justify-between text-slate-600">
                        <span>Format</span>
                        <span className="font-bold text-slate-950">Official Study Note</span>
                      </div>
                      <div className="flex justify-between text-slate-600">
                        <span>Estimated Time</span>
                        <span className="font-bold text-slate-950">{activeNote.readTimeMinutes || calculateReadTime(activeContent)} min</span>
                      </div>
                      <div className="flex justify-between text-slate-600">
                        <span>Published</span>
                        <span className="font-mono text-slate-800">{new Date(activeNote.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</span>
                      </div>
                      <div className="flex justify-between text-slate-600">
                        <span>Subject Module</span>
                        <span className="font-bold text-amber-700">{activeNote.subject}</span>
                      </div>
                    </div>
                  </div>

                  {/* Related Subject Notes */}
                  {notes.filter(n => n.id !== activeNote.id && n.subject === activeNote.subject).length > 0 && (
                    <div className="bg-white rounded-[6px] p-6 border border-[#e5dcce] shadow-sm space-y-4">
                      <div className="flex items-center gap-2 text-emerald-700 font-black text-xs uppercase tracking-wider pb-2 border-b border-[#e5dcce]">
                        <Layers className="w-4 h-4 text-emerald-600" />
                        <span>More in {activeNote.subject}</span>
                      </div>
                      <div className="space-y-2.5">
                        {notes
                          .filter(n => n.id !== activeNote.id && n.subject === activeNote.subject)
                          .slice(0, 3)
                          .map((relNote) => (
                            <button
                              key={relNote.id}
                              onClick={() => handleOpenNote(relNote)}
                              className="w-full text-left p-3 rounded-[6px] bg-[#faf7f2] hover:bg-[#f4efe4] border border-[#e5dcce] transition group"
                            >
                              <h4 className="text-xs font-bold text-slate-900 group-hover:text-amber-700 transition-colors line-clamp-2 leading-snug">
                                {relNote.title}
                              </h4>
                              <span className="text-[10px] text-slate-500 mt-1 block">
                                {relNote.readTimeMinutes || calculateReadTime(relNote.content)} min read
                              </span>
                            </button>
                          ))}
                      </div>
                    </div>
                  )}

                </div>
              </div>
              )}
            </motion.div>
          ) : (

            /* ========================================================================= */
            /* VIEW 2: MAIN CATALOGUE GRID VIEW                                          */
            /* ========================================================================= */
            <motion.div
              key="catalogue-view"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="space-y-8"
            >
              {/* Header Banner */}
              <div className="relative overflow-hidden rounded-[6px] bg-gradient-to-br from-white via-[#f7f0e4] to-[#f4ede1] border border-[#e5dcce] shadow-sm p-6 lg:p-10">
                <div className="absolute -top-24 -right-24 w-96 h-96 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />
                <div className="absolute -bottom-24 -left-24 w-96 h-96 bg-orange-400/10 rounded-full blur-3xl pointer-events-none" />

                <div className="relative z-10 max-w-3xl space-y-3">
                  <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black text-slate-950 tracking-tight">
                    Official Notes System
                  </h1>

                  <p className="text-sm sm:text-base text-slate-700 font-medium leading-relaxed">
                    Verified subject compendiums, high-yield synopses, and foundational standard book extractions presented as interactive blog articles. Choose any document below to begin reading.
                  </p>
                </div>
              </div>

              {/* Filter and Search Matrix */}
              <div className="bg-white rounded-[6px] p-4 sm:p-5 border border-[#e5dcce] shadow-sm space-y-4">
                <div className="flex flex-col md:flex-row gap-3 justify-between items-stretch md:items-center">
                  
                  {/* Search Bar */}
                  <div className="relative flex-1">
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Search notes by subject, keyword, or chapter title..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full pl-11 pr-10 py-2.5 bg-[#faf7f2] border border-[#e5dcce] rounded-[6px] text-sm font-semibold text-slate-900 placeholder:text-slate-400 outline-none focus:bg-white focus:border-amber-500 transition"
                    />
                    {searchQuery && (
                      <button 
                        onClick={() => setSearchQuery("")} 
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-800 rounded-[4px]"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {/* Subject Dropdown Filter */}
                  <div className="flex items-center gap-3">
                    <div className="relative w-full sm:w-64">
                      <Filter className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-amber-600 pointer-events-none" />
                      <select
                        value={selectedSubject}
                        onChange={(e) => setSelectedSubject(e.target.value)}
                        className="w-full pl-10 pr-9 py-2.5 bg-[#faf7f2] border border-[#e5dcce] rounded-[6px] text-xs font-bold text-slate-800 outline-none focus:bg-white focus:border-amber-500 transition cursor-pointer appearance-none"
                      >
                        {NOTE_SUBJECTS.map((sub) => (
                          <option key={sub} value={sub} className="bg-white text-slate-900 py-1.5">
                            {sub}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                    </div>

                    <div className="hidden lg:flex items-center gap-2 text-xs font-bold text-slate-600 shrink-0 pl-2">
                      <BookMarked className="w-4 h-4 text-amber-600" />
                      <span>{filteredNotes.length} Article{filteredNotes.length === 1 ? '' : 's'}</span>
                    </div>
                  </div>

                </div>
              </div>

              {/* Notes Grid */}
              {isLoading ? (
                <div className="bg-white rounded-[6px] border border-[#e5dcce] p-20 text-center shadow-sm">
                  <RefreshCw className="w-8 h-8 animate-spin text-amber-600 mx-auto mb-3" />
                  <p className="text-xs font-bold uppercase tracking-widest text-slate-500">
                    Loading Study Articles...
                  </p>
                </div>
              ) : filteredNotes.length === 0 ? (
                <div className="bg-white rounded-[6px] border border-[#e5dcce] p-16 text-center shadow-sm space-y-3">
                  <div className="w-16 h-16 rounded-[6px] bg-amber-500/10 text-amber-600 mx-auto flex items-center justify-center border border-amber-500/20">
                    <BookOpen className="w-8 h-8" />
                  </div>
                  <h3 className="text-lg font-black text-slate-900">No Notes Available in this Category</h3>
                  <p className="text-xs text-slate-500 max-w-sm mx-auto">
                    {notes.length === 0 
                      ? "Official notes are currently being indexed by the faculty. Please check back shortly."
                      : "Try selecting 'All Subjects' or clearing your search query."}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {filteredNotes.map((note) => {
                    return (
                      <motion.div
                        key={note.id}
                        layout
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="bg-white rounded-[6px] border border-[#e5dcce] hover:border-amber-500/80 transition-all duration-300 shadow-sm hover:shadow-xl flex flex-col justify-between overflow-hidden group cursor-pointer"
                        onClick={() => handleOpenNote(note)}
                      >
                        <div className="p-6 space-y-4">
                          {/* Subject */}
                          <div className="flex items-center justify-start gap-2">
                            <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-amber-700">
                              <BookOpen className="w-3.5 h-3.5 text-amber-600" />
                              {note.subject}
                            </span>
                          </div>

                          {/* Title & Description */}
                          <div>
                            <h3 className="font-black text-slate-950 text-base lg:text-lg group-hover:text-amber-700 transition-colors leading-snug">
                              {note.title}
                            </h3>
                            {note.description && (
                              <p className="text-xs text-slate-600 line-clamp-3 mt-2 leading-relaxed font-medium">
                                {note.description}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Card Footer */}
                        <div className="px-6 pb-6 pt-2 bg-white flex items-center justify-end">
                          <div className="flex items-center gap-2">
                            {note.pdfUrl && (
                              <button
                                type="button"
                                onClick={async (e) => {
                                  e.stopPropagation();
                                  try {
                                    const res = await fetch(note.pdfUrl);
                                    const blob = await res.blob();
                                    const url = URL.createObjectURL(blob);
                                    const a = document.createElement("a");
                                    a.href = url;
                                    a.download = note.fileName || `${note.title}.pdf`;
                                    a.click();
                                    URL.revokeObjectURL(url);
                                  } catch {
                                    window.open(note.pdfUrl, "_blank", "noopener,noreferrer");
                                  }
                                }}
                                className="p-2 rounded-[6px] bg-[#faf7f2] hover:bg-white border border-[#e5dcce] text-slate-700 hover:text-amber-700 transition cursor-pointer"
                                title="Download PDF"
                              >
                                <Download className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleOpenNote(note);
                              }}
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[6px] bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-xs transition shadow-md shadow-amber-500/20 group/btn cursor-pointer"
                            >
                              <span>Read Study Note</span>
                              <ChevronRight className="w-3.5 h-3.5 group-hover/btn:translate-x-0.5 transition-transform" />
                            </button>
                          </div>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

      </div>
    </div>
  );
}
