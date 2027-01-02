"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Pin,
  PinOff,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { getAuthToken } from "@/lib/auth";
import { formatCompactCount, getGsTagLabel, safeJson } from "@/lib/community/types";

interface AdminPostRow {
  id: string;
  title: string;
  summary: string;
  author_id: string;
  author_handle: string;
  channel_name: string | null;
  channel_slug: string | null;
  gs_tag: string;
  status: string;
  visibility: "public" | "private";
  is_pinned?: boolean;
  cover_image_url: string | null;
  cover_type: "preset" | "user_upload";
  view_count: number;
  upvote_count: number;
  comment_count: number;
  restack_count: number;
  created_at: string;
  created_at_ms: number;
}

interface AdminStats {
  total: number;
  active: number;
  draft: number;
  flagged: number;
  removed: number;
}

const STATUS_DOT: Record<string, string> = {
  active: "bg-emerald-500",
  draft: "bg-slate-400",
  flagged: "bg-orange-500",
  removed: "bg-rose-400",
};

const STATUS_TEXT: Record<string, string> = {
  active: "text-slate-700",
  draft: "text-slate-500",
  flagged: "text-orange-700 font-medium",
  removed: "text-rose-700",
};

export default function AdminPostsTab() {
  const [posts, setPosts] = useState<AdminPostRow[]>([]);
  const [stats, setStats] = useState<AdminStats>({
    total: 0,
    active: 0,
    draft: 0,
    flagged: 0,
    removed: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "active" | "draft" | "flagged" | "removed"
  >("all");

  const [pendingDelete, setPendingDelete] = useState<AdminPostRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setQuery(searchInput.trim()), 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadPosts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getAuthToken();
      if (!token) {
        setError("Please sign in as an admin.");
        return;
      }
      const params = new URLSearchParams();
      if (query) params.set("q", query);
      if (statusFilter !== "all") params.set("status", statusFilter);
      params.set("limit", "250");

      const res = await fetch(`/api/admin/community/posts?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "Failed to load community posts.");
      setPosts(Array.isArray(data.posts) ? data.posts : []);
      if (data.stats) setStats(data.stats);
    } catch (err: any) {
      setError(err?.message || "Could not load community posts.");
    } finally {
      setLoading(false);
    }
  }, [query, statusFilter]);

  useEffect(() => {
    loadPosts();
  }, [loadPosts]);

  useEffect(() => {
    if (!pendingDelete) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !deleting) {
        setPendingDelete(null);
        setDeleteError(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pendingDelete, deleting]);

  const handlePatchPost = async (
    post: AdminPostRow,
    payload: {
      action: "restore" | "pin" | "unpin" | "set_visibility";
      visibility?: "public" | "private";
    },
    successMsg: string
  ) => {
    setBusyId(post.id);
    setError(null);
    setNotice(null);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error("Please sign in as an admin.");
      const res = await fetch(
        `/api/admin/community/posts/${encodeURIComponent(post.id)}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(payload),
        }
      );
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "Action failed.");
      setNotice(successMsg);
      await loadPosts();
    } catch (err: any) {
      setError(err?.message || "Could not update post.");
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    setDeleteError(null);
    setNotice(null);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error("Please sign in as an admin.");
      const res = await fetch(
        `/api/admin/community/posts/${encodeURIComponent(pendingDelete.id)}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "Failed to delete post.");

      const c = data.cleanup || {};
      const cleaned =
        Number(c.comments || 0) +
        Number(c.upvotes || 0) +
        Number(c.bookmarks || 0) +
        Number(c.restacks || 0) +
        Number(c.reports || 0);
      setNotice(
        `Deleted “${pendingDelete.title}” and ${cleaned} linked ${cleaned === 1 ? "record" : "records"}.`
      );
      setPendingDelete(null);
      await loadPosts();
    } catch (err: any) {
      setDeleteError(err?.message || "Delete failed.");
    } finally {
      setDeleting(false);
    }
  };

  const formatDate = (iso: string) => {
    if (!iso) return "—";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "—";
    return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  };

  const statusTabs: {
    id: "all" | "active" | "draft" | "flagged" | "removed";
    label: string;
    count: number;
  }[] = [
    { id: "all", label: "All", count: stats.total },
    { id: "active", label: "Active", count: stats.active },
    { id: "draft", label: "Drafts", count: stats.draft },
    { id: "flagged", label: "Flagged", count: stats.flagged },
    { id: "removed", label: "Removed", count: stats.removed },
  ];

  return (
    <div className="space-y-4">
      {/* Notices */}
      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[13px] text-rose-700 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Dismiss error"
            className="!min-h-0 p-1 text-rose-400 hover:text-rose-700 rounded cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[13px] text-slate-700 flex items-center justify-between gap-3">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss message"
            className="!min-h-0 p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Unified Surface: Tabs + Search + Refresh + Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        {/* Toolbar */}
        <div className="px-4 py-3 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-0.5 overflow-x-auto no-scrollbar">
            {statusTabs.map(({ id, label, count }) => {
              const active = statusFilter === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setStatusFilter(id)}
                  className={`!min-h-[32px] px-3 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    active
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  {label}
                  <span
                    className={`ml-1.5 tabular-nums ${
                      active ? "text-slate-300" : "text-slate-400"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 lg:w-64 lg:flex-initial">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search title, @handle, or ID"
                className="w-full rounded-md border border-slate-200 bg-slate-50 focus:bg-white pl-8 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 transition-colors"
              />
            </div>
            <button
              type="button"
              onClick={loadPosts}
              disabled={loading}
              aria-label="Refresh posts"
              className="!min-h-[32px] inline-flex items-center gap-1.5 px-3 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer disabled:opacity-50 transition-colors shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        </div>

        {/* Table Body */}
        {loading ? (
          <div className="py-16 flex items-center justify-center gap-2 text-[13px] text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-slate-400" />
            Loading posts...
          </div>
        ) : posts.length === 0 ? (
          <div className="py-16 text-center text-[13px] text-slate-500">
            No posts match this view.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-medium uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 pl-4 pr-3">Post</th>
                  <th className="py-2.5 px-3">Author</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right hidden sm:table-cell">Views</th>
                  <th className="py-2.5 px-3 text-right hidden md:table-cell">Upvotes</th>
                  <th className="py-2.5 px-3 text-right hidden lg:table-cell">Comments</th>
                  <th className="py-2.5 px-3 hidden xl:table-cell">Created</th>
                  <th className="py-2.5 pl-3 pr-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {posts.map((p) => {
                  const isBusy = busyId === p.id;
                  const canRestore = p.status === "flagged" || p.status === "removed";
                  const isActivePublic = p.status === "active" && p.visibility !== "private";
                  const isActive = p.status === "active";

                  return (
                    <tr key={p.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3 pl-4 pr-3 max-w-[340px]">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-8 rounded bg-slate-100 border border-slate-200/80 overflow-hidden shrink-0 hidden sm:block">
                            {p.cover_image_url && (
                              <img
                                src={p.cover_image_url}
                                alt=""
                                onError={(e) => {
                                  e.currentTarget.style.display = "none";
                                }}
                                className="w-full h-full object-cover"
                              />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              {p.is_pinned && (
                                <Pin className="w-3 h-3 text-slate-500 shrink-0" />
                              )}
                              <span className="text-[13.5px] font-medium text-slate-900 truncate">
                                {p.title}
                              </span>
                              {p.status !== "removed" && (
                                <Link
                                  href={`/community/${encodeURIComponent(p.id)}`}
                                  target="_blank"
                                  title="Open post"
                                  className="!min-h-0 text-slate-300 hover:text-slate-700 shrink-0 transition-colors"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                </Link>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-400 truncate mt-0.5">
                              {getGsTagLabel(p.gs_tag)}
                              {p.visibility === "private" ? " · Private" : ""}
                              {p.is_pinned ? " · Pinned" : ""}
                              {" · "}
                              <span className="font-mono">{p.id.slice(0, 10)}</span>
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-3 text-[13px] whitespace-nowrap">
                        <span className="text-slate-800">@{p.author_handle || "unknown"}</span>
                        {p.channel_name && (
                          <p className="text-[11px] text-slate-400 truncate max-w-[140px]">
                            {p.channel_name}
                          </p>
                        )}
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs capitalize ${
                            STATUS_TEXT[p.status] || "text-slate-500"
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              STATUS_DOT[p.status] || "bg-slate-300"
                            }`}
                          />
                          {p.status}
                          {p.visibility === "private" && (
                            <Lock className="w-3 h-3 text-slate-400 ml-0.5" />
                          )}
                        </span>
                      </td>

                      <td className="py-3 px-3 text-right text-[13px] text-slate-600 tabular-nums hidden sm:table-cell">
                        {formatCompactCount(p.view_count)}
                      </td>
                      <td className="py-3 px-3 text-right text-[13px] text-slate-600 tabular-nums hidden md:table-cell">
                        {formatCompactCount(p.upvote_count)}
                      </td>
                      <td className="py-3 px-3 text-right text-[13px] text-slate-600 tabular-nums hidden lg:table-cell">
                        {formatCompactCount(p.comment_count)}
                      </td>

                      <td className="py-3 px-3 text-xs text-slate-500 whitespace-nowrap hidden xl:table-cell">
                        {formatDate(p.created_at)}
                      </td>

                      <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          {canRestore && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                handlePatchPost(
                                  p,
                                  { action: "restore" },
                                  `Restored “${p.title}”.`
                                )
                              }
                              title="Restore post"
                              className="!min-h-[32px] inline-flex items-center gap-1 px-2 rounded-md text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Restore
                            </button>
                          )}

                          {isActivePublic && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                handlePatchPost(
                                  p,
                                  { action: p.is_pinned ? "unpin" : "pin" },
                                  p.is_pinned
                                    ? `Unpinned “${p.title}”.`
                                    : `Pinned “${p.title}”.`
                                )
                              }
                              title={p.is_pinned ? "Unpin post" : "Pin post"}
                              className="!min-h-[30px] inline-flex items-center gap-1 px-2 rounded-md text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              {p.is_pinned ? (
                                <PinOff className="w-3.5 h-3.5" />
                              ) : (
                                <Pin className="w-3.5 h-3.5" />
                              )}
                              <span className="hidden xl:inline">
                                {p.is_pinned ? "Unpin" : "Pin"}
                              </span>
                            </button>
                          )}

                          {isActive && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                const nextVis = p.visibility === "private" ? "public" : "private";
                                handlePatchPost(
                                  p,
                                  { action: "set_visibility", visibility: nextVis },
                                  `Set “${p.title}” to ${nextVis}.`
                                );
                              }}
                              title={
                                p.visibility === "private" ? "Make public" : "Make private"
                              }
                              className="!min-h-[30px] inline-flex items-center gap-1 px-2 rounded-md text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              {p.visibility === "private" ? (
                                <Eye className="w-3.5 h-3.5" />
                              ) : (
                                <EyeOff className="w-3.5 h-3.5" />
                              )}
                              <span className="hidden xl:inline">
                                {p.visibility === "private" ? "Public" : "Private"}
                              </span>
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setDeleteError(null);
                              setPendingDelete(p);
                            }}
                            title="Delete permanently"
                            className="!min-h-[30px] inline-flex items-center gap-1 px-2 rounded-md text-xs font-medium text-slate-500 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            {isBusy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                            <span className="hidden sm:inline">Delete</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      {pendingDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-post-modal-title"
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => {
            if (!deleting) {
              setPendingDelete(null);
              setDeleteError(null);
            }
          }}
        >
          <div
            className="w-full max-w-sm rounded-xl bg-white border border-slate-200 shadow-xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5">
              <h2
                id="delete-post-modal-title"
                className="text-[15px] font-semibold text-slate-900"
              >
                Delete post permanently?
              </h2>
              <p className="text-[13px] text-slate-500 leading-relaxed">
                <strong className="text-slate-800 font-medium">
                  “{pendingDelete.title}”
                </strong>{" "}
                by @{pendingDelete.author_handle || "unknown"} will be erased along with its comments, upvotes, bookmarks, restacks, reports, and uploaded image.
              </p>
            </div>

            {deleteError && (
              <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {deleteError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deleting}
                onClick={() => {
                  setPendingDelete(null);
                  setDeleteError(null);
                }}
                className="!min-h-[34px] px-3.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="!min-h-[34px] inline-flex items-center gap-1.5 px-3.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium cursor-pointer disabled:opacity-60"
              >
                {deleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {deleting ? "Deleting..." : "Delete post"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
