"use client";

import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import dynamic from "next/dynamic";
import { 
  StickyNote, Plus, Search, RefreshCw, UploadCloud, 
  FileText, Trash2, Eye, X, Download, 
  Clock, BookOpen, CheckCircle2, Sparkles, 
  AlertCircle, HardDrive, EyeOff, Edit3,
  ArrowLeft, SlidersHorizontal, Printer,
  Columns2, Maximize2, Minimize2
} from "lucide-react";
import PrepAssistPdfTemplateSheet, { downloadNoteAsPdf } from "@/components/notes/PrepAssistPdfTemplateSheet";
import { ref, uploadBytesResumable, getDownloadURL } from "firebase/storage";
import { storage, auth } from "@/lib/firebase";
import { 
  AdminNoteItem, NOTE_SUBJECTS, NOTE_BADGES, 
  fetchNotes, saveAdminNote, deleteAdminNote, formatBytes,
  calculateReadTime, extractTableOfContents, renderMarkdownWithAnchors
} from "@/lib/notes-system";

import "react-quill-new/dist/quill.snow.css";

const ReactQuill = dynamic(() => import("@/components/QuillWrapper"), {
  ssr: false,
  loading: () => (
    <div className="h-64 flex items-center justify-center bg-slate-50 rounded-2xl border border-slate-200">
      <RefreshCw className="w-6 h-6 animate-spin text-amber-500" />
    </div>
  )
});

export default function NotesSystemAdminPage() {
  const [notes, setNotes] = useState<AdminNoteItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSubject, setSelectedSubject] = useState<string>("All Subjects");
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'draft'>('all');

  // View Mode: 'list' (Data Table) vs 'editor' (Full-Page WordPress Studio)
  const [viewMode, setViewMode] = useState<'list' | 'editor'>('list');
  const [editingNote, setEditingNote] = useState<AdminNoteItem | null>(null);
  const [showUrlInput, setShowUrlInput] = useState(false);

  // Form Fields
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [pdfUrlInput, setPdfUrlInput] = useState("");
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState<string>("Polity & Governance");
  const [badge, setBadge] = useState<string>("UPSC Prelims 2025");
  const [description, setDescription] = useState("");
  const [content, setContent] = useState("");
  const [keyTakeaways, setKeyTakeaways] = useState<string[]>([]);
  const [readTimeMinutes, setReadTimeMinutes] = useState(5);
  const [isPublished, setIsPublished] = useState(true);

  const [newTakeawayInput, setNewTakeawayInput] = useState("");
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Preview Modal State & Controls
  const [previewNote, setPreviewNote] = useState<AdminNoteItem | null>(null);
  const [previewFontSize, setPreviewFontSize] = useState<"sm" | "base" | "lg" | "xl">("base");
  const [previewIsFullscreen, setPreviewIsFullscreen] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const quillRef = useRef<any>(null);
  const [isUploadingImage, setIsUploadingImage] = useState(false);

  const handleQuillImage = useCallback(() => {
    const input = document.createElement("input");
    input.setAttribute("type", "file");
    input.setAttribute("accept", "image/*");
    input.click();

    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;

      setIsUploadingImage(true);
      try {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const storagePath = `notes_system_images/${Date.now()}_${safeName}`;
        const storageRef = ref(storage, storagePath);
        const uploadTask = uploadBytesResumable(storageRef, file);

        await new Promise<void>((resolve, reject) => {
          uploadTask.on("state_changed", null, reject, resolve);
        });

        const downloadUrl = await getDownloadURL(uploadTask.snapshot.ref);

        const quill = typeof quillRef.current?.getEditor === "function" 
          ? quillRef.current.getEditor() 
          : quillRef.current;
        if (quill) {
          const range = quill.getSelection ? quill.getSelection(true) : null;
          quill.insertEmbed(range ? range.index : 0, "image", downloadUrl);
          if (quill.setSelection) {
            quill.setSelection(range ? range.index + 1 : 1);
          }
        }
      } catch (err: any) {
        console.error("Failed to upload image into notes editor:", err);
        setModalError("Failed to upload image: " + (err?.message || "Unknown error"));
      } finally {
        setIsUploadingImage(false);
      }
    };
  }, []);

  const quillModules = useMemo(() => ({
    toolbar: {
      container: [
        [{ 'font': [false, 'serif', 'monospace', 'arial', 'comic-sans', 'courier-new', 'georgia', 'impact', 'lucida', 'tahoma', 'times-new-roman', 'trebuchet', 'verdana'] }, { 'header': [1, 2, 3, 4, false] }],
        ['bold', 'italic', 'underline', 'strike', 'blockquote', 'code-block'],
        [{ 'color': [] }, { 'background': [] }],
        [{ 'list': 'ordered' }, { 'list': 'bullet' }],
        [{ 'align': [] }],
        ['link', 'image', 'video'],
        ['clean']
      ],
      handlers: {
        image: handleQuillImage
      }
    }
  }), [handleQuillImage]);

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

  const handleAddTakeaway = () => {
    const trimmed = newTakeawayInput.trim();
    if (!trimmed) return;
    setKeyTakeaways(prev => [...prev, trimmed]);
    setNewTakeawayInput("");
  };

  const handleRemoveTakeaway = (indexToRemove: number) => {
    setKeyTakeaways(prev => prev.filter((_, idx) => idx !== indexToRemove));
  };

  const openNewNote = () => {
    setEditingNote(null);
    setTitle("");
    setSubject("Polity & Governance");
    setBadge("UPSC Prelims 2025");
    setDescription("");
    setContent("");
    setKeyTakeaways([]);
    setReadTimeMinutes(5);
    setUploadFile(null);
    setPdfUrlInput("");
    setShowUrlInput(false);
    setIsPublished(true);
    setModalError(null);
    setNewTakeawayInput("");
    setViewMode("editor");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const openEditNote = (note: AdminNoteItem) => {
    setEditingNote(note);
    setTitle(note.title);
    setSubject(note.subject);
    setBadge(note.badge || "UPSC Prelims 2025");
    setDescription(note.description || "");
    setContent(note.content || "");
    setKeyTakeaways(note.keyTakeaways || []);
    setReadTimeMinutes(note.readTimeMinutes || calculateReadTime(note.content));
    setUploadFile(null);
    setPdfUrlInput(note.pdfUrl || "");
    setShowUrlInput(Boolean(!note.storagePath && note.pdfUrl));
    setIsPublished(note.status === "published");
    setModalError(null);
    setNewTakeawayInput("");
    setViewMode("editor");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handlePreviewCurrentNote = () => {
    const currentPreview: AdminNoteItem = {
      id: editingNote?.id || "temp-preview",
      title: title.trim() || "Untitled Note",
      subject,
      badge,
      description: description.trim(),
      content: content || `<h2>${title.trim() || 'Untitled'}</h2><p>${description.trim() || 'Study notes preview.'}</p>`,
      readTimeMinutes: readTimeMinutes || calculateReadTime(content),
      keyTakeaways,
      tableOfContents: extractTableOfContents(content),
      pdfUrl: editingNote?.pdfUrl || pdfUrlInput.trim() || (uploadFile ? URL.createObjectURL(uploadFile) : ""),
      fileName: editingNote?.fileName || uploadFile?.name || "document.pdf",
      fileSizeBytes: editingNote?.fileSizeBytes || uploadFile?.size || 0,
      status: isPublished ? "published" : "draft",
      viewCount: editingNote?.viewCount || 0,
      createdAt: editingNote?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    setPreviewNote(currentPreview);
  };

  const handleSaveNote = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!title.trim()) {
      setModalError("Please provide an article title.");
      return;
    }

    setIsSubmitting(true);
    setModalError(null);

    try {
      let finalPdfUrl = editingNote?.pdfUrl || pdfUrlInput.trim();
      let storagePath: string | undefined = editingNote?.storagePath;
      let finalFileName = editingNote?.fileName || uploadFile?.name || "document.pdf";
      let finalSizeBytes = editingNote?.fileSizeBytes || uploadFile?.size || 0;

      // 1. Upload new PDF file to Firebase Storage if provided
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
            (err) => reject(err),
            async () => {
              finalPdfUrl = await getDownloadURL(uploadTask.snapshot.ref);
              resolve();
            }
          );
        });
      }

      let finalContent = content.trim();
      if (!finalContent) {
        finalContent = `<h2>${title.trim()}</h2><p>${description.trim() || 'Comprehensive UPSC study notes.'}</p>`;
      }

      const calculatedMinutes = calculateReadTime(finalContent);
      const toc = extractTableOfContents(finalContent);

      // 2. Persist to Firestore notes_system collection
      const notePayload: Omit<AdminNoteItem, 'id'> = {
        title: title.trim(),
        subject,
        badge,
        description: description.trim(),
        content: finalContent,
        readTimeMinutes: readTimeMinutes || calculatedMinutes,
        keyTakeaways: keyTakeaways.length > 0 ? keyTakeaways : [],
        tableOfContents: toc,
        pdfUrl: finalPdfUrl,
        fileName: finalFileName,
        fileSizeBytes: finalSizeBytes,
        storagePath,
        status: isPublished ? "published" : "draft",
        viewCount: editingNote ? (editingNote.viewCount || 0) : 0,
        createdAt: editingNote ? editingNote.createdAt : new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        uploadedBy: auth.currentUser?.email || "Admin",
      };

      await saveAdminNote(notePayload, editingNote ? editingNote.id : undefined);
      await loadNotes();
      setViewMode("list");
    } catch (err: any) {
      console.error("Error saving note:", err);
      setModalError(err.message || "Failed to save note.");
    } finally {
      setIsSubmitting(false);
      setUploadProgress(null);
    }
  };

  const handleDelete = async (id: string, storagePath?: string) => {
    if (!confirm("Are you sure you want to permanently delete this study note?")) {
      return;
    }
    setDeletingId(id);
    try {
      await deleteAdminNote(id, storagePath);
      await loadNotes();
    } catch (err) {
      console.error("Error deleting note:", err);
      alert("Failed to delete note. Please check your admin privileges.");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-16 font-sans">
      {viewMode === "editor" ? (
        /* ========================================================================= */
        /* VIEW 1: FULL-PAGE WORDPRESS-STYLE EDITOR WITH RIGHT SETTINGS SIDEBAR      */
        /* ========================================================================= */
        <div className="space-y-6 animate-in fade-in duration-200">
          {/* Top In-Page Action Bar */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex items-center justify-between gap-4 sticky top-4 z-30">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  if ((title.trim() || content.trim()) && !confirm("Are you sure you want to return to the notes list? Any unsaved changes will be lost.")) {
                    return;
                  }
                  setViewMode("list");
                }}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back to Notes</span>
              </button>

              <div className="h-5 w-px bg-slate-200 hidden sm:block" />

              <div className="hidden sm:flex items-center gap-2">
                <span className="text-xs font-black text-slate-900 truncate max-w-xs">
                  {editingNote ? `Editing: ${title || 'Untitled Note'}` : "New Study Note"}
                </span>
                <span className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider ${isPublished ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-600 border border-slate-200'}`}>
                  {isPublished ? "Published" : "Draft"}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handlePreviewCurrentNote}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Preview</span>
              </button>

              <button
                type="button"
                onClick={() => handleSaveNote()}
                disabled={isSubmitting || !title.trim()}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-xs transition shadow-md shadow-amber-500/20 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin text-slate-950" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <UploadCloud className="w-4 h-4" />
                    <span>{editingNote ? "Save Changes" : "Publish Note"}</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Error Alert */}
          {modalError && (
            <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{modalError}</span>
            </div>
          )}

          {/* Progress Bar when uploading PDF */}
          {uploadProgress !== null && (
            <div className="p-4 rounded-2xl bg-white border border-slate-200 space-y-1.5 shadow-xs">
              <div className="flex justify-between text-xs font-bold text-slate-700">
                <span>Uploading PDF to Cloud Storage...</span>
                <span>{uploadProgress}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                <div 
                  style={{ width: `${uploadProgress}%` }} 
                  className="h-full bg-gradient-to-r from-amber-500 to-orange-500 transition-all duration-300"
                />
              </div>
            </div>
          )}

          {/* 2-COLUMN WORDPRESS-STYLE WORKSPACE */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* LEFT CANVAS: TITLE & WORDPRESS QUILL EDITOR (Cols: 8) */}
            <div className="lg:col-span-8 space-y-5">
              {/* Title Input Card */}
              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
                <label className="block text-[11px] font-black uppercase tracking-wider text-slate-400 mb-1.5">
                  Study Note Title *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Cooperatives and NITI Aayog: Pillars of India's Transformation"
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-lg sm:text-xl font-black text-slate-900 outline-none focus:bg-white focus:border-amber-500 transition"
                />
              </div>

              {/* Rich WordPress Editor */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden note-quill-premium">
                <div className="p-3.5 px-4 bg-slate-50/80 border-b border-slate-200 flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-black text-slate-800">
                    <StickyNote className="w-4 h-4 text-amber-600" />
                    <span>Study Notes Content Canvas</span>
                  </div>
                  <span className="text-[11px] font-semibold text-slate-400">
                    WordPress Rich Editor • Embed images at cursor
                  </span>
                </div>

                {isUploadingImage && (
                  <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs font-bold text-amber-800 flex items-center gap-2">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-600" />
                    <span>Uploading image to Cloud Storage...</span>
                  </div>
                )}

                <ReactQuill
                  ref={quillRef}
                  theme="snow"
                  value={content}
                  onChange={(val: string) => {
                    setContent(val);
                    setReadTimeMinutes(calculateReadTime(val));
                  }}
                  modules={quillModules}
                  placeholder="Write your customized study notes here... Type freely, format headings, add bullet points, blockquotes, or upload diagrams & images anywhere in the document."
                  className="min-h-[520px]"
                />
              </div>
            </div>

            {/* RIGHT SIDEBAR: DOCUMENT SETTINGS & METADATA (Cols: 4) */}
            <div className="lg:col-span-4 space-y-5 lg:sticky lg:top-24">
              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-5">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-slate-800">
                    <SlidersHorizontal className="w-4 h-4 text-amber-600" />
                    <span>Document Settings</span>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400">Metadata</span>
                </div>

                {/* 1. Publication Status Toggle */}
                <div 
                  onClick={() => setIsPublished(!isPublished)}
                  className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between cursor-pointer hover:bg-slate-100/80 transition"
                >
                  <div>
                    <span className="text-xs font-bold text-slate-900 block">Immediate Publication</span>
                    <span className="text-[10px] text-slate-500">Live in Student Catalogue</span>
                  </div>
                  <div className={`w-10 h-5 rounded-full transition-colors relative p-0.5 shrink-0 ${isPublished ? 'bg-amber-500' : 'bg-slate-300'}`}>
                    <div className={`w-4 h-4 rounded-full bg-white shadow transform transition-transform ${isPublished ? 'translate-x-5' : 'translate-x-0'}`} />
                  </div>
                </div>

                {/* 2. Subject Classification */}
                <div>
                  <label className="block text-[11px] font-black uppercase tracking-wider text-slate-700 mb-1.5">
                    Subject Classification *
                  </label>
                  <select
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:bg-white focus:border-amber-500 transition"
                  >
                    {NOTE_SUBJECTS.filter(s => s !== "All Subjects").map(s => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>

                {/* 3. Target Exam Badge */}
                <div>
                  <label className="block text-[11px] font-black uppercase tracking-wider text-slate-700 mb-1.5">
                    Target Exam Badge
                  </label>
                  <select
                    value={badge}
                    onChange={(e) => setBadge(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:bg-white focus:border-amber-500 transition"
                  >
                    {NOTE_BADGES.map(b => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                  </select>
                </div>

                {/* 4. Estimated Read Time */}
                <div>
                  <label className="block text-[11px] font-black uppercase tracking-wider text-slate-700 mb-1.5">
                    Estimated Read Time (Minutes)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={180}
                    value={readTimeMinutes}
                    onChange={(e) => setReadTimeMinutes(Math.max(1, parseInt(e.target.value) || 1))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:bg-white focus:border-amber-500 transition"
                  />
                </div>

                {/* 5. Executive Synopsis */}
                <div>
                  <label className="block text-[11px] font-black uppercase tracking-wider text-slate-700 mb-1.5">
                    Executive Synopsis (Overview)
                  </label>
                  <textarea
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Brief 2-sentence summary of the chapter or topic..."
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 outline-none focus:bg-white focus:border-amber-500 transition resize-none"
                  />
                </div>

                {/* 6. Optional Source PDF */}
                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-black uppercase tracking-wider text-slate-700">
                      Attached Source PDF
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowUrlInput(!showUrlInput)}
                      className="text-[10px] font-bold text-amber-700 hover:underline"
                    >
                      {showUrlInput ? "Upload File" : "Or Direct URL"}
                    </button>
                  </div>

                  {showUrlInput ? (
                    <input
                      type="url"
                      value={pdfUrlInput}
                      onChange={(e) => setPdfUrlInput(e.target.value)}
                      placeholder="https://example.com/document.pdf"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 outline-none focus:bg-white focus:border-amber-500 transition"
                    />
                  ) : uploadFile ? (
                    <div className="flex items-center justify-between p-2.5 bg-slate-50 border border-slate-200 rounded-xl">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-7 h-7 rounded-lg bg-red-100 text-red-700 flex items-center justify-center font-black text-[10px] shrink-0">
                          PDF
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 truncate">{uploadFile.name}</p>
                          <p className="text-[10px] text-slate-500">{formatBytes(uploadFile.size)}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setUploadFile(null)}
                        className="text-[11px] font-bold text-rose-600 hover:underline ml-2"
                      >
                        Remove
                      </button>
                    </div>
                  ) : (
                    <div
                      onClick={() => fileInputRef.current?.click()}
                      className="border-2 border-dashed border-slate-200 hover:border-amber-500/70 rounded-xl p-3 text-center cursor-pointer transition bg-slate-50 hover:bg-white"
                    >
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="application/pdf"
                        onChange={(e) => {
                          if (e.target.files?.[0]) {
                            setUploadFile(e.target.files[0]);
                          }
                        }}
                        className="hidden"
                      />
                      <UploadCloud className="w-5 h-5 text-slate-400 mx-auto mb-1" />
                      <p className="text-xs font-bold text-slate-700">Attach reference PDF</p>
                      <p className="text-[10px] text-slate-400">PDF up to 50MB</p>
                    </div>
                  )}

                  {editingNote?.pdfUrl && !uploadFile && !pdfUrlInput && (
                    <p className="text-[10px] text-slate-500 truncate pt-0.5">
                      Current: <strong>{editingNote.fileName || "document.pdf"}</strong>
                    </p>
                  )}
                </div>

                {/* 7. High-Yield Takeaways */}
                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <label className="block text-[11px] font-black uppercase tracking-wider text-slate-700">
                    High-Yield Takeaways (Optional)
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={newTakeawayInput}
                      onChange={(e) => setNewTakeawayInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddTakeaway();
                        }
                      }}
                      placeholder="Add key takeaway..."
                      className="flex-1 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 outline-none focus:bg-white focus:border-amber-500 transition"
                    />
                    <button
                      type="button"
                      onClick={handleAddTakeaway}
                      className="px-3 py-1.5 bg-slate-900 text-white rounded-xl text-xs font-bold hover:bg-slate-800 transition"
                    >
                      Add
                    </button>
                  </div>

                  {keyTakeaways.length > 0 && (
                    <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                      {keyTakeaways.map((point, idx) => (
                        <div
                          key={idx}
                          className="flex items-start justify-between gap-2 p-2 rounded-lg bg-amber-50 text-amber-900 border border-amber-200 text-xs"
                        >
                          <span className="leading-snug">{point}</span>
                          <button
                            type="button"
                            onClick={() => handleRemoveTakeaway(idx)}
                            className="text-slate-400 hover:text-rose-600 p-0.5 shrink-0"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Bottom Save Button in Sidebar */}
                <div className="pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => handleSaveNote()}
                    disabled={isSubmitting || !title.trim()}
                    className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-xs transition shadow-md shadow-amber-500/20 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-2"
                  >
                    {isSubmitting ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin text-slate-950" />
                        <span>Saving Note...</span>
                      </>
                    ) : (
                      <>
                        <UploadCloud className="w-4 h-4" />
                        <span>{editingNote ? "Save Changes" : "Publish Note"}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* ========================================================================= */
        /* VIEW 2: NOTES MANAGEMENT TABLE & KPI DASHBOARD                            */
        /* ========================================================================= */
        <>
          {/* 1. HEADER WITH ACTION BUTTON */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-6">
            <div>
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-amber-600 mb-1">
                <StickyNote className="w-4 h-4 text-amber-600" />
                <span>Academic Content Hub</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
                Notes System Studio
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 mt-1">
                Write, customize, and publish study notes with rich text formatting, embedded images, and optional PDF documents.
              </p>
            </div>

            <div className="flex items-center gap-3">
              <button
                onClick={loadNotes}
                disabled={isLoading}
                className="p-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 transition shadow-xs disabled:opacity-50"
                title="Refresh Notes Table"
              >
                <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
              </button>

              <button
                onClick={openNewNote}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-xs transition shadow-lg shadow-amber-500/20"
              >
                <Plus className="w-4 h-4 stroke-[3]" />
                <span>Create Study Note</span>
              </button>
            </div>
          </div>

          {/* 2. KPI METRICS CARDS */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Total Notes</p>
                <h3 className="text-2xl font-black text-slate-900 mt-1">{totalNotes}</h3>
              </div>
              <div className="p-3 rounded-xl bg-amber-50 text-amber-600 border border-amber-100">
                <BookOpen className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Published</p>
                <h3 className="text-2xl font-black text-emerald-600 mt-1">{publishedNotes}</h3>
              </div>
              <div className="p-3 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-100">
                <CheckCircle2 className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Student Views</p>
                <h3 className="text-2xl font-black text-indigo-600 mt-1">{totalViews}</h3>
              </div>
              <div className="p-3 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-100">
                <Eye className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Attached Storage</p>
                <h3 className="text-2xl font-black text-slate-900 mt-1">{formatBytes(totalVolumeBytes)}</h3>
              </div>
              <div className="p-3 rounded-xl bg-slate-100 text-slate-600 border border-slate-200">
                <HardDrive className="w-5 h-5" />
              </div>
            </div>
          </div>

          {/* 3. SEARCH & SUBJECT FILTERS */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
            <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
              <div className="relative flex-1">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search by title, subject, or description..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 placeholder:text-slate-400 outline-none focus:bg-white focus:border-amber-500 transition"
                />
              </div>

              <div className="flex items-center gap-2">
                <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs">
                  <button
                    onClick={() => setStatusFilter("all")}
                    className={`px-3 py-1 rounded-lg font-bold transition ${statusFilter === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'}`}
                  >
                    All ({notes.length})
                  </button>
                  <button
                    onClick={() => setStatusFilter("published")}
                    className={`px-3 py-1 rounded-lg font-bold transition ${statusFilter === 'published' ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-500'}`}
                  >
                    Published ({notes.filter(n => n.status === 'published').length})
                  </button>
                  <button
                    onClick={() => setStatusFilter("draft")}
                    className={`px-3 py-1 rounded-lg font-bold transition ${statusFilter === 'draft' ? 'bg-white text-slate-700 shadow-xs' : 'text-slate-500'}`}
                  >
                    Drafts ({notes.filter(n => n.status === 'draft').length})
                  </button>
                </div>
              </div>
            </div>

            {/* Subject Filter Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pt-1 no-scrollbar border-t border-slate-100">
              {NOTE_SUBJECTS.map((sub) => (
                <button
                  key={sub}
                  onClick={() => setSelectedSubject(sub)}
                  className={`px-3 py-1 rounded-xl text-xs font-bold whitespace-nowrap transition ${
                    selectedSubject === sub
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {sub}
                </button>
              ))}
            </div>
          </div>

          {/* 4. NOTES DATA TABLE */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            {isLoading ? (
              <div className="p-16 text-center">
                <RefreshCw className="w-8 h-8 animate-spin text-amber-500 mx-auto mb-2" />
                <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Loading notes database...</p>
              </div>
            ) : filteredNotes.length === 0 ? (
              <div className="p-16 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 mx-auto flex items-center justify-center border border-amber-200">
                  <BookOpen className="w-6 h-6" />
                </div>
                <h4 className="text-base font-bold text-slate-800">No notes found</h4>
                <p className="text-xs text-slate-400 max-w-sm mx-auto">
                  {notes.length === 0 
                    ? "No notes have been added yet. Click 'Create Study Note' to add your first article."
                    : "No notes matched your search criteria."}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50/80 border-b border-slate-200 text-[11px] font-black uppercase tracking-wider text-slate-500">
                      <th className="py-3.5 px-4">Title & Subject</th>
                      <th className="py-3.5 px-4">Read Time</th>
                      <th className="py-3.5 px-4">Status</th>
                      <th className="py-3.5 px-4">Source PDF</th>
                      <th className="py-3.5 px-4">Reads</th>
                      <th className="py-3.5 px-4">Updated</th>
                      <th className="py-3.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredNotes.map((note) => (
                      <tr key={note.id} className="hover:bg-slate-50/60 transition group">
                        <td className="py-3.5 px-4">
                          <div className="flex items-start gap-3">
                            <div className="p-2 rounded-xl bg-amber-50 text-amber-700 border border-amber-200/60 shrink-0 mt-0.5">
                              <FileText className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <h4 className="font-bold text-slate-900 text-sm truncate max-w-md">
                                {note.title}
                              </h4>
                              <div className="flex items-center gap-2 mt-1">
                                <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-amber-100/70 text-amber-800 border border-amber-200">
                                  {note.subject}
                                </span>
                                {note.badge && (
                                  <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                                    {note.badge}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 font-semibold text-slate-600">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-amber-600" />
                            {note.readTimeMinutes || calculateReadTime(note.content)} min
                          </span>
                        </td>

                        <td className="py-3.5 px-4">
                          {note.status === 'published' ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Published
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-lg">
                              <EyeOff className="w-3.5 h-3.5" /> Draft
                            </span>
                          )}
                        </td>

                        <td className="py-3.5 px-4">
                          {note.pdfUrl ? (
                            <div className="space-y-0.5 font-mono text-[11px]">
                              <a
                                href={note.pdfUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-bold text-indigo-600 hover:underline inline-flex items-center gap-1 truncate max-w-[140px]"
                                title={note.fileName}
                              >
                                <Download className="w-3 h-3 text-indigo-500 shrink-0" />
                                <span className="truncate">{note.fileName || "document.pdf"}</span>
                              </a>
                              <p className="text-slate-400 text-[10px]">{formatBytes(note.fileSizeBytes)}</p>
                            </div>
                          ) : (
                            <span className="text-slate-400 italic">None</span>
                          )}
                        </td>

                        <td className="py-3.5 px-4 font-bold text-slate-700">
                          {note.viewCount || 0}
                        </td>

                        <td className="py-3.5 px-4 text-slate-500 font-medium">
                          {new Date(note.updatedAt).toLocaleDateString()}
                        </td>

                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              onClick={() => setPreviewNote(note)}
                              className="p-2 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition"
                              title="Preview Study Note"
                            >
                              <Eye className="w-4 h-4" />
                            </button>

                            <button
                              onClick={() => openEditNote(note)}
                              className="p-2 text-slate-500 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition"
                              title="Edit Note"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>

                            <button
                              onClick={() => handleDelete(note.id, note.storagePath)}
                              disabled={deletingId === note.id}
                              className="p-2 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition disabled:opacity-50"
                              title="Delete Note"
                            >
                              {deletingId === note.id ? (
                                <RefreshCw className="w-4 h-4 animate-spin text-rose-500" />
                              ) : (
                                <Trash2 className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* 6. ADMIN STUDY NOTE PREVIEW MODAL (FULL INTERACTIVE VIEWER) */}
      <AnimatePresence>
        {previewNote && (
          <div className={previewIsFullscreen ? "fixed inset-0 z-[9999] bg-slate-950 flex flex-col text-white" : "fixed inset-0 z-[9999] flex items-center justify-center p-2 sm:p-4 md:p-6 bg-slate-950/90 backdrop-blur-md animate-in fade-in"}>
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              className={`bg-slate-900 border border-slate-800 shadow-2xl flex flex-col overflow-hidden text-white ${
                previewIsFullscreen ? "w-full h-full rounded-none" : "w-full max-w-7xl h-[94vh] rounded-3xl"
              }`}
            >
              {/* Preview Interactive Header Toolbar */}
              <div className="p-3 sm:p-4 px-4 sm:px-6 border-b border-slate-800 bg-slate-900/95 flex flex-wrap items-center justify-between gap-3 shrink-0">
                {/* Left: Note Info & Badges */}
                <div className="flex items-center gap-3 min-w-0">
                  <div className="p-2 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30 shrink-0">
                    <BookOpen className="w-4 h-4 sm:w-5 sm:h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-xs sm:text-sm font-black text-white truncate max-w-xs sm:max-w-md">
                        {previewNote.title}
                      </h3>
                      <span className="text-[9px] sm:text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-gradient-to-r from-amber-500/10 to-sky-500/10 text-amber-400 border border-amber-500/30 shrink-0">
                        Admin Live Preview
                      </span>
                    </div>
                    <p className="text-[10px] sm:text-[11px] text-slate-400 flex items-center gap-2 mt-0.5 flex-wrap">
                      <span className="text-[#FF9900] font-bold">{previewNote.subject}</span>
                      {previewNote.badge && (
                        <>
                          <span>•</span>
                          <span className="text-[#0088FF] font-bold">★ {previewNote.badge}</span>
                        </>
                      )}
                      <span>•</span>
                      <span>{previewNote.readTimeMinutes || calculateReadTime(previewNote.content)} min read</span>
                      {previewNote.fileSizeBytes > 0 && (
                        <>
                          <span>•</span>
                          <span>{formatBytes(previewNote.fileSizeBytes)}</span>
                        </>
                      )}
                    </p>
                  </div>
                </div>

                {/* Right: Print, Fullscreen & Close */}
                <div className="flex items-center gap-2 flex-wrap">

                  {/* Download PDF */}
                  <button
                    type="button"
                    onClick={async () => {
                      if (previewNote) {
                        await downloadNoteAsPdf(previewNote);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-xs transition shadow-md shadow-amber-500/20 cursor-pointer"
                    title="Download official PrepAssist PDF"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span className="hidden md:inline">Download PDF</span>
                  </button>

                  {/* Fullscreen Toggle */}
                  <button
                    type="button"
                    onClick={() => setPreviewIsFullscreen(!previewIsFullscreen)}
                    className="p-1.5 sm:p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white transition"
                    title={previewIsFullscreen ? "Exit Fullscreen" : "Fullscreen Preview"}
                  >
                    {previewIsFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                  </button>

                  {/* Close Preview */}
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewNote(null);
                      setPreviewIsFullscreen(false);
                    }}
                    className="p-1.5 sm:p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition cursor-pointer"
                    title="Close preview"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Preview Modal Content Canvas: Official PrepAssist PDF Template Sheet */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-8 bg-slate-950/80">
                <div className="max-w-4xl mx-auto">
                  <PrepAssistPdfTemplateSheet 
                    note={previewNote} 
                    fontSize={previewFontSize}
                    showToolbar={false} 
                  />
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Premium Quill WordPress Editor Scoped CSS */}
      <style jsx global>{`
        .note-quill-premium .ql-toolbar.ql-snow {
          border: none !important;
          background: #f8fafc;
          padding: 8px 12px !important;
          display: flex;
          align-items: center;
          gap: 2px;
          flex-wrap: wrap;
          border-bottom: 1px solid #e2e8f0 !important;
          position: sticky;
          top: 0;
          z-index: 10;
        }
        .note-quill-premium .ql-toolbar.ql-snow button {
          width: 28px !important;
          height: 28px !important;
          display: inline-flex !important;
          align-items: center !important;
          justify-content: center !important;
          border-radius: 6px !important;
          border: none !important;
          background: transparent !important;
          color: #475569 !important;
          transition: all 0.15s ease !important;
        }
        .note-quill-premium .ql-toolbar.ql-snow button:hover {
          background: #e2e8f0 !important;
          color: #d97706 !important;
        }
        .note-quill-premium .ql-toolbar.ql-snow button.ql-active {
          background: #fef3c7 !important;
          color: #d97706 !important;
        }
        .note-quill-premium .ql-toolbar .ql-stroke { stroke: #475569; }
        .note-quill-premium .ql-toolbar button:hover .ql-stroke,
        .note-quill-premium .ql-toolbar button.ql-active .ql-stroke { stroke: #d97706; }
        .note-quill-premium .ql-toolbar .ql-fill { fill: #475569; }
        .note-quill-premium .ql-toolbar button:hover .ql-fill,
        .note-quill-premium .ql-toolbar button.ql-active .ql-fill { fill: #d97706; }

        .note-quill-premium .ql-container.ql-snow {
          border: none !important;
          font-family: inherit;
          font-size: 15px;
        }
        .note-quill-premium .ql-editor {
          padding: 24px 20px !important;
          min-height: 420px;
          line-height: 1.8;
          color: #1e293b;
        }
        .note-quill-premium .ql-editor.ql-blank::before {
          color: #94a3b8;
          font-style: italic;
          left: 20px;
        }
        .note-quill-premium .ql-editor h1 { font-size: 1.85rem; font-weight: 900; margin: 1.5rem 0 0.75rem; color: #0f172a; }
        .note-quill-premium .ql-editor h2 { font-size: 1.5rem; font-weight: 800; margin: 1.25rem 0 0.5rem; color: #1e293b; border-bottom: 1px solid #e2e8f0; padding-bottom: 0.35rem; }
        .note-quill-premium .ql-editor h3 { font-size: 1.25rem; font-weight: 700; margin: 1rem 0 0.5rem; color: #334155; }
        .note-quill-premium .ql-editor p { margin-bottom: 1rem; }
        .note-quill-premium .ql-editor blockquote {
          border-left: 4px solid #d97706;
          padding: 0.5rem 1rem;
          color: #475569;
          font-style: italic;
          margin: 1.25rem 0;
          background: #fffbeb;
          border-radius: 0 8px 8px 0;
        }
        .note-quill-premium .ql-editor img {
          max-width: 100%;
          border-radius: 12px;
          margin: 1rem auto;
          display: block;
          border: 1px solid #e2e8f0;
          box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1);
        }

        .note-quill-premium .ql-snow .ql-tooltip {
          position: absolute !important;
          left: 20px !important;
          right: auto !important;
          max-width: calc(100% - 40px) !important;
          background: #0f172a !important;
          border: 1px solid #334155 !important;
          border-radius: 14px !important;
          padding: 8px 14px !important;
          box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.5), 0 8px 10px -6px rgba(0, 0, 0, 0.5) !important;
          color: #f8fafc !important;
          font-family: inherit !important;
          font-size: 13px !important;
          display: flex !important;
          align-items: center !important;
          gap: 8px !important;
          z-index: 9999 !important;
          white-space: nowrap !important;
          backdrop-filter: blur(16px) !important;
        }

        .note-quill-premium .ql-snow .ql-tooltip.ql-hidden {
          display: none !important;
        }

        .note-quill-premium .ql-snow .ql-tooltip::before {
          content: "Link URL:" !important;
          color: #fbbf24 !important;
          font-size: 11px !important;
          font-weight: 800 !important;
          text-transform: uppercase !important;
          letter-spacing: 0.05em !important;
          margin-right: 4px !important;
          line-height: 1 !important;
        }

        .note-quill-premium .ql-snow .ql-tooltip.ql-editing::before {
          content: "Enter URL:" !important;
        }

        .note-quill-premium .ql-snow .ql-tooltip input[type="text"] {
          background: #1e293b !important;
          border: 1px solid #475569 !important;
          color: #ffffff !important;
          border-radius: 8px !important;
          padding: 6px 12px !important;
          font-size: 12px !important;
          font-weight: 600 !important;
          outline: none !important;
          min-width: 220px !important;
          transition: all 0.15s ease !important;
        }

        .note-quill-premium .ql-snow .ql-tooltip input[type="text"]:focus {
          border-color: #f59e0b !important;
          box-shadow: 0 0 0 2px rgba(245, 158, 11, 0.25) !important;
        }

        .note-quill-premium .ql-snow .ql-tooltip a {
          min-height: unset !important;
          height: auto !important;
        }

        .note-quill-premium .ql-snow .ql-tooltip a.ql-action {
          display: inline-flex !important;
          align-items: center !important;
          justify-content: center !important;
          background: linear-gradient(135deg, #f59e0b, #ea580c) !important;
          color: #020617 !important;
          font-weight: 900 !important;
          font-size: 11px !important;
          text-transform: uppercase !important;
          letter-spacing: 0.04em !important;
          padding: 6px 14px !important;
          border-radius: 8px !important;
          text-decoration: none !important;
          cursor: pointer !important;
          box-shadow: 0 2px 8px rgba(245, 158, 11, 0.3) !important;
          transition: all 0.15s ease !important;
          line-height: 1.2 !important;
        }

        .note-quill-premium .ql-snow .ql-tooltip a.ql-action:hover {
          filter: brightness(1.1) !important;
          transform: translateY(-1px) !important;
        }

        .note-quill-premium .ql-snow .ql-tooltip a.ql-preview {
          color: #38bdf8 !important;
          font-size: 12px !important;
          font-weight: 600 !important;
          text-decoration: underline !important;
          max-width: 220px !important;
          overflow: hidden !important;
          text-overflow: ellipsis !important;
          white-space: nowrap !important;
          margin-right: 6px !important;
          line-height: 1.4 !important;
        }

        .note-quill-premium .ql-snow .ql-tooltip a.ql-remove {
          display: inline-flex !important;
          align-items: center !important;
          justify-content: center !important;
          background: #334155 !important;
          color: #f87171 !important;
          font-weight: 800 !important;
          font-size: 11px !important;
          padding: 6px 10px !important;
          border-radius: 8px !important;
          text-decoration: none !important;
          cursor: pointer !important;
          transition: all 0.15s ease !important;
          line-height: 1.2 !important;
        }

        .note-quill-premium .ql-snow .ql-tooltip a.ql-remove:hover {
          background: #dc2626 !important;
          color: #ffffff !important;
        }
      `}</style>
    </div>
  );
}
