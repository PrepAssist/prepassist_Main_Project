"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Loader2, BookOpen, Calendar, Newspaper } from "lucide-react";
import { getAuthToken } from "@/lib/auth";
import { safeJson, type CommunityPost, type CommunityProfile } from "@/lib/community/types";
import PostCard from "@/components/community/PostCard";
import ReportModal from "@/components/community/ReportModal";
import ProfileModal from "@/components/community/ProfileModal";

export default function CommunityAuthorProfilePage() {
  const params = useParams();
  const router = useRouter();
  const handle = String(params?.handle || "");

  const [profile, setProfile] = useState<CommunityProfile | null>(null);
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [isSelf, setIsSelf] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reportTarget, setReportTarget] = useState<CommunityPost | null>(null);
  const [showEditModal, setShowEditModal] = useState(false);

  const loadAuthor = useCallback(async () => {
    if (!handle) return;
    setLoading(true);
    setError(null);
    try {
      const token = await getAuthToken();
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch(`/api/community/authors/${encodeURIComponent(handle)}`, {
        headers,
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "Writer not found.");
      setProfile(data.profile);
      setPosts(data.posts || []);
      setIsSelf(Boolean(data.is_self));
    } catch (err: any) {
      setError(err?.message || "Failed to load profile.");
    } finally {
      setLoading(false);
    }
  }, [handle]);

  useEffect(() => {
    loadAuthor();
  }, [loadAuthor]);

  const handleToggleFollow = async (targetUserId: string) => {
    const token = await getAuthToken();
    if (!token) {
      setError("Sign in to follow writers.");
      return;
    }
    const res = await fetch("/api/community/follow", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ target_user_id: targetUserId }),
    });
    const data = await safeJson(res).catch(() => null);
    if (res.ok && data) {
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              viewer_is_following: data.following,
              follower_count: data.follower_count,
            }
          : prev
      );
      setPosts((prev) =>
        prev.map((p) =>
          p.author_id === targetUserId
            ? { ...p, viewer_is_following_author: data.following }
            : p
        )
      );
    } else {
      setError(data?.error || "Could not update follow status.");
    }
  };

  const handleToggleUpvote = async (postId: string) => {
    const token = await getAuthToken();
    if (!token) {
      setError("Sign in to upvote.");
      return;
    }
    const res = await fetch("/api/community/upvote", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ entity_type: "post", entity_id: postId }),
    });
    const data = await safeJson(res).catch(() => null);
    if (res.ok && data) {
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? { ...p, viewer_has_upvoted: data.upvoted, upvote_count: data.upvote_count }
            : p
        )
      );
    } else {
      setError(data?.error || "Could not update upvote.");
    }
  };

  const handleToggleBookmark = async (postId: string) => {
    const token = await getAuthToken();
    if (!token) {
      setError("Sign in to bookmark posts.");
      return;
    }
    const res = await fetch("/api/community/bookmark", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ post_id: postId }),
    });
    const data = await safeJson(res).catch(() => null);
    if (res.ok && data) {
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId ? { ...p, viewer_has_bookmarked: data.bookmarked } : p
        )
      );
    } else {
      setError(data?.error || "Could not update bookmark.");
    }
  };

  const handleToggleRestack = async (postId: string) => {
    const token = await getAuthToken();
    if (!token) {
      setError("Sign in to restack.");
      return;
    }
    const res = await fetch("/api/community/restack", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ post_id: postId }),
    });
    const data = await safeJson(res).catch(() => null);
    if (res.ok && data) {
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? { ...p, viewer_has_restacked: data.restacked, restack_count: data.restack_count }
            : p
        )
      );
    } else {
      setError(data?.error || "Could not update restack.");
    }
  };

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12 flex items-center justify-center gap-2 text-[#57534E]">
        <Loader2 className="w-5 h-5 animate-spin text-[#FF6719]" />
        Loading profile...
      </div>
    );
  }

  if (error && !profile) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12 space-y-4">
        <div className="rounded-2xl bg-[#FFF1F2] border border-[#FECDD3] p-5 text-sm text-[#9F1239]">
          {error || "Writer not found."}
        </div>
        <Link
          href="/community"
          className="!min-h-[40px] rounded-lg bg-[#F3EEE5] hover:bg-[#EAE2D6] border border-[#E5DFD3] text-[#1A1917] text-sm font-semibold px-4 gap-2"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Community
        </Link>
      </div>
    );
  }

  if (!profile) return null;

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <Link
        href="/community"
        className="!min-h-[38px] rounded-lg bg-[#F3EEE5] hover:bg-[#EAE2D6] border border-[#E5DFD3] text-[#44403C] hover:text-[#1A1917] text-xs font-semibold px-3.5 gap-1.5"
      >
        <ArrowLeft className="w-4 h-4" /> Community
      </Link>

      {error && (
        <div className="rounded-xl bg-[#FFF1F2] border border-[#FECDD3] p-3 text-xs text-[#9F1239] font-medium flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="!min-h-0 text-[#BE123C] hover:text-[#1A1917] font-bold"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Profile Header */}
      <div className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-full bg-[#FFF1EB] border border-[#FFD8C4] text-[#C2410C] text-2xl font-bold flex items-center justify-center shrink-0">
              {(profile.handle || "A").slice(0, 1).toUpperCase()}
            </div>
            <div className="space-y-1">
              <h1 className="text-xl sm:text-2xl font-bold text-[#1A1917]">
                @{profile.handle}
              </h1>
              <div className="flex flex-wrap items-center gap-3 text-xs text-[#57534E]">
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5" /> UPSC {profile.target_year}
                </span>
                {profile.optional_subject && (
                  <span className="inline-flex items-center gap-1">
                    <BookOpen className="w-3.5 h-3.5" /> {profile.optional_subject}
                  </span>
                )}
              </div>
            </div>
          </div>

          {isSelf ? (
            <button
              type="button"
              onClick={() => setShowEditModal(true)}
              className="!min-h-[38px] rounded-full bg-[#EFE9DF] hover:bg-[#E5DFD3] border border-[#DBD3C5] text-[#1A1917] text-xs font-semibold px-4"
            >
              Edit profile
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleToggleFollow(profile.user_id)}
              className={`!min-h-[38px] rounded-full text-xs font-semibold px-5 border transition-colors ${
 profile.viewer_is_following
 ? "bg-[#F3EEE5] border-[#CEC5B5] text-[#292524] hover:text-[#1A1917]"
 : "bg-[#C2410C] hover:bg-[#9A3412] border-[#C2410C] text-white"
 }`}
            >
              {profile.viewer_is_following ? "Following" : "Follow"}
            </button>
          )}
        </div>

        {profile.bio && (
          <p className="text-sm text-[#44403C] leading-relaxed">{profile.bio}</p>
        )}

        <div className="flex items-center gap-5 pt-2 text-xs text-[#57534E] border-t border-[#EFE9DF]">
          <span>
            <strong className="text-[#1A1917] font-bold">{posts.length}</strong> briefs
          </span>
          <span>
            <strong className="text-[#1A1917] font-bold">{profile.follower_count || 0}</strong>{" "}
            followers
          </span>
          <span>
            <strong className="text-[#1A1917] font-bold">{profile.following_count || 0}</strong>{" "}
            following
          </span>
        </div>
      </div>

      {/* Published Briefs */}
      <div className="rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] overflow-hidden">
        <div className="px-5 py-3 border-b border-[#E5DFD3] text-xs font-bold text-[#6B645C]">
          Published briefs
        </div>
        {posts.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Newspaper className="w-6 h-6 text-[#6B645C] mx-auto" />
            <p className="text-sm text-[#6B645C]">No published briefs yet.</p>
          </div>
        ) : (
          <div className="divide-y divide-[#E5DFD3]">
            {posts.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                currentUserId={isSelf ? profile.user_id : null}
                onToggleUpvote={handleToggleUpvote}
                onToggleBookmark={handleToggleBookmark}
                onToggleRestack={handleToggleRestack}
                onToggleFollow={handleToggleFollow}
                onTagClick={(tag) => router.push(`/community?tag=${encodeURIComponent(tag)}`)}
                onReport={(p) => setReportTarget(p)}
              />
            ))}
          </div>
        )}
      </div>

      <ReportModal
        open={Boolean(reportTarget)}
        onClose={() => setReportTarget(null)}
        entityType="post"
        entityId={reportTarget?.id || ""}
        entityLabel={reportTarget?.title}
      />

      <ProfileModal
        open={showEditModal}
        onClose={() => setShowEditModal(false)}
        profile={profile}
        onSaved={(updated) => {
          setProfile(updated);
          if (updated.handle && updated.handle.toLowerCase() !== handle.toLowerCase()) {
            router.replace(`/community/u/${encodeURIComponent(updated.handle)}`);
          }
        }}
      />
    </div>
  );
}
