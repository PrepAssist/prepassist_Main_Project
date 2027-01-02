"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Megaphone, RefreshCw, Save, X } from "lucide-react";
import { getAuthToken } from "@/lib/auth";
import {
  type CommunityAdminLog,
  type CommunitySettings,
  safeJson,
} from "@/lib/community/types";

const DEFAULT_SETTINGS: CommunitySettings = {
  banner_enabled: false,
  banner_text: "",
  banner_link_url: "",
  banner_link_label: "",
  banner_tone: "info",
  disable_new_posts: false,
  disable_new_comments: false,
  disable_new_channels: false,
  maintenance_mode: false,
  maintenance_message: "",
};

const TONE_STYLES: Record<"info" | "warning" | "urgent", string> = {
  info: "border-slate-200 bg-slate-50 text-slate-800",
  warning: "border-amber-200 bg-amber-50 text-amber-900",
  urgent: "border-rose-200 bg-rose-50 text-rose-900",
};

function safePreviewHref(url: string | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:") return parsed.toString();
    return null;
  } catch {
    return null;
  }
}

export default function AdminSettingsTab() {
  const [settings, setSettings] = useState<CommunitySettings>(DEFAULT_SETTINGS);
  const [logs, setLogs] = useState<CommunityAdminLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getAuthToken();
      if (!token) {
        setError("Please sign in as an admin.");
        return;
      }
      const res = await fetch("/api/admin/community/settings", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "Failed to load settings.");
      if (data.settings) {
        setSettings({
          ...DEFAULT_SETTINGS,
          ...data.settings,
          banner_link_url: data.settings.banner_link_url || "",
          banner_link_label: data.settings.banner_link_label || "",
          maintenance_message: data.settings.maintenance_message || "",
        });
      }
      setLogs(Array.isArray(data.logs) ? data.logs : []);
    } catch (err: any) {
      setError(err?.message || "Could not load community settings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error("Please sign in as an admin.");
      const res = await fetch("/api/admin/community/settings", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(settings),
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "Failed to save settings.");
      setNotice("Community settings saved.");
      await loadSettings();
    } catch (err: any) {
      setError(err?.message || "Could not save settings.");
    } finally {
      setSaving(false);
    }
  };

  const formatDateTime = (iso: string) => {
    if (!iso) return "—";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "—";
    return d.toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const previewHref = safePreviewHref(settings.banner_link_url);

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white py-16 flex items-center justify-center gap-2 text-[13px] text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin text-slate-400" />
        Loading settings & audit log...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 flex items-center justify-between gap-3">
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
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700 flex items-center justify-between gap-3">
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

      {/* Announcement Banner + Global Controls */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        {/* Announcement Banner Section */}
        <div className="p-5 space-y-4 border-b border-slate-200">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-[14px] font-semibold text-slate-900">
                Announcement Banner
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Displays a slim dismissible notice at the top of the Community Hub for students.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer shrink-0 select-none">
              <input
                type="checkbox"
                checked={settings.banner_enabled}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, banner_enabled: e.target.checked }))
                }
                className="rounded border-slate-300 text-slate-900 focus:ring-slate-400"
              />
              Enabled
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="space-y-1">
              <label
                htmlFor="banner-tone"
                className="block text-xs font-medium text-slate-700"
              >
                Tone
              </label>
              <select
                id="banner-tone"
                value={settings.banner_tone}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    banner_tone: e.target.value as "info" | "warning" | "urgent",
                  }))
                }
                className="w-full rounded-md border border-slate-200 bg-slate-50 focus:bg-white px-3 py-2 text-[13px] text-slate-900 focus:outline-none focus:border-slate-400"
              >
                <option value="info">Info (slate)</option>
                <option value="warning">Warning (amber)</option>
                <option value="urgent">Urgent (rose)</option>
              </select>
            </div>

            <div className="space-y-1 md:col-span-3">
              <label
                htmlFor="banner-text"
                className="block text-xs font-medium text-slate-700"
              >
                Banner Message
              </label>
              <input
                id="banner-text"
                type="text"
                value={settings.banner_text}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, banner_text: e.target.value }))
                }
                maxLength={240}
                placeholder="e.g. Scheduled maintenance tonight from 11:00 PM to 11:30 PM IST."
                className="w-full rounded-md border border-slate-200 bg-slate-50 focus:bg-white px-3 py-2 text-[13px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-400"
              />
            </div>

            <div className="space-y-1 md:col-span-2">
              <label
                htmlFor="banner-link-url"
                className="block text-xs font-medium text-slate-700"
              >
                Optional Link URL <span className="text-slate-400 font-normal">(https:// or /path)</span>
              </label>
              <input
                id="banner-link-url"
                type="text"
                value={settings.banner_link_url || ""}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, banner_link_url: e.target.value }))
                }
                placeholder="https://... or /community/..."
                className="w-full rounded-md border border-slate-200 bg-slate-50 focus:bg-white px-3 py-2 text-[13px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-400"
              />
            </div>

            <div className="space-y-1 md:col-span-2">
              <label
                htmlFor="banner-link-label"
                className="block text-xs font-medium text-slate-700"
              >
                Optional Link Label
              </label>
              <input
                id="banner-link-label"
                type="text"
                value={settings.banner_link_label || ""}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, banner_link_label: e.target.value }))
                }
                maxLength={40}
                placeholder="Learn more"
                className="w-full rounded-md border border-slate-200 bg-slate-50 focus:bg-white px-3 py-2 text-[13px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-400"
              />
            </div>
          </div>

          {/* Live Preview */}
          <div className="space-y-1.5 pt-1">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Live Preview
            </p>
            <div
              className={`rounded-lg border px-3.5 py-2 text-[13px] flex items-center gap-2 ${
                TONE_STYLES[settings.banner_tone] || TONE_STYLES.info
              }`}
            >
              <Megaphone className="w-3.5 h-3.5 shrink-0 opacity-75" />
              <span className="truncate">
                {settings.banner_text.trim() || "Your announcement banner text will appear here."}
              </span>
              {previewHref && (
                <span className="ml-auto font-medium underline underline-offset-2 whitespace-nowrap text-xs">
                  {settings.banner_link_label?.trim() || "Learn more"}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Global Community Controls Section */}
        <div className="p-5 space-y-4">
          <div>
            <h2 className="text-[14px] font-semibold text-slate-900">
              Global Community Controls
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Immediately pause community posting or put the Community Hub into maintenance mode.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 p-3 cursor-pointer hover:bg-slate-50/70 transition-colors">
              <input
                type="checkbox"
                checked={settings.maintenance_mode}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, maintenance_mode: e.target.checked }))
                }
                className="mt-0.5 rounded border-slate-300 text-slate-900 focus:ring-slate-400"
              />
              <span>
                <span className="block text-[13px] font-medium text-slate-900">
                  Maintenance Mode
                </span>
                <span className="block text-xs text-slate-500 mt-0.5">
                  Replaces student Community Hub view with a maintenance notice.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 p-3 cursor-pointer hover:bg-slate-50/70 transition-colors">
              <input
                type="checkbox"
                checked={settings.disable_new_posts}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, disable_new_posts: e.target.checked }))
                }
                className="mt-0.5 rounded border-slate-300 text-slate-900 focus:ring-slate-400"
              />
              <span>
                <span className="block text-[13px] font-medium text-slate-900">
                  Disable New Posts
                </span>
                <span className="block text-xs text-slate-500 mt-0.5">
                  Blocks students from publishing new community posts.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 p-3 cursor-pointer hover:bg-slate-50/70 transition-colors">
              <input
                type="checkbox"
                checked={settings.disable_new_comments}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, disable_new_comments: e.target.checked }))
                }
                className="mt-0.5 rounded border-slate-300 text-slate-900 focus:ring-slate-400"
              />
              <span>
                <span className="block text-[13px] font-medium text-slate-900">
                  Disable New Comments
                </span>
                <span className="block text-xs text-slate-500 mt-0.5">
                  Freezes replies across all discussions.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 p-3 cursor-pointer hover:bg-slate-50/70 transition-colors">
              <input
                type="checkbox"
                checked={settings.disable_new_channels}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, disable_new_channels: e.target.checked }))
                }
                className="mt-0.5 rounded border-slate-300 text-slate-900 focus:ring-slate-400"
              />
              <span>
                <span className="block text-[13px] font-medium text-slate-900">
                  Disable New Channels
                </span>
                <span className="block text-xs text-slate-500 mt-0.5">
                  Prevents creating new community channels.
                </span>
              </span>
            </label>
          </div>

          {settings.maintenance_mode && (
            <div className="space-y-1">
              <label
                htmlFor="maintenance-message"
                className="block text-xs font-medium text-slate-700"
              >
                Maintenance Message
              </label>
              <input
                id="maintenance-message"
                type="text"
                value={settings.maintenance_message || ""}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, maintenance_message: e.target.value }))
                }
                maxLength={300}
                placeholder="We are updating the Community Hub. Please check back shortly."
                className="w-full rounded-md border border-slate-200 bg-slate-50 focus:bg-white px-3 py-2 text-[13px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-400"
              />
            </div>
          )}

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <span className="text-[11px] text-slate-400">
              {settings.updated_at
                ? `Last updated ${formatDateTime(settings.updated_at)}${
                    settings.updated_by ? ` by ${settings.updated_by}` : ""
                  }`
                : "Not saved yet"}
            </span>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="!min-h-[34px] inline-flex items-center gap-1.5 px-4 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium cursor-pointer disabled:opacity-60 transition-colors"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              {saving ? "Saving..." : "Save Settings"}
            </button>
          </div>
        </div>
      </div>

      {/* Audit Log Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-[13px] font-semibold text-slate-900">Audit Log</h2>
            <p className="text-[11px] text-slate-500">Latest 100 admin actions</p>
          </div>
          <button
            type="button"
            onClick={loadSettings}
            disabled={loading}
            className="!min-h-[30px] inline-flex items-center gap-1.5 px-2.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>

        {logs.length === 0 ? (
          <div className="py-12 text-center text-[13px] text-slate-500">
            No audit log entries recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-medium uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 pl-4 pr-3">Time</th>
                  <th className="py-2.5 px-3">Actor</th>
                  <th className="py-2.5 px-3">Action</th>
                  <th className="py-2.5 px-3">Target</th>
                  <th className="py-2.5 pl-3 pr-4">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-2.5 pl-4 pr-3 text-xs text-slate-500 whitespace-nowrap tabular-nums">
                      {formatDateTime(log.created_at)}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-700 whitespace-nowrap">
                      {log.actor_email || log.actor_uid.slice(0, 8)}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[11px] font-mono text-slate-700">
                        {log.action}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-700 max-w-[220px] truncate">
                      <span className="text-slate-400 uppercase text-[10px] mr-1.5">
                        {log.target_type}
                      </span>
                      {log.target_label || log.target_id.slice(0, 12)}
                    </td>
                    <td className="py-2.5 pl-3 pr-4 text-xs text-slate-500 max-w-[240px] truncate">
                      {log.reason || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
