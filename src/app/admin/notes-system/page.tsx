"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import {
  Plus, Search, RefreshCw, UploadCloud, FileText, Trash2, Eye, X,
  CheckCircle2, AlertCircle, EyeOff, Edit3, ArrowLeft, Replace
} from "lucide-react";
import { ref, uploadBytesResumable, getDownloadURL, deleteObject } from "firebase/storage";
import { storage, auth } from "@/lib/firebase";
import {
  AdminNoteItem, NOTE_SUBJECTS, NOTE_BADGES,
  fetchNotes, saveAdminNote, deleteAdminNote, formatBytes
} from "@/lib/notes-system";
import PdfViewer from "@/components/notes/PdfViewer";
import PrepAssistPdfTemplateSheet from "@/components/notes/PrepAssistPdfTemplateSheet";

const MAX_PDF_BYTES = 50 * 1024 * 1024;
const OLD_APP_FALLBACK_HTML =
  '<p>This note is available as a PDF. Read it on the website: <a href="https://dashboard.prepassist.in/notes">dashboard.prepassist.in/notes</a>, or update the app.</p>';

export default function NotesSystemAdminPage() {
  const [notes, setNotes] = useState<AdminNoteItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSubject, setSelectedSubject] = useState<string>("All Subjects");
  const [statusFilter, setStatusFilter] = useState<"all" | "published" | "draft">("all");

  const [viewMode, setViewMode] = useState<"list" | "form">("list");
  const [editingNote, setEditingNote] = useState<AdminNoteItem | null>(null);

  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [keywordsInput, setKeywordsInput] = useState("");
  const [subject, setSubject] = useState<string>("Polity & Governance");
  const [badge, setBadge] = useState<string>("UPSC Prelims 2025");
  const [pageCount, setPageCount] = useState<number | undefined>(undefined);

  const [isValidatingPdf, setIsValidatingPdf] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [previewNote, setPreviewNote] = useState<AdminNoteItem | null>(null);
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

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notes.filter((n) => {
      const matchesSearch =
        !q ||
        n.title.toLowerCase().includes(q) ||
        n.subject.toLowerCase().includes(q) ||
        (n.description || "").toLowerCase().includes(q) ||
        (n.keywords || []).some((k) => k.toLowerCase().includes(q));
      const matchesSubject = selectedSubject === "All Subjects" || n.subject === selectedSubject;
      const matchesStatus = statusFilter === "all" || n.status === statusFilter;
      return matchesSearch && matchesSubject && matchesStatus;
    });
  }, [notes, searchQuery, selectedSubject, statusFilter]);

  const openNewUpload = () => {
    setEditingNote(null);
    setUploadFile(null);
    setTitle("");
    setDescription("");
    setKeywordsInput("");
    setSubject("Polity & Governance");
    setBadge("UPSC Prelims 2025");
    setPageCount(undefined);
    setFormError(null);
    setUploadProgress(null);
    setViewMode("form");
  };

  const openEditDetails = (note: AdminNoteItem) => {
    setEditingNote(note);
    setUploadFile(null);
    setTitle(note.title);
    setDescription(note.description || "");
    setKeywordsInput((note.keywords || []).join(", "));
    setSubject(note.subject || "General Studies");
    setBadge(note.badge || "UPSC Prelims 2025");
    setPageCount(note.pageCount);
    setFormError(null);
    setUploadProgress(null);
    setViewMode("form");
  };

  const handlePdfSelect = async (file: File | null) => {
    setFormError(null);
    setUploadFile(null);
    if (!file) return;

    if (file.size > MAX_PDF_BYTES) {
      setFormError(`File is too large (${formatBytes(file.size)}). Maximum allowed is 50 MB.`);
      return;
    }

    setIsValidatingPdf(true);
    try {
      const headerBuf = await file.slice(0, 5).arrayBuffer();
      const header = new TextDecoder().decode(headerBuf);
      if (!header.startsWith("%PDF")) {
        setFormError("Invalid file: file does not start with %PDF header.");
        return;
      }

      const pdfjsLib = await import("pdfjs-dist");
      pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      const data = new Uint8Array(await file.arrayBuffer());
      const doc = await pdfjsLib.getDocument({ data }).promise;
      setPageCount(doc.numPages);
      setUploadFile(file);
      if (!title.trim()) {
        setTitle(file.name.replace(/\.pdf$/i, ""));
      }
      await (doc as any).destroy?.();
    } catch (err: any) {
      if (err?.name === "PasswordException" || String(err?.message || "").toLowerCase().includes("password")) {
        setFormError("This PDF is password-protected. Please upload an unlocked PDF.");
      } else {
        setFormError("Could not open PDF: " + (err?.message || "Invalid or corrupted PDF."));
      }
    } finally {
      setIsValidatingPdf(false);
    }
  };

  const handleSave = async (targetStatus: "draft" | "published") => {
    setFormError(null);
    if (!title.trim()) {
      setFormError("Heading is required.");
      return;
    }
    if (!description.trim()) {
      setFormError("Description is required.");
      return;
    }
    if (!editingNote && !uploadFile) {
      setFormError("Please select a PDF file.");
      return;
    }

    setIsSubmitting(true);
    try {
      let finalPdfUrl = editingNote?.pdfUrl || "";
      let finalFileName = editingNote?.fileName || "document.pdf";
      let finalSizeBytes = editingNote?.fileSizeBytes || 0;
      let finalStoragePath = editingNote?.storagePath;
      const oldStoragePath = editingNote?.storagePath;

      if (uploadFile) {
        const safeName = uploadFile.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        finalStoragePath = `notes_system_pdfs/${Date.now()}_${safeName}`;
        const storageRef = ref(storage, finalStoragePath);
        const task = uploadBytesResumable(storageRef, uploadFile, { contentType: "application/pdf" });

        await new Promise<void>((resolve, reject) => {
          task.on(
            "state_changed",
            (snap) => setUploadProgress(Math.round((snap.bytesTransferred / snap.totalBytes) * 100)),
            reject,
            async () => {
              finalPdfUrl = await getDownloadURL(task.snapshot.ref);
              resolve();
            }
          );
        });

        finalFileName = uploadFile.name;
        finalSizeBytes = uploadFile.size;

        if (editingNote && oldStoragePath && oldStoragePath !== finalStoragePath) {
          await deleteObject(ref(storage, oldStoragePath)).catch(() => {});
        }
      }

      const keywords = keywordsInput
        .split(",")
        .map((k) => k.trim().toLowerCase())
        .filter(Boolean);

      const payload: Omit<AdminNoteItem, "id"> = {
        title: title.trim(),
        description: description.trim(),
        keywords,
        subject,
        badge,
        content: OLD_APP_FALLBACK_HTML,
        contentType: "pdf",
        pageCount: pageCount ?? editingNote?.pageCount ?? 1,
        readTimeMinutes: Math.max(1, (pageCount ?? editingNote?.pageCount ?? 1) * 2),
        keyTakeaways: [],
        tableOfContents: [],
        pdfUrl: finalPdfUrl,
        fileName: finalFileName,
        fileSizeBytes: finalSizeBytes,
        storagePath: finalStoragePath,
        status: targetStatus,
        viewCount: editingNote ? editingNote.viewCount || 0 : 0,
        createdAt: editingNote ? editingNote.createdAt : new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        uploadedBy: auth.currentUser?.email || "Admin",
      };

      await saveAdminNote(payload, editingNote ? editingNote.id : undefined);
      await loadNotes();
      setViewMode("list");
    } catch (err: any) {
      setFormError(err?.message || "Failed to save note.");
    } finally {
      setIsSubmitting(false);
      setUploadProgress(null);
    }
  };

  const handleTogglePublish = async (note: AdminNoteItem) => {
    const nextStatus = note.status === "published" ? "draft" : "published";
    await saveAdminNote({ ...note, status: nextStatus }, note.id);
    await loadNotes();
  };

  const handleDelete = async (note: AdminNoteItem) => {
    if (!confirm(`Delete "${note.title}" and its PDF file permanently?`)) return;
    setDeletingId(note.id);
    try {
      await deleteAdminNote(note.id, note.storagePath);
      await loadNotes();
    } finally {
      setDeletingId(null);
    }
  };

  if (viewMode === "form") {
    return (
      <div className="p-6 max-w-3xl mx-auto space-y-6">
        <button onClick={() => setViewMode("list")} className="inline-flex items-center gap-2 text-xs font-bold text-slate-600 hover:text-slate-900">
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Notes List</span>
        </button>

        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-xs">
          <h1 className="text-xl font-black text-slate-900">
            {editingNote ? "Edit Note / Replace PDF" : "Upload Note (PDF)"}
          </h1>

          {formError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-bold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              {editingNote ? "Replace PDF (optional, max 50 MB)" : "PDF File (required, max 50 MB)"}
            </label>
            <div
              onClick={() => fileInputRef.current?.click()}
              className="border-2 border-dashed border-slate-300 rounded-xl p-5 text-center cursor-pointer hover:border-amber-500 bg-slate-50"
            >
              <UploadCloud className="w-6 h-6 text-amber-500 mx-auto mb-1" />
              <div className="text-xs font-bold text-slate-800">
                {isValidatingPdf
                  ? "Validating PDF…"
                  : uploadFile
                  ? `${uploadFile.name} (${formatBytes(uploadFile.size)}, ${pageCount} pages)`
                  : editingNote
                  ? `Current: ${editingNote.fileName} (${editingNote.pageCount || "?"} pages) — click to replace`
                  : "Click to select PDF"}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf"
                className="hidden"
                onChange={(e) => handlePdfSelect(e.target.files?.[0] || null)}
              />
            </div>
            {uploadProgress !== null && (
              <div className="mt-2 w-full bg-slate-200 rounded-full h-2 overflow-hidden">
                <div className="bg-amber-500 h-2 transition-all" style={{ width: `${uploadProgress}%` }} />
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Heading *</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Polity & Governance: 16th Finance Commission"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Description *</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short description of what this PDF covers…"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Keywords (comma-separated)</label>
            <input
              type="text"
              value={keywordsInput}
              onChange={(e) => setKeywordsInput(e.target.value)}
              placeholder="e.g. balochistan, reko diq, minerals"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Subject</label>
              <select value={subject} onChange={(e) => setSubject(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs">
                {NOTE_SUBJECTS.filter((s) => s !== "All Subjects").map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Badge</label>
              <select value={badge} onChange={(e) => setBadge(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs">
                {NOTE_BADGES.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              disabled={isSubmitting || isValidatingPdf}
              onClick={() => handleSave("draft")}
              className="flex-1 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-bold text-xs disabled:opacity-50"
            >
              Save as Draft
            </button>
            <button
              type="button"
              disabled={isSubmitting || isValidatingPdf}
              onClick={() => handleSave("published")}
              className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs disabled:opacity-50"
            >
              {isSubmitting ? "Saving…" : "Publish"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-900">Notes System (PDF-Only)</h1>
          <p className="text-xs text-slate-500">Upload PDFs for students to read and download.</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={loadNotes} className="p-2.5 rounded-xl border border-slate-200 hover:bg-slate-100">
            <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`} />
          </button>
          <button onClick={openNewUpload} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs">
            <Plus className="w-4 h-4" />
            <span>Upload Note</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search heading, description, keywords…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
          />
        </div>
        <select value={selectedSubject} onChange={(e) => setSelectedSubject(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white">
          {NOTE_SUBJECTS.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as any)} className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white">
          <option value="all">All Status</option>
          <option value="published">Published</option>
          <option value="draft">Draft</option>
        </select>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              <th className="p-3">Heading</th>
              <th className="p-3">Subject</th>
              <th className="p-3">Pages</th>
              <th className="p-3">Size</th>
              <th className="p-3">Status</th>
              <th className="p-3">Views</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredNotes.map((note) => (
              <tr key={note.id} className="hover:bg-slate-50">
                <td className="p-3 font-bold text-slate-900">{note.title}</td>
                <td className="p-3 text-slate-600">{note.subject}</td>
                <td className="p-3 text-slate-600">{note.pageCount || "—"}</td>
                <td className="p-3 text-slate-600">{formatBytes(note.fileSizeBytes)}</td>
                <td className="p-3">
                  <span className={`px-2 py-0.5 rounded-full font-bold ${note.status === "published" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
                    {note.status}
                  </span>
                </td>
                <td className="p-3 text-slate-600">{note.viewCount || 0}</td>
                <td className="p-3 text-right space-x-1 whitespace-nowrap">
                  <button onClick={() => setPreviewNote(note)} className="p-1.5 rounded-lg hover:bg-slate-200" title="Preview">
                    <Eye className="w-4 h-4" />
                  </button>
                  <button onClick={() => openEditDetails(note)} className="p-1.5 rounded-lg hover:bg-slate-200" title="Edit details / Replace PDF">
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button onClick={() => handleTogglePublish(note)} className="p-1.5 rounded-lg hover:bg-slate-200" title={note.status === "published" ? "Unpublish" : "Publish"}>
                    {note.status === "published" ? <EyeOff className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
                  </button>
                  <button onClick={() => handleDelete(note)} disabled={deletingId === note.id} className="p-1.5 rounded-lg hover:bg-red-100 text-red-600" title="Delete">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </td>
              </tr>
            ))}
            {filteredNotes.length === 0 && (
              <tr>
                <td colSpan={7} className="p-8 text-center text-slate-400">No notes found.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {previewNote && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-5xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-black text-slate-900">{previewNote.title}</h2>
              <button onClick={() => setPreviewNote(null)} className="p-1.5 rounded-lg hover:bg-slate-100">
                <X className="w-5 h-5" />
              </button>
            </div>
            {(previewNote.contentType === "pdf" || previewNote.pdfUrl) ? (
              <PdfViewer pdfUrl={previewNote.pdfUrl} fileName={previewNote.fileName} title={previewNote.title} />
            ) : (
              <PrepAssistPdfTemplateSheet note={previewNote} showToolbar={false} />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
