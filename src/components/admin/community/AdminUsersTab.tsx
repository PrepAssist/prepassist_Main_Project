"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Ban,
  Loader2,
  RefreshCw,
  Search,
  Shield,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { getAuthToken } from "@/lib/auth";
import { formatCompactCount, safeJson } from "@/lib/community/types";

interface AdminUserRow {
  user_id: string;
  handle: string;
  email: string;
  target_year: number;
  role: "student" | "mod" | "admin";
  post_count: number;
  follower_count: number;
  is_muted: boolean;
  is_suspended: boolean;
  suspended_reason?: string;
  disabled: boolean;
  is_system_admin?: boolean;
  status?: "active" | "muted" | "suspended" | "banned";
  created_at?: string;
}

interface UserStats {
  total: number;
  active: number;
  muted: number;
  suspended: number;
  banned: number;
}

const STATUS_DOT: Record<string, string> = {
  active: "bg-emerald-500",
  muted: "bg-amber-500",
  suspended: "bg-orange-500",
  banned: "bg-rose-500",
};

const STATUS_TEXT: Record<string, string> = {
  active: "text-slate-700",
  muted: "text-amber-700 font-medium",
  suspended: "text-orange-700 font-medium",
  banned: "text-rose-700 font-medium",
};

type PendingAction = {
  user: AdminUserRow;
  action: "suspend" | "unsuspend" | "ban" | "unban";
};

export default function AdminUsersTab() {
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [stats, setStats] = useState<UserStats>({
    total: 0,
    active: 0,
    muted: 0,
    suspended: 0,
    banned: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "active" | "muted" | "suspended" | "banned"
  >("all");

  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [actionReason, setActionReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setQuery(searchInput.trim()), 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadUsers = useCallback(async () => {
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

      const res = await fetch(`/api/admin/community/users?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "Failed to load users.");
      setUsers(Array.isArray(data.users) ? data.users : []);
      if (data.stats) setStats(data.stats);
    } catch (err: any) {
      setError(err?.message || "Could not load users.");
    } finally {
      setLoading(false);
    }
  }, [query, statusFilter]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  useEffect(() => {
    if (!pendingAction) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting) {
        setPendingAction(null);
        setModalError(null);
        setActionReason("");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pendingAction, submitting]);

  const patchUser = async (
    payload: {
      target_uid: string;
      action: "mute" | "unmute" | "suspend" | "unsuspend" | "ban" | "unban" | "set_role";
      role?: "student" | "mod";
      reason?: string;
    },
    successMsg: string
  ) => {
    const token = await getAuthToken();
    if (!token) throw new Error("Please sign in as an admin.");
    const res = await fetch("/api/admin/community/users", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const data = await safeJson(res);
    if (!res.ok) throw new Error(data.error || "Action failed.");
    setNotice(successMsg);
    await loadUsers();
  };

  const handleQuickAction = async (
    user: AdminUserRow,
    action: "mute" | "unmute" | "set_role",
    role?: "student" | "mod"
  ) => {
    setBusyId(user.user_id);
    setError(null);
    setNotice(null);
    try {
      const label =
        action === "mute"
          ? `Muted @${user.handle || "user"}.`
          : action === "unmute"
          ? `Unmuted @${user.handle || "user"}.`
          : `Set @${user.handle || "user"} role to ${role}.`;
      await patchUser({ target_uid: user.user_id, action, role }, label);
    } catch (err: any) {
      setError(err?.message || "Could not update user.");
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmModal = async () => {
    if (!pendingAction) return;
    setSubmitting(true);
    setModalError(null);
    setNotice(null);
    try {
      const { user, action } = pendingAction;
      const reason = actionReason.trim() || undefined;
      const msgMap: Record<PendingAction["action"], string> = {
        suspend: `Suspended @${user.handle || "user"}.`,
        unsuspend: `Unsuspended @${user.handle || "user"}.`,
        ban: `Banned @${user.handle || "user"} and revoked active sessions.`,
        unban: `Unbanned @${user.handle || "user"}.`,
      };
      await patchUser({ target_uid: user.user_id, action, reason }, msgMap[action]);
      setPendingAction(null);
      setActionReason("");
    } catch (err: any) {
      setModalError(err?.message || "Action failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const statusTabs: {
    id: "all" | "active" | "muted" | "suspended" | "banned";
    label: string;
    count: number;
  }[] = [
    { id: "all", label: "All", count: stats.total },
    { id: "active", label: "Active", count: stats.active },
    { id: "muted", label: "Muted", count: stats.muted },
    { id: "suspended", label: "Suspended", count: stats.suspended },
    { id: "banned", label: "Banned", count: stats.banned },
  ];

  const deriveStatus = (u: AdminUserRow): "active" | "muted" | "suspended" | "banned" => {
    if (u.status) return u.status;
    if (u.disabled) return "banned";
    if (u.is_suspended) return "suspended";
    if (u.is_muted) return "muted";
    return "active";
  };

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
                placeholder="Search @handle, email, or UID"
                className="w-full rounded-md border border-slate-200 bg-slate-50 focus:bg-white pl-8 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 transition-colors"
              />
            </div>
            <button
              type="button"
              onClick={loadUsers}
              disabled={loading}
              aria-label="Refresh users"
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
            Loading users...
          </div>
        ) : users.length === 0 ? (
          <div className="py-16 text-center text-[13px] text-slate-500">
            No users match this view.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-medium uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 pl-4 pr-3">User</th>
                  <th className="py-2.5 px-3 hidden md:table-cell">Target</th>
                  <th className="py-2.5 px-3">Role</th>
                  <th className="py-2.5 px-3 text-right hidden sm:table-cell">Posts</th>
                  <th className="py-2.5 px-3 text-right hidden sm:table-cell">Followers</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 pl-3 pr-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => {
                  const isBusy = busyId === u.user_id;
                  const status = deriveStatus(u);
                  const isMod = u.role === "mod";
                  const isAdmin = u.role === "admin" || Boolean(u.is_system_admin);

                  return (
                    <tr key={u.user_id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3 pl-4 pr-3 max-w-[260px]">
                        <div className="min-w-0">
                          <span className="text-[13.5px] font-medium text-slate-900 truncate block">
                            @{u.handle || "unknown"}
                          </span>
                          <p className="text-[11px] text-slate-400 truncate mt-0.5">
                            {u.email || u.user_id}
                          </p>
                          {u.is_suspended && u.suspended_reason && (
                            <p className="text-[11px] text-orange-700 truncate mt-0.5">
                              Reason: {u.suspended_reason}
                            </p>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-xs text-slate-600 tabular-nums hidden md:table-cell whitespace-nowrap">
                        {u.target_year || "—"}
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        {isAdmin ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-900">
                            <Shield className="w-3 h-3 text-slate-700" />
                            Admin
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleQuickAction(u, "set_role", isMod ? "student" : "mod")
                            }
                            title={`Switch role to ${isMod ? "student" : "mod"}`}
                            className={`!min-h-[26px] inline-flex items-center gap-1 px-2 rounded border text-[11px] font-medium capitalize cursor-pointer transition-colors disabled:opacity-50 ${
                              isMod
                                ? "border-slate-300 bg-slate-900 text-white hover:bg-slate-700"
                                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                            }`}
                          >
                            {isMod ? "Mod" : "Student"}
                          </button>
                        )}
                      </td>

                      <td className="py-3 px-3 text-right text-[13px] text-slate-600 tabular-nums hidden sm:table-cell">
                        {formatCompactCount(u.post_count)}
                      </td>
                      <td className="py-3 px-3 text-right text-[13px] text-slate-600 tabular-nums hidden sm:table-cell">
                        {formatCompactCount(u.follower_count)}
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs capitalize ${
                            STATUS_TEXT[status] || "text-slate-500"
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              STATUS_DOT[status] || "bg-slate-300"
                            }`}
                          />
                          {status}
                        </span>
                      </td>

                      <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleQuickAction(u, u.is_muted ? "unmute" : "mute")
                            }
                            title={u.is_muted ? "Unmute user" : "Mute user"}
                            className="!min-h-[32px] inline-flex items-center gap-1 px-2 rounded-md text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            {u.is_muted ? (
                              <Volume2 className="w-3.5 h-3.5" />
                            ) : (
                              <VolumeX className="w-3.5 h-3.5" />
                            )}
                            <span className="hidden lg:inline">
                              {u.is_muted ? "Unmute" : "Mute"}
                            </span>
                          </button>

                          <button
                            type="button"
                            disabled={isBusy || isAdmin}
                            onClick={() => {
                              setModalError(null);
                              setActionReason("");
                              setPendingAction({
                                user: u,
                                action: u.is_suspended ? "unsuspend" : "suspend",
                              });
                            }}
                            title={isAdmin ? "System admins cannot be suspended" : undefined}
                            className={`!min-h-[30px] px-2 rounded-md text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                              u.is_suspended
                                ? "text-slate-700 hover:bg-slate-100"
                                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                            }`}
                          >
                            {u.is_suspended ? "Unsuspend" : "Suspend"}
                          </button>

                          <button
                            type="button"
                            disabled={isBusy || isAdmin}
                            onClick={() => {
                              setModalError(null);
                              setActionReason("");
                              setPendingAction({
                                user: u,
                                action: u.disabled ? "unban" : "ban",
                              });
                            }}
                            title={isAdmin ? "System admins cannot be banned" : undefined}
                            className={`!min-h-[32px] inline-flex items-center gap-1 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                              u.disabled
                                ? "text-emerald-700 hover:bg-emerald-50"
                                : "text-slate-500 hover:text-rose-700 hover:bg-rose-50"
                            }`}
                          >
                            <Ban className="w-3.5 h-3.5" />
                            <span>{u.disabled ? "Unban" : "Ban"}</span>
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

      {/* Suspend / Ban Confirmation Modal */}
      {pendingAction && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="user-action-modal-title"
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => {
            if (!submitting) {
              setPendingAction(null);
              setModalError(null);
              setActionReason("");
            }
          }}
        >
          <div
            className="w-full max-w-sm rounded-xl bg-white border border-slate-200 shadow-xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5">
              <h2
                id="user-action-modal-title"
                className="text-[15px] font-semibold text-slate-900 capitalize"
              >
                {pendingAction.action} @{pendingAction.user.handle || "user"}?
              </h2>
              <p className="text-[13px] text-slate-500 leading-relaxed">
                {pendingAction.action === "suspend" &&
                  "Suspending blocks this account from accessing the Community Hub until unsuspended."}
                {pendingAction.action === "unsuspend" &&
                  "This restores full Community Hub access for the account."}
                {pendingAction.action === "ban" &&
                  "Banning disables the Firebase Auth account, revokes active sessions, and suspends community access."}
                {pendingAction.action === "unban" &&
                  "This re-enables the Firebase Auth account and lifts the community suspension."}
              </p>
            </div>

            {(pendingAction.action === "suspend" || pendingAction.action === "ban") && (
              <div className="space-y-1">
                <label
                  htmlFor="user-action-reason"
                  className="block text-xs font-medium text-slate-700"
                >
                  Reason (optional)
                </label>
                <input
                  id="user-action-reason"
                  type="text"
                  value={actionReason}
                  onChange={(e) => setActionReason(e.target.value)}
                  maxLength={240}
                  placeholder="Shown to the user / logged in audit trail"
                  className="w-full rounded-md border border-slate-200 bg-slate-50 focus:bg-white px-3 py-2 text-[13px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-400"
                />
              </div>
            )}

            {modalError && (
              <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {modalError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  setPendingAction(null);
                  setModalError(null);
                  setActionReason("");
                }}
                className="!min-h-[34px] px-3.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmModal}
                className={`!min-h-[34px] inline-flex items-center gap-1.5 px-3.5 rounded-md text-white text-xs font-medium cursor-pointer disabled:opacity-60 capitalize ${
                  pendingAction.action === "ban"
                    ? "bg-rose-600 hover:bg-rose-700"
                    : pendingAction.action === "suspend"
                    ? "bg-orange-600 hover:bg-orange-700"
                    : "bg-slate-900 hover:bg-slate-800"
                }`}
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {submitting ? "Updating..." : pendingAction.action}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
