"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowBigUp,
  Eye,
  FileEdit,
  Globe,
  Loader2,
  Lock,
  MessageSquare,
  PenSquare,
  Search,
  Trash2,
} from "lucide-react";
import { getAuthToken } from "@/lib/auth";
import {
  GS_TAGS,
  getGsTagLabel,
  formatCompactCount,
  formatRelativeTime,
  safeJson,
  type GsTag,
  type PostVisibility,
} from "@/lib/community/types";
import DeleteConfirmModal from "@/components/community/DeleteConfirmModal";

interface MyPostRow {
  id: string;
  title: string;
  summary: string;
  gs_tag: GsTag;
  status: "active" | "draft";
  visibility: PostVisibility;
  upvote_count: number;
  comment_count: number;
  view_count: number;
  cover_image_url: string;
  cover_type: "preset" | "user_upload";
  created_at: string;
  created_at_ms: number;
}

type VisibilityFilter = "all" | "public" | "private" | "draft";
type SortOption = "newest" | "oldest" | "popular";

export default function MyPostsPage() {
  const [posts, setPosts] = useState<MyPostRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MyPostRow | null>(null);

  const [search, setSearch] = useState("");
  const [visFilter, setVisFilter] = useState<VisibilityFilter>("all");
  const [gsFilter, setGsFilter] = useState<string>("All");
  const [sortBy, setSortBy] = useState<SortOption>("newest");

  const loadPosts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error("Please sign in to manage your posts.");
      const res = await fetch("/api/community/profile/connections?type=posts", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "Could not load your posts.");
      setPosts(Array.isArray(data.posts) ? data.posts : []);
    } catch (err: any) {
      setError(err?.message || "Failed to load posts.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPosts();
  }, [loadPosts]);

  const stats = useMemo(() => {
    const pub = posts.filter((p) => p.status === "active" && p.visibility === "public").length;
    const priv = posts.filter((p) => p.status === "active" && p.visibility === "private").length;
    const draft = posts.filter((p) => p.status === "draft").length;
    return { total: posts.length, pub, priv, draft };
  }, [posts]);

  const filteredPosts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return posts
      .filter((p) => {
        if (visFilter === "public") return p.status === "active" && p.visibility === "public";
        if (visFilter === "private") return p.status === "active" && p.visibility === "private";
        if (visFilter === "draft") return p.status === "draft";
        return true;
      })
      .filter((p) => (gsFilter === "All" ? true : p.gs_tag === gsFilter))
      .filter((p) => {
        if (!q) return true;
        return (
          p.title.toLowerCase().includes(q) ||
          p.summary.toLowerCase().includes(q) ||
          p.gs_tag.toLowerCase().includes(q) ||
          getGsTagLabel(p.gs_tag).toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === "oldest") return a.created_at_ms - b.created_at_ms;
        if (sortBy === "popular") {
          const scoreB = b.upvote_count * 10 + b.comment_count * 5 + b.view_count;
          const scoreA = a.upvote_count * 10 + a.comment_count * 5 + a.view_count;
          if (scoreB !== scoreA) return scoreB - scoreA;
        }
        return b.created_at_ms - a.created_at_ms;
      });
  }, [posts, visFilter, gsFilter, search, sortBy]);

  const handleToggleVisibility = async (post: MyPostRow) => {
    if (post.status === "draft") return;
    const nextVis: PostVisibility = post.visibility === "private" ? "public" : "private";
    setBusyId(post.id);
    setError(null);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error("Please sign in.");
      const res = await fetch(`/api/community/posts/${encodeURIComponent(post.id)}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ visibility: nextVis }),
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "Could not update visibility.");
      setPosts((prev) =>
        prev.map((p) => (p.id === post.id ? { ...p, visibility: nextVis } : p))
      );
    } catch (err: any) {
      setError(err?.message || "Update failed.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = (post: MyPostRow) => {
    setDeleteTarget(post);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const token = await getAuthToken();
    if (!token) throw new Error("Please sign in.");
    const res = await fetch(`/api/community/posts/${encodeURIComponent(deleteTarget.id)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await safeJson(res);
    if (!res.ok) throw new Error(data.error || "Could not delete post.");
    setPosts((prev) => prev.filter((p) => p.id !== deleteTarget.id));
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="lg:hidden">
            <Link
              href="/community"
              className="!min-h-[30px] inline-flex items-center gap-1.5 text-xs font-semibold text-[#57534E] hover:text-[#1A1917]"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Community
            </Link>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#1A1917] tracking-tight">
            My Posts
          </h1>
          <p className="text-xs sm:text-sm text-[#6B645C]">
            {stats.total} total · {stats.pub} public · {stats.priv} private · {stats.draft} drafts
          </p>
        </div>

        <Link
          href="/community/new"
          className="!min-h-[40px] px-4 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white text-xs font-semibold gap-1.5"
        >
          <PenSquare className="w-4 h-4" /> New Brief
        </Link>
      </div>

      {error && (
        <div className="rounded-xl bg-[#FFF1F2] border border-[#FECDD3] p-3.5 text-xs text-[#9F1239] font-semibold">
          {error}
        </div>
      )}

      {/* Filter & Sort Toolbar */}
      <div className="rounded-2xl bg-[#FFFFFF] border border-[#E5DFD3] p-4 space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#6B645C] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search your posts by title or summary..."
              className="w-full rounded-xl bg-[#F3EEE5] border border-[#E5DFD3] pl-10 pr-4 py-2 text-sm text-[#1A1917] placeholder:text-[#6B645C] focus:outline-none focus:border-[#FF6719]"
            />
          </div>

          <select
            aria-label="Sort posts"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            className="rounded-xl bg-[#F3EEE5] border border-[#E5DFD3] px-3.5 py-2 text-xs font-semibold text-[#1A1917] focus:outline-none focus:border-[#FF6719] shrink-0"
          >
            <option value="newest">Sort: Newest first</option>
            <option value="oldest">Sort: Oldest first</option>
            <option value="popular">Sort: Most popular</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E5DFD3]">
          {/* Visibility filter */}
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: "all", label: `All (${stats.total})` },
                { id: "public", label: `Public (${stats.pub})` },
                { id: "private", label: `Private (${stats.priv})` },
                { id: "draft", label: `Drafts (${stats.draft})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setVisFilter(opt.id)}
                className={`!min-h-[30px] px-3 rounded-full text-xs font-semibold border transition-colors ${
                  visFilter === opt.id
                    ? "bg-[#C2410C] border-[#C2410C] text-white"
                    : "bg-[#FAF7F2] border-[#E5DFD3] text-[#57534E] hover:text-[#1A1917]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* GS Paper filter */}
          <div className="flex flex-wrap gap-1">
            {["All", ...GS_TAGS].map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => setGsFilter(tag)}
                className={`!min-h-[28px] px-2.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                  gsFilter === tag
                    ? "bg-[#FFF1EB] border-[#FF6719] text-[#C2410C]"
                    : "bg-[#FFFFFF] border-[#E5DFD3] text-[#57534E] hover:text-[#1A1917]"
                }`}
              >
                {tag === "All" ? "All" : getGsTagLabel(tag)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Posts List */}
      <div className="rounded-2xl bg-[#FFFFFF] border border-[#E5DFD3] overflow-hidden divide-y divide-[#E5DFD3]">
        {loading ? (
          <div className="py-16 flex items-center justify-center gap-2 text-sm text-[#57534E]">
            <Loader2 className="w-5 h-5 animate-spin text-[#C2410C]" /> Loading your posts...
          </div>
        ) : filteredPosts.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-2">
            <p className="text-sm font-semibold text-[#1A1917]">No matching posts</p>
            <p className="text-xs text-[#6B645C]">
              Try changing your filters or write a new brief.
            </p>
          </div>
        ) : (
          filteredPosts.map((post) => {
            const isBusy = busyId === post.id;
            const isDraft = post.status === "draft";
            const isPrivate = !isDraft && post.visibility === "private";
            return (
              <div
                key={post.id}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-4 hover:bg-[#FAF7F2] transition-colors"
              >
                <Link
                  href={
                    isDraft
                      ? `/community/new?edit=${encodeURIComponent(post.id)}`
                      : `/community/${encodeURIComponent(post.id)}`
                  }
                  className="!block !min-h-0 w-full sm:w-28 aspect-[16/9] sm:aspect-[4/3] rounded-xl overflow-hidden bg-[#F3EEE5] border border-[#E5DFD3] shrink-0"
                >
                  <img
                    src={post.cover_image_url}
                    alt={post.title}
                    onError={(e) => {
                      const img = e.currentTarget;
                      if (!img.src.endsWith("/community-covers/parliament.svg")) {
                        img.src = "/community-covers/parliament.svg";
                      }
                    }}
                    className={
                      post.cover_type === "user_upload"
                        ? "w-full h-full object-contain bg-[#FFFFFF]"
                        : "w-full h-full object-cover"
                    }
                  />
                </Link>

                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-[#F3EEE5] border border-[#E5DFD3] text-[10px] font-bold text-[#57534E]">
                      {getGsTagLabel(post.gs_tag)}
                    </span>
                    {isDraft ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FFF1EB] border border-[#FFD8C4] text-[10px] font-bold text-[#C2410C]">
                        <FileEdit className="w-3 h-3" /> Draft
                      </span>
                    ) : isPrivate ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FFFBEB] border border-[#FDE68A] text-[10px] font-bold text-[#92400E]">
                        <Lock className="w-3 h-3" /> Private
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-[10px] font-bold text-[#065F46]">
                        <Globe className="w-3 h-3" /> Public
                      </span>
                    )}
                    <span className="text-[11px] text-[#6B645C]">
                      {formatRelativeTime(post.created_at)}
                    </span>
                  </div>

                  <Link
                    href={
                      isDraft
                        ? `/community/new?edit=${encodeURIComponent(post.id)}`
                        : `/community/${encodeURIComponent(post.id)}`
                    }
                    className="!block !min-h-0 text-sm sm:text-base font-bold text-[#1A1917] hover:text-[#C2410C] line-clamp-1"
                  >
                    {post.title}
                  </Link>

                  {post.summary && (
                    <p className="text-xs text-[#57534E] line-clamp-1">{post.summary}</p>
                  )}

                  {!isDraft && (
                    <div className="flex items-center gap-3 text-[11px] text-[#6B645C] pt-0.5">
                      <span className="inline-flex items-center gap-1">
                        <ArrowBigUp className="w-3.5 h-3.5" /> {formatCompactCount(post.upvote_count)}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MessageSquare className="w-3.5 h-3.5" /> {formatCompactCount(post.comment_count)}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Eye className="w-3.5 h-3.5" /> {formatCompactCount(post.view_count)}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {!isDraft && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleVisibility(post)}
                      className={`!min-h-[34px] px-3 rounded-lg text-xs font-semibold border transition-colors gap-1.5 ${
                        isPrivate
                          ? "bg-[#C2410C] hover:bg-[#9A3412] border-[#C2410C] text-white"
                          : "bg-[#FFFFFF] hover:bg-[#FFFBEB] border-[#E5DFD3] hover:border-[#FDE68A] text-[#57534E] hover:text-[#92400E]"
                      }`}
                    >
                      {isPrivate ? (
                        <>
                          <Globe className="w-3.5 h-3.5" /> Make Public
                        </>
                      ) : (
                        <>
                          <Lock className="w-3.5 h-3.5" /> Make Private
                        </>
                      )}
                    </button>
                  )}

                  <Link
                    href={`/community/new?edit=${encodeURIComponent(post.id)}`}
                    className="!min-h-[34px] px-3 rounded-lg bg-[#F3EEE5] hover:bg-[#EAE2D6] border border-[#E5DFD3] text-[#1A1917] text-xs font-semibold gap-1"
                  >
                    <FileEdit className="w-3.5 h-3.5" /> {isDraft ? "Resume" : "Edit"}
                  </Link>

                  <button
                    type="button"
                    aria-label="Delete post"
                    disabled={isBusy}
                    onClick={() => handleDelete(post)}
                    className="!min-h-[34px] !min-w-[34px] rounded-lg bg-[#F3EEE5] hover:bg-[#FFF1F2] border border-[#E5DFD3] hover:border-[#FECDD3] text-[#57534E] hover:text-[#9F1239]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      <DeleteConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={deleteTarget?.title || "Untitled draft"}
        entityLabel={deleteTarget?.status === "draft" ? "draft" : "post"}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
