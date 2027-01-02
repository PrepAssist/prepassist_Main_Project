"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ExternalLink,
  Loader2,
  RefreshCw,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { getAuthToken } from "@/lib/auth";
import { formatRelativeTime, getGsTagLabel, safeJson } from "@/lib/community/types";

interface ReportItem {
  id: string;
  reporter_id: string;
  entity_type: "post" | "comment";
  entity_id: string;
  post_id?: string | null;
  reason: string;
  details?: string | null;
  status: string;
  created_at: string;
  target_preview?: {
    title?: string;
    body?: string;
    author_handle?: string;
    status?: string;
  } | null;
}

interface FlaggedPostItem {
  id: string;
  title: string;
  author_handle: string;
  gs_tag?: string;
  status: string;
  spam_flags?: string[];
  created_at: string;
}

interface FlaggedCommentItem {
  id: string;
  post_id: string;
  author_handle: string;
  body: string;
  status: string;
  spam_flags?: string[];
  created_at: string;
}

type SubView = "reports" | "flagged_posts" | "flagged_comments";

export default function AdminReportsTab() {
  const [subView, setSubView] = useState<SubView>("reports");
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [flaggedPosts, setFlaggedPosts] = useState<FlaggedPostItem[]>([]);
  const [flaggedComments, setFlaggedComments] = useState<FlaggedCommentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [pendingDeleteComment, setPendingDeleteComment] = useState<{
    id: string;
    preview: string;
    reportId?: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getAuthToken();
      if (!token) {
        setError("Please sign in as an admin.");
        return;
      }
      const res = await fetch("/api/admin/community/reports", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "Failed to load reports.");
      setReports(Array.isArray(data.reports) ? data.reports : []);
      setFlaggedPosts(Array.isArray(data.flagged_posts) ? data.flagged_posts : []);
      setFlaggedComments(Array.isArray(data.flagged_comments) ? data.flagged_comments : []);
    } catch (err: any) {
      setError(err?.message || "Could not load reports.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  useEffect(() => {
    if (!pendingDeleteComment) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !deleting) {
        setPendingDeleteComment(null);
        setDeleteError(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pendingDeleteComment, deleting]);

  const runAction = async (
    payload: {
      action:
        | "approve_post"
        | "approve_comment"
        | "remove_post"
        | "remove_comment"
        | "hard_delete_comment"
        | "dismiss_report";
      target_id?: string;
      report_id?: string;
      reason?: string;
    },
    busyKey: string,
    successMsg: string
  ) => {
    setBusyId(busyKey);
    setError(null);
    setNotice(null);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error("Please sign in as an admin.");
      const res = await fetch("/api/admin/community/reports", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "Action failed.");
      setNotice(successMsg);
      await loadReports();
    } catch (err: any) {
      setError(err?.message || "Could not complete moderation action.");
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDeleteComment = async () => {
    if (!pendingDeleteComment) return;
    setDeleting(true);
    setDeleteError(null);
    setNotice(null);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error("Please sign in as an admin.");
      const res = await fetch("/api/admin/community/reports", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: "hard_delete_comment",
          target_id: pendingDeleteComment.id,
          report_id: pendingDeleteComment.reportId,
        }),
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "Delete failed.");
      setNotice("Comment permanently deleted.");
      setPendingDeleteComment(null);
      await loadReports();
    } catch (err: any) {
      setDeleteError(err?.message || "Delete failed.");
    } finally {
      setDeleting(false);
    }
  };

  const subTabs: { id: SubView; label: string; count: number }[] = [
    { id: "reports", label: "Reports", count: reports.length },
    { id: "flagged_posts", label: "Flagged Posts", count: flaggedPosts.length },
    { id: "flagged_comments", label: "Flagged Comments", count: flaggedComments.length },
  ];

  return (
    <div className="space-y-4">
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

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        {/* Toolbar */}
        <div className="px-4 py-2.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-0.5 overflow-x-auto no-scrollbar">
            {subTabs.map(({ id, label, count }) => {
              const active = subView === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSubView(id)}
                  className={`!min-h-[30px] px-2.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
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

          <button
            type="button"
            onClick={loadReports}
            disabled={loading}
            aria-label="Refresh reports"
            className="!min-h-[34px] inline-flex items-center gap-1.5 px-3 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer disabled:opacity-50 transition-colors shrink-0 self-start sm:self-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>

        {/* Content */}
        {loading ? (
          <div className="py-16 flex items-center justify-center gap-2 text-[13px] text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-slate-400" />
            Loading moderation queue...
          </div>
        ) : subView === "reports" ? (
          reports.length === 0 ? (
            <div className="py-16 text-center text-[13px] text-slate-500">
              No reports in the queue.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-medium uppercase tracking-wider text-slate-500">
                    <th className="py-2.5 pl-4 pr-3">Target</th>
                    <th className="py-2.5 px-3">Reason</th>
                    <th className="py-2.5 px-3 hidden md:table-cell">Status</th>
                    <th className="py-2.5 px-3 hidden lg:table-cell">Reported</th>
                    <th className="py-2.5 pl-3 pr-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reports.map((r) => {
                    const isBusy = busyId === r.id;
                    const isPost = r.entity_type === "post";
                    const postLink = isPost
                      ? `/community/${encodeURIComponent(r.entity_id)}`
                      : r.post_id
                      ? `/community/${encodeURIComponent(r.post_id)}`
                      : null;
                    const previewText = isPost
                      ? r.target_preview?.title || r.entity_id
                      : r.target_preview?.body || r.entity_id;

                    return (
                      <tr key={r.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="py-3 pl-4 pr-3 max-w-[340px]">
                          <div className="flex items-center gap-1.5">
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-semibold uppercase text-slate-600 shrink-0">
                              {r.entity_type}
                            </span>
                            <span className="text-[13px] font-medium text-slate-900 truncate">
                              {previewText}
                            </span>
                            {postLink && (
                              <Link
                                href={postLink}
                                target="_blank"
                                title="Open post"
                                className="!min-h-0 text-slate-300 hover:text-slate-700 shrink-0"
                              >
                                <ExternalLink className="w-3 h-3" />
                              </Link>
                            )}
                          </div>
                          {r.target_preview?.author_handle && (
                            <p className="text-[11px] text-slate-400 mt-0.5">
                              by @{r.target_preview.author_handle}
                              {r.target_preview.status ? ` · ${r.target_preview.status}` : ""}
                            </p>
                          )}
                        </td>

                        <td className="py-3 px-3 max-w-[220px]">
                          <span className="text-xs font-medium text-slate-800 block truncate">
                            {r.reason}
                          </span>
                          {r.details && (
                            <p className="text-[11px] text-slate-500 truncate mt-0.5">
                              {r.details}
                            </p>
                          )}
                        </td>

                        <td className="py-3 px-3 hidden md:table-cell whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5 text-xs capitalize text-slate-600">
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                r.status === "open"
                                  ? "bg-orange-500"
                                  : r.status === "resolved"
                                  ? "bg-emerald-500"
                                  : "bg-slate-400"
                              }`}
                            />
                            {r.status}
                          </span>
                        </td>

                        <td className="py-3 px-3 text-xs text-slate-500 whitespace-nowrap hidden lg:table-cell">
                          {formatRelativeTime(r.created_at)}
                        </td>

                        <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                runAction(
                                  {
                                    action: isPost ? "approve_post" : "approve_comment",
                                    target_id: r.entity_id,
                                    report_id: r.id,
                                  },
                                  r.id,
                                  `Approved ${r.entity_type}.`
                                )
                              }
                              className="!min-h-[32px] inline-flex items-center gap-1 px-2 rounded-md text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span className="hidden xl:inline">Approve</span>
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                runAction(
                                  { action: "dismiss_report", report_id: r.id },
                                  r.id,
                                  "Report dismissed."
                                )
                              }
                              className="!min-h-[30px] px-2 rounded-md text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
                            >
                              Dismiss
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                runAction(
                                  {
                                    action: isPost ? "remove_post" : "remove_comment",
                                    target_id: r.entity_id,
                                    report_id: r.id,
                                  },
                                  r.id,
                                  `Removed ${r.entity_type}.`
                                )
                              }
                              className="!min-h-[32px] px-2 rounded-md text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
                            >
                              Remove
                            </button>

                            {!isPost && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  setDeleteError(null);
                                  setPendingDeleteComment({
                                    id: r.entity_id,
                                    preview: previewText,
                                    reportId: r.id,
                                  });
                                }}
                                title="Permanently delete comment"
                                className="!min-h-[30px] inline-flex items-center gap-1 px-2 rounded-md text-xs font-medium text-slate-500 hover:text-rose-700 hover:bg-rose-50 cursor-pointer disabled:opacity-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : subView === "flagged_posts" ? (
          flaggedPosts.length === 0 ? (
            <div className="py-16 text-center text-[13px] text-slate-500">
              No flagged posts.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-medium uppercase tracking-wider text-slate-500">
                    <th className="py-2.5 pl-4 pr-3">Post</th>
                    <th className="py-2.5 px-3">Author</th>
                    <th className="py-2.5 px-3 hidden md:table-cell">Flags</th>
                    <th className="py-2.5 px-3 hidden lg:table-cell">Created</th>
                    <th className="py-2.5 pl-3 pr-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {flaggedPosts.map((p) => {
                    const isBusy = busyId === p.id;
                    return (
                      <tr key={p.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="py-3 pl-4 pr-3 max-w-[340px]">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[13.5px] font-medium text-slate-900 truncate">
                              {p.title}
                            </span>
                            <Link
                              href={`/community/${encodeURIComponent(p.id)}`}
                              target="_blank"
                              className="!min-h-0 text-slate-300 hover:text-slate-700 shrink-0"
                            >
                              <ExternalLink className="w-3 h-3" />
                            </Link>
                          </div>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            {getGsTagLabel(p.gs_tag)} · <span className="font-mono">{p.id.slice(0, 10)}</span>
                          </p>
                        </td>
                        <td className="py-3 px-3 text-[13px] text-slate-700 whitespace-nowrap">
                          @{p.author_handle || "unknown"}
                        </td>
                        <td className="py-3 px-3 hidden md:table-cell">
                          <div className="flex flex-wrap gap-1">
                            {(Array.isArray(p.spam_flags) ? p.spam_flags : []).map((f) => (
                              <span
                                key={f}
                                className="px-1.5 py-0.5 rounded bg-orange-50 text-orange-700 text-[11px] font-medium"
                              >
                                {f}
                              </span>
                            ))}
                            {(!p.spam_flags || p.spam_flags.length === 0) && (
                              <span className="text-xs text-slate-400">Flagged</span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-500 whitespace-nowrap hidden lg:table-cell">
                          {formatRelativeTime(p.created_at)}
                        </td>
                        <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                runAction(
                                  { action: "approve_post", target_id: p.id },
                                  p.id,
                                  `Approved “${p.title}”.`
                                )
                              }
                              className="!min-h-[30px] inline-flex items-center gap-1 px-2.5 rounded-md text-xs font-medium text-emerald-700 hover:bg-emerald-50 cursor-pointer disabled:opacity-50"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                runAction(
                                  { action: "remove_post", target_id: p.id },
                                  p.id,
                                  `Removed “${p.title}”.`
                                )
                              }
                              className="!min-h-[30px] px-2.5 rounded-md text-xs font-medium text-rose-700 hover:bg-rose-50 cursor-pointer disabled:opacity-50"
                            >
                              Remove
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : flaggedComments.length === 0 ? (
          <div className="py-16 text-center text-[13px] text-slate-500">
            No flagged comments.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-medium uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 pl-4 pr-3">Comment</th>
                  <th className="py-2.5 px-3">Author</th>
                  <th className="py-2.5 px-3 hidden md:table-cell">Flags</th>
                  <th className="py-2.5 px-3 hidden lg:table-cell">Created</th>
                  <th className="py-2.5 pl-3 pr-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {flaggedComments.map((c) => {
                  const isBusy = busyId === c.id;
                  return (
                    <tr key={c.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3 pl-4 pr-3 max-w-[360px]">
                        <p className="text-[13px] text-slate-900 line-clamp-2">{c.body}</p>
                        {c.post_id && (
                          <Link
                            href={`/community/${encodeURIComponent(c.post_id)}`}
                            target="_blank"
                            className="!min-h-0 inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-700 mt-0.5"
                          >
                            View thread
                            <ExternalLink className="w-2.5 h-2.5" />
                          </Link>
                        )}
                      </td>
                      <td className="py-3 px-3 text-[13px] text-slate-700 whitespace-nowrap">
                        @{c.author_handle || "unknown"}
                      </td>
                      <td className="py-3 px-3 hidden md:table-cell">
                        <div className="flex flex-wrap gap-1">
                          {(Array.isArray(c.spam_flags) ? c.spam_flags : []).map((f) => (
                            <span
                              key={f}
                              className="px-1.5 py-0.5 rounded bg-orange-50 text-orange-700 text-[11px] font-medium"
                            >
                              {f}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-500 whitespace-nowrap hidden lg:table-cell">
                        {formatRelativeTime(c.created_at)}
                      </td>
                      <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              runAction(
                                { action: "approve_comment", target_id: c.id },
                                c.id,
                                "Approved comment."
                              )
                            }
                            className="!min-h-[32px] inline-flex items-center gap-1 px-2 rounded-md text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              runAction(
                                { action: "remove_comment", target_id: c.id },
                                c.id,
                                "Removed comment."
                              )
                            }
                            className="!min-h-[32px] px-2 rounded-md text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
                          >
                            Remove
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setDeleteError(null);
                              setPendingDeleteComment({
                                id: c.id,
                                preview: c.body,
                              });
                            }}
                            title="Delete comment permanently"
                            className="!min-h-[30px] inline-flex items-center gap-1 px-2 rounded-md text-xs font-medium text-slate-500 hover:text-rose-700 hover:bg-rose-50 cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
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

      {/* Delete Comment Confirmation Modal */}
      {pendingDeleteComment && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-comment-modal-title"
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => {
            if (!deleting) {
              setPendingDeleteComment(null);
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
                id="delete-comment-modal-title"
                className="text-[15px] font-semibold text-slate-900"
              >
                Delete comment permanently?
              </h2>
              <p className="text-[13px] text-slate-500 leading-relaxed line-clamp-3">
                “{pendingDeleteComment.preview}” will be erased along with its upvotes and reports.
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
                  setPendingDeleteComment(null);
                  setDeleteError(null);
                }}
                className="!min-h-[34px] px-3.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDeleteComment}
                className="!min-h-[34px] inline-flex items-center gap-1.5 px-3.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium cursor-pointer disabled:opacity-60"
              >
                {deleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {deleting ? "Deleting..." : "Delete comment"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
