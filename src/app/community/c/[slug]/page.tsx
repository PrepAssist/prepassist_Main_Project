"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  BookMarked,
  Check,
  Crown,
  FileText,
  Loader2,
  PenSquare,
  Pin,
  Settings,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { getAuthToken } from "@/lib/auth";
import {
  GS_TAGS,
  PRESET_COVERS,
  formatCompactCount,
  safeJson,
  type CommunityChannel,
  type CommunityPost,
  type GsTag,
} from "@/lib/community/types";
import PostCard from "@/components/community/PostCard";
import ReportModal from "@/components/community/ReportModal";
import DeleteConfirmModal from "@/components/community/DeleteConfirmModal";

export default function ChannelDetailPage() {
  const params = useParams();
  const router = useRouter();
  const slug = String(params?.slug || "");

  const [channel, setChannel] = useState<CommunityChannel | null>(null);
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [isOwner, setIsOwner] = useState(false);
  const [isMod, setIsMod] = useState(false);
  const [ownerPlanActive, setOwnerPlanActive] = useState(true);

  const [tab, setTab] = useState<"posts" | "about">("posts");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [subBusy, setSubBusy] = useState(false);
  const [reportTarget, setReportTarget] = useState<CommunityPost | null>(null);

  // Manage Channel modal state
  const [showManage, setShowManage] = useState(false);
  const [editName, setEditName] = useState("");
  const [editTagline, setEditTagline] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editGsFocus, setEditGsFocus] = useState<GsTag[]>(["GS2"]);
  const [editBannerUrl, setEditBannerUrl] = useState<string>(PRESET_COVERS[0].url);
  const [editAvatarUrl, setEditAvatarUrl] = useState<string>("");
  const [uploadingMedia, setUploadingMedia] = useState<"avatar" | "banner" | null>(null);
  const [editPinnedId, setEditPinnedId] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [manageError, setManageError] = useState<string | null>(null);

  const loadChannel = useCallback(async () => {
    if (!slug) return;
    setLoading(true);
    setError(null);
    try {
      const token = await getAuthToken();
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch(`/api/community/channels/${encodeURIComponent(slug)}`, { headers });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "Channel not found.");

      const ch: CommunityChannel = data.channel;
      setChannel(ch);
      setPosts(Array.isArray(data.posts) ? data.posts : []);
      setIsOwner(Boolean(data.is_owner));
      setIsMod(Boolean(data.is_moderator));
      setOwnerPlanActive(Boolean(data.owner_plan_active));

      setEditName(ch.name);
      setEditTagline(ch.tagline);
      setEditDesc(ch.description || "");
      setEditGsFocus(Array.isArray(ch.gs_focus) && ch.gs_focus.length ? ch.gs_focus : ["GS2"]);
      setEditBannerUrl(ch.banner_url || PRESET_COVERS[0].url);
      setEditAvatarUrl(ch.avatar_url || "");
      setEditPinnedId(ch.pinned_post_id || "");
    } catch (err: any) {
      setError(err?.message || "Failed to load channel.");
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    loadChannel();
  }, [loadChannel]);

  const handleToggleSubscribe = async () => {
    if (!channel) return;
    setSubBusy(true);
    setError(null);
    try {
      const token = await getAuthToken();
      if (!token) {
        setError("Please sign in to subscribe.");
        return;
      }
      const res = await fetch(
        `/api/community/channels/${encodeURIComponent(channel.slug)}/subscribe`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "Could not update subscription.");
      setChannel((prev) =>
        prev
          ? {
              ...prev,
              viewer_is_subscribed: data.subscribed,
              subscriber_count: data.subscriber_count,
            }
          : prev
      );
    } catch (err: any) {
      setError(err?.message || "Subscription update failed.");
    } finally {
      setSubBusy(false);
    }
  };

  const handleUploadChannelImage = async (kind: "avatar" | "banner", file: File) => {
    setManageError(null);
    setUploadingMedia(kind);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error("Please sign in.");
      const form = new FormData();
      form.append("image", file);
      form.append("rights_confirmed", "true");
      const res = await fetch("/api/community/upload-cover", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "Image upload failed.");
      const url = data.url || data.cover_image_url;
      if (!url) throw new Error("Upload succeeded without image URL.");
      if (kind === "avatar") {
        setEditAvatarUrl(url);
      } else {
        setEditBannerUrl(url);
      }
    } catch (err: any) {
      setManageError(err?.message || "Could not upload image.");
    } finally {
      setUploadingMedia(null);
    }
  };

  const handleSaveChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!channel) return;
    setManageError(null);
    setSaving(true);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error("Please sign in.");
      const res = await fetch(`/api/community/channels/${encodeURIComponent(channel.slug)}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: editName.trim(),
          tagline: editTagline.trim(),
          description: editDesc.trim(),
          gs_focus: editGsFocus,
          banner_url: editBannerUrl,
          avatar_url: editAvatarUrl,
          pinned_post_id: editPinnedId || "",
        }),
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "Could not update channel.");
      setShowManage(false);
      await loadChannel();
    } catch (err: any) {
      setManageError(err?.message || "Update failed.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteChannel = async () => {
    if (!channel) return;
    const token = await getAuthToken();
    if (!token) throw new Error("Please sign in.");
    const res = await fetch(`/api/community/channels/${encodeURIComponent(channel.slug)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      const d = await safeJson(res).catch(() => ({}));
      throw new Error(d?.error || "Could not remove channel.");
    }
    router.push("/community/channels");
  };

  const handleSimplePostAction = async (
    endpoint: string,
    payload: Record<string, any>,
    apply: (data: any) => void
  ) => {
    const token = await getAuthToken();
    if (!token) {
      setError("Please sign in to interact with posts.");
      return;
    }
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const data = await safeJson(res);
    if (res.ok) {
      apply(data);
    } else {
      setError(data?.error || "Action failed. Please try again.");
    }
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-16 flex items-center justify-center gap-2 text-[#57534E] text-sm">
        <Loader2 className="w-5 h-5 animate-spin text-[#C2410C]" /> Loading channel...
      </div>
    );
  }

  if (!channel) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-4">
        <div className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] p-8 text-center space-y-3">
          <BookMarked className="w-8 h-8 text-[#C2410C] mx-auto" />
          <h1 className="text-lg font-bold text-[#1A1917]">{error || "Channel not found"}</h1>
          <Link
            href="/community/channels"
            className="!min-h-[38px] px-4 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white text-xs font-semibold"
          >
            Browse Channels
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/community/channels"
          className="!min-h-[34px] px-3 rounded-lg bg-[#F3EEE5] hover:bg-[#EAE2D6] border border-[#E5DFD3] text-[#44403C] text-xs font-semibold gap-1.5"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> All Channels
        </Link>

        {(isOwner || isMod) && (
          <div className="flex items-center gap-2">
            {isOwner && ownerPlanActive && (
              <>
                <Link
                  href={`/community/new?channel=${encodeURIComponent(channel.slug)}`}
                  className="!min-h-[34px] px-3.5 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white text-xs font-semibold gap-1.5"
                >
                  <PenSquare className="w-3.5 h-3.5" /> New Post
                </Link>
                <Link
                  href={`/community/c/${encodeURIComponent(channel.slug)}/settings`}
                  className="!min-h-[34px] px-3 rounded-lg bg-[#FFFFFF] hover:bg-[#F3EEE5] border border-[#E5DFD3] text-[#1A1917] text-xs font-semibold gap-1.5"
                >
                  <Settings className="w-3.5 h-3.5" /> Settings
                </Link>
              </>
            )}
            <button
              type="button"
              onClick={() => setShowDeleteModal(true)}
              className="!min-h-[34px] px-3 rounded-lg bg-[#F3EEE5] hover:bg-[#FFF1F2] border border-[#E5DFD3] hover:border-[#FECDD3] text-[#57534E] hover:text-[#9F1239] text-xs font-semibold gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" /> Delete
            </button>
          </div>
        )}
      </div>

      {/* Owner Expiry Read-Only Banner */}
      {isOwner && !ownerPlanActive && (
        <div className="rounded-xl bg-[#FFFBEB] border border-[#FCD34D] p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-xs font-bold text-[#92400E] inline-flex items-center gap-1.5">
              <Crown className="w-4 h-4" /> Channel is in read-only mode
            </p>
            <p className="text-xs text-[#78350F]">
              Your Ultimate plan has expired. Existing posts and subscribers stay intact — renew to edit or publish new posts.
            </p>
          </div>
          <Link
            href="/pricing"
            className="!min-h-[34px] px-4 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white text-xs font-semibold shrink-0"
          >
            Renew Ultimate
          </Link>
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-[#FFF1F2] border border-[#FECDD3] p-3.5 text-xs text-[#9F1239] font-semibold">
          {error}
        </div>
      )}

      {/* Publication Header Card */}
      <div className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] overflow-hidden">
        <div className="relative h-36 sm:h-44 w-full bg-[#F3EEE5] overflow-visible">
          <img
            src={channel.banner_url || PRESET_COVERS[0].url}
            alt={channel.name}
            onError={(e) => {
              const img = e.currentTarget;
              if (!img.src.endsWith(PRESET_COVERS[0].url)) {
                img.src = PRESET_COVERS[0].url;
              }
            }}
            className="w-full h-full object-cover"
          />
          <div className="absolute -bottom-8 left-5 sm:left-6 w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-2xl overflow-hidden border-4 border-[#FFFFFF] bg-[#FFEFE7] shadow-sm flex items-center justify-center">
            {channel.avatar_url ? (
              <img
                src={channel.avatar_url}
                alt={`${channel.name} profile`}
                onError={(e) => {
                  e.currentTarget.style.display = "none";
                }}
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="text-2xl font-bold text-[#FF6719]">
                {channel.name.slice(0, 1).toUpperCase()}
              </span>
            )}
          </div>
        </div>
        <div className="px-5 sm:px-6 pt-11 pb-5 sm:pb-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <h1 className="text-2xl sm:text-3xl font-bold text-[#1A1917] tracking-tight">
                {channel.name}
              </h1>
              <p className="text-xs text-[#6B645C]">
                @{channel.slug} · Curated by{" "}
                <Link
                  href={`/community/u/${encodeURIComponent(channel.owner_handle)}`}
                  className="!min-h-0 font-semibold text-[#C2410C] hover:underline"
                >
                  @{channel.owner_handle}
                </Link>
              </p>
            </div>

            {!isOwner && (
              <button
                type="button"
                disabled={subBusy}
                onClick={handleToggleSubscribe}
                className={`!min-h-[40px] px-5 rounded-full text-xs font-semibold border transition-colors gap-1.5 ${
                  channel.viewer_is_subscribed
                    ? "bg-[#F3EEE5] border-[#DBD3C5] text-[#57534E] hover:text-[#1A1917]"
                    : "bg-[#C2410C] hover:bg-[#9A3412] border-[#C2410C] text-white"
                }`}
              >
                {channel.viewer_is_subscribed ? (
                  <>
                    <Check className="w-4 h-4" /> Subscribed
                  </>
                ) : (
                  "Subscribe"
                )}
              </button>
            )}
          </div>

          <p className="text-sm text-[#57534E] leading-relaxed">{channel.tagline}</p>

          <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-[#6B645C]">
            <span className="inline-flex items-center gap-1.5">
              <Users className="w-4 h-4" /> {formatCompactCount(channel.subscriber_count)} subscribers
            </span>
            <span className="inline-flex items-center gap-1.5">
              <FileText className="w-4 h-4" /> {formatCompactCount(channel.post_count)} posts
            </span>
            <div className="flex flex-wrap gap-1.5 ml-auto">
              {(channel.gs_focus || []).map((t) => (
                <span
                  key={t}
                  className="px-2.5 py-0.5 rounded-full bg-[#F3EEE5] border border-[#E5DFD3] text-[10px] font-bold text-[#57534E]"
                >
                  {t}
                </span>
              ))}
            </div>
          </div>

          {/* Substack-style tabs */}
          <div className="flex gap-1 pt-2 border-t border-[#E5DFD3]">
            <button
              type="button"
              onClick={() => setTab("posts")}
              className={`!min-h-[34px] px-4 rounded-lg text-xs font-semibold ${
                tab === "posts"
                  ? "bg-[#FFF1EB] text-[#C2410C]"
                  : "text-[#57534E] hover:text-[#1A1917] hover:bg-[#FAF7F2]"
              }`}
            >
              Posts ({posts.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("about")}
              className={`!min-h-[34px] px-4 rounded-lg text-xs font-semibold ${
                tab === "about"
                  ? "bg-[#FFF1EB] text-[#C2410C]"
                  : "text-[#57534E] hover:text-[#1A1917] hover:bg-[#FAF7F2]"
              }`}
            >
              About
            </button>
          </div>
        </div>
      </div>

      {/* Tab Content */}
      {tab === "posts" ? (
        posts.length === 0 ? (
          <div className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] p-12 text-center space-y-2">
            <FileText className="w-7 h-7 text-[#6B645C] mx-auto" />
            <p className="text-sm font-semibold text-[#1A1917]">No posts published yet</p>
            <p className="text-xs text-[#6B645C]">
              Subscribe to stay updated when new briefs drop here.
            </p>
          </div>
        ) : (
          <div className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] divide-y divide-[#E5DFD3] overflow-hidden">
            {posts.map((post) => (
              <div key={post.id}>
                {channel.pinned_post_id === post.id && (
                  <div className="px-4 sm:px-5 pt-3 text-[11px] font-bold text-[#B45309] inline-flex items-center gap-1">
                    <Pin className="w-3 h-3" /> Pinned Welcome Post
                  </div>
                )}
                <PostCard
                  post={post}
                  currentUserId={isOwner ? post.author_id : null}
                  isModerator={isMod}
                  onToggleUpvote={(id) =>
                    handleSimplePostAction(
                      "/api/community/upvote",
                      { entity_type: "post", entity_id: id },
                      (d) =>
                        setPosts((prev) =>
                          prev.map((p) =>
                            p.id === id
                              ? { ...p, viewer_has_upvoted: d.upvoted, upvote_count: d.upvote_count }
                              : p
                          )
                        )
                    )
                  }
                  onToggleBookmark={(id) =>
                    handleSimplePostAction("/api/community/bookmark", { post_id: id }, (d) =>
                      setPosts((prev) =>
                        prev.map((p) =>
                          p.id === id ? { ...p, viewer_has_bookmarked: d.bookmarked } : p
                        )
                      )
                    )
                  }
                  onToggleRestack={(id) =>
                    handleSimplePostAction("/api/community/restack", { post_id: id }, (d) =>
                      setPosts((prev) =>
                        prev.map((p) =>
                          p.id === id
                            ? {
                                ...p,
                                viewer_has_restacked: d.restacked,
                                restack_count: d.restack_count,
                              }
                            : p
                        )
                      )
                    )
                  }
                  onToggleFollow={(authorId) =>
                    handleSimplePostAction(
                      "/api/community/follow",
                      { target_user_id: authorId },
                      (d) =>
                        setPosts((prev) =>
                          prev.map((p) =>
                            p.author_id === authorId
                              ? { ...p, viewer_is_following_author: d.following }
                              : p
                          )
                        )
                    )
                  }
                  onTagClick={(tag) => router.push(`/community?tag=${encodeURIComponent(tag)}`)}
                  onReport={(p) => setReportTarget(p)}
                />
              </div>
            ))}
          </div>
        )
      ) : (
        <div className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] p-6 space-y-4">
          <h2 className="text-base font-bold text-[#1A1917]">About {channel.name}</h2>
          <p className="text-sm text-[#44403C] whitespace-pre-wrap leading-relaxed">
            {channel.description || channel.tagline}
          </p>
          <div className="pt-3 border-t border-[#E5DFD3] text-xs text-[#6B645C] space-y-1">
            <p>
              Curated by{" "}
              <Link
                href={`/community/u/${encodeURIComponent(channel.owner_handle)}`}
                className="!min-h-0 font-semibold text-[#C2410C] hover:underline"
              >
                @{channel.owner_handle}
              </Link>
            </p>
            <p>All content follows Community Hub copyright and moderation guidelines.</p>
          </div>
        </div>
      )}

      {/* Manage Channel Modal */}
      {showManage && (
        <div
          className="fixed inset-0 z-[120] bg-[#1A1917]/40 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowManage(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-[#FFFFFF] border border-[#E5DFD3] shadow-lg overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#E5DFD3] flex items-center justify-between">
              <h2 className="text-base font-bold text-[#1A1917]">Manage Channel</h2>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setShowManage(false)}
                className="!min-h-[32px] !min-w-[32px] rounded-lg hover:bg-[#F3EEE5] text-[#57534E]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveChannel} className="p-5 space-y-4 overflow-y-auto">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#57534E]">Channel Name</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={60}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full rounded-lg bg-[#F3EEE5] border border-[#E5DFD3] px-3.5 py-2 text-sm text-[#1A1917] focus:outline-none focus:border-[#FF6719]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#57534E]">Tagline</label>
                <input
                  type="text"
                  required
                  minLength={10}
                  maxLength={220}
                  value={editTagline}
                  onChange={(e) => setEditTagline(e.target.value)}
                  className="w-full rounded-lg bg-[#F3EEE5] border border-[#E5DFD3] px-3.5 py-2 text-sm text-[#1A1917] focus:outline-none focus:border-[#FF6719]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#57534E]">About Description</label>
                <textarea
                  rows={3}
                  maxLength={1500}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="w-full rounded-lg bg-[#F3EEE5] border border-[#E5DFD3] px-3.5 py-2 text-sm text-[#1A1917] focus:outline-none focus:border-[#FF6719]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#57534E]">GS Focus (up to 3)</label>
                <div className="flex flex-wrap gap-1.5">
                  {GS_TAGS.map((tag) => {
                    const active = editGsFocus.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() =>
                          setEditGsFocus((prev) =>
                            prev.includes(tag)
                              ? prev.length > 1
                                ? prev.filter((t) => t !== tag)
                                : prev
                              : prev.length >= 3
                              ? [...prev.slice(1), tag]
                              : [...prev, tag]
                          )
                        }
                        className={`!min-h-[30px] px-3 rounded-full text-xs font-semibold border ${
                          active
                            ? "bg-[#C2410C] border-[#C2410C] text-white"
                            : "bg-[#FFFFFF] border-[#E5DFD3] text-[#57534E]"
                        }`}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-xs font-semibold text-[#57534E]">
                  Channel Profile Image
                </label>
                <div className="flex items-center gap-3">
                  <div className="w-14 h-14 rounded-xl overflow-hidden border border-[#E5DFD3] bg-[#FFEFE7] flex items-center justify-center shrink-0">
                    {editAvatarUrl ? (
                      <img
                        src={editAvatarUrl}
                        alt="Channel profile preview"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-lg font-bold text-[#FF6719]">
                        {(editName || channel.name || "C").slice(0, 1).toUpperCase()}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="cursor-pointer inline-flex items-center min-h-[34px] px-3 rounded-lg bg-[#F3EEE5] hover:bg-[#EAE2D6] border border-[#E5DFD3] text-xs font-semibold text-[#1A1917]">
                      {uploadingMedia === "avatar" ? "Uploading..." : "Upload Profile Image"}
                      <input
                        type="file"
                        accept="image/*"
                        className="sr-only"
                        disabled={uploadingMedia !== null}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleUploadChannelImage("avatar", f);
                          e.currentTarget.value = "";
                        }}
                      />
                    </label>
                    {editAvatarUrl && (
                      <button
                        type="button"
                        onClick={() => setEditAvatarUrl("")}
                        className="!min-h-[34px] px-2.5 rounded-lg text-xs font-semibold text-[#9F1239] hover:bg-[#FFF1F2]"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[#57534E]">
                    Cover Image / Banner
                  </label>
                  <label className="cursor-pointer inline-flex items-center min-h-[30px] px-2.5 rounded-lg bg-[#F3EEE5] hover:bg-[#EAE2D6] border border-[#E5DFD3] text-[11px] font-semibold text-[#1A1917]">
                    {uploadingMedia === "banner" ? "Uploading..." : "Upload Cover"}
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      disabled={uploadingMedia !== null}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUploadChannelImage("banner", f);
                        e.currentTarget.value = "";
                      }}
                    />
                  </label>
                </div>
                <div className="h-20 w-full rounded-xl overflow-hidden border border-[#E5DFD3] bg-[#F3EEE5]">
                  <img
                    src={editBannerUrl || PRESET_COVERS[0].url}
                    alt="Channel cover preview"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {PRESET_COVERS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setEditBannerUrl(c.url)}
                      className={`!block !min-h-0 rounded-lg overflow-hidden border ${
                        editBannerUrl === c.url
                          ? "border-[#FF6719] ring-2 ring-[#FF6719]/25"
                          : "border-[#E5DFD3]"
                      }`}
                    >
                      <img src={c.url} alt={c.label} className="w-full h-12 object-cover" />
                    </button>
                  ))}
                </div>
              </div>
              {posts.length > 0 && (
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[#57534E]">
                    Pinned Welcome Post
                  </label>
                  <select
                    value={editPinnedId}
                    onChange={(e) => setEditPinnedId(e.target.value)}
                    className="w-full rounded-lg bg-[#F3EEE5] border border-[#E5DFD3] px-3 py-2 text-xs text-[#1A1917] focus:outline-none focus:border-[#FF6719]"
                  >
                    <option value="">None</option>
                    {posts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {manageError && (
                <div className="rounded-lg bg-[#FFF1F2] border border-[#FECDD3] p-3 text-xs text-[#9F1239]">
                  {manageError}
                </div>
              )}

              <button
                type="submit"
                disabled={saving}
                className="w-full rounded-lg bg-[#C2410C] hover:bg-[#9A3412] disabled:opacity-50 text-white font-semibold text-sm py-2.5 gap-2"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                Save Changes
              </button>
            </form>
          </div>
        </div>
      )}

      {reportTarget && (
        <ReportModal
          open={Boolean(reportTarget)}
          onClose={() => setReportTarget(null)}
          entityType="post"
          entityId={reportTarget.id}
          entityLabel={reportTarget.title}
        />
      )}

      <DeleteConfirmModal
        open={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        title={channel.name}
        entityLabel="channel"
        onConfirm={handleDeleteChannel}
      />
    </div>
  );
}
