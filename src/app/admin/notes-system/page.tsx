"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { 
  StickyNote, Plus, Search, Filter, RefreshCw, UploadCloud, 
  FileText, Check, Trash2, Eye, ExternalLink, X, Download, 
  Clock, Shield, BookOpen, Layers, CheckCircle2, Sparkles, 
  AlertCircle, ChevronDown, BarChart2, HardDrive, Globe, EyeOff
} from "lucide-react";
import { ref, uploadBytesResumable, getDownloadURL } from "firebase/storage";
import { storage, auth } from "@/lib/firebase";
import { 
  AdminNoteItem, NOTE_SUBJECTS, NOTE_BADGES, 
  fetchNotes, saveAdminNote, deleteAdminNote, formatBytes 
} from "@/lib/notes-system";

export default function NotesSystemAdminPage() {
  const [notes, setNotes] = useState<AdminNoteItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSubject, setSelectedSubject] = useState<string>("All Subjects");
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'draft'>('all');

  // Upload Modal State
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [pdfUrlInput, setPdfUrlInput] = useState("");
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState<string>("Polity & Governance");
  const [badge, setBadge] = useState<string>("UPSC Prelims 2025");
  const [description, setDescription] = useState("");
  const [isPublished, setIsPublished] = useState(true);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Preview Modal State
  const [previewNote, setPreviewNote] = useState<AdminNoteItem | null>(null);

  // Deleting State
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadNotes = async () => {
    setIsLoading(true);
    try {
      const data = await fetchNotes(false);
      setNotes(data);
    } catch (err) {
      console.error("Error loading notes:", err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadNotes();
  }, []);

  // Filtered notes
  const filteredNotes = useMemo(() => {
    return notes.filter((n) => {
      const matchesSearch = 
        !searchQuery ||
        n.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        n.subject.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (n.description || '').toLowerCase().includes(searchQuery.toLowerCase());
      
      const matchesSubject = 
        selectedSubject === "All Subjects" || n.subject === selectedSubject;

      const matchesStatus = 
        statusFilter === "all" || n.status === statusFilter;

      return matchesSearch && matchesSubject && matchesStatus;
    });
  }, [notes, searchQuery, selectedSubject, statusFilter]);

  // Executive KPI stats
  const totalNotes = notes.length;
  const publishedNotes = notes.filter(n => n.status === 'published').length;
  const totalVolumeBytes = notes.reduce((acc, n) => acc + (n.fileSizeBytes || 0), 0);
  const totalViews = notes.reduce((acc, n) => acc + (n.viewCount || 0), 0);

  // Handle Drag and Drop
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      if (file.type === "application/pdf" || file.name.endsWith(".pdf")) {
        setUploadFile(file);
        if (!title) {
          setTitle(file.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " "));
        }
        setUploadError(null);
      } else {
        setUploadError("Only PDF documents (.pdf) are permitted.");
      }
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      if (file.type === "application/pdf" || file.name.endsWith(".pdf")) {
        setUploadFile(file);
        if (!title) {
          setTitle(file.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " "));
        }
        setUploadError(null);
      } else {
        setUploadError("Only PDF documents (.pdf) are permitted.");
      }
    }
  };

  const handleCreateNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setUploadError("Please provide a note title.");
      return;
    }
    if (!uploadFile && !pdfUrlInput.trim()) {
      setUploadError("Please upload a PDF file or enter a direct PDF URL.");
      return;
    }

    setIsSubmitting(true);
    setUploadError(null);

    try {
      let finalPdfUrl = pdfUrlInput.trim();
      let storagePath: string | undefined = undefined;
      let finalFileName = uploadFile?.name || "document.pdf";
      let finalSizeBytes = uploadFile?.size || 0;

      // 1. Upload to Firebase Storage if a file was provided
      if (uploadFile) {
        const safeName = uploadFile.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        storagePath = `notes_system_pdfs/${Date.now()}_${safeName}`;
        const storageRef = ref(storage, storagePath);

        const uploadTask = uploadBytesResumable(storageRef, uploadFile, {
          contentType: "application/pdf",
        });

        await new Promise<void>((resolve, reject) => {
          uploadTask.on(
            "state_changed",
            (snapshot) => {
              const pct = (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
              setUploadProgress(Math.round(pct));
            },
            (err) => {
              reject(err);
            },
            async () => {
              finalPdfUrl = await getDownloadURL(uploadTask.snapshot.ref);
              resolve();
            }
          );
        });
      }

      // 2. Persist to Firestore notes_system collection
      const newNote: Omit<AdminNoteItem, 'id'> = {
        title: title.trim(),
        subject,
        badge,
        description: description.trim(),
        pdfUrl: finalPdfUrl,
        fileName: finalFileName,
        fileSizeBytes: finalSizeBytes,
        storagePath,
        status: isPublished ? "published" : "draft",
        viewCount: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        uploadedBy: auth.currentUser?.email || "Admin",
      };

      await saveAdminNote(newNote);

      // Reset Form and reload notes
      setIsUploadModalOpen(false);
      setUploadFile(null);
      setPdfUrlInput("");
      setTitle("");
      setDescription("");
      setUploadProgress(null);
      await loadNotes();
    } catch (err: any) {
      console.error("Failed to upload note:", err);
      setUploadError(err.message || "Upload failed. Please check network connectivity.");
    } finally {
      setIsSubmitting(false);
      setUploadProgress(null);
    }
  };

  const handleDelete = async (note: AdminNoteItem) => {
    if (!confirm(`Are you sure you want to permanently remove "${note.title}"?`)) return;
    setDeletingId(note.id);
    try {
      await deleteAdminNote(note.id, note.storagePath);
      setNotes(prev => prev.filter(n => n.id !== note.id));
      if (previewNote?.id === note.id) setPreviewNote(null);
    } catch (err) {
      console.error("Failed to delete note:", err);
      alert("Failed to delete note. Check console for details.");
    } finally {
      setDeletingId(null);
    }
  };

  const handleTogglePublish = async (note: AdminNoteItem) => {
    const nextStatus = note.status === "published" ? "draft" : "published";
    try {
      await saveAdminNote({
        ...note,
        status: nextStatus,
        updatedAt: new Date().toISOString()
      }, note.id);
      setNotes(prev => prev.map(n => n.id === note.id ? { ...n, status: nextStatus } : n));
    } catch (err) {
      console.error("Failed toggling status:", err);
    }
  };

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-3 duration-500 max-w-[1440px] mx-auto pb-24">
      
      {/* 1. ULTRA-PREMIUM HEADER HERO */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 border border-slate-800/80 shadow-2xl p-6 lg:p-8 text-white">
        {/* Glow Ambient Spheres */}
        <div className="absolute -top-24 -right-24 w-96 h-96 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-96 h-96 bg-indigo-500/15 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <h1 className="text-3xl lg:text-4xl font-black tracking-tight text-white flex items-center gap-3">
              <div className="p-2.5 rounded-2xl bg-gradient-to-tr from-amber-500 to-orange-500 text-white shadow-lg shadow-amber-500/30 border border-white/10">
                <StickyNote className="w-7 h-7" />
              </div>
              Official Notes System CMS
            </h1>
            <p className="text-sm font-normal text-slate-300 max-w-2xl leading-relaxed">
              Upload official study material, syllabi notes, and subject compendiums. Published PDFs are rendered natively in students’ dashboards with high-fidelity viewing.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={loadNotes}
              disabled={isLoading}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-700 bg-slate-800/80 text-slate-200 font-bold text-xs hover:bg-slate-700 hover:text-white transition shadow-sm disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-amber-400' : ''}`} />
              Sync
            </button>

            <button
              onClick={() => {
                setIsUploadModalOpen(true);
                setUploadError(null);
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-xs transition shadow-lg shadow-amber-500/30"
            >
              <Plus className="w-4 h-4 text-slate-950" />
              Upload PDF Note
            </button>
          </div>
        </div>
      </div>

      {/* 2. EXECUTIVE KPI METRICS DECK */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        
        {/* Card 1: Total Published */}
        <div className="bg-gradient-to-b from-white to-emerald-50/30 rounded-3xl p-5 border border-emerald-200/60 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black uppercase tracking-wider text-emerald-700 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
              Published Notes
            </span>
            <div className="p-2.5 rounded-2xl bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </div>
          <p className="text-3xl font-black text-slate-900 mt-3">{publishedNotes}</p>
          <div className="text-[11px] font-semibold text-emerald-700 mt-2 pt-2 border-t border-emerald-100 flex items-center justify-between">
            <span>Visible to Students</span>
            <span>{totalNotes ? Math.round((publishedNotes / totalNotes) * 100) : 0}% Active</span>
          </div>
        </div>

        {/* Card 2: Total Stored */}
        <div className="bg-gradient-to-b from-white to-amber-50/30 rounded-3xl p-5 border border-amber-200/60 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black uppercase tracking-wider text-amber-700 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-amber-500"></span>
              Catalogue Volume
            </span>
            <div className="p-2.5 rounded-2xl bg-amber-500/10 text-amber-600 border border-amber-500/20">
              <BookOpen className="w-5 h-5" />
            </div>
          </div>
          <p className="text-3xl font-black text-slate-900 mt-3">{totalNotes}</p>
          <div className="text-[11px] font-semibold text-amber-700 mt-2 pt-2 border-t border-amber-100 flex items-center justify-between">
            <span>Total Uploaded Items</span>
            <span>{totalNotes - publishedNotes} in Draft</span>
          </div>
        </div>

        {/* Card 3: Storage Weight */}
        <div className="bg-gradient-to-b from-white to-indigo-50/30 rounded-3xl p-5 border border-indigo-200/60 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black uppercase tracking-wider text-indigo-700 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-indigo-500"></span>
              Storage Footprint
            </span>
            <div className="p-2.5 rounded-2xl bg-indigo-500/10 text-indigo-600 border border-indigo-500/20">
              <HardDrive className="w-5 h-5" />
            </div>
          </div>
          <p className="text-3xl font-black text-slate-900 mt-3">{formatBytes(totalVolumeBytes)}</p>
          <div className="text-[11px] font-semibold text-indigo-700 mt-2 pt-2 border-t border-indigo-100 flex items-center justify-between">
            <span>Firebase Cloud Storage</span>
            <span>High Reliability</span>
          </div>
        </div>

        {/* Card 4: Student Engagement */}
        <div className="bg-gradient-to-b from-white to-purple-50/30 rounded-3xl p-5 border border-purple-200/60 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black uppercase tracking-wider text-purple-700 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-purple-500"></span>
              Student Reads
            </span>
            <div className="p-2.5 rounded-2xl bg-purple-500/10 text-purple-600 border border-purple-500/20">
              <BarChart2 className="w-5 h-5" />
            </div>
          </div>
          <p className="text-3xl font-black text-slate-900 mt-3">{totalViews.toLocaleString()}</p>
          <div className="text-[11px] font-semibold text-purple-700 mt-2 pt-2 border-t border-purple-100 flex items-center justify-between">
            <span>Lifetime Document Opens</span>
            <span>Live Telemetry</span>
          </div>
        </div>

      </div>

      {/* 3. FILTER COMMAND BAR */}
      <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-md space-y-4">
        <div className="flex flex-col md:flex-row gap-4 justify-between items-stretch md:items-center">
          
          {/* Search Box */}
          <div className="relative flex-1">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search notes by title, subject, or description..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-11 pr-10 py-3 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-semibold text-slate-900 placeholder:text-slate-400 outline-none focus:bg-white focus:border-amber-500 focus:ring-4 focus:ring-amber-500/10 transition shadow-inner"
            />
            {searchQuery && (
              <button 
                onClick={() => setSearchQuery("")} 
                className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Status Filter */}
          <div className="flex items-center gap-1.5 bg-slate-100 p-1.5 rounded-2xl border border-slate-200 shrink-0">
            <button
              onClick={() => setStatusFilter('all')}
              className={`px-3 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition ${
                statusFilter === 'all' 
                  ? 'bg-white text-slate-900 shadow-sm' 
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              All ({totalNotes})
            </button>
            <button
              onClick={() => setStatusFilter('published')}
              className={`inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition ${
                statusFilter === 'published' 
                  ? 'bg-emerald-600 text-white shadow-sm' 
                  : 'text-emerald-700 hover:bg-emerald-50'
              }`}
            >
              <Check className="w-3.5 h-3.5" /> Published ({publishedNotes})
            </button>
            <button
              onClick={() => setStatusFilter('draft')}
              className={`inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition ${
                statusFilter === 'draft' 
                  ? 'bg-amber-600 text-white shadow-sm' 
                  : 'text-amber-700 hover:bg-amber-50'
              }`}
            >
              <EyeOff className="w-3.5 h-3.5" /> Draft ({totalNotes - publishedNotes})
            </button>
          </div>
        </div>

        {/* Subject Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-2 border-t border-slate-100">
          <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 shrink-0 mr-1 flex items-center gap-1">
            <Filter className="w-3 h-3" /> Subjects:
          </span>
          {NOTE_SUBJECTS.map((sub) => (
            <button
              key={sub}
              onClick={() => setSelectedSubject(sub)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition ${
                selectedSubject === sub
                  ? 'bg-amber-500 text-slate-950 font-black shadow-sm'
                  : 'text-slate-600 bg-slate-50 hover:bg-slate-200/60 border border-slate-200/60'
              }`}
            >
              {sub}
            </button>
          ))}
        </div>
      </div>

      {/* 4. NOTES CATALOGUE GRID */}
      {isLoading ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-16 text-center shadow-sm">
          <RefreshCw className="w-7 h-7 animate-spin text-amber-500 mx-auto mb-3" />
          <p className="text-xs font-bold uppercase tracking-widest text-slate-500">
            Synchronizing Notes Repository...
          </p>
        </div>
      ) : filteredNotes.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-16 text-center shadow-sm space-y-3">
          <div className="w-16 h-16 rounded-3xl bg-amber-50 text-amber-500 mx-auto flex items-center justify-center">
            <StickyNote className="w-8 h-8" />
          </div>
          <h3 className="text-lg font-black text-slate-800 tracking-tight">No Matching Notes Found</h3>
          <p className="text-xs text-slate-400 max-w-sm mx-auto">
            {notes.length === 0 
              ? "Your notes repository is currently empty. Click 'Upload PDF Note' above to publish your first study document."
              : "No notes matched your search and filter criteria. Try selecting 'All Subjects' or clearing your search."}
          </p>
          {notes.length === 0 && (
            <button
              onClick={() => setIsUploadModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs hover:bg-amber-400 transition mt-2 shadow-md shadow-amber-500/20"
            >
              <Plus className="w-4 h-4" /> Upload First Note
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredNotes.map((note) => {
            const isDeleting = deletingId === note.id;
            return (
              <motion.div
                key={note.id}
                layout
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-white rounded-3xl border border-slate-200/80 hover:border-amber-400/80 transition-all duration-200 shadow-sm hover:shadow-xl flex flex-col justify-between overflow-hidden group"
              >
                <div className="p-6 space-y-4">
                  {/* Top Badges */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-indigo-50 border border-indigo-200 text-indigo-700">
                      <BookOpen className="w-3 h-3 text-indigo-600" />
                      {note.subject}
                    </span>

                    <button
                      onClick={() => handleTogglePublish(note)}
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border transition ${
                        note.status === 'published'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                          : 'bg-amber-50 border-amber-200 text-amber-700'
                      }`}
                      title="Click to toggle published / draft status"
                    >
                      {note.status === 'published' ? (
                        <>
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                          Published
                        </>
                      ) : (
                        <>
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                          Draft
                        </>
                      )}
                    </button>
                  </div>

                  {/* Title & Badge */}
                  <div>
                    {note.badge && (
                      <span className="text-[10px] font-extrabold uppercase tracking-wide text-amber-600 block mb-1">
                        ★ {note.badge}
                      </span>
                    )}
                    <h3 className="font-black text-slate-900 text-base leading-snug group-hover:text-amber-600 transition-colors">
                      {note.title}
                    </h3>
                    {note.description && (
                      <p className="text-xs text-slate-500 line-clamp-2 mt-1.5 leading-relaxed font-medium">
                        {note.description}
                      </p>
                    )}
                  </div>

                  {/* PDF File Specs */}
                  <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-between text-[11px] font-mono font-bold text-slate-600">
                    <div className="flex items-center gap-2 truncate">
                      <FileText className="w-4 h-4 text-amber-600 shrink-0" />
                      <span className="truncate max-w-[140px] text-slate-700">{note.fileName || 'Document.pdf'}</span>
                    </div>
                    <span className="text-slate-400 shrink-0 font-sans">{formatBytes(note.fileSizeBytes)}</span>
                  </div>
                </div>

                {/* Card Footer Actions */}
                <div className="px-6 py-3.5 bg-slate-50/70 border-t border-slate-100 flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-medium">
                    <Clock className="w-3 h-3" />
                    <span>{new Date(note.createdAt).toLocaleDateString()}</span>
                    <span className="mx-1">•</span>
                    <span className="text-indigo-600 font-bold">{note.viewCount || 0} reads</span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {/* Live Preview Modal */}
                    <button
                      onClick={() => setPreviewNote(note)}
                      className="p-2 rounded-xl text-indigo-600 hover:bg-indigo-50 border border-transparent hover:border-indigo-100 transition"
                      title="Inspect PDF Document"
                    >
                      <Eye className="w-4 h-4" />
                    </button>

                    {/* Open Direct URL */}
                    <a
                      href={note.pdfUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-2 rounded-xl text-slate-500 hover:bg-slate-200/60 transition"
                      title="Open in Browser Tab"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </a>

                    {/* Delete Note */}
                    <button
                      onClick={() => handleDelete(note)}
                      disabled={isDeleting}
                      className="p-2 rounded-xl text-rose-500 hover:bg-rose-50 transition disabled:opacity-50"
                      title="Delete Note"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* 5. UPLOAD NOTE MODAL */}
      <AnimatePresence>
        {isUploadModalOpen && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden"
            >
              {/* Modal Header */}
              <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-amber-500 text-slate-950 font-black flex items-center justify-center shadow-md shadow-amber-500/20">
                    <UploadCloud className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-lg font-black text-slate-900">Upload PDF Study Note</h3>
                    <p className="text-xs text-slate-500 font-medium">Add verified document to the official student notes system.</p>
                  </div>
                </div>
                <button
                  onClick={() => setIsUploadModalOpen(false)}
                  disabled={isSubmitting}
                  className="p-2 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-100 transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Form Content */}
              <form onSubmit={handleCreateNote} className="p-6 overflow-y-auto space-y-4 flex-1">
                {uploadError && (
                  <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{uploadError}</span>
                  </div>
                )}

                {/* PDF File Dropzone */}
                <div>
                  <label className="block text-xs font-black uppercase tracking-wider text-slate-700 mb-1.5">
                    Select PDF Document *
                  </label>
                  <div
                    onDragOver={handleDragOver}
                    onDrop={handleDrop}
                    onClick={() => fileInputRef.current?.click()}
                    className={`border-2 border-dashed rounded-3xl p-6 text-center cursor-pointer transition-all ${
                      uploadFile 
                        ? 'border-emerald-400 bg-emerald-50/30'
                        : 'border-slate-300 hover:border-amber-400 bg-slate-50/60 hover:bg-amber-50/10'
                    }`}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,application/pdf"
                      onChange={handleFileSelect}
                      className="hidden"
                    />

                    {uploadFile ? (
                      <div className="space-y-1">
                        <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 mx-auto flex items-center justify-center">
                          <CheckCircle2 className="w-6 h-6" />
                        </div>
                        <p className="text-sm font-black text-slate-900">{uploadFile.name}</p>
                        <p className="text-xs font-mono font-bold text-emerald-700">{formatBytes(uploadFile.size)}</p>
                        <p className="text-[11px] text-slate-400 underline pt-1">Click to replace file</p>
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 mx-auto flex items-center justify-center">
                          <UploadCloud className="w-6 h-6" />
                        </div>
                        <p className="text-sm font-black text-slate-800">
                          Drag & drop your PDF here, or <span className="text-amber-600">Browse</span>
                        </p>
                        <p className="text-xs text-slate-400">Accepts native PDF documents up to 50MB</p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Optional Fallback PDF URL */}
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">
                    Or specify a Direct PDF Public URL (optional):
                  </label>
                  <input
                    type="url"
                    placeholder="https://example.com/notes/polity.pdf"
                    value={pdfUrlInput}
                    onChange={(e) => setPdfUrlInput(e.target.value)}
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 outline-none focus:bg-white focus:border-amber-500"
                  />
                </div>

                {/* Note Title */}
                <div>
                  <label className="block text-xs font-black uppercase tracking-wider text-slate-700 mb-1.5">
                    Note Title *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Modern History: Spectrum Core Compendium"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold text-slate-900 outline-none focus:bg-white focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 transition"
                  />
                </div>

                {/* Subject & Badge Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-black uppercase tracking-wider text-slate-700 mb-1.5">
                      Subject Category *
                    </label>
                    <select
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:border-amber-500"
                    >
                      {NOTE_SUBJECTS.filter(s => s !== "All Subjects").map(s => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-black uppercase tracking-wider text-slate-700 mb-1.5">
                      High-Yield Badge
                    </label>
                    <select
                      value={badge}
                      onChange={(e) => setBadge(e.target.value)}
                      className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:border-amber-500"
                    >
                      {NOTE_BADGES.map(b => (
                        <option key={b} value={b}>{b}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Description */}
                <div>
                  <label className="block text-xs font-black uppercase tracking-wider text-slate-700 mb-1.5">
                    Description & Key Topics Covered
                  </label>
                  <textarea
                    rows={3}
                    placeholder="Briefly summarize what this study manual covers (e.g. Governor-General reforms, Indian National Congress sessions, 1942 Quit India)..."
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 outline-none focus:bg-white focus:border-amber-500 transition"
                  />
                </div>

                {/* Published Checkbox */}
                <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                  <input
                    type="checkbox"
                    id="isPublishedCheck"
                    checked={isPublished}
                    onChange={(e) => setIsPublished(e.target.checked)}
                    className="w-4 h-4 rounded text-amber-600 focus:ring-amber-500"
                  />
                  <label htmlFor="isPublishedCheck" className="text-xs font-bold text-slate-800 cursor-pointer">
                    Immediately Publish to Students Dashboard
                  </label>
                </div>

                {/* Progress Bar during upload */}
                {uploadProgress !== null && (
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs font-bold text-slate-700">
                      <span>Uploading Document to Cloud Storage...</span>
                      <span>{uploadProgress}%</span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
                      <div 
                        style={{ width: `${uploadProgress}%` }} 
                        className="h-full bg-gradient-to-r from-amber-500 to-orange-500 transition-all duration-300"
                      />
                    </div>
                  </div>
                )}

                {/* Submit Buttons */}
                <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setIsUploadModalOpen(false)}
                    disabled={isSubmitting}
                    className="px-5 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-100 transition"
                  >
                    Cancel
                  </button>

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-xs transition shadow-lg shadow-amber-500/20 disabled:opacity-50"
                  >
                    {isSubmitting ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin text-slate-950" />
                        Uploading Note...
                      </>
                    ) : (
                      <>
                        <UploadCloud className="w-4 h-4" />
                        Publish Note
                      </>
                    )}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 6. ADMIN PDF PREVIEW MODAL */}
      <AnimatePresence>
        {previewNote && (
          <div className="fixed inset-0 z-[220] flex items-center justify-center p-4 lg:p-6 bg-slate-950/80 backdrop-blur-md animate-in fade-in">
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              className="bg-slate-900 rounded-3xl border border-slate-700 shadow-2xl w-full max-w-5xl h-[88vh] flex flex-col overflow-hidden text-white"
            >
              {/* Preview Header */}
              <div className="p-4 px-6 border-b border-slate-800 bg-slate-900/90 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-white">{previewNote.title}</h3>
                    <p className="text-[11px] text-slate-400">{previewNote.subject} • {formatBytes(previewNote.fileSizeBytes)}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <a
                    href={previewNote.pdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> Open Tab
                  </a>
                  <button
                    onClick={() => setPreviewNote(null)}
                    className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Exact PDF Embedded Viewport */}
              <div className="flex-1 bg-slate-950 relative w-full h-full">
                <iframe
                  src={`${previewNote.pdfUrl}#toolbar=1`}
                  title={previewNote.title}
                  className="w-full h-full border-0"
                />
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

    </div>
  );
}
