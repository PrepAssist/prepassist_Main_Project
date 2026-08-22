"use client";

import MuxVideo from "@mux/mux-video-react";

import { useState, useEffect, useRef } from "react";

import { serverTimestamp, collection, doc, setDoc, query, orderBy, onSnapshot, deleteDoc, getDocs, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { Trash2, Plus, UploadCloud, Link as LinkIcon, Film, Edit, Search, Play, Zap, BookOpen, Calendar, Sparkles, PlayCircle, ShoppingBag, ArrowRight, Star, Gift, Flame, CheckCircle, ExternalLink, ChevronDown } from "lucide-react";
import Image from "next/image";

interface Reel {
  id: string;
  title: string;
  description: string;
  videoUrl?: string; // Legacy R2 URL
  playbackId?: string; // Mux Playback ID
  assetId?: string; // Mux Asset ID for deletion
  courseLink?: string;
  ctaLabel?: string;
  ctaIcon?: string;
  createdAt: any;
}


const ICON_OPTIONS = [
  { id: "external-link", label: "External Link", icon: ExternalLink },
  { id: "zap", label: "Lightning / Zap", icon: Zap },
  { id: "book-open", label: "Book / Courses", icon: BookOpen },
  { id: "calendar", label: "Calendar / Schedule", icon: Calendar },
  { id: "sparkles", label: "Sparkles / Premium", icon: Sparkles },
  { id: "play-circle", label: "Play / Watch", icon: PlayCircle },
  { id: "shopping-bag", label: "Shopping / Purchase", icon: ShoppingBag },
  { id: "arrow-right", label: "Arrow Right", icon: ArrowRight },
  { id: "star", label: "Star / Featured", icon: Star },
  { id: "gift", label: "Gift / Special Offer", icon: Gift },
  { id: "flame", label: "Flame / Hot Deal", icon: Flame },
  { id: "check-circle", label: "Checkmark / Verified", icon: CheckCircle },
];

const renderIconComponent = (iconId?: string, className: string = "w-4 h-4") => {
  switch (iconId) {
    case "zap": return <Zap className={className} />;
    case "book-open": return <BookOpen className={className} />;
    case "calendar": return <Calendar className={className} />;
    case "sparkles": return <Sparkles className={className} />;
    case "play-circle": return <PlayCircle className={className} />;
    case "shopping-bag": return <ShoppingBag className={className} />;
    case "arrow-right": return <ArrowRight className={className} />;
    case "star": return <Star className={className} />;
    case "gift": return <Gift className={className} />;
    case "flame": return <Flame className={className} />;
    case "check-circle": return <CheckCircle className={className} />;
    case "external-link":
    default:
      return <ExternalLink className={className} />;
  }
};

const getDefaultIcon = (url: string) => {
  const lower = (url || "").toLowerCase();
  if (lower.includes("/pricing") || lower.includes("pricing")) return "zap";
  if (lower.includes("schedule-appointment") || lower.includes("appointment")) return "calendar";
  if (lower.includes("purchase-courses") || lower.includes("learn.prepassist.in")) return "book-open";
  return "external-link";
};

const getDefaultLabel = (url: string) => {
  const lower = (url || "").toLowerCase();
  if (lower.includes("/pricing") || lower.includes("pricing")) return "Upgrade Tier";
  if (lower.includes("schedule-appointment") || lower.includes("appointment")) return "Book Appointment";
  if (lower.includes("purchase-courses")) return "Explore Courses";
  if (lower.includes("learn.prepassist.in")) return "Learning Hub";
  return "Visit Website";
};


export default function AdminReels() {
  const [reels, setReels] = useState<Reel[]>([]);
  const [loading, setLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [toastMessage, setToastMessage] = useState<{type: 'success' | 'error', text: string} | null>(null);
  
  // Form State
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [courseLink, setCourseLink] = useState("");
  const [ctaLabel, setCtaLabel] = useState("");
  const [ctaIcon, setCtaIcon] = useState("");
  const [videoFile, setVideoFile] = useState<File | null>(null);
  
  // Delete Modal State
  const [reelToDelete, setReelToDelete] = useState<Reel | null>(null);
  const [previewReel, setPreviewReel] = useState<Reel | null>(null);
  const [activePlayingId, setActivePlayingId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Edit Modal State
  const [reelToEdit, setReelToEdit] = useState<Reel | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editCourseLink, setEditCourseLink] = useState("");
  const [editCtaLabel, setEditCtaLabel] = useState("");
  const [editCtaIcon, setEditCtaIcon] = useState("");
  const [isEditing, setIsEditing] = useState(false);

  // Search State
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    if (toastMessage) {
      const timer = setTimeout(() => setToastMessage(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [toastMessage]);

  useEffect(() => {
    fetchReels();
  }, []);

  const fetchReels = async () => {
    try {
      const q = query(collection(db, "reels"), orderBy("createdAt", "desc"));
      const querySnapshot = await getDocs(q);
      const fetchedReels: Reel[] = [];
      querySnapshot.forEach((doc) => {
        fetchedReels.push({ id: doc.id, ...doc.data() } as Reel);
      });
      setReels(fetchedReels);
    } catch (error) {
      console.error("Error fetching reels:", error);
    } finally {
      setLoading(false);
    }
  };

  const confirmDelete = async () => {
    if (!reelToDelete) return;
    setIsDeleting(true);
    try {
      if (reelToDelete.assetId) {
        await fetch(`/api/admin/reels/mux-upload?assetId=${reelToDelete.assetId}`, {
          method: "DELETE",
        });
      }
      await deleteDoc(doc(db, "reels", reelToDelete.id));
      setReels(reels.filter(r => r.id !== reelToDelete.id));
      setReelToDelete(null);
    } catch (error) {
      console.error("Error deleting reel:", error);
      setToastMessage({ type: "error", text: "Failed to delete reel" });
    } finally {
      setIsDeleting(false);
    }
  };

  const handleEditClick = (reel: Reel) => {
    setReelToEdit(reel);
    setEditTitle(reel.title);
    setEditDescription(reel.description);
    setEditCourseLink(reel.courseLink || "");
    setEditCtaLabel(reel.ctaLabel || "");
    setEditCtaIcon(reel.ctaIcon || "");
  };

  const confirmEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reelToEdit) return;
    setIsEditing(true);
    try {
      const trimmedTitle = editTitle.trim();
      const trimmedDescription = editDescription.trim();
      const trimmedCta = editCourseLink.trim();
      const trimmedLabel = editCtaLabel.trim();
      const trimmedIcon = editCtaIcon.trim();

      // 1. Sync title to Mux asset if assetId exists
      if (reelToEdit.assetId) {
        try {
          await fetch("/api/admin/reels/mux-upload", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              assetId: reelToEdit.assetId,
              title: trimmedTitle,
            }),
          });
        } catch (muxErr) {
          console.warn("Failed to sync title to Mux asset:", muxErr);
        }
      }

      // 2. Update Firestore
      await updateDoc(doc(db, "reels", reelToEdit.id), {
        title: trimmedTitle,
        description: trimmedDescription,
        courseLink: trimmedCta,
        ctaLabel: trimmedLabel,
        ctaIcon: trimmedIcon,
      });

      setReels(reels.map(r => r.id === reelToEdit.id ? { 
        ...r, 
        title: trimmedTitle, 
        description: trimmedDescription, 
        courseLink: trimmedCta,
        ctaLabel: trimmedLabel,
        ctaIcon: trimmedIcon,
      } : r));

      setReelToEdit(null);
      setToastMessage({ type: "success", text: "Reel updated successfully!" });
    } catch (error) {
      console.error("Error updating reel:", error);
      setToastMessage({ type: "error", text: "Failed to update reel metadata" });
    } finally {
      setIsEditing(false);
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!videoFile || !title.trim() || !description.trim()) {
      setToastMessage({ type: "error", text: "Please provide a title, description, and select a video." });
      return;
    }

    const MAX_FILE_SIZE_BYTES = 500 * 1024 * 1024; // 500MB
    if (videoFile.size > MAX_FILE_SIZE_BYTES) {
      setToastMessage({ 
        type: "error", 
        text: `Video file is ${(videoFile.size / (1024 * 1024)).toFixed(1)}MB. Maximum allowed is 500MB.` 
      });
      return;
    }

    setIsUploading(true);
    setUploadProgress(0);

    let displayedProgress = 0;
    let targetProgress = 0;
    let isCompleted = false;

    // Organic progress controller: realistic acceleration, natural pacing, and smooth continuous flow
    const progressTicker = setInterval(() => {
      if (displayedProgress < targetProgress) {
        const diff = targetProgress - displayedProgress;
        let step = 1;
        if (diff > 30) step = 3;
        else if (diff > 15) step = 2;
        else if (diff > 1) step = 1;
        
        displayedProgress = Math.min(targetProgress, displayedProgress + step);
        setUploadProgress(displayedProgress);
      }
    }, 25);

    try {
      const extension = videoFile.name.split('.').pop() || 'mp4';
      const safeTitle = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
      const reelFilename = `${safeTitle}.${extension}`;

      // 1. Initial Handshake (0% -> 8%)
      targetProgress = 8;
      const res = await fetch("/api/admin/reels/mux-upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filename: reelFilename,
          title: title.trim(),
          contentType: videoFile.type,
        }),
      });
      
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to get upload URL");
      }

      // 2. Real Network Byte Upload with natural pacing (8% -> 48% -> brief pause -> 72%)
      targetProgress = 12;
      let uploadFinished = false;

      const uploadPromise = new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("PUT", data.uploadUrl, true);
        xhr.setRequestHeader("Content-Type", videoFile.type);
        
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable && e.total > 0) {
            const rawPercent = e.loaded / e.total; // 0 to 1
            // Map real bytes from 12% to 68%
            targetProgress = Math.max(targetProgress, 12 + Math.floor(rawPercent * 56));
          }
        };

        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            uploadFinished = true;
            resolve();
          } else {
            reject(new Error(`Upload failed with status ${xhr.status}`));
          }
        };

        xhr.onerror = () => reject(new Error("Network connection lost during upload"));
        xhr.send(videoFile);
      });

      await uploadPromise;

      // Natural short breathing pause at ~48-55% during handshake
      targetProgress = Math.max(targetProgress, 62);
      await new Promise((resolve) => setTimeout(resolve, 300));

      // 3. Wait for Mux Transcoding Readiness (50% -> 95%)
      let playbackId = null;
      let assetId = null;
      let retries = 0;
      const maxRetries = 90; // 90 seconds

      while (!playbackId && retries < maxRetries) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        retries++;

        const statusRes = await fetch(`/api/admin/reels/mux-upload?uploadId=${data.uploadId}`);
        const statusData = await statusRes.json();
        
        if (statusData.status === "ready" && statusData.playbackId) {
          playbackId = statusData.playbackId;
          assetId = statusData.assetId;
          break;
        }

        if (statusData.status === "errored") {
          throw new Error(statusData.error || "Video processing failed on Mux");
        }

        targetProgress = Math.min(95, 50 + Math.floor((retries / 20) * 45));
      }

      if (!playbackId) {
        throw new Error("Video processing took longer than expected. Please try again.");
      }

      // 4. Save metadata to Firestore (88% -> 100%)
      targetProgress = 92;

      const newReel = {
        title: title.trim(),
        description: description.trim(),
        playbackId,
        assetId,
        courseLink: courseLink.trim(),
        ctaLabel: ctaLabel.trim(),
        ctaIcon: ctaIcon.trim(),
        createdAt: serverTimestamp(),
      };

      const customDocId = `${safeTitle}-${Date.now()}`;
      await setDoc(doc(db, "reels", customDocId), newReel);

      targetProgress = 100;

      // Smoothly advance counter to 100%
      while (displayedProgress < 100) {
        await new Promise((resolve) => setTimeout(resolve, 15));
      }

      await new Promise((resolve) => setTimeout(resolve, 300));

      // Reset form
      setTitle("");
      setDescription("");
      setCourseLink("");
      setCtaLabel("");
      setCtaIcon("");
      setVideoFile(null);
      fetchReels();
      
      setToastMessage({ type: "success", text: "Reel published successfully!" });

    } catch (error: any) {
      console.error("Error uploading reel:", error);
      setToastMessage({ type: "error", text: error.message || "Upload failed" });
    } finally {
      clearInterval(progressTicker);
      setIsUploading(false);
      setUploadProgress(0);
    }
  };


  return (
    <div className="space-y-8">
      {/* Toast Notification */}
      {toastMessage && (
        <div className={`fixed bottom-6 right-6 z-[100] px-6 py-4 rounded-xl shadow-2xl flex items-center gap-3 transition-all animate-in slide-in-from-bottom-5 ${toastMessage.type === 'success' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'}`}>
          <div className={`p-1 rounded-full ${toastMessage.type === 'success' ? 'bg-emerald-100 text-emerald-600' : 'bg-rose-100 text-rose-600'}`}>
            {toastMessage.type === 'success' ? (
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
            ) : (
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
            )}
          </div>
          <span className="font-semibold">{toastMessage.text}</span>
          <button onClick={() => setToastMessage(null)} className="ml-2 hover:opacity-70"><Trash2 className="w-4 h-4"/></button>
        </div>
      )}

      <div className="bg-white rounded-3xl p-8 border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center justify-between w-full">
          <div>
            <h1 className="text-3xl font-black text-slate-900 tracking-tight flex items-center gap-3">
              <Film className="w-8 h-8 text-indigo-500" />
              Marketing Reels
            </h1>
            <p className="text-slate-500 font-medium mt-1">Upload and manage promotional trailers for the Marketing website.</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        
        {/* Upload Form */}
        <div className="lg:col-span-1 bg-white p-6 rounded-3xl border border-slate-200 shadow-sm h-fit">
          <h2 className="text-xl font-bold text-slate-800 mb-6 flex items-center gap-2">
            <UploadCloud className="w-5 h-5 text-indigo-500" /> Add New Reel
          </h2>
          <form onSubmit={handleUpload} className="space-y-4">
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">Name of Reel</label>
              <input 
                type="text" 
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium text-slate-800"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Name of Reel"
                required
              />
            </div>
            
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">Description</label>
              <textarea 
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium text-slate-800"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Engaging description for the reel..."
                rows={3}
                required
              />
            </div>

            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">
                Course Link / CTA URL <span className="text-slate-400 font-normal text-xs">(Optional - leave empty to hide button)</span>
              </label>
              <div className="relative">
                <LinkIcon className="absolute left-4 top-3.5 w-5 h-5 text-slate-400" />
                <input 
                  type="url" 
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-12 pr-4 py-3 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium text-slate-800"
                  value={courseLink}
                  onChange={(e) => setCourseLink(e.target.value)}
                  placeholder="e.g. https://prepassist.in or https://learn.prepassist.in/purchase-courses"
                />
              </div>
            </div>

            {courseLink.trim() && (
              <div className="p-4 bg-indigo-50/60 border border-indigo-100 rounded-2xl space-y-3 animate-in fade-in slide-in-from-top-2">
                <div className="text-xs font-bold text-indigo-900 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-600" /> CTA Button Customization
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Button Text <span className="text-slate-400 font-normal">(Optional)</span>
                    </label>
                    <input
                      type="text"
                      className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium text-slate-800 shadow-sm"
                      value={ctaLabel}
                      onChange={(e) => setCtaLabel(e.target.value)}
                      placeholder={getDefaultLabel(courseLink)}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Button Icon <span className="text-slate-400 font-normal">(Optional)</span>
                    </label>
                    <div className="relative">
                      <select
                        value={ctaIcon}
                        onChange={(e) => setCtaIcon(e.target.value)}
                        className="w-full bg-white border border-slate-200 rounded-xl pl-8 pr-6 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium text-slate-800 shadow-sm appearance-none cursor-pointer"
                      >
                        <option value="">Auto ({getDefaultIcon(courseLink)})</option>
                        {ICON_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <div className="absolute left-2.5 top-2.5 pointer-events-none text-indigo-600">
                        {renderIconComponent(ctaIcon || getDefaultIcon(courseLink), "w-3.5 h-3.5")}
                      </div>
                      <ChevronDown className="absolute right-2.5 top-2.5 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                    </div>
                  </div>
                </div>
                {/* Live Preview Badge */}
                <div className="pt-1 flex items-center gap-2">
                  <span className="text-[11px] font-semibold text-slate-500">Preview:</span>
                  <div className="px-3 py-1 bg-indigo-600 text-white rounded-lg text-xs font-bold inline-flex items-center gap-1.5 shadow-sm">
                    {renderIconComponent(ctaIcon || getDefaultIcon(courseLink), "w-3.5 h-3.5")}
                    <span>{ctaLabel.trim() || getDefaultLabel(courseLink)}</span>
                  </div>
                </div>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-sm font-bold text-slate-700">Video File (HD MP4 / MOV)</label>
                <span className="text-xs font-semibold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md">Max: 500MB</span>
              </div>
              <p className="text-xs text-slate-400 font-medium mb-2">Upload video files up to 500MB</p>
              <input 
                type="file" 
                accept="video/mp4,video/quicktime"
                className="w-full text-sm text-slate-500 file:mr-4 file:py-2.5 file:px-4 file:rounded-xl file:border-0 file:text-sm file:font-bold file:bg-indigo-50 file:text-indigo-600 hover:file:bg-indigo-100 transition-colors cursor-pointer"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    const file = e.target.files[0];
                    if (file.size > 500 * 1024 * 1024) {
                      setToastMessage({
                        type: "error",
                        text: `File is ${(file.size / (1024 * 1024)).toFixed(1)}MB. Maximum allowed video size is 500MB.`
                      });
                      e.target.value = "";
                      setVideoFile(null);
                      return;
                    }
                    setVideoFile(file);
                  }
                }}
                required
              />
            </div>

            <button 
              type="submit" 
              disabled={isUploading}
              className={`w-full py-3.5 rounded-xl text-white font-bold flex items-center justify-center gap-2 transition-all relative overflow-hidden ${isUploading ? 'bg-slate-900 cursor-not-allowed shadow-inner' : 'bg-slate-900 hover:bg-indigo-600 hover:shadow-lg active:scale-[0.98]'}`}
            >
              {isUploading && (
                <div 
                  className="absolute left-0 top-0 bottom-0 bg-indigo-600 transition-all duration-150 ease-out opacity-90"
                  style={{ width: `${uploadProgress}%` }}
                />
              )}
              
              <div className="relative flex items-center gap-2 z-10">
                {isUploading ? (
                  <span className="flex items-center gap-2 font-bold tracking-wide text-white drop-shadow-sm">
                    <svg className="animate-spin h-4 w-4 text-white/90" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
                    Uploading Reel... {uploadProgress}%
                  </span>
                ) : (
                  <>
                    <Plus className="w-5 h-5" /> Publish Reel
                  </>
                )}
              </div>
            </button>
          </form>
        </div>

        {/* Existing Reels List */}
        <div className="lg:col-span-2 flex flex-col gap-6">
          <div className="relative">
            <Search className="absolute left-4 top-3.5 w-5 h-5 text-slate-400" />
            <input 
              type="text"
              placeholder="Search reels by title or description..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-white border border-slate-200 rounded-2xl pl-12 pr-4 py-3.5 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium text-slate-800 shadow-sm"
            />
          </div>

          {loading ? (
            <div className="animate-pulse bg-white p-6 rounded-3xl border border-slate-200 h-64 flex items-center justify-center">
              <div className="text-slate-400 font-bold">Loading Reels...</div>
            </div>
          ) : reels.length === 0 ? (
            <div className="bg-white p-12 rounded-3xl border border-slate-200 shadow-sm flex flex-col items-center justify-center text-center">
              <Film className="w-16 h-16 text-slate-300 mb-4" />
              <h3 className="text-xl font-bold text-slate-700">No Reels Yet</h3>
              <p className="text-slate-500 mt-2">Upload your first course trailer to show it on the marketing website.</p>
            </div>
          ) : (
            <div className="flex overflow-x-auto gap-4 md:gap-6 pb-6 snap-x snap-mandatory hide-scrollbar">
              {reels.filter(r => r.title.toLowerCase().includes(searchQuery.toLowerCase()) || r.description.toLowerCase().includes(searchQuery.toLowerCase())).map((reel) => (
                <div key={reel.id} className="w-[180px] sm:w-[220px] shrink-0 snap-start bg-white rounded-3xl overflow-hidden border border-slate-200 shadow-sm hover:shadow-md transition group relative">
                  <div className="aspect-[9/16] bg-slate-950 relative group overflow-hidden">
                    {reel.playbackId ? (
                      <MuxVideo
                        playbackId={reel.playbackId}
                        poster={`https://image.mux.com/${reel.playbackId}/thumbnail.png?time=1`}
                        className="w-full h-full object-cover"
                        controls
                        playsInline
                        preload="metadata"
                      />
                    ) : (
                      <video 
                        src={reel.videoUrl} 
                        className="w-full h-full object-cover"
                        controls
                        playsInline
                        preload="metadata"
                      />
                    )}

                    <div className="absolute top-2 right-2 z-10 flex gap-1.5 pointer-events-auto" onClick={(e) => e.stopPropagation()}>
                      <button 
                        onClick={() => handleEditClick(reel)}
                        className="p-1.5 bg-black/60 text-white hover:text-indigo-300 rounded-full hover:bg-black/80 backdrop-blur-sm transition hover:scale-110 shadow-md"
                        title="Edit Reel"
                      >
                        <Edit className="w-4 h-4 drop-shadow-md" />
                      </button>
                      <button 
                        onClick={() => setReelToDelete(reel)}
                        className="p-1.5 bg-black/60 text-white hover:text-red-400 rounded-full hover:bg-black/80 backdrop-blur-sm transition hover:scale-110 shadow-md"
                        title="Delete Reel"
                      >
                        <Trash2 className="w-4 h-4 drop-shadow-md" />
                      </button>
                    </div>
                  </div>
                  <div className="p-3 border-t border-slate-100">
                    <h3 className="font-bold text-slate-800 line-clamp-1 text-sm">{reel.title}</h3>
                    <p className="text-slate-500 text-xs mt-1 line-clamp-2">{reel.description}</p>
                    {reel.courseLink && reel.courseLink.trim() ? (
                      <a href={reel.courseLink} target="_blank" rel="noreferrer" className="mt-3 flex items-center gap-1.5 text-xs font-bold text-indigo-600 bg-indigo-50 px-2.5 py-1.5 rounded-md w-fit hover:bg-indigo-100 transition">
                        {renderIconComponent(reel.ctaIcon || getDefaultIcon(reel.courseLink), "w-3 h-3")}
                        <span className="line-clamp-1">{reel.ctaLabel || getDefaultLabel(reel.courseLink)}</span>
                      </a>
                    ) : (
                      <span className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 bg-slate-100 px-2.5 py-1.5 rounded-md w-fit">
                        No CTA Button
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {reelToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white rounded-3xl p-6 md:p-8 max-w-md w-full shadow-2xl border border-slate-100">
            <h3 className="text-2xl font-black text-slate-900 mb-2">Delete Reel?</h3>
            <p className="text-slate-500 mb-6 font-medium">
              Are you sure you want to delete <span className="text-slate-800 font-bold">"{reelToDelete.title}"</span>? This action cannot be undone and it will be immediately removed from the marketing website.
            </p>
            <div className="flex items-center justify-end gap-3">
              <button 
                onClick={() => setReelToDelete(null)}
                disabled={isDeleting}
                className="px-5 py-2.5 text-slate-500 hover:text-slate-700 hover:bg-slate-100 font-bold rounded-xl transition"
              >
                Cancel
              </button>
              <button 
                onClick={confirmDelete}
                disabled={isDeleting}
                className="px-5 py-2.5 bg-red-500 hover:bg-red-600 text-white font-bold rounded-xl shadow-md transition flex items-center gap-2 disabled:opacity-50"
              >
                {isDeleting ? "Deleting..." : "Yes, Delete It"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Reel Modal */}
      {reelToEdit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white rounded-3xl p-6 md:p-8 max-w-md w-full shadow-2xl border border-slate-100">
            <h3 className="text-2xl font-black text-slate-900 mb-6 flex items-center gap-2">
              <Edit className="w-6 h-6 text-indigo-500" /> Edit Reel
            </h3>
            <form onSubmit={confirmEdit} className="space-y-4">
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-2">Name of Reel</label>
                <input 
                  type="text" 
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium text-slate-800"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  placeholder="Name of Reel"
                  required
                />
              </div>
              
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-2">Description</label>
                <textarea 
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium text-slate-800"
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  rows={3}
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-700 mb-2">
                  Course Link / CTA URL <span className="text-slate-400 font-normal text-xs">(Optional - leave empty to hide button)</span>
                </label>
                <input 
                  type="url" 
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium text-slate-800"
                  value={editCourseLink}
                  onChange={(e) => setEditCourseLink(e.target.value)}
                  placeholder="e.g. https://prepassist.in or https://learn.prepassist.in/purchase-courses"
                />
              </div>

              {editCourseLink.trim() && (
                <div className="p-4 bg-indigo-50/60 border border-indigo-100 rounded-2xl space-y-3 animate-in fade-in">
                  <div className="text-xs font-bold text-indigo-900 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-indigo-600" /> CTA Button Customization
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Button Text <span className="text-slate-400 font-normal">(Optional)</span>
                      </label>
                      <input
                        type="text"
                        className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium text-slate-800 shadow-sm"
                        value={editCtaLabel}
                        onChange={(e) => setEditCtaLabel(e.target.value)}
                        placeholder={getDefaultLabel(editCourseLink)}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Button Icon <span className="text-slate-400 font-normal">(Optional)</span>
                      </label>
                      <div className="relative">
                        <select
                          value={editCtaIcon}
                          onChange={(e) => setEditCtaIcon(e.target.value)}
                          className="w-full bg-white border border-slate-200 rounded-xl pl-8 pr-6 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium text-slate-800 shadow-sm appearance-none cursor-pointer"
                        >
                          <option value="">Auto ({getDefaultIcon(editCourseLink)})</option>
                          {ICON_OPTIONS.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        <div className="absolute left-2.5 top-2.5 pointer-events-none text-indigo-600">
                          {renderIconComponent(editCtaIcon || getDefaultIcon(editCourseLink), "w-3.5 h-3.5")}
                        </div>
                        <ChevronDown className="absolute right-2.5 top-2.5 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                      </div>
                    </div>
                  </div>
                  {/* Live Preview Badge */}
                  <div className="pt-1 flex items-center gap-2">
                    <span className="text-[11px] font-semibold text-slate-500">Preview:</span>
                    <div className="px-3 py-1 bg-indigo-600 text-white rounded-lg text-xs font-bold inline-flex items-center gap-1.5 shadow-sm">
                      {renderIconComponent(editCtaIcon || getDefaultIcon(editCourseLink), "w-3.5 h-3.5")}
                      <span>{editCtaLabel.trim() || getDefaultLabel(editCourseLink)}</span>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-4">
                <button 
                  type="button"
                  onClick={() => setReelToEdit(null)}
                  disabled={isEditing}
                  className="px-5 py-2.5 text-slate-500 hover:text-slate-700 hover:bg-slate-100 font-bold rounded-xl transition"
                >
                  Cancel
                </button>
                <button 
                  type="submit"
                  disabled={isEditing}
                  className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-md transition flex items-center gap-2 disabled:opacity-50"
                >
                  {isEditing ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <style dangerouslySetInnerHTML={{__html: `
        .hide-scrollbar::-webkit-scrollbar {
          display: none;
        }
        .hide-scrollbar {
          -ms-overflow-style: none;
          scrollbar-width: none;
        }
      `}} />
          {/* Video Preview Modal */}
      {previewReel && (
        <div 
          className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => setPreviewReel(null)}
        >
          <div 
            className="bg-slate-900 border border-slate-700 rounded-3xl overflow-hidden max-w-sm w-full shadow-2xl relative"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-white text-base line-clamp-1">{previewReel.title}</h3>
                <p className="text-slate-400 text-xs line-clamp-1">{previewReel.description}</p>
              </div>
              <button 
                onClick={() => setPreviewReel(null)}
                className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center transition"
              >
                ✕
              </button>
            </div>
            <div className="aspect-[9/16] bg-black relative">
              {previewReel.playbackId ? (
                <MuxVideo
                  playbackId={previewReel.playbackId}
                  poster={`https://image.mux.com/${previewReel.playbackId}/thumbnail.png?time=1`}
                  className="w-full h-full object-cover"
                  controls
                  autoPlay
                  playsInline
                />
              ) : (
                <video 
                  src={previewReel.videoUrl} 
                  className="w-full h-full object-cover"
                  controls
                  autoPlay
                  playsInline
                />
              )}
            </div>
          </div>
        </div>
      )}

</div>
  );
}
