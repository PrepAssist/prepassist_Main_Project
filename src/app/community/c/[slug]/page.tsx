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
} from "lucide-react";
import { getAuthToken } from "@/lib/auth";
import {
  PRESET_COVERS,
  formatCompactCount,
  getGsTagLabel,
  safeJson,
  type CommunityChannel,
  type CommunityPost,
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
  const [showDeleteModal, setShowDeleteModal] = useState(false);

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
      <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2">
        <div className="lg:hidden">
          <Link
            href="/community/channels"
            className="!min-h-[34px] px-3 rounded-lg bg-[#F3EEE5] hover:bg-[#EAE2D6] border border-[#E5DFD3] text-[#44403C] text-xs font-semibold gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> All Channels
          </Link>
        </div>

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
                  {getGsTagLabel(t)}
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
