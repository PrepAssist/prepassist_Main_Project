"use client";

import { useState, useEffect, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { 
  StickyNote, Search, Filter, BookOpen, Download, ExternalLink, 
  ArrowLeft, Clock, Eye, FileText, CheckCircle2, ChevronRight, 
  Sparkles, RefreshCw, X, Maximize2, Minimize2, Share2, BookMarked
} from "lucide-react";
import { 
  AdminNoteItem, NOTE_SUBJECTS, fetchNotes, 
  incrementNoteView, formatBytes 
} from "@/lib/notes-system";

export default function StudentNotesPage() {
  const [notes, setNotes] = useState<AdminNoteItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSubject, setSelectedSubject] = useState<string>("All Subjects");
  const [activeNote, setActiveNote] = useState<AdminNoteItem | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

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
    incrementNoteView(note.id);
  };

  const handleCloseViewer = () => {
    setActiveNote(null);
    setIsFullscreen(false);
  };

  const filteredNotes = useMemo(() => {
    return notes.filter((n) => {
      const matchesSearch = 
        !searchQuery ||
        n.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        n.subject.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (n.description || '').toLowerCase().includes(searchQuery.toLowerCase());

      const matchesSubject = 
        selectedSubject === "All Subjects" || n.subject === selectedSubject;

      return matchesSearch && matchesSubject;
    });
  }, [notes, searchQuery, selectedSubject]);

  return (
    <div className="max-w-[1520px] mx-auto min-h-[calc(100vh-8rem)] font-sans text-slate-100 pb-16">
        
        {/* If Active Note is selected, show Interactive PDF Viewer Studio */}
        <AnimatePresence mode="wait">
          {activeNote ? (
            <motion.div
              key="pdf-viewer"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              className={`space-y-4 ${isFullscreen ? 'fixed inset-0 z-[150] bg-slate-950 p-4' : ''}`}
            >
              {/* Studio Top Action Bar */}
              <div className="bg-[#0b1120] rounded-2xl p-4 border border-white/10 shadow-2xl flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <button
                    onClick={handleCloseViewer}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-slate-300 hover:text-white transition group"
                  >
                    <ArrowLeft className="w-4 h-4 group-hover:-translate-x-0.5 transition-transform text-amber-400" />
                    Back to Notes
                  </button>

                  <div className="h-6 w-px bg-white/10 hidden sm:block" />

                  <div>
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-amber-500/10 border border-amber-500/30 text-amber-400">
                        {activeNote.subject}
                      </span>
                      {activeNote.badge && (
                        <span className="text-[10px] font-bold text-emerald-400 hidden sm:inline-block">
                          ★ {activeNote.badge}
                        </span>
                      )}
                    </div>
                    <h2 className="text-base sm:text-lg font-black text-white truncate max-w-md sm:max-w-xl mt-0.5">
                      {activeNote.title}
                    </h2>
                  </div>
                </div>

                {/* Quick Action Tools */}
                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={activeNote.pdfUrl}
                    download={activeNote.fileName || "note.pdf"}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-slate-200 transition"
                    title="Download original PDF"
                  >
                    <Download className="w-3.5 h-3.5 text-amber-400" />
                    <span className="hidden sm:inline">Download</span>
                  </a>

                  <a
                    href={activeNote.pdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-slate-200 transition"
                    title="Open PDF in new browser window"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Pop Out</span>
                  </a>

                  <button
                    onClick={() => setIsFullscreen(!isFullscreen)}
                    className="p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white transition"
                    title={isFullscreen ? "Exit Fullscreen" : "Fullscreen Viewer"}
                  >
                    {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Exact PDF Canvas Container */}
              <div className={`bg-slate-900 rounded-2xl border border-white/10 overflow-hidden shadow-2xl relative ${isFullscreen ? 'h-[calc(100vh-6rem)]' : 'h-[78vh]'}`}>
                <iframe
                  src={`${activeNote.pdfUrl}#toolbar=1&navpanes=0`}
                  title={activeNote.title}
                  className="w-full h-full border-0 bg-slate-950"
                />

                {/* Fallback overlay message in case third-party cookies or browser blocks iframe */}
                <div className="absolute bottom-2 right-4 pointer-events-none opacity-40 hover:opacity-100 transition-opacity">
                  <span className="text-[10px] text-slate-400 bg-slate-900/80 px-2 py-1 rounded border border-white/10">
                    Native PDF Engine • {formatBytes(activeNote.fileSizeBytes)}
                  </span>
                </div>
              </div>
            </motion.div>
          ) : (
            /* Main Catalogue View */
            <motion.div
              key="catalogue-view"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="space-y-8"
            >
              {/* Header Banner */}
              <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0f172a] via-[#1e1b4b] to-[#0f172a] border border-white/10 shadow-2xl p-6 lg:p-10">
                <div className="absolute -top-24 -right-24 w-96 h-96 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />
                <div className="absolute -bottom-24 -left-24 w-96 h-96 bg-indigo-500/15 rounded-full blur-3xl pointer-events-none" />

                <div className="relative z-10 max-w-3xl space-y-3">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs font-black uppercase tracking-wider">
                    <StickyNote className="w-3.5 h-3.5 text-amber-400" />
                    Curated UPSC Study Vault
                  </div>

                  <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black text-white tracking-tight">
                    Official Notes System
                  </h1>

                  <p className="text-sm sm:text-base text-slate-300 font-medium leading-relaxed">
                    Verified subject compendiums, synopses, and standard book extractions curated for civil services aspirants. Click on any document to study inside the high-fidelity PDF reader.
                  </p>
                </div>
              </div>

              {/* Filter and Search Matrix */}
              <div className="bg-[#0b1120] rounded-3xl p-5 border border-white/10 shadow-xl space-y-4">
                <div className="flex flex-col md:flex-row gap-4 justify-between items-stretch md:items-center">
                  
                  {/* Search Bar */}
                  <div className="relative flex-1">
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Search notes by subject, keyword, or chapter title..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full pl-11 pr-10 py-3 bg-white/5 border border-white/10 rounded-2xl text-sm font-semibold text-white placeholder:text-slate-500 outline-none focus:bg-white/10 focus:border-amber-400 transition"
                    />
                    {searchQuery && (
                      <button 
                        onClick={() => setSearchQuery("")} 
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2 text-xs font-bold text-slate-400 shrink-0">
                    <BookMarked className="w-4 h-4 text-amber-400" />
                    <span>{filteredNotes.length} Document{filteredNotes.length === 1 ? '' : 's'} Available</span>
                  </div>
                </div>

                {/* Subject Filter Pills */}
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-2 border-t border-white/5">
                  {NOTE_SUBJECTS.map((sub) => (
                    <button
                      key={sub}
                      onClick={() => setSelectedSubject(sub)}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
                        selectedSubject === sub
                          ? 'bg-amber-500 text-slate-950 font-black shadow-lg shadow-amber-500/20 scale-[1.02]'
                          : 'bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white border border-white/5'
                      }`}
                    >
                      {sub}
                    </button>
                  ))}
                </div>
              </div>

              {/* Notes Grid */}
              {isLoading ? (
                <div className="bg-[#0b1120] rounded-3xl border border-white/10 p-20 text-center shadow-xl">
                  <RefreshCw className="w-8 h-8 animate-spin text-amber-400 mx-auto mb-3" />
                  <p className="text-xs font-bold uppercase tracking-widest text-slate-400">
                    Loading Study Notes...
                  </p>
                </div>
              ) : filteredNotes.length === 0 ? (
                <div className="bg-[#0b1120] rounded-3xl border border-white/10 p-16 text-center shadow-xl space-y-3">
                  <div className="w-16 h-16 rounded-3xl bg-amber-500/10 text-amber-400 mx-auto flex items-center justify-center border border-amber-500/20">
                    <BookOpen className="w-8 h-8" />
                  </div>
                  <h3 className="text-lg font-black text-white">No Notes Available in this Category</h3>
                  <p className="text-xs text-slate-400 max-w-sm mx-auto">
                    {notes.length === 0 
                      ? "Official notes are currently being indexed by the faculty. Please check back shortly."
                      : "Try selecting 'All Subjects' or clearing your search query."}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {filteredNotes.map((note) => (
                    <motion.div
                      key={note.id}
                      layout
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="bg-[#0b1120] rounded-3xl border border-white/10 hover:border-amber-500/50 transition-all duration-300 shadow-xl hover:shadow-amber-500/10 flex flex-col justify-between overflow-hidden group"
                    >
                      <div className="p-6 space-y-4">
                        {/* Badges */}
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-500/10 border border-amber-500/30 text-amber-400">
                            <BookOpen className="w-3 h-3" />
                            {note.subject}
                          </span>

                          {note.badge && (
                            <span className="text-[10px] font-bold text-emerald-400">
                              ★ {note.badge}
                            </span>
                          )}
                        </div>

                        {/* Title & Description */}
                        <div>
                          <h3 className="font-black text-white text-base lg:text-lg group-hover:text-amber-400 transition-colors leading-snug">
                            {note.title}
                          </h3>
                          {note.description && (
                            <p className="text-xs text-slate-400 line-clamp-3 mt-2 leading-relaxed font-medium">
                              {note.description}
                            </p>
                          )}
                        </div>

                        {/* Meta Specs */}
                        <div className="p-3 rounded-2xl bg-white/5 border border-white/5 flex items-center justify-between text-[11px] font-mono font-bold text-slate-300">
                          <div className="flex items-center gap-2 truncate">
                            <FileText className="w-4 h-4 text-amber-400 shrink-0" />
                            <span className="truncate max-w-[150px]">{note.fileName || 'Document.pdf'}</span>
                          </div>
                          <span className="text-slate-400 shrink-0 font-sans">{formatBytes(note.fileSizeBytes)}</span>
                        </div>
                      </div>

                      {/* Card Action Footer */}
                      <div className="p-4 px-6 bg-white/[0.02] border-t border-white/5 flex items-center justify-between">
                        <span className="text-[11px] text-slate-400 font-medium flex items-center gap-1">
                          <Clock className="w-3 h-3 text-slate-500" />
                          {new Date(note.createdAt).toLocaleDateString()}
                        </span>

                        <button
                          onClick={() => handleOpenNote(note)}
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-xs transition shadow-md shadow-amber-500/20 group/btn"
                        >
                          <span>Open PDF Viewer</span>
                          <ChevronRight className="w-3.5 h-3.5 group-hover/btn:translate-x-0.5 transition-transform" />
                        </button>
                      </div>
                    </motion.div>
                  ))}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

      </div>
  );
}
