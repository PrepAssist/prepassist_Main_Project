"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Shield,
  Trash2,
  CheckCircle2,
  XCircle,
  VolumeX,
  Volume2,
  Loader2,
  AlertTriangle,
  ExternalLink,
  ImageOff,
  Tags,
} from "lucide-react";
import { getAuthToken } from "@/lib/auth";
import {
  formatRelativeTime,
  getGsTagLabel,
  safeJson,
  type CommunityComment,
  type CommunityPost,
  type CommunityProfile,
  type CommunityReport,
} from "@/lib/community/types";

export default function CommunityModerationPage() {
  const [reports, setReports] = useState<CommunityReport[]>([]);
  const [flaggedPosts, setFlaggedPosts] = useState<CommunityPost[]>([]);
  const [flaggedComments, setFlaggedComments] = useState<CommunityComment[]>([]);
  const [allPosts, setAllPosts] = useState<CommunityPost[]>([]);
  const [mutedProfiles, setMutedProfiles] = useState<CommunityProfile[]>([]);
  const [tab, setTab] = useState<"reports" | "flagged" | "posts" | "muted">("reports");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [backfillBusy, setBackfillBusy] = useState(false);
  const [backfillStatus, setBackfillStatus] = useState<string | null>(null);
  const [backfillRemaining, setBackfillRemaining] = useState<number | null>(null);

  const handleBackfillTags = async () => {
    const token = await getAuthToken();
    if (!token) {
      setError("Please sign in with a moderator account.");
      return;
    }
    setBackfillBusy(true);
    setBackfillStatus("Processing batch of legacy posts...");
    setError(null);
    try {
      const res = await fetch("/api/community/admin/backfill-tags", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ limit: 8 }),
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "Backfill failed.");
      const rem = Number(data.remaining ?? 0);
      setBackfillRemaining(rem);
      setBackfillStatus(
        `Updated ${data.processed} post(s). ${rem} legacy post(s) remaining.` +
          (data.errors?.length ? ` (${data.errors.length} error(s))` : "")
      );
      await loadQueue();
    } catch (err: any) {
      setError(err?.message || "Backfill failed.");
      setBackfillStatus(null);
    } finally {
      setBackfillBusy(false);
    }
  };

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error("Please sign in with a moderator account.");
      const res = await fetch("/api/community/moderation", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "Moderator access required.");
      setReports(data.reports || []);
      setFlaggedPosts(data.flagged_posts || []);
      setFlaggedComments(data.flagged_comments || []);
      setAllPosts(data.all_posts || []);
      setMutedProfiles(data.muted_profiles || []);
    } catch (err: any) {
      setError(err?.message || "Failed to load moderation queue.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  const runAction = async (
    action: string,
    targetId: string,
    reportId?: string
  ) => {
    const token = await getAuthToken();
    if (!token) return;
    setBusyId(reportId || targetId);
    try {
      const res = await fetch("/api/community/moderation", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action,
          target_id: targetId,
          report_id: reportId,
        }),
      });
      if (!res.ok) {
        const d = await safeJson(res).catch(() => ({}));
        setError(d.error || "Action failed.");
      } else {
        await loadQueue();
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[#B45309] text-xs font-bold">
            <Shield className="w-4 h-4" /> Moderation Console
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#1A1917] tracking-tight">
            Moderation
          </h1>
        </div>
        <Link
          href="/community"
          className="!min-h-[38px] rounded-lg bg-[#F3EEE5] hover:bg-[#EAE2D6] border border-[#E5DFD3] text-[#292524] font-semibold text-xs px-4 gap-1.5"
        >
          <ArrowLeft className="w-4 h-4" /> Feed
        </Link>
      </div>

      {error && (
        <div className="rounded-xl bg-[#FFF1F2] border border-[#FECDD3] p-4 text-sm text-[#9F1239] font-medium">
          {error}
        </div>
      )}

      {/* Admin Legacy Taxonomy Backfill Panel */}
      <div className="rounded-2xl bg-[#FFFFFF] border border-[#E5DFD3] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <p className="text-xs font-bold text-[#1A1917] inline-flex items-center gap-1.5">
            <Tags className="w-4 h-4 text-[#C2410C]" />
            Backfill Matching Tags (Legacy Posts)
          </p>
          <p className="text-[11px] text-[#6B645C]">
            Assigns 20–25 normalized UPSC taxonomy tags to older posts and recomputes ≥60% related links in safe batches.
          </p>
          {backfillStatus && (
            <p className="text-[11px] font-semibold text-[#065F46] pt-0.5">{backfillStatus}</p>
          )}
        </div>
        <button
          type="button"
          disabled={backfillBusy || backfillRemaining === 0}
          onClick={handleBackfillTags}
          className="!min-h-[36px] px-4 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] disabled:opacity-50 text-white text-xs font-semibold gap-1.5 shrink-0"
        >
          {backfillBusy ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Backfilling...
            </>
          ) : backfillRemaining === 0 ? (
            "All caught up"
          ) : (
            "Run Batch (8 posts)"
          )}
        </button>
      </div>

      <div className="flex flex-wrap p-1 rounded-xl bg-[#F3EEE5] border border-[#E5DFD3] gap-1 w-fit">
        <button
          type="button"
          onClick={() => setTab("reports")}
          className={`!min-h-[36px] px-4 rounded-lg text-xs font-semibold ${
 tab === "reports" ? "bg-[#C2410C] text-white" : "text-[#57534E] hover:text-[#1A1917]"
 }`}
        >
          Reports ({reports.filter((r) => r.status === "open").length})
        </button>
        <button
          type="button"
          onClick={() => setTab("flagged")}
          className={`!min-h-[36px] px-4 rounded-lg text-xs font-semibold ${
 tab === "flagged" ? "bg-[#C2410C] text-white" : "text-[#57534E] hover:text-[#1A1917]"
 }`}
        >
          Spam Held ({flaggedPosts.length + flaggedComments.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("posts")}
          className={`!min-h-[36px] px-4 rounded-lg text-xs font-semibold ${
 tab === "posts" ? "bg-[#C2410C] text-white" : "text-[#57534E] hover:text-[#1A1917]"
 }`}
        >
          All Posts ({allPosts.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("muted")}
          className={`!min-h-[36px] px-4 rounded-lg text-xs font-semibold ${
 tab === "muted" ? "bg-[#C2410C] text-white" : "text-[#57534E] hover:text-[#1A1917]"
 }`}
        >
          Muted ({mutedProfiles.length})
        </button>
      </div>

      {loading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-[#57534E]">
          <Loader2 className="w-5 h-5 animate-spin text-[#FF6719]" />
          Loading moderation queue...
        </div>
      ) : tab === "reports" ? (
        <div className="space-y-3">
          {reports.length === 0 ? (
            <div className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] p-8 text-center text-sm text-[#6B645C]">
              No reports in the queue.
            </div>
          ) : (
            reports.map((r) => (
              <div
                key={r.id}
                className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] p-5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-[#FFF1F2] border border-[#FECDD3] text-[#9F1239] text-xs font-semibold">
                      {r.reason}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#F3EEE5] border border-[#E5DFD3] text-[#57534E] text-xs font-semibold uppercase">
                      {r.entity_type}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase ${
 r.status === "open"
 ? "bg-[#FEF3C7] text-[#92400E]"
 : r.status === "resolved"
 ? "bg-[#ECFDF5] text-[#065F46]"
 : "bg-[#EFE9DF] text-[#6B645C]"
 }`}
                    >
                      {r.status}
                    </span>
                  </div>
                  <span className="text-xs text-[#6B645C]">
                    {formatRelativeTime(r.created_at)}
                  </span>
                </div>

                {r.target_preview && (
                  <div className="rounded-xl bg-[#F3EEE5] border border-[#EFE9DF] p-3.5 text-sm text-[#292524] space-y-1">
                    {r.target_preview.title && (
                      <p className="font-semibold text-[#1A1917]">{r.target_preview.title}</p>
                    )}
                    {r.target_preview.body && (
                      <p className="text-xs text-[#57534E] line-clamp-2">{r.target_preview.body}</p>
                    )}
                    {r.target_preview.author_handle && (
                      <p className="text-[11px] text-[#C2410C] font-medium">
                        @{r.target_preview.author_handle}
                      </p>
                    )}
                  </div>
                )}

                {r.details && (
                  <p className="text-xs text-[#57534E]">&ldquo;{r.details}&rdquo;</p>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {r.post_id && (
                    <Link
                      href={`/community/${r.post_id}`}
                      className="!min-h-[34px] rounded-lg bg-[#F3EEE5] hover:bg-[#EAE2D6] border border-[#E5DFD3] text-[#44403C] font-semibold text-xs px-3 gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Inspect
                    </Link>
                  )}

                  {r.status === "open" && (
                    <>
                      {r.entity_type === "post" && (
                        <button
                          type="button"
                          disabled={busyId === r.id}
                          onClick={() => runAction("strip_cover", r.entity_id, r.id)}
                          className="!min-h-[34px] rounded-lg bg-[#FFFBEB] hover:bg-[#FEF3C7] border border-[#FDE68A] text-[#92400E] font-semibold text-xs px-3 gap-1.5"
                        >
                          <ImageOff className="w-3.5 h-3.5" /> Strip Cover
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => {
                          if (!confirm(`Delete this reported ${r.entity_type}?`)) return;
                          runAction(
                            r.entity_type === "post" ? "remove_post" : "remove_comment",
                            r.entity_id,
                            r.id
                          );
                        }}
                        className="!min-h-[34px] rounded-lg bg-[#FFF1F2] hover:bg-[#FFE4E6] border border-[#FDA4AF] text-[#9F1239] font-semibold text-xs px-3 gap-1.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Delete
                      </button>

                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => runAction("dismiss_report", r.id, r.id)}
                        className="!min-h-[34px] rounded-lg bg-[#F3EEE5] hover:bg-[#EAE2D6] border border-[#E5DFD3] text-[#44403C] font-semibold text-xs px-3 gap-1.5"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Dismiss
                      </button>

                      {r.target_preview?.author_id && (
                        <button
                          type="button"
                          disabled={busyId === r.id}
                          onClick={() =>
                            runAction("mute_user", r.target_preview!.author_id!, r.id)
                          }
                          className="!min-h-[34px] rounded-lg bg-[#FFFBEB] hover:bg-[#FEF3C7] border border-[#FDE68A] text-[#92400E] font-semibold text-xs px-3 gap-1.5"
                        >
                          <VolumeX className="w-3.5 h-3.5" /> Mute Author
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      ) : tab === "flagged" ? (
        <div className="space-y-4">
          {flaggedPosts.length === 0 && flaggedComments.length === 0 ? (
            <div className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] p-8 text-center text-sm text-[#6B645C]">
              No flagged posts or comments.
            </div>
          ) : (
            <>
              {flaggedPosts.map((post) => (
                <div
                  key={post.id}
                  className="rounded-2xl border border-[#FCD34D] bg-[#FFFBEB] p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-[#B45309] text-xs font-semibold">
                      <AlertTriangle className="w-4 h-4" />
                      POST · Flags: {(post.spam_flags || []).join(", ") || "promo_link"}
                    </div>
                    <span className="text-xs text-[#6B645C]">
                      @{post.author_handle} · {formatRelativeTime(post.created_at)}
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-[#1A1917]">{post.title}</h3>
                  <p className="text-sm text-[#57534E] line-clamp-3">{post.summary}</p>
                  {post.notes && (
                    <p className="text-xs text-[#57534E] line-clamp-2">Notes: {post.notes}</p>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/community/${post.id}`}
                      className="!min-h-[34px] rounded-lg bg-[#F3EEE5] hover:bg-[#EAE2D6] border border-[#E5DFD3] text-[#44403C] font-semibold text-xs px-3 gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Inspect
                    </Link>
                    <button
                      type="button"
                      disabled={busyId === post.id}
                      onClick={() => runAction("restore_post", post.id)}
                      className="!min-h-[34px] rounded-lg bg-[#ECFDF5] hover:bg-[#D1FAE5] border border-[#059669]/40 text-[#065F46] font-semibold text-xs px-3 gap-1.5"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                    </button>
                    <button
                      type="button"
                      disabled={busyId === post.id}
                      onClick={() => {
                        if (!confirm(`Delete flagged post "${post.title}"?`)) return;
                        runAction("remove_post", post.id);
                      }}
                      className="!min-h-[34px] rounded-lg bg-[#FFF1F2] hover:bg-[#FFE4E6] border border-[#FDA4AF] text-[#9F1239] font-semibold text-xs px-3 gap-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Delete
                    </button>
                    <button
                      type="button"
                      disabled={busyId === post.id}
                      onClick={() => runAction("mute_user", post.author_id, post.id)}
                      className="!min-h-[34px] rounded-lg bg-[#F3EEE5] hover:bg-[#EAE2D6] border border-[#E5DFD3] text-[#92400E] font-semibold text-xs px-3 gap-1.5"
                    >
                      <VolumeX className="w-3.5 h-3.5" /> Mute Author
                    </button>
                  </div>
                </div>
              ))}

              {flaggedComments.map((comment) => (
                <div
                  key={comment.id}
                  className="rounded-2xl border border-[#FCD34D] bg-[#FFFBEB] p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-[#B45309] text-xs font-semibold">
                      <AlertTriangle className="w-4 h-4" />
                      COMMENT · Flags: {(comment.spam_flags || []).join(", ") || "promo_link"}
                    </div>
                    <span className="text-xs text-[#6B645C]">
                      @{comment.author_handle} · {formatRelativeTime(comment.created_at)}
                    </span>
                  </div>
                  <p className="text-sm text-[#292524] whitespace-pre-wrap">{comment.body}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    {comment.post_id && (
                      <Link
                        href={`/community/${comment.post_id}`}
                        className="!min-h-[34px] rounded-lg bg-[#F3EEE5] hover:bg-[#EAE2D6] border border-[#E5DFD3] text-[#44403C] font-semibold text-xs px-3 gap-1.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> View Post
                      </Link>
                    )}
                    <button
                      type="button"
                      disabled={busyId === comment.id}
                      onClick={() => runAction("restore_comment", comment.id)}
                      className="!min-h-[34px] rounded-lg bg-[#ECFDF5] hover:bg-[#D1FAE5] border border-[#059669]/40 text-[#065F46] font-semibold text-xs px-3 gap-1.5"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                    </button>
                    <button
                      type="button"
                      disabled={busyId === comment.id}
                      onClick={() => {
                        if (!confirm("Delete this flagged comment?")) return;
                        runAction("remove_comment", comment.id);
                      }}
                      className="!min-h-[34px] rounded-lg bg-[#FFF1F2] hover:bg-[#FFE4E6] border border-[#FDA4AF] text-[#9F1239] font-semibold text-xs px-3 gap-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Delete
                    </button>
                    <button
                      type="button"
                      disabled={busyId === comment.id}
                      onClick={() => runAction("mute_user", comment.author_id, comment.id)}
                      className="!min-h-[34px] rounded-lg bg-[#F3EEE5] hover:bg-[#EAE2D6] border border-[#E5DFD3] text-[#92400E] font-semibold text-xs px-3 gap-1.5"
                    >
                      <VolumeX className="w-3.5 h-3.5" /> Mute Author
                    </button>
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      ) : tab === "posts" ? (
        <div className="space-y-3">
          {allPosts.length === 0 ? (
            <div className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] p-8 text-center text-sm text-[#6B645C]">
              No active posts.
            </div>
          ) : (
            allPosts.map((post) => (
              <div
                key={post.id}
                className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] p-4 flex flex-col sm:flex-row gap-4 items-start"
              >
                <div className="w-full sm:w-36 aspect-[16/9] rounded-lg overflow-hidden bg-[#F3EEE5] border border-[#E5DFD3] shrink-0 relative">
                  <img
                    src={post.cover_image_url}
                    alt={post.title}
                    className="w-full h-full object-cover"
                    onError={(e) => {
                      const img = e.currentTarget;
                      if (!img.src.endsWith("/community-covers/parliament.svg")) {
                        img.src = "/community-covers/parliament.svg";
                      }
                    }}
                  />
                  {post.cover_type === "user_upload" && (
                    <span className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded bg-[#B45309] text-white text-[10px] font-semibold uppercase">
                      Custom
                    </span>
                  )}
                </div>
                <div className="flex-1 min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B645C]">
                    <span className="font-bold text-[#C2410C]">{getGsTagLabel(post.gs_tag)}</span>
                    <span>@{post.author_handle}</span>
                    <span>· {formatRelativeTime(post.created_at)}</span>
                  </div>
                  <h3 className="text-sm font-semibold text-[#1A1917] line-clamp-2">
                    {post.title}
                  </h3>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Link
                      href={`/community/${post.id}`}
                      className="!min-h-[34px] rounded-lg bg-[#F3EEE5] hover:bg-[#EAE2D6] border border-[#E5DFD3] text-[#44403C] font-semibold text-xs px-3 gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> View
                    </Link>
                    {post.cover_type === "user_upload" && (
                      <button
                        type="button"
                        disabled={busyId === post.id}
                        onClick={() => runAction("strip_cover", post.id)}
                        className="!min-h-[34px] rounded-lg bg-[#FFFBEB] hover:bg-[#FEF3C7] border border-[#FDE68A] text-[#92400E] font-semibold text-xs px-3 gap-1.5"
                      >
                        <ImageOff className="w-3.5 h-3.5" /> Strip Cover
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyId === post.id}
                      onClick={() => {
                        if (confirm(`Delete "${post.title}" from the Community feed?`)) {
                          runAction("remove_post", post.id);
                        }
                      }}
                      className="!min-h-[34px] rounded-lg bg-[#FFF1F2] hover:bg-[#FFE4E6] border border-[#FDA4AF] text-[#9F1239] font-semibold text-xs px-3 gap-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Delete Post
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {mutedProfiles.length === 0 ? (
            <div className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] p-8 text-center text-sm text-[#6B645C]">
              No muted users.
            </div>
          ) : (
            mutedProfiles.map((p) => (
              <div
                key={p.user_id}
                className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] p-4 flex items-center justify-between gap-4"
              >
                <div>
                  <p className="text-sm font-semibold text-[#1A1917]">@{p.handle}</p>
                  <p className="text-xs text-[#6B645C]">
                    UPSC {p.target_year || "—"} · ID: {p.user_id ? `${p.user_id.slice(0, 10)}...` : "unknown"}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busyId === p.user_id}
                  onClick={() => runAction("unmute_user", p.user_id)}
                  className="!min-h-[34px] rounded-lg bg-[#ECFDF5] hover:bg-[#D1FAE5] border border-[#A7F3D0] text-[#065F46] font-semibold text-xs px-3.5 gap-1.5"
                >
                  <Volume2 className="w-3.5 h-3.5" /> Unmute
                </button>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
