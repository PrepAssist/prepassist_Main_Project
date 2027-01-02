"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Ban,
  ExternalLink,
  Loader2,
  Pencil,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { getAuthToken } from "@/lib/auth";
import {
  formatCompactCount,
  getGsTagLabel,
  GS_TAGS,
  type GsTag,
  safeJson,
} from "@/lib/community/types";

interface AdminChannelRow {
  id: string;
  name: string;
  slug: string;
  tagline: string;
  description: string;
  owner_id: string;
  owner_handle: string;
  gs_focus: string[];
  avatar_url: string | null;
  subscriber_count: number;
  post_count: number;
  status: "active" | "suspended" | "removed";
  created_at?: string;
}

interface ChannelStats {
  total: number;
  active: number;
  suspended: number;
  removed: number;
}

const STATUS_DOT: Record<string, string> = {
  active: "bg-emerald-500",
  suspended: "bg-orange-500",
  removed: "bg-rose-400",
};

const STATUS_TEXT: Record<string, string> = {
  active: "text-slate-700",
  suspended: "text-orange-700 font-medium",
  removed: "text-rose-700",
};

export default function AdminChannelsTab() {
  const [channels, setChannels] = useState<AdminChannelRow[]>([]);
  const [stats, setStats] = useState<ChannelStats>({
    total: 0,
    active: 0,
    suspended: 0,
    removed: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "active" | "suspended" | "removed"
  >("all");

  // Edit Modal state
  const [editing, setEditing] = useState<AdminChannelRow | null>(null);
  const [editName, setEditName] = useState("");
  const [editTagline, setEditTagline] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editFocus, setEditFocus] = useState<GsTag[]>([]);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Delete Modal state
  const [pendingDelete, setPendingDelete] = useState<AdminChannelRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setQuery(searchInput.trim()), 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadChannels = useCallback(async () => {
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

      const res = await fetch(`/api/admin/community/channels?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "Failed to load channels.");
      setChannels(Array.isArray(data.channels) ? data.channels : []);
      if (data.stats) setStats(data.stats);
    } catch (err: any) {
      setError(err?.message || "Could not load channels.");
    } finally {
      setLoading(false);
    }
  }, [query, statusFilter]);

  useEffect(() => {
    loadChannels();
  }, [loadChannels]);

  useEffect(() => {
    if (!editing && !pendingDelete) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (editing && !savingEdit) {
        setEditing(null);
        setEditError(null);
      } else if (pendingDelete && !deleting) {
        setPendingDelete(null);
        setDeleteError(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editing, savingEdit, pendingDelete, deleting]);

  const openEditModal = (ch: AdminChannelRow) => {
    setEditing(ch);
    setEditName(ch.name || "");
    setEditTagline(ch.tagline || "");
    setEditDescription(ch.description || "");
    setEditFocus(
      (Array.isArray(ch.gs_focus) ? ch.gs_focus : []).filter((t): t is GsTag =>
        GS_TAGS.includes(t as GsTag)
      )
    );
    setEditError(null);
  };

  const toggleFocusTag = (tag: GsTag) => {
    setEditFocus((prev) => {
      if (prev.includes(tag)) return prev.filter((t) => t !== tag);
      if (prev.length >= 3) return prev;
      return [...prev, tag];
    });
  };

  const handleSaveEdit = async () => {
    if (!editing) return;
    if (!editName.trim()) {
      setEditError("Channel name is required.");
      return;
    }
    setSavingEdit(true);
    setEditError(null);
    setNotice(null);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error("Please sign in as an admin.");
      const res = await fetch("/api/admin/community/channels", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          channel_id: editing.id,
          action: "edit",
          name: editName.trim(),
          tagline: editTagline.trim(),
          description: editDescription.trim(),
          gs_focus: editFocus,
        }),
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "Failed to update channel.");
      setNotice(`Updated channel “${editName.trim()}”.`);
      setEditing(null);
      await loadChannels();
    } catch (err: any) {
      setEditError(err?.message || "Update failed.");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleStatusToggle = async (ch: AdminChannelRow, action: "suspend" | "restore") => {
    setBusyId(ch.id);
    setError(null);
    setNotice(null);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error("Please sign in as an admin.");
      const res = await fetch("/api/admin/community/channels", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ channel_id: ch.id, action }),
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "Action failed.");
      setNotice(
        action === "suspend"
          ? `Suspended channel “${ch.name}”.`
          : `Restored channel “${ch.name}”.`
      );
      await loadChannels();
    } catch (err: any) {
      setError(err?.message || "Could not update channel.");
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
        `/api/admin/community/channels?channel_id=${encodeURIComponent(pendingDelete.id)}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "Failed to delete channel.");
      setNotice(`Deleted channel “${pendingDelete.name}”.`);
      setPendingDelete(null);
      await loadChannels();
    } catch (err: any) {
      setDeleteError(err?.message || "Delete failed.");
    } finally {
      setDeleting(false);
    }
  };

  const statusTabs: {
    id: "all" | "active" | "suspended" | "removed";
    label: string;
    count: number;
  }[] = [
    { id: "all", label: "All", count: stats.total },
    { id: "active", label: "Active", count: stats.active },
    { id: "suspended", label: "Suspended", count: stats.suspended },
    { id: "removed", label: "Removed", count: stats.removed },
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
        <div className="px-4 py-2.5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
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
                placeholder="Search name, @slug, or owner"
                className="w-full rounded-md border border-slate-200 bg-slate-50 focus:bg-white pl-8 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 transition-colors"
              />
            </div>
            <button
              type="button"
              onClick={loadChannels}
              disabled={loading}
              aria-label="Refresh channels"
              className="!min-h-[34px] inline-flex items-center gap-1.5 px-3 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer disabled:opacity-50 transition-colors shrink-0"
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
            Loading channels...
          </div>
        ) : channels.length === 0 ? (
          <div className="py-16 text-center text-[13px] text-slate-500">
            No channels match this view.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-medium uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 pl-4 pr-3">Channel</th>
                  <th className="py-2.5 px-3">Owner</th>
                  <th className="py-2.5 px-3 hidden lg:table-cell">Categories</th>
                  <th className="py-2.5 px-3 text-right hidden sm:table-cell">Subscribers</th>
                  <th className="py-2.5 px-3 text-right hidden md:table-cell">Posts</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 pl-3 pr-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {channels.map((ch) => {
                  const isBusy = busyId === ch.id;
                  const canRestore = ch.status === "suspended" || ch.status === "removed";
                  return (
                    <tr key={ch.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3 pl-4 pr-3 max-w-[280px]">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 overflow-hidden shrink-0 hidden sm:flex items-center justify-center text-xs font-semibold text-slate-500">
                            {ch.avatar_url ? (
                              <img
                                src={ch.avatar_url}
                                alt=""
                                onError={(e) => {
                                  e.currentTarget.style.display = "none";
                                }}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              (ch.name || "C").charAt(0).toUpperCase()
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[13.5px] font-medium text-slate-900 truncate">
                                {ch.name}
                              </span>
                              {ch.status === "active" && ch.slug && (
                                <Link
                                  href={`/community/c/${encodeURIComponent(ch.slug)}`}
                                  target="_blank"
                                  title="Open channel"
                                  className="!min-h-0 text-slate-300 hover:text-slate-700 shrink-0 transition-colors"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                </Link>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-400 truncate mt-0.5 font-mono">
                              @{ch.slug}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-3 text-[13px] text-slate-700 whitespace-nowrap">
                        @{ch.owner_handle || "unknown"}
                      </td>

                      <td className="py-3 px-3 hidden lg:table-cell">
                        <div className="flex flex-wrap gap-1 max-w-[200px]">
                          {(Array.isArray(ch.gs_focus) ? ch.gs_focus : []).slice(0, 3).map((t) => (
                            <span
                              key={t}
                              className="px-1.5 py-0.5 rounded bg-slate-100 text-[11px] font-medium text-slate-600"
                            >
                              {getGsTagLabel(t)}
                            </span>
                          ))}
                          {(!ch.gs_focus || ch.gs_focus.length === 0) && (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-right text-[13px] text-slate-600 tabular-nums hidden sm:table-cell">
                        {formatCompactCount(ch.subscriber_count)}
                      </td>
                      <td className="py-3 px-3 text-right text-[13px] text-slate-600 tabular-nums hidden md:table-cell">
                        {formatCompactCount(ch.post_count)}
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs capitalize ${
                            STATUS_TEXT[ch.status] || "text-slate-500"
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              STATUS_DOT[ch.status] || "bg-slate-300"
                            }`}
                          />
                          {ch.status}
                        </span>
                      </td>

                      <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => openEditModal(ch)}
                            title="Edit channel"
                            className="!min-h-[32px] inline-flex items-center gap-1 px-2 rounded-md text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span className="hidden xl:inline">Edit</span>
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleStatusToggle(ch, canRestore ? "restore" : "suspend")
                            }
                            className={`!min-h-[30px] inline-flex items-center gap-1 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                              canRestore
                                ? "text-slate-700 hover:bg-slate-100"
                                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                            }`}
                          >
                            {canRestore ? (
                              <RotateCcw className="w-3.5 h-3.5" />
                            ) : (
                              <Ban className="w-3.5 h-3.5" />
                            )}
                            <span>{canRestore ? "Restore" : "Suspend"}</span>
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setDeleteError(null);
                              setPendingDelete(ch);
                            }}
                            title="Delete channel"
                            className="!min-h-[32px] inline-flex items-center gap-1 px-2 rounded-md text-xs font-medium text-slate-500 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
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

      {/* Edit Channel Modal */}
      {editing && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-channel-modal-title"
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => {
            if (!savingEdit) {
              setEditing(null);
              setEditError(null);
            }
          }}
        >
          <div
            className="w-full max-w-md rounded-xl bg-white border border-slate-200 shadow-xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="edit-channel-modal-title"
                  className="text-[15px] font-semibold text-slate-900"
                >
                  Edit channel
                </h2>
                <p className="text-xs text-slate-400 font-mono mt-0.5">@{editing.slug}</p>
              </div>
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => {
                  setEditing(null);
                  setEditError(null);
                }}
                aria-label="Close modal"
                className="!min-h-0 p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">Name</label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  maxLength={60}
                  className="w-full rounded-md border border-slate-200 bg-slate-50 focus:bg-white px-3 py-2 text-[13px] text-slate-900 focus:outline-none focus:border-slate-400"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">Tagline</label>
                <input
                  type="text"
                  value={editTagline}
                  onChange={(e) => setEditTagline(e.target.value)}
                  maxLength={120}
                  className="w-full rounded-md border border-slate-200 bg-slate-50 focus:bg-white px-3 py-2 text-[13px] text-slate-900 focus:outline-none focus:border-slate-400"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">Description</label>
                <textarea
                  rows={3}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  maxLength={500}
                  className="w-full rounded-md border border-slate-200 bg-slate-50 focus:bg-white px-3 py-2 text-[13px] text-slate-900 focus:outline-none focus:border-slate-400 resize-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700">
                  Categories <span className="text-slate-400 font-normal">(up to 3)</span>
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {GS_TAGS.map((tag) => {
                    const selected = editFocus.includes(tag);
                    const maxed = !selected && editFocus.length >= 3;
                    return (
                      <button
                        key={tag}
                        type="button"
                        disabled={maxed}
                        onClick={() => toggleFocusTag(tag)}
                        className={`!min-h-[28px] px-2.5 rounded-md border text-xs font-medium cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                          selected
                            ? "bg-slate-900 border-slate-900 text-white"
                            : "bg-white border-slate-200 text-slate-600 hover:border-slate-400"
                        }`}
                      >
                        {getGsTagLabel(tag)}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {editError && (
              <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {editError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => {
                  setEditing(null);
                  setEditError(null);
                }}
                className="!min-h-[34px] px-3.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingEdit}
                onClick={handleSaveEdit}
                className="!min-h-[34px] inline-flex items-center gap-1.5 px-3.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium cursor-pointer disabled:opacity-60"
              >
                {savingEdit && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {savingEdit ? "Saving..." : "Save changes"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Channel Confirmation Modal */}
      {pendingDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-channel-modal-title"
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
                id="delete-channel-modal-title"
                className="text-[15px] font-semibold text-slate-900"
              >
                Delete channel?
              </h2>
              <p className="text-[13px] text-slate-500 leading-relaxed">
                <strong className="text-slate-800 font-medium">
                  “{pendingDelete.name}”
                </strong>{" "}
                (@{pendingDelete.slug}) will be removed along with its subscriptions. Existing posts remain intact.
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
                {deleting ? "Deleting..." : "Delete channel"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
