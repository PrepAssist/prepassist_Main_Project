"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowBigUp,
  MessageSquare,
  Repeat2,
  BookOpen,
  Bookmark,
  Share2,
  Eye,
  Lock,
  Globe,
  ImageOff,
  Check,
  ExternalLink,
  Flag,
  Pin,
  Trash2,
  CornerDownRight,
  Clock,
  Loader2,
  Send,
  VolumeX,
  CheckCircle2,
  HelpCircle,
  Layers,
  Sparkles,
  FileEdit,
  X,
  Link2,
} from "lucide-react";
import { getAuthToken } from "@/lib/auth";
import {
  GS_TAG_STYLES,
  estimateReadTimeMinutes,
  formatCompactCount,
  formatRelativeTime,
  getGsTagLabel,
  safeExternalUrl,
  safeJson,
  type CommunityComment,
  type CommunityPost,
  type ResolvedResourceCard,
} from "@/lib/community/types";
import ReportModal from "@/components/community/ReportModal";
import DeleteConfirmModal from "@/components/community/DeleteConfirmModal";

export default function CommunityPostDetailPage() {
  const params = useParams();
  const router = useRouter();
  const postId = String(params?.id || "");

  const [post, setPost] = useState<CommunityPost | null>(null);
  const [comments, setComments] = useState<CommunityComment[]>([]);
  const [pinnedResources, setPinnedResources] = useState<ResolvedResourceCard[]>([]);
  const [relatedPosts, setRelatedPosts] = useState<ResolvedResourceCard[]>([]);
  const [citedByPosts, setCitedByPosts] = useState<ResolvedResourceCard[]>([]);
  const [showCitedBy, setShowCitedBy] = useState(false);
  const [showImageLightbox, setShowImageLightbox] = useState(false);
  const [isAuthor, setIsAuthor] = useState(false);
  const [isMod, setIsMod] = useState(false);
  const [canDelete, setCanDelete] = useState(false);
  const [visibilityBusy, setVisibilityBusy] = useState(false);
  const [viewerUid, setViewerUid] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [commentBody, setCommentBody] = useState("");
  const [inlineReplyTarget, setInlineReplyTarget] = useState<{
    targetId: string;
    rootId: string;
    handle: string;
  } | null>(null);
  const [inlineReplyBody, setInlineReplyBody] = useState("");
  const [commentSort, setCommentSort] = useState<"top" | "newest">("top");
  const [collapsedThreads, setCollapsedThreads] = useState<Record<string, boolean>>({});
  const [postingComment, setPostingComment] = useState(false);
  const [commentNotice, setCommentNotice] = useState<string | null>(null);
  const [modBusy, setModBusy] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);

  const [reportState, setReportState] = useState<{
    open: boolean;
    entityType: "post" | "comment";
    entityId: string;
    label?: string;
  }>({ open: false, entityType: "post", entityId: "" });

  const loadPost = useCallback(async (silent = false) => {
    if (!postId) return;
    if (!silent) setLoading(true);
    setError(null);
    try {
      const token = await getAuthToken();
      if (token) {
        try {
          const b64 = (token.split(".")[1] || "").replace(/-/g, "+").replace(/_/g, "/");
          const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
          const payload = JSON.parse(atob(padded));
          if (payload?.user_id || payload?.sub) {
            setViewerUid(payload.user_id || payload.sub);
          }
        } catch {
          // ignore
        }
      }
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch(`/api/community/posts/${postId}`, { headers });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "Could not load post.");
      setPost(data.post);
      setComments(data.comments || []);
      setPinnedResources(Array.isArray(data.resolved_pinned_resources) ? data.resolved_pinned_resources : []);
      setRelatedPosts(Array.isArray(data.resolved_related_posts) ? data.resolved_related_posts : []);
      setCitedByPosts(Array.isArray(data.cited_by_posts) ? data.cited_by_posts : []);
      setIsAuthor(Boolean(data.is_author));
      setIsMod(Boolean(data.is_moderator));
      setCanDelete(Boolean(data.can_delete));
    } catch (err: any) {
      setError(err?.message || "Failed to load post.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [postId]);

  useEffect(() => {
    loadPost();
  }, [loadPost]);

  // Close image lightbox on Escape regardless of focus target
  useEffect(() => {
    if (!showImageLightbox) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowImageLightbox(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showImageLightbox]);

  // Record a view once per browser session for this post (mark only after success)
  useEffect(() => {
    if (!postId || typeof window === "undefined") return;
    const key = `community_viewed_${postId}`;
    if (sessionStorage.getItem(key)) return;
    fetch("/api/community/view", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ post_id: postId }),
    })
      .then(async (r) => {
        if (!r.ok) return;
        const d = await safeJson(r).catch(() => null);
        if (d?.success) {
          sessionStorage.setItem(key, "1");
          if (typeof d.view_count === "number") {
            setPost((prev) => (prev ? { ...prev, view_count: d.view_count } : prev));
          }
        }
      })
      .catch(() => {});
  }, [postId]);

  const handleTogglePostUpvote = async () => {
    if (!post) return;
    try {
      const token = await getAuthToken();
      if (!token) {
        setError("Please sign in to upvote.");
        return;
      }

      const res = await fetch("/api/community/upvote", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ entity_type: "post", entity_id: post.id }),
      });
      const data = await safeJson(res).catch(() => null);
      if (res.ok && data) {
        setPost((prev) =>
          prev
            ? {
                ...prev,
                viewer_has_upvoted: data.upvoted,
                upvote_count: data.upvote_count,
              }
            : prev
        );
      } else {
        setError(data?.error || "Could not update upvote.");
      }
    } catch {
      setError("Could not update upvote.");
    }
  };

  const handleTogglePostBookmark = async () => {
    if (!post) return;
    try {
      const token = await getAuthToken();
      if (!token) {
        setError("Please sign in to save briefs.");
        return;
      }
      const res = await fetch("/api/community/bookmark", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ post_id: post.id }),
      });
      const data = await safeJson(res).catch(() => null);
      if (res.ok && data) {
        setPost((prev) =>
          prev ? { ...prev, viewer_has_bookmarked: data.bookmarked } : prev
        );
      } else {
        setError(data?.error || "Could not update bookmark.");
      }
    } catch {
      setError("Could not update bookmark.");
    }
  };

  const handleTogglePostRestack = async () => {
    if (!post) return;
    try {
      const token = await getAuthToken();
      if (!token) {
        setError("Please sign in to restack.");
        return;
      }
      const res = await fetch("/api/community/restack", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ post_id: post.id }),
      });
      const data = await safeJson(res).catch(() => null);
      if (res.ok && data) {
        setPost((prev) =>
          prev
            ? {
                ...prev,
                viewer_has_restacked: data.restacked,
                restack_count: data.restack_count,
              }
            : prev
        );
      } else {
        setError(data?.error || "Could not restack this brief.");
      }
    } catch {
      setError("Could not restack this brief.");
    }
  };

  const handleToggleFollowAuthor = async () => {
    if (!post) return;
    try {
      const token = await getAuthToken();
      if (!token) {
        setError("Please sign in to follow writers.");
        return;
      }
      const res = await fetch("/api/community/follow", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ target_user_id: post.author_id }),
      });
      const data = await safeJson(res).catch(() => null);
      if (res.ok && data) {
        setPost((prev) =>
          prev ? { ...prev, viewer_is_following_author: data.following } : prev
        );
      } else {
        setError(data?.error || "Could not update follow status.");
      }
    } catch {
      setError("Could not update follow status.");
    }
  };

  const handleSharePost = async () => {
    if (!post) return;
    const url = `${window.location.origin}/community/${post.id}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: post.title, url });
        return;
      }
    } catch {
      // fall through
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleToggleCommentUpvote = async (commentId: string) => {
    try {
      const token = await getAuthToken();
      if (!token) return;
      const res = await fetch("/api/community/upvote", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ entity_type: "comment", entity_id: commentId }),
      });
      const data = await safeJson(res).catch(() => null);
      if (!res.ok || !data) {
        setError(data?.error || "Could not update comment upvote.");
        return;
      }

      setComments((prev) =>
        prev.map((c) => {
          if (c.id === commentId) {
            return {
              ...c,
              viewer_has_upvoted: data.upvoted,
              upvote_count: data.upvote_count,
            };
          }
          return {
            ...c,
            replies: (c.replies || []).map((r) =>
              r.id === commentId
                ? {
                    ...r,
                    viewer_has_upvoted: data.upvoted,
                    upvote_count: data.upvote_count,
                  }
                : r
            ),
          };
        })
      );
    } catch {
      setError("Could not update comment upvote.");
    }
  };

  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!post || !commentBody.trim()) return;
    setPostingComment(true);
    setCommentNotice(null);
    setError(null);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error("Please sign in to post a comment.");

      const res = await fetch(`/api/community/posts/${post.id}/comments`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          body: commentBody.trim(),
          parent_id: null,
        }),
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "Failed to post comment.");

      setCommentBody("");
      setCommentNotice(data.flagged_for_review ? data.message : "Comment posted.");
      await loadPost(true);
    } catch (err: any) {
      setError(err?.message || "Could not post comment.");
    } finally {
      setPostingComment(false);
    }
  };

  const handleSubmitInlineReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!post || !inlineReplyTarget || !inlineReplyBody.trim()) return;
    setPostingComment(true);
    setCommentNotice(null);
    setError(null);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error("Please sign in to reply.");

      const res = await fetch(`/api/community/posts/${post.id}/comments`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          body: inlineReplyBody.trim(),
          parent_id: inlineReplyTarget.rootId,
        }),
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "Failed to post reply.");

      const rootId = inlineReplyTarget.rootId;
      setInlineReplyBody("");
      setInlineReplyTarget(null);
      setCollapsedThreads((prev) => ({ ...prev, [rootId]: false }));
      setCommentNotice(data.flagged_for_review ? data.message : "Reply posted.");
      await loadPost(true);
    } catch (err: any) {
      setError(err?.message || "Could not post reply.");
    } finally {
      setPostingComment(false);
    }
  };

  const sortedComments = [...comments].sort((a, b) => {
    if (commentSort === "top") {
      if ((b.upvote_count || 0) !== (a.upvote_count || 0)) {
        return (b.upvote_count || 0) - (a.upvote_count || 0);
      }
    }
    return (b.created_at_ms || 0) - (a.created_at_ms || 0);
  });

  const handleToggleVisibility = async () => {
    if (!post) return;
    const token = await getAuthToken();
    if (!token) return;
    const nextVisibility = post.visibility === "private" ? "public" : "private";
    setVisibilityBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/community/posts/${post.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ visibility: nextVisibility }),
      });
      const data = await safeJson(res).catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Could not update visibility.");
      setPost((prev) =>
        prev
          ? {
              ...prev,
              visibility: nextVisibility,
              ...(nextVisibility === "private" ? { is_pinned: false } : {}),
            }
          : prev
      );
    } catch (err: any) {
      setError(err?.message || "Could not update visibility.");
    } finally {
      setVisibilityBusy(false);
    }
  };

  const handleDeletePost = () => {
    if (!post) return;
    setShowDeleteModal(true);
  };

  const confirmDeletePost = async () => {
    if (!post) return;
    const token = await getAuthToken();
    if (!token) throw new Error("Please sign in to remove this post.");
    const res = await fetch(`/api/community/posts/${post.id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      const data = await safeJson(res).catch(() => ({}));
      throw new Error(data?.error || "Could not remove post.");
    }
    router.push("/community/my-posts");
  };

  const handleModAction = async (
    action: "pin_post" | "unpin_post" | "remove_post" | "mute_user" | "strip_cover",
    targetId: string
  ) => {
    const token = await getAuthToken();
    if (!token) return;
    setModBusy(true);
    try {
      const res = await fetch("/api/community/moderation", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action, target_id: targetId }),
      });
      if (res.ok) {
        if (action === "remove_post") {
          router.push("/community");
          return;
        }
        await loadPost(true);
      } else {
        const data = await safeJson(res).catch(() => ({}));
        setError(data?.error || "Moderation action failed.");
      }
    } finally {
      setModBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-12 flex items-center justify-center gap-2 text-[#57534E]">
        <Loader2 className="w-5 h-5 animate-spin text-[#FF6719]" />
        Loading brief...
      </div>
    );
  }

  if (error && !post) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12 space-y-4">
        <div className="rounded-2xl bg-[#FFF1F2] border border-[#FECDD3] p-6 text-[#9F1239] text-sm font-medium">
          {error}
        </div>
        <Link
          href="/community"
          className="rounded-xl bg-[#F3EEE5] hover:bg-[#EAE2D6] border border-[#E5DFD3] text-[#1A1917] font-bold text-sm px-4 py-2.5 gap-2"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Community
        </Link>
      </div>
    );
  }

  if (!post) return null;

  const tagStyle =
    GS_TAG_STYLES[post.gs_tag] ||
    "bg-[#FFF1EB] text-[#C2410C] border-[#FFD8C4]";

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/community"
          className="!min-h-[40px] rounded-xl bg-[#F3EEE5] hover:bg-[#EAE2D6] border border-[#E5DFD3] text-[#44403C] hover:text-[#1A1917] font-bold text-xs px-3.5 gap-1.5"
        >
          <ArrowLeft className="w-4 h-4" /> All Briefs
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          {isMod && (
            <>
              <button
                type="button"
                disabled={modBusy}
                onClick={() =>
                  handleModAction(
                    post.is_pinned ? "unpin_post" : "pin_post",
                    post.id
                  )
                }
                className="!min-h-[38px] rounded-xl bg-[#FFFBEB] hover:bg-[#FEF3C7] border border-[#FDE68A] text-[#92400E] font-bold text-xs px-3 gap-1.5"
              >
                <Pin className="w-3.5 h-3.5" />
                {post.is_pinned ? "Unpin" : "Pin"}
              </button>
              <button
                type="button"
                disabled={modBusy}
                onClick={() => handleModAction("mute_user", post.author_id)}
                className="!min-h-[38px] rounded-xl bg-[#FFF1F2] hover:bg-[#FFE4E6] border border-[#FECDD3] text-[#9F1239] font-bold text-xs px-3 gap-1.5"
              >
                <VolumeX className="w-3.5 h-3.5" /> Mute Author
              </button>
              {post.cover_type === "user_upload" && (
                <button
                  type="button"
                  disabled={modBusy}
                  onClick={() => handleModAction("strip_cover", post.id)}
                  className="!min-h-[38px] rounded-xl bg-[#FFFBEB] hover:bg-[#FEF3C7] border border-[#FDE68A] text-[#92400E] font-bold text-xs px-3 gap-1.5"
                  title="Replace uploaded cover with safe preset art"
                >
                  <ImageOff className="w-3.5 h-3.5" /> Strip Cover
                </button>
              )}
            </>
          )}

          {canDelete && (
            <>
              {post.status !== "draft" && !(post.visibility === "private" && isAuthor) && (
                <button
                  type="button"
                  disabled={visibilityBusy}
                  onClick={handleToggleVisibility}
                  className={`!min-h-[38px] rounded-xl border font-bold text-xs px-3 gap-1.5 transition-colors ${
 post.visibility === "private"
 ? "bg-[#FFFBEB] hover:bg-[#FEF3C7] border-[#FDE68A] text-[#92400E]"
 : "bg-[#F3EEE5] hover:bg-[#EAE2D6] border-[#E5DFD3] text-[#44403C] hover:text-[#1A1917]"
 }`}
                  title="Toggle Public / Private"
                >
                  {post.visibility === "private" ? (
                    <><Globe className="w-3.5 h-3.5" /> Make Public</>
                  ) : (
                    <><Lock className="w-3.5 h-3.5" /> Make Private</>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={handleDeletePost}
                className="!min-h-[38px] rounded-xl bg-[#F3EEE5] hover:bg-[#FFF1F2] border border-[#E5DFD3] hover:border-[#FECDD3] text-[#57534E] hover:text-[#9F1239] font-bold text-xs px-3 gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" /> Remove
              </button>
            </>
          )}

          {post.status !== "draft" && !isAuthor && (
            <button
              type="button"
              onClick={() =>
                setReportState({
                  open: true,
                  entityType: "post",
                  entityId: post.id,
                  label: post.title,
                })
              }
              className="!min-h-[38px] rounded-xl bg-[#F3EEE5] hover:bg-[#FFF1F2] border border-[#E5DFD3] hover:border-[#FECDD3] text-[#57534E] hover:text-[#9F1239] font-bold text-xs px-3 gap-1.5"
            >
              <Flag className="w-3.5 h-3.5" /> Report / Takedown
            </button>
          )}
        </div>
      </div>

      {post.status === "active" && post.visibility === "private" && isAuthor && (
        <div className="rounded-xl bg-[#FFFBEB] border border-[#FCD34D] p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-xs font-bold text-[#92400E] inline-flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" /> This post is Private
            </p>
            <p className="text-xs text-[#78350F]">
              Only you can see this post right now. Click Make Public to share it in the Community feed.
            </p>
          </div>
          <button
            type="button"
            disabled={visibilityBusy}
            onClick={handleToggleVisibility}
            className="!min-h-[36px] px-4 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] disabled:opacity-50 text-white text-xs font-semibold gap-1.5 shrink-0"
          >
            <Globe className="w-3.5 h-3.5" /> Make Public
          </button>
        </div>
      )}

      {post.status === "draft" && (
        <div className="rounded-xl bg-[#FFF1EB] border border-[#FFD8C4] p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-xs font-bold text-[#9A3412]">Private Draft</p>
            <p className="text-xs text-[#57534E]">
              Only you can see this draft. Continue editing to publish it to the feed.
            </p>
          </div>
          <Link
            href={`/community/new?edit=${encodeURIComponent(post.id)}`}
            className="!min-h-[36px] px-4 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white text-xs font-semibold gap-1.5"
          >
            <FileEdit className="w-3.5 h-3.5" /> Continue editing
          </Link>
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-[#FFF1F2] border border-[#FECDD3] p-3.5 flex items-center justify-between gap-3 text-xs text-[#9F1239] font-semibold">
          <span>{error}</span>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => setError(null)}
            className="!min-h-[24px] !min-w-[24px] rounded-md hover:bg-[#FFE4E6]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Post Article */}
      <article className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] overflow-hidden">
        {/* Thumbnail image in natural aspect ratio — click to expand full size */}
        <div className="w-full bg-[#FAFAFA] border-b border-[#EBEBEB] px-4 sm:px-8 pt-5 pb-4 flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={() => setShowImageLightbox(true)}
            aria-label="View full image"
            className="!block !min-h-0 group relative max-w-full rounded-xl overflow-hidden border border-[#EBEBEB] bg-[#FFFFFF] cursor-zoom-in focus:outline-none focus:ring-2 focus:ring-[#FF6719]/40"
          >
            <img
              src={post.cover_image_url || "/community-covers/parliament.svg"}
              alt={post.title}
              className="block max-w-full w-auto max-h-[360px] object-contain mx-auto transition-transform duration-200 group-hover:scale-[1.01]"
              onError={(e) => {
                const img = e.currentTarget;
                if (!img.src.endsWith("/community-covers/parliament.svg")) {
                  img.src = "/community-covers/parliament.svg";
                }
              }}
            />
          </button>
          <span className="text-[11px] text-[#777777]">
            Click image to view full size
          </span>
        </div>

        <div className="p-5 sm:p-8 space-y-6">
          {/* Quiet metadata badges cleanly below cover image */}
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`px-2.5 py-0.5 rounded-md text-xs font-semibold border ${tagStyle}`}
            >
              {getGsTagLabel(post.gs_tag)}
            </span>
            {post.is_pinned && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-medium bg-[#FFFBEB] text-[#92400E] border border-[#FDE68A]">
                <Pin className="w-3 h-3" /> Pinned
              </span>
            )}
            {post.visibility === "private" && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-medium bg-[#FFFBEB] text-[#92400E] border border-[#FDE68A]">
                <Lock className="w-3 h-3" /> Private
              </span>
            )}
            {post.status === "flagged" && (
              <span className="px-2.5 py-0.5 rounded-md text-xs font-medium bg-[#FFF1F2] text-[#9F1239] border border-rose-400/30">
                Under review
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 text-xs text-[#57534E]">
              <Link
                href={`/community/u/${encodeURIComponent(post.author_handle)}`}
                className="!min-h-0 w-9 h-9 rounded-full bg-[#FFF1EB] border border-[#FFD8C4] text-[#C2410C] text-xs font-bold shrink-0"
              >
                {(post.author_handle || "A").slice(0, 1).toUpperCase()}
              </Link>
              <div className="flex flex-col">
                <Link
                  href={`/community/u/${encodeURIComponent(post.author_handle)}`}
                  className="!min-h-0 font-semibold text-[#1A1917] hover:text-[#C2410C] text-sm"
                >
                  @{post.author_handle}
                </Link>
                <span className="inline-flex items-center gap-1.5 text-[11px] text-[#6B645C]">
                  <span>UPSC {post.author_target_year}</span>
                  <span>·</span>
                  <Clock className="w-3 h-3" />
                  <span>{formatRelativeTime(post.created_at)}</span>
                  <span>·</span>
                  <span>{estimateReadTimeMinutes(post)} min read</span>
                </span>
              </div>
            </div>

            {viewerUid !== post.author_id && (
              <button
                type="button"
                onClick={handleToggleFollowAuthor}
                className={`!min-h-[34px] px-4 rounded-full text-xs font-semibold border transition-colors ${
 post.viewer_is_following_author
 ? "bg-[#F3EEE5] border-[#DBD3C5] text-[#44403C] hover:text-[#1A1917]"
 : "bg-[#C2410C] hover:bg-[#9A3412] border-[#C2410C] text-white"
 }`}
              >
                {post.viewer_is_following_author ? "Following" : "Follow"}
              </button>
            )}
          </div>

          <h1 className="font-serif text-2xl sm:text-4xl font-bold text-[#1A1917] leading-[1.18] tracking-[-0.02em]">
            {post.title}
          </h1>

          {Array.isArray(post.tags) && post.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {post.tags.map((tag) => (
                <Link
                  key={tag}
                  href={`/community?tag=${encodeURIComponent(tag)}`}
                  className="!min-h-[26px] px-2.5 rounded-full bg-[#FFF1EB] hover:bg-[#FFE5D8] border border-[#FFD8C4] text-[#C2410C] text-xs font-medium"
                >
                  #{tag}
                </Link>
              ))}
            </div>
          )}

          <p className="text-base text-[#292524] leading-relaxed">
            {post.summary}
          </p>

          {/* 3 Key Takeaways */}
          {Array.isArray(post.takeaways_json) && post.takeaways_json.length > 0 && (
            <div className="rounded-2xl bg-[#F3EEE5] border border-[#E5DFD3] p-5 space-y-3">
              <h2 className="text-xs font-semibold text-[#C2410C]">
                Key Takeaways
              </h2>
              <ul className="space-y-2.5">
                {post.takeaways_json.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-3 text-sm text-[#1A1917] leading-relaxed">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#059669]" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Deeper Mains-Style Analysis */}
          {post.mains_analysis && (
            <div className="rounded-2xl bg-[#F3EEE5] border border-[#E5DFD3] p-5 space-y-4">
              <h2 className="text-xs font-bold text-[#C2410C]">
                Mains analysis
              </h2>
              {post.mains_analysis.background && (
                <div className="space-y-1">
                  <p className="text-[11px] font-bold text-[#6B645C]">
                    Background
                  </p>
                  <p className="text-sm text-[#1A1917] leading-relaxed">
                    {post.mains_analysis.background}
                  </p>
                </div>
              )}
              {((post.mains_analysis.arguments_for?.length || 0) > 0 ||
                (post.mains_analysis.challenges?.length || 0) > 0) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {(post.mains_analysis.arguments_for?.length || 0) > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-bold text-[#57534E]">
                        Arguments for
                      </p>
                      <ul className="list-disc pl-4 space-y-1 text-sm text-[#292524] leading-relaxed">
                        {post.mains_analysis.arguments_for.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {(post.mains_analysis.challenges?.length || 0) > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-bold text-[#57534E]">
                        Challenges
                      </p>
                      <ul className="list-disc pl-4 space-y-1 text-sm text-[#292524] leading-relaxed">
                        {post.mains_analysis.challenges.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
              {(post.mains_analysis.way_forward?.length || 0) > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold text-[#57534E]">
                    Way forward
                  </p>
                  <ul className="list-disc pl-4 space-y-1 text-sm text-[#292524] leading-relaxed">
                    {post.mains_analysis.way_forward.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}
              {(post.mains_analysis.static_links?.length || 0) > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {post.mains_analysis.static_links.map((sl, i) => (
                    <span
                      key={i}
                      className="px-2.5 py-0.5 rounded bg-[#F3EEE5] border border-[#E5DFD3] text-[#292524] text-xs font-medium"
                    >
                      {sl}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Student's own notes */}
          {post.notes && post.notes.trim() && (
            <div className="rounded-2xl bg-[#FFFFFF] border border-[#E5DFD3] p-5 space-y-2">
              <h2 className="text-xs font-bold text-[#6B645C]">
                Notes
              </h2>
              <p className="text-sm text-[#292524] whitespace-pre-wrap leading-relaxed">
                {post.notes}
              </p>
            </div>
          )}

          {/* Discussion Prompts */}
          {post.discussion_prompt && post.discussion_prompt.trim() && (
            <div className="rounded-2xl bg-[#FFF1EB] border border-[#FFD8C4] p-5 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[#C2410C]">
                <HelpCircle className="w-4 h-4 text-[#C2410C]" />
                Discussion question
              </div>
              <p className="text-sm text-[#431407] whitespace-pre-wrap leading-relaxed">
                {post.discussion_prompt}
              </p>
            </div>
          )}

          {/* Optional original source URL (strictly validated) */}
          {safeExternalUrl(post.source_url) && (
            <a
              href={safeExternalUrl(post.source_url)!}
              target="_blank"
              rel="noopener noreferrer"
              className="!min-h-[40px] inline-flex items-center gap-2 rounded-xl bg-[#F3EEE5] hover:bg-[#EAE2D6] border border-[#E5DFD3] px-4 text-xs font-bold text-[#0369A1] hover:text-[#075985] transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              View Original Reference Link
            </a>
          )}

          {/* Action Bar */}
          <div className="pt-4 border-t border-[#E5DFD3] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Upvote post"
                disabled={post.status === "draft"}
                onClick={handleTogglePostUpvote}
                className={`!min-h-[38px] rounded-full border px-3.5 text-xs font-semibold gap-1.5 transition-colors disabled:opacity-40 ${
 post.viewer_has_upvoted
 ? "bg-[#FFF1EB] border-[#FF6719] text-[#C2410C]"
 : "bg-[#F3EEE5] border-[#E5DFD3] text-[#44403C] hover:bg-[#EAE2D6] hover:text-[#1A1917]"
 }`}
              >
                <ArrowBigUp
                  className={`w-4 h-4 ${post.viewer_has_upvoted ? "fill-[#FF6719]" : ""}`}
                />
                {post.upvote_count || 0}
              </button>

              {post.status !== "draft" && (
                <a
                  href="#comments"
                  className="!min-h-[38px] rounded-full bg-[#F3EEE5] hover:bg-[#EAE2D6] border border-[#E5DFD3] text-[#44403C] hover:text-[#1A1917] px-3.5 text-xs font-semibold gap-1.5"
                >
                  <MessageSquare className="w-4 h-4" />
                  {post.comment_count || 0}
                </a>
              )}

              {post.visibility !== "private" && (
                <button
                  type="button"
                  onClick={handleTogglePostRestack}
                  className={`!min-h-[38px] rounded-full border px-3.5 text-xs font-semibold gap-1.5 transition-colors ${
 post.viewer_has_restacked
 ? "bg-[#ECFDF5] border-[#059669]/40 text-[#065F46]"
 : "bg-[#F3EEE5] border-[#E5DFD3] text-[#44403C] hover:bg-[#EAE2D6] hover:text-[#1A1917]"
 }`}
                >
                  <Repeat2 className="w-4 h-4" />
                  {formatCompactCount(post.restack_count)}
                </button>
              )}

              <span
                className="inline-flex items-center gap-1.5 px-2.5 text-xs font-medium text-[#6B645C]"
                title="Views"
              >
                <Eye className="w-4 h-4" />
                {formatCompactCount(post.view_count)}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label={post.viewer_has_bookmarked ? "Remove bookmark" : "Save post"}
                onClick={handleTogglePostBookmark}
                disabled={post.status === "draft"}
                className={`!min-h-[38px] rounded-full border px-3 text-xs font-semibold gap-1.5 transition-colors disabled:opacity-40 ${
 post.viewer_has_bookmarked
 ? "bg-[#FFFBEB] border-[#FCD34D] text-[#92400E]"
 : "bg-[#F3EEE5] border-[#E5DFD3] text-[#44403C] hover:text-[#1A1917]"
 }`}
              >
                <Bookmark
                  className={`w-4 h-4 ${post.viewer_has_bookmarked ? "fill-[#D97706]" : ""}`}
                />
                <span className="hidden sm:inline">
                  {post.viewer_has_bookmarked ? "Saved" : "Save"}
                </span>
              </button>

              <button
                type="button"
                aria-label="Share post"
                disabled={post.status === "draft"}
                onClick={handleSharePost}
                className="!min-h-[38px] rounded-full bg-[#F3EEE5] hover:bg-[#EAE2D6] border border-[#E5DFD3] text-[#44403C] hover:text-[#1A1917] px-3 text-xs font-semibold gap-1.5 disabled:opacity-40"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-4 h-4 text-[#047857]" />
                    <span className="hidden sm:inline">Copied</span>
                  </>
                ) : (
                  <>
                    <Share2 className="w-4 h-4" />
                    <span className="hidden sm:inline">Share</span>
                  </>
                )}
              </button>

              {(isAuthor || isMod) && (
                <Link
                  href={`/community/new?edit=${encodeURIComponent(post.id)}`}
                  aria-label="Edit post"
                  className="!min-h-[38px] rounded-full bg-[#F3EEE5] hover:bg-[#FFF1EB] border border-[#E5DFD3] hover:border-[#FFBE9E] text-[#1A1917] hover:text-[#C2410C] px-3 text-xs font-semibold gap-1.5"
                >
                  <FileEdit className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Edit</span>
                </Link>
              )}
            </div>
          </div>

          {/* Backlinks badge ("Cited in X posts") */}
          {Number(post.cited_by_count || 0) > 0 && (
            <div className="pt-2">
              <button
                type="button"
                onClick={() => setShowCitedBy((v) => !v)}
                className="!min-h-[30px] px-3 rounded-full bg-[#FFF1EB] hover:bg-[#FFE5D8] border border-[#FFD8C4] text-[#C2410C] text-[11px] font-semibold gap-1.5"
              >
                <Link2 className="w-3.5 h-3.5" />
                Cited in {post.cited_by_count} {post.cited_by_count === 1 ? "post" : "posts"}
              </button>
              {showCitedBy && (
                citedByPosts.length > 0 ? (
                  <div className="mt-2.5 space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {citedByPosts.map((cp) => (
                        <Link
                          key={cp.post_id}
                          href={`/community/${cp.post_id}`}
                          className="!block !min-h-0 p-3 rounded-xl bg-[#FAF7F2] hover:bg-[#F3EEE5] border border-[#E5DFD3] transition-colors"
                        >
                          <p className="text-xs font-semibold text-[#1A1917] line-clamp-1">{cp.title}</p>
                          <p className="text-[10px] text-[#6B645C] mt-0.5">
                            {getGsTagLabel(cp.gs_tag)} · @{cp.author_handle}
                          </p>
                        </Link>
                      ))}
                    </div>
                    {Number(post.cited_by_count || 0) > citedByPosts.length && (
                      <p className="text-[11px] text-[#6B645C]">
                        Showing {citedByPosts.length} of {post.cited_by_count} citing posts.
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-[#6B645C]">
                    Citing posts are private, unavailable, or still indexing.
                  </p>
                )
              )}
            </div>
          )}
        </div>
      </article>

      {/* Dual-Layer Deep Context Pack */}
      {post.depth_context &&
        ((post.depth_context.explainer_paragraphs?.length || 0) > 0 ||
          (post.depth_context.prelims_facts?.length || 0) > 0 ||
          (post.depth_context.data_committees?.length || 0) > 0) && (
          <section className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] p-5 sm:p-7 space-y-5">
            <h2 className="text-base sm:text-lg font-bold text-[#1A1917] flex items-center gap-2">
              <Layers className="w-5 h-5 text-[#C2410C]" />
              Deep Context
            </h2>

            {(post.depth_context.explainer_paragraphs?.length || 0) > 0 && (
              <div className="space-y-3">
                {post.depth_context.explainer_paragraphs.map((para, idx) => (
                  <p key={idx} className="text-sm sm:text-[15px] text-[#292524] leading-relaxed">
                    {para}
                  </p>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
              {(post.depth_context.prelims_facts?.length || 0) > 0 && (
                <div className="rounded-xl bg-[#FAF7F2] border border-[#E5DFD3] p-4 space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#C2410C]">
                    Prelims Facts
                  </h3>
                  <ul className="space-y-1.5 list-disc pl-4 text-xs sm:text-sm text-[#44403C]">
                    {post.depth_context.prelims_facts.map((fact, idx) => (
                      <li key={idx}>{fact}</li>
                    ))}
                  </ul>
                </div>
              )}

              {(post.depth_context.data_committees?.length || 0) > 0 && (
                <div className="rounded-xl bg-[#FAF7F2] border border-[#E5DFD3] p-4 space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#57534E]">
                    Data, Committees &amp; Reports
                  </h3>
                  <ul className="space-y-1.5 list-disc pl-4 text-xs sm:text-sm text-[#44403C]">
                    {post.depth_context.data_committees.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </section>
        )}

      {/* Pinned Resources (Manual citations by author, max 5 public posts) */}
      {pinnedResources.length > 0 && (
        <section className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] p-5 sm:p-6 space-y-3">
          <h2 className="text-sm font-bold text-[#1A1917] flex items-center gap-2">
            <Bookmark className="w-4 h-4 text-[#C2410C]" />
            Pinned Resources
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {pinnedResources.map((res) =>
              res.unavailable ? (
                <div
                  key={res.post_id}
                  className="rounded-xl bg-[#F3EEE5] border border-[#E5DFD3] p-3.5 text-xs text-[#6B645C] italic"
                >
                  Resource unavailable (deleted, removed, or set to private)
                </div>
              ) : (
                <Link
                  key={res.post_id}
                  href={`/community/${res.post_id}`}
                  className="!block !min-h-0 rounded-xl bg-[#FAF7F2] hover:bg-[#FFF1EB] border border-[#E5DFD3] hover:border-[#FFD8C4] p-3.5 transition-colors space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold text-[#C2410C]">{getGsTagLabel(res.gs_tag)}</span>
                    <span className="text-[10px] text-[#6B645C]">@{res.author_handle}</span>
                  </div>
                  <p className="text-xs sm:text-sm font-semibold text-[#1A1917] line-clamp-2">
                    {res.title}
                  </p>
                  {res.summary && (
                    <p className="text-[11px] text-[#57534E] line-clamp-2">{res.summary}</p>
                  )}
                </Link>
              )
            )}
          </div>
        </section>
      )}

      {/* Auto-Matched Related Posts (≥60% match) or Similar Posts fallback (50-59%) */}
      {relatedPosts.length > 0 && (
        <section className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] p-5 sm:p-6 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[#1A1917] flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[#C2410C]" />
              {relatedPosts.some((r) => r.tier === "related")
                ? "Related Posts"
                : "Similar Posts"}
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {relatedPosts.map((rp) => {
              return (
                <div
                  key={rp.post_id}
                  className="relative rounded-xl bg-[#FAF7F2] border border-[#E5DFD3] hover:border-[#FFD8C4] p-3.5 transition-colors flex flex-col justify-between gap-2"
                >
                  <Link href={`/community/${rp.post_id}`} className="!block !min-h-0 space-y-1">
                    <div className="flex items-center justify-between gap-2 pr-6">
                      <span className="text-[10px] font-bold text-[#57534E]">
                        {getGsTagLabel(rp.gs_tag)} · @{rp.author_handle}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm font-semibold text-[#1A1917] line-clamp-2">
                      {rp.title}
                    </p>
                  </Link>
                  {(isAuthor || isMod) && (
                    <button
                      type="button"
                      title="Hide from related posts"
                      aria-label="Hide related post"
                      onClick={async () => {
                        const token = await getAuthToken();
                        if (!token) return;
                        const prevRelated = relatedPosts;
                        const prevDismissed = post.dismissed_related_ids || [];
                        const nextDismissed = Array.from(
                          new Set([...prevDismissed, rp.post_id])
                        );
                        setRelatedPosts((prev) => prev.filter((x) => x.post_id !== rp.post_id));
                        setPost((prev) =>
                          prev ? { ...prev, dismissed_related_ids: nextDismissed } : prev
                        );
                        try {
                          const res = await fetch(`/api/community/posts/${post.id}`, {
                            method: "PATCH",
                            headers: {
                              "Content-Type": "application/json",
                              Authorization: `Bearer ${token}`,
                            },
                            body: JSON.stringify({ dismissed_related_ids: nextDismissed }),
                          });
                          if (!res.ok) throw new Error("Failed");
                        } catch {
                          setRelatedPosts(prevRelated);
                          setPost((prev) =>
                            prev ? { ...prev, dismissed_related_ids: prevDismissed } : prev
                          );
                          setError("Could not hide related post. Please try again.");
                        }
                      }}
                      className="absolute top-2.5 right-2.5 !min-h-[24px] !min-w-[24px] rounded-md text-[#6B645C] hover:text-[#9F1239] hover:bg-[#FFF1F2]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Comments Section (Substack / X threaded discussion with inline sub-replies; hidden on drafts) */}
      {post.status !== "draft" && (
      <section id="comments" className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] p-5 sm:p-7 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-[#1A1917]">
            Discussion ({comments.reduce((acc, c) => acc + 1 + (c.replies?.length || 0), 0)})
          </h2>
          <div className="inline-flex p-0.5 rounded-lg bg-[#F3EEE5] border border-[#E5DFD3] text-xs">
            <button
              type="button"
              onClick={() => setCommentSort("top")}
              className={`!min-h-[30px] px-3 rounded-md font-semibold transition-colors ${
 commentSort === "top"
 ? "bg-[#C2410C] text-white"
 : "text-[#57534E] hover:text-[#1A1917]"
 }`}
            >
              Top
            </button>
            <button
              type="button"
              onClick={() => setCommentSort("newest")}
              className={`!min-h-[30px] px-3 rounded-md font-semibold transition-colors ${
 commentSort === "newest"
 ? "bg-[#C2410C] text-white"
 : "text-[#57534E] hover:text-[#1A1917]"
 }`}
            >
              Newest
            </button>
          </div>
        </div>

        {commentNotice && (
          <div className="rounded-xl bg-[#ECFDF5] border border-emerald-500/30 p-3 text-xs text-[#065F46] font-semibold">
            {commentNotice}
          </div>
        )}

        <form onSubmit={handleSubmitComment} className="space-y-3">
          <textarea
            value={commentBody}
            onChange={(e) => setCommentBody(e.target.value)}
            rows={3}
            maxLength={2000}
            placeholder="Share your perspective, Constitutional article, or Mains framework..."
            className="w-full rounded-xl bg-[#F3EEE5] border border-[#E5DFD3] px-4 py-3 text-sm text-[#1A1917] placeholder:text-[#6B645C] focus:outline-none focus:border-[#FF6719]"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={postingComment || !commentBody.trim()}
              className="!min-h-[38px] rounded-lg bg-[#C2410C] hover:bg-[#9A3412] disabled:opacity-50 text-white font-semibold text-sm px-5 gap-2"
            >
              {postingComment ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              Post Comment
            </button>
          </div>
        </form>

        <div className="space-y-4">
          {sortedComments.length === 0 ? (
            <p className="text-sm text-[#6B645C] text-center py-6">
              No comments yet.
            </p>
          ) : (
            sortedComments.map((comment) => {
              const replyCount = comment.replies?.length || 0;
              const isCollapsed = Boolean(collapsedThreads[comment.id]);
              return (
                <div key={comment.id} className="space-y-2.5">
                  {/* Parent comment */}
                  <div className="rounded-2xl bg-[#F3EEE5] border border-[#E5DFD3] p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B645C]">
                      <Link
                        href={`/community/u/${encodeURIComponent(comment.author_handle)}`}
                        className="!min-h-0 font-bold text-[#1A1917] hover:text-[#C2410C]"
                      >
                        @{comment.author_handle}
                      </Link>
                      {comment.author_target_year > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-[#F3EEE5] border border-[#E5DFD3] text-[10px] font-bold text-[#C2410C]">
                          UPSC {comment.author_target_year}
                        </span>
                      )}
                      <span className="text-[11px]">{formatRelativeTime(comment.created_at)}</span>
                      {comment.status === "flagged" && (
                        <span className="px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#92400E] text-[10px] font-bold">
                          Flagged
                        </span>
                      )}
                    </div>

                    <p className="text-sm text-[#1A1917] whitespace-pre-wrap leading-relaxed">
                      {comment.body}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleToggleCommentUpvote(comment.id)}
                        className={`!min-h-[32px] px-2.5 rounded-lg border text-xs font-bold gap-1 ${
 comment.viewer_has_upvoted
 ? "bg-[#FFF1EB] border-[#FF6719] text-[#C2410C]"
 : "bg-[#F3EEE5] border-[#E5DFD3] text-[#57534E] hover:text-[#1A1917]"
 }`}
                      >
                        <ArrowBigUp className="w-3.5 h-3.5" />
                        {comment.upvote_count || 0}
                      </button>

                      {comment.status === "active" && (
                        <button
                          type="button"
                          onClick={() => {
                            setInlineReplyTarget({
                              targetId: comment.id,
                              rootId: comment.id,
                              handle: comment.author_handle,
                            });
                            setInlineReplyBody("");
                          }}
                          className="!min-h-[32px] px-2.5 rounded-lg text-xs font-bold text-[#57534E] hover:text-[#C2410C] hover:bg-[#F3EEE5] gap-1"
                        >
                          <CornerDownRight className="w-3.5 h-3.5" /> Reply
                        </button>
                      )}

                      {replyCount > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setCollapsedThreads((prev) => ({
                              ...prev,
                              [comment.id]: !prev[comment.id],
                            }))
                          }
                          className="!min-h-[32px] px-2.5 rounded-lg text-xs font-medium text-[#C2410C] hover:text-[#C2410C]"
                        >
                          {isCollapsed
                            ? `Show ${replyCount} ${replyCount === 1 ? "reply" : "replies"}`
                            : `Hide ${replyCount} ${replyCount === 1 ? "reply" : "replies"}`}
                        </button>
                      )}

                      {comment.status === "active" && (
                        <button
                          type="button"
                          onClick={() =>
                            setReportState({
                              open: true,
                              entityType: "comment",
                              entityId: comment.id,
                              label: comment.body.slice(0, 60),
                            })
                          }
                          className="!min-h-[32px] px-2.5 rounded-lg text-xs font-semibold text-[#6B645C] hover:text-[#BE123C] hover:bg-[#FFF1F2] gap-1 ml-auto"
                        >
                          <Flag className="w-3 h-3" /> Report
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Inline Reply Composer directly under this parent comment */}
                  {inlineReplyTarget?.targetId === comment.id && (
                    <form
                      onSubmit={handleSubmitInlineReply}
                      className="ml-4 pl-4 border-l-2 border-[#FF6719] space-y-2 py-1"
                    >
                      <div className="flex items-center justify-between text-xs text-[#C2410C]">
                        <span>
                          Replying to <strong>@{inlineReplyTarget.handle}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setInlineReplyTarget(null);
                            setInlineReplyBody("");
                          }}
                          className="!min-h-0 text-[#57534E] hover:text-[#1A1917] font-semibold"
                        >
                          Cancel
                        </button>
                      </div>
                      <textarea
                        autoFocus
                        value={inlineReplyBody}
                        onChange={(e) => setInlineReplyBody(e.target.value)}
                        rows={2}
                        maxLength={2000}
                        placeholder={`Reply to @${inlineReplyTarget.handle}...`}
                        className="w-full rounded-lg bg-[#F3EEE5] border border-[#FFBE9E] px-3 py-2 text-sm text-[#1A1917] placeholder:text-[#6B645C] focus:outline-none focus:border-[#FF6719]"
                      />
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={postingComment || !inlineReplyBody.trim()}
                          className="!min-h-[34px] rounded-lg bg-[#C2410C] hover:bg-[#9A3412] disabled:opacity-50 text-white font-semibold text-xs px-4 gap-1.5"
                        >
                          {postingComment && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                          Post reply
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Threaded Replies with X/Twitter connector line + sub-reply buttons */}
                  {!isCollapsed && comment.replies && comment.replies.length > 0 && (
                    <div className="pl-4 sm:pl-7 border-l-2 border-[#E5DFD3] space-y-2.5 ml-4">
                      {comment.replies.map((reply) => (
                        <div key={reply.id} className="space-y-2">
                          <div className="rounded-xl bg-[#FFFFFF] border border-[#E5DFD3] p-3.5 space-y-2">
                            <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B645C]">
                              <Link
                                href={`/community/u/${encodeURIComponent(reply.author_handle)}`}
                                className="!min-h-0 font-bold text-[#1A1917] hover:text-[#C2410C]"
                              >
                                @{reply.author_handle}
                              </Link>
                              <span className="px-2 py-0.5 rounded-full bg-[#F3EEE5] border border-[#E5DFD3] text-[10px] font-bold text-[#C2410C]">
                                UPSC {reply.author_target_year}
                              </span>
                              <span className="text-[11px]">{formatRelativeTime(reply.created_at)}</span>
                            </div>
                            <p className="text-sm text-[#292524] whitespace-pre-wrap leading-relaxed">
                              {reply.body}
                            </p>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleToggleCommentUpvote(reply.id)}
                                className={`!min-h-[30px] px-2.5 rounded-lg border text-xs font-bold gap-1 ${
 reply.viewer_has_upvoted
 ? "bg-[#FFF1EB] border-[#FF6719] text-[#C2410C]"
 : "bg-[#F3EEE5] border-[#E5DFD3] text-[#57534E] hover:text-[#1A1917]"
 }`}
                              >
                                <ArrowBigUp className="w-3.5 h-3.5" />
                                {reply.upvote_count || 0}
                              </button>
                              {comment.status === "active" && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setInlineReplyTarget({
                                      targetId: reply.id,
                                      rootId: comment.id,
                                      handle: reply.author_handle,
                                    });
                                    setInlineReplyBody(`@${reply.author_handle} `);
                                  }}
                                  className="!min-h-[30px] px-2 rounded-lg text-xs font-semibold text-[#57534E] hover:text-[#C2410C] hover:bg-[#F3EEE5] gap-1"
                                >
                                  <CornerDownRight className="w-3 h-3" /> Reply
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  setReportState({
                                    open: true,
                                    entityType: "comment",
                                    entityId: reply.id,
                                    label: reply.body.slice(0, 60),
                                  })
                                }
                                className="!min-h-[30px] px-2 rounded-lg text-xs text-[#6B645C] hover:text-[#BE123C] ml-auto gap-1"
                              >
                                <Flag className="w-3 h-3" /> Report
                              </button>
                            </div>
                          </div>

                          {/* Inline Sub-Reply Composer directly under this nested reply */}
                          {inlineReplyTarget?.targetId === reply.id && (
                            <form
                              onSubmit={handleSubmitInlineReply}
                              className="ml-3 pl-3 border-l-2 border-[#FF6719] space-y-2 py-1"
                            >
                              <div className="flex items-center justify-between text-xs text-[#C2410C]">
                                <span>
                                  Sub-replying to <strong>@{inlineReplyTarget.handle}</strong>
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setInlineReplyTarget(null);
                                    setInlineReplyBody("");
                                  }}
                                  className="!min-h-0 text-[#57534E] hover:text-[#1A1917] font-semibold"
                                >
                                  Cancel
                                </button>
                              </div>
                              <textarea
                                autoFocus
                                value={inlineReplyBody}
                                onChange={(e) => setInlineReplyBody(e.target.value)}
                                rows={2}
                                maxLength={2000}
                                placeholder={`Reply to @${inlineReplyTarget.handle}...`}
                                className="w-full rounded-lg bg-[#F3EEE5] border border-[#FFBE9E] px-3 py-2 text-sm text-[#1A1917] placeholder:text-[#6B645C] focus:outline-none focus:border-[#FF6719]"
                              />
                              <div className="flex justify-end">
                                <button
                                  type="submit"
                                  disabled={postingComment || !inlineReplyBody.trim()}
                                  className="!min-h-[34px] rounded-lg bg-[#C2410C] hover:bg-[#9A3412] disabled:opacity-50 text-white font-semibold text-xs px-4 gap-1.5"
                                >
                                  {postingComment && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                  Post reply
                                </button>
                              </div>
                            </form>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>
      )}

      <DeleteConfirmModal
        open={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        title={post.title || "Untitled draft"}
        entityLabel={post.status === "draft" ? "draft" : "post"}
        onConfirm={confirmDeletePost}
      />

      <ReportModal
        open={reportState.open}
        onClose={() => setReportState((s) => ({ ...s, open: false }))}
        entityType={reportState.entityType}
        entityId={reportState.entityId}
        entityLabel={reportState.label}
      />

      {showImageLightbox && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Full image preview"
          className="fixed inset-0 z-[150] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowImageLightbox(false)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setShowImageLightbox(false);
          }}
          tabIndex={-1}
        >
          <button
            type="button"
            aria-label="Close full image"
            onClick={() => setShowImageLightbox(false)}
            className="!min-h-[40px] !min-w-[40px] fixed top-4 right-4 rounded-full bg-white/15 hover:bg-white/25 text-white text-lg font-bold flex items-center justify-center"
          >
            ×
          </button>
          <img
            src={post.cover_image_url || "/community-covers/parliament.svg"}
            alt={post.title}
            onClick={(e) => e.stopPropagation()}
            onError={(e) => {
              const img = e.currentTarget;
              if (!img.src.endsWith("/community-covers/parliament.svg")) {
                img.src = "/community-covers/parliament.svg";
              }
            }}
            className="max-h-[90vh] max-w-[92vw] object-contain rounded-lg shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
