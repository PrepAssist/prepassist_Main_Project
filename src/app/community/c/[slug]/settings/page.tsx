"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  BarChart3,
  Check,
  Crown,
  ExternalLink,
  ImagePlus,
  Loader2,
  Palette,
  ShieldAlert,
  Trash2,
  Upload,
} from "lucide-react";
import { getAuthToken } from "@/lib/auth";
import {
  GS_TAGS,
  PRESET_COVERS,
  formatCompactCount,
  getGsTagLabel,
  safeJson,
  type CommunityChannel,
  type CommunityPost,
  type GsTag,
} from "@/lib/community/types";
import DeleteConfirmModal from "@/components/community/DeleteConfirmModal";
import ChannelAnalyticsView from "@/components/community/ChannelAnalyticsView";

type SettingsTab = "analytics" | "branding" | "danger";

function plural(count: number | undefined, singular: string, pluralForm = `${singular}s`): string {
  const n = Number(count || 0);
  return `${formatCompactCount(n)} ${n === 1 ? singular : pluralForm}`;
}

export default function ChannelSettingsPage() {
  const params = useParams();
  const router = useRouter();
  const slug = String(params?.slug || "");

  const [activeTab, setActiveTab] = useState<SettingsTab>("analytics");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [channel, setChannel] = useState<CommunityChannel | null>(null);
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [isOwner, setIsOwner] = useState(false);
  const [ownerPlanActive, setOwnerPlanActive] = useState(false);

  const [editName, setEditName] = useState("");
  const [editTagline, setEditTagline] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editGsFocus, setEditGsFocus] = useState<GsTag[]>(["GS2"]);
  const [editBannerUrl, setEditBannerUrl] = useState<string>(PRESET_COVERS[0].url);
  const [editAvatarUrl, setEditAvatarUrl] = useState<string>("");
  const [editPinnedId, setEditPinnedId] = useState<string>("");

  const [uploadingMedia, setUploadingMedia] = useState<"avatar" | "banner" | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [brokenAvatar, setBrokenAvatar] = useState(false);

  const loadChannel = useCallback(async (silent = false) => {
    if (!slug) return;
    if (!silent) setLoading(true);
    setError(null);
    try {
      const token = await getAuthToken();
      if (!token) {
        setError("Please sign in to access channel settings.");
        return;
      }
      const res = await fetch(`/api/community/channels/${encodeURIComponent(slug)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "Channel not found.");

      const ch: CommunityChannel = data.channel;
      setChannel(ch);
      setPosts(Array.isArray(data.posts) ? data.posts : []);
      setIsOwner(Boolean(data.is_owner));
      setOwnerPlanActive(Boolean(data.owner_plan_active));

      setEditName(ch.name || "");
      setEditTagline(ch.tagline || "");
      setEditDesc(ch.description || "");
      setEditGsFocus(Array.isArray(ch.gs_focus) && ch.gs_focus.length ? ch.gs_focus : ["GS2"]);
      setEditBannerUrl(ch.banner_url || PRESET_COVERS[0].url);
      setEditAvatarUrl(ch.avatar_url || "");
      setBrokenAvatar(false);
      setEditPinnedId(ch.pinned_post_id || "");
    } catch (err: any) {
      setError(err?.message || "Failed to load channel settings.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    loadChannel();
  }, [loadChannel]);

  const handleUploadImage = async (kind: "avatar" | "banner", file: File) => {
    setError(null);
    setUploadingMedia(kind);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error("Please sign in.");
      const form = new FormData();
      form.append("image", file);
      form.append("rights_confirmed", "true");
      const res = await fetch("/api/community/upload-cover", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "Image upload failed.");
      const url = data.url || data.cover_image_url;
      if (!url) throw new Error("Upload succeeded without image URL.");
      if (kind === "avatar") setEditAvatarUrl(url);
      else setEditBannerUrl(url);
    } catch (err: any) {
      setError(err?.message || "Could not upload image.");
    } finally {
      setUploadingMedia(null);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!channel) return;
    setSaving(true);
    setSavedNotice(false);
    setError(null);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error("Please sign in.");
      const res = await fetch(`/api/community/channels/${encodeURIComponent(channel.slug)}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: editName.trim(),
          tagline: editTagline.trim(),
          description: editDesc.trim(),
          gs_focus: editGsFocus,
          banner_url: editBannerUrl,
          avatar_url: editAvatarUrl,
          pinned_post_id: editPinnedId || "",
        }),
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "Could not save channel settings.");
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
      await loadChannel(true);
    } catch (err: any) {
      setError(err?.message || "Update failed.");
    } finally {
      setSaving(false);
    }
  };

  const handleResetChanges = () => {
    if (!channel) return;
    setEditName(channel.name || "");
    setEditTagline(channel.tagline || "");
    setEditDesc(channel.description || "");
    setEditGsFocus(
      Array.isArray(channel.gs_focus) && channel.gs_focus.length ? channel.gs_focus : ["GS2"]
    );
    setEditBannerUrl(channel.banner_url || PRESET_COVERS[0].url);
    setEditAvatarUrl(channel.avatar_url || "");
    setEditPinnedId(channel.pinned_post_id || "");
    setError(null);
    setSavedNotice(false);
  };

  const handleDelete = async () => {
    if (!channel) return;
    const token = await getAuthToken();
    if (!token) throw new Error("Please sign in.");
    const res = await fetch(`/api/community/channels/${encodeURIComponent(channel.slug)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      const d = await safeJson(res).catch(() => ({}));
      throw new Error(d?.error || "Could not delete channel.");
    }
    router.push("/community/channels");
  };

  const hasUnsavedChanges = useMemo(() => {
    if (!channel) return false;
    const origGs = (Array.isArray(channel.gs_focus) && channel.gs_focus.length
      ? channel.gs_focus
      : ["GS2"]
    ).join(",");
    return (
      editName !== (channel.name || "") ||
      editTagline !== (channel.tagline || "") ||
      editDesc !== (channel.description || "") ||
      editGsFocus.join(",") !== origGs ||
      editBannerUrl !== (channel.banner_url || PRESET_COVERS[0].url) ||
      editAvatarUrl !== (channel.avatar_url || "") ||
      editPinnedId !== (channel.pinned_post_id || "")
    );
  }, [channel, editName, editTagline, editDesc, editGsFocus, editBannerUrl, editAvatarUrl, editPinnedId]);

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-20 flex items-center justify-center gap-2 text-sm text-[#777777]">
        <Loader2 className="w-4 h-4 animate-spin text-[#FF6719]" />
        Loading channel settings...
      </div>
    );
  }

  if (!channel || !isOwner) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-20 text-center space-y-3">
        <h1 className="text-lg font-bold text-[#181818]">
          {error || "Only the channel owner can access settings."}
        </h1>
        <Link
          href={channel ? `/community/c/${encodeURIComponent(channel.slug)}` : "/community/channels"}
          className="!min-h-[38px] px-4 rounded-lg bg-[#F4F4F4] hover:bg-[#EAEAEA] text-[#181818] text-xs font-semibold"
        >
          Back
        </Link>
      </div>
    );
  }

  const tabs: { id: SettingsTab; label: string; icon: typeof BarChart3 }[] = [
    { id: "analytics", label: "Analytics", icon: BarChart3 },
    { id: "branding", label: "Branding & Details", icon: Palette },
    { id: "danger", label: "Danger Zone", icon: ShieldAlert },
  ];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-5 pb-12 space-y-6">
      {/* Top Breadcrumb + Header */}
      <div className="space-y-4">
        <Link
          href={`/community/c/${encodeURIComponent(channel.slug)}`}
          className="!inline-flex !justify-start !min-h-[28px] text-xs font-semibold text-[#777777] hover:text-[#181818] gap-1.5 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to {channel.name}
        </Link>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-xl overflow-hidden border border-[#EBEBEB] bg-[#FFEFE7] flex items-center justify-center shrink-0">
              {editAvatarUrl && !brokenAvatar ? (
                <img
                  src={editAvatarUrl}
                  alt={channel.name}
                  onError={() => setBrokenAvatar(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-lg font-bold text-[#FF6719]">
                  {(channel.name || "C").slice(0, 1).toUpperCase()}
                </span>
              )}
            </div>
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-serif text-2xl sm:text-[28px] leading-tight font-bold text-[#181818] truncate">
                  {channel.name}
                </h1>
                <span className="text-[11px] font-semibold text-[#777777] bg-[#F4F4F4] px-2 py-0.5 rounded-md">
                  @{channel.slug}
                </span>
              </div>
              <p className="text-xs text-[#777777]">
                Channel Settings &amp; Analytics · Manage performance, branding, and lifecycle
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              href={`/community/c/${encodeURIComponent(channel.slug)}`}
              className="!min-h-[38px] px-3.5 rounded-lg border border-[#E5E5E5] bg-white hover:bg-[#F7F7F7] text-[#181818] text-xs font-semibold gap-1.5 transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" /> View Channel
            </Link>
            {ownerPlanActive && (
              <Link
                href={`/community/new?channel=${encodeURIComponent(channel.slug)}`}
                className="!min-h-[38px] px-4 rounded-lg bg-[#FF6719] hover:bg-[#E55810] text-white text-xs font-semibold transition-colors"
              >
                + New Post
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* Global Error Banner (visible across all tabs) */}
      {error && (
        <div className="rounded-xl bg-[#FFF1F2] border border-[#FECDD3] px-4 py-3 text-xs font-medium text-[#9F1239]">
          {error}
        </div>
      )}

      {/* Read-only Warning */}
      {!ownerPlanActive && (
        <div className="rounded-xl bg-[#FFFBEB] border border-[#FCD34D] p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-xs font-bold text-[#92400E] inline-flex items-center gap-1.5">
              <Crown className="w-4 h-4" /> Channel is in read-only mode
            </p>
            <p className="text-xs text-[#78350F]">
              Your Ultimate plan has expired. Renew to save edits or publish new posts.
            </p>
          </div>
          <Link
            href="/pricing"
            className="!min-h-[34px] px-4 rounded-lg bg-[#FF6719] hover:bg-[#E55810] text-white text-xs font-semibold shrink-0"
          >
            Renew Ultimate
          </Link>
        </div>
      )}

      {/* Clean Underline Tabs */}
      <div className="flex items-center gap-1 border-b border-[#EBEBEB] overflow-x-auto no-scrollbar">
        {tabs.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`!min-h-[42px] px-3.5 text-sm border-b-2 transition-colors whitespace-nowrap shrink-0 gap-1.5 cursor-pointer ${
                active
                  ? id === "danger"
                    ? "border-[#BE123C] text-[#9F1239] font-bold"
                    : "border-[#181818] text-[#181818] font-bold"
                  : "border-transparent text-[#777777] hover:text-[#181818] font-medium"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
              {id === "branding" && hasUnsavedChanges && (
                <span className="w-1.5 h-1.5 rounded-full bg-[#FF6719] inline-block ml-0.5" />
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: ANALYTICS */}
      {activeTab === "analytics" && (
        <ChannelAnalyticsView
          channel={channel}
          posts={posts}
          ownerPlanActive={ownerPlanActive}
          onChangePinned={() => setActiveTab("branding")}
        />
      )}

      {/* TAB 2: BRANDING & DETAILS */}
      {activeTab === "branding" && (
        <form onSubmit={handleSave} className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_290px] gap-6 items-start">
          {/* Left Column: Form Controls */}
          <div className="space-y-5">
            {savedNotice && (
              <div className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] px-4 py-3 text-xs font-medium text-[#065F46] flex items-center gap-1.5">
                <Check className="w-4 h-4" /> Channel settings saved.
              </div>
            )}

            {/* Section 1: Visual Identity */}
            <section className="rounded-2xl border border-[#EBEBEB] bg-white p-5 space-y-4">
              <div>
                <h2 className="text-sm font-bold text-[#181818]">Visual Identity</h2>
                <p className="text-xs text-[#777777]">
                  Upload a cover banner and square profile image shown across Community.
                </p>
              </div>

              {/* Banner Preview + Upload */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[#555555]">Cover Banner</label>
                  <label
                    className={`inline-flex items-center gap-1.5 min-h-[32px] px-3 rounded-lg bg-[#F4F4F4] text-xs font-semibold text-[#181818] transition-colors ${
                      !ownerPlanActive || uploadingMedia !== null
                        ? "opacity-50 cursor-not-allowed"
                        : "cursor-pointer hover:bg-[#EAEAEA]"
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingMedia === "banner" ? "Uploading..." : "Upload Cover"}
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      disabled={!ownerPlanActive || uploadingMedia !== null}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUploadImage("banner", f);
                        e.currentTarget.value = "";
                      }}
                    />
                  </label>
                </div>
                <div className="relative h-32 w-full rounded-xl overflow-hidden border border-[#EBEBEB] bg-[#F5F5F5]">
                  <img
                    src={editBannerUrl || PRESET_COVERS[0].url}
                    alt="Channel cover preview"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {PRESET_COVERS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      disabled={!ownerPlanActive}
                      onClick={() => setEditBannerUrl(c.url)}
                      className={`!block !min-h-0 rounded-lg overflow-hidden border transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                        editBannerUrl === c.url
                          ? "border-[#FF6719] ring-2 ring-[#FF6719]/25"
                          : "border-[#EBEBEB] hover:border-[#CCCCCC]"
                      }`}
                    >
                      <img src={c.url} alt={c.label} className="w-full h-11 object-cover" />
                    </button>
                  ))}
                </div>
              </div>

              {/* Profile Image */}
              <div className="pt-2 border-t border-[#F0F0F0] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-14 h-14 rounded-xl overflow-hidden border border-[#EBEBEB] bg-[#FFEFE7] flex items-center justify-center shrink-0">
                    {editAvatarUrl ? (
                      <img
                        src={editAvatarUrl}
                        alt="Channel profile preview"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-lg font-bold text-[#FF6719]">
                        {(editName || channel.name || "C").slice(0, 1).toUpperCase()}
                      </span>
                    )}
                  </div>
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-[#181818]">Profile Image</p>
                    <p className="text-[11px] text-[#777777]">Square image works best (PNG, JPG).</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <label
                    className={`inline-flex items-center gap-1.5 min-h-[34px] px-3.5 rounded-lg bg-[#F4F4F4] text-xs font-semibold text-[#181818] transition-colors ${
                      !ownerPlanActive || uploadingMedia !== null
                        ? "opacity-50 cursor-not-allowed"
                        : "cursor-pointer hover:bg-[#EAEAEA]"
                    }`}
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    {uploadingMedia === "avatar" ? "Uploading..." : "Upload Image"}
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      disabled={!ownerPlanActive || uploadingMedia !== null}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUploadImage("avatar", f);
                        e.currentTarget.value = "";
                      }}
                    />
                  </label>
                  {editAvatarUrl && ownerPlanActive && (
                    <button
                      type="button"
                      onClick={() => setEditAvatarUrl("")}
                      className="!min-h-[34px] px-2.5 rounded-lg text-xs font-semibold text-[#9F1239] hover:bg-[#FFF1F2] cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            </section>

            {/* Section 2: Core Details */}
            <section className="rounded-2xl border border-[#EBEBEB] bg-white p-5 space-y-4">
              <div>
                <h2 className="text-sm font-bold text-[#181818]">Channel Details</h2>
                <p className="text-xs text-[#777777]">
                  Basic info shown on your channel page and discovery cards.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-[#555555]">Channel Name</label>
                    <span className="text-[11px] text-[#999999] tabular-nums">{editName.length}/60</span>
                  </div>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={60}
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full rounded-xl bg-[#F7F7F7] border border-[#E5E5E5] px-3.5 py-2.5 text-sm text-[#181818] focus:bg-white focus:outline-none focus:border-[#FF6719] transition-colors"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-[#555555]">Tagline</label>
                    <span className="text-[11px] text-[#999999] tabular-nums">{editTagline.length}/220</span>
                  </div>
                  <input
                    type="text"
                    required
                    minLength={10}
                    maxLength={220}
                    value={editTagline}
                    onChange={(e) => setEditTagline(e.target.value)}
                    className="w-full rounded-xl bg-[#F7F7F7] border border-[#E5E5E5] px-3.5 py-2.5 text-sm text-[#181818] focus:bg-white focus:outline-none focus:border-[#FF6719] transition-colors"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-[#555555]">About Description</label>
                  <span className="text-[11px] text-[#999999] tabular-nums">{editDesc.length}/1500</span>
                </div>
                <textarea
                  rows={3}
                  maxLength={1500}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  placeholder="Tell aspirants what this channel covers and how often you post..."
                  className="w-full rounded-xl bg-[#F7F7F7] border border-[#E5E5E5] px-3.5 py-2.5 text-sm text-[#181818] placeholder:text-[#999999] focus:bg-white focus:outline-none focus:border-[#FF6719] transition-colors resize-y"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#F0F0F0]">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#555555]">
                    Categories <span className="font-normal text-[#999999]">(up to 3)</span>
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {GS_TAGS.filter((t) => t !== "Essay").map((tag) => {
                      const active = editGsFocus.includes(tag);
                      return (
                        <button
                          key={tag}
                          type="button"
                          disabled={!ownerPlanActive}
                          onClick={() =>
                            setEditGsFocus((prev) =>
                              prev.includes(tag)
                                ? prev.length > 1
                                  ? prev.filter((t) => t !== tag)
                                  : prev
                                : prev.length >= 3
                                ? [...prev.slice(1), tag]
                                : [...prev, tag]
                            )
                          }
                          className={`!min-h-[32px] px-3 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                            ownerPlanActive ? "cursor-pointer" : ""
                          } ${
                            active
                              ? "bg-[#181818] text-white"
                              : "bg-[#F4F4F4] text-[#363737] hover:bg-[#EAEAEA]"
                          }`}
                        >
                          {getGsTagLabel(tag)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {posts.length > 0 && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-[#555555]">Pinned Welcome Post</label>
                    <select
                      value={editPinnedId}
                      disabled={!ownerPlanActive}
                      onChange={(e) => setEditPinnedId(e.target.value)}
                      className="w-full rounded-xl bg-[#F7F7F7] border border-[#E5E5E5] px-3 py-2 text-sm text-[#181818] focus:bg-white focus:outline-none focus:border-[#FF6719] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <option value="">None</option>
                      {posts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </section>

            {/* Save Action Bar */}
            <div className="rounded-2xl border border-[#EBEBEB] bg-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[#777777]">
                {hasUnsavedChanges
                  ? "You have unsaved changes."
                  : "All changes are saved."}
              </p>
              <div className="flex items-center gap-2">
                {hasUnsavedChanges && (
                  <button
                    type="button"
                    onClick={handleResetChanges}
                    className="!min-h-[38px] px-3.5 rounded-lg bg-[#F4F4F4] hover:bg-[#EAEAEA] text-[#181818] text-xs font-semibold cursor-pointer"
                  >
                    Discard
                  </button>
                )}
                <button
                  type="submit"
                  disabled={saving || !ownerPlanActive || !hasUnsavedChanges}
                  className="!min-h-[38px] px-5 rounded-lg bg-[#FF6719] hover:bg-[#E55810] text-white text-xs font-semibold gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Save Settings
                </button>
              </div>
            </div>
          </div>

          {/* Right Column: Live Channel Card Preview */}
          <aside className="lg:sticky lg:top-6 space-y-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#777777] px-1">
              Live Card Preview
            </p>
            <div className="rounded-2xl border border-[#EBEBEB] bg-white overflow-hidden">
              <div className="h-24 bg-[#F5F5F5]">
                <img
                  src={editBannerUrl || PRESET_COVERS[0].url}
                  alt="Preview cover"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="px-4 pb-4">
                <div className="-mt-6 mb-2.5 w-12 h-12 rounded-xl overflow-hidden border-2 border-white bg-[#FFEFE7] flex items-center justify-center shadow-sm">
                  {editAvatarUrl && !brokenAvatar ? (
                    <img
                      src={editAvatarUrl}
                      alt="Preview avatar"
                      onError={() => setBrokenAvatar(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-base font-bold text-[#FF6719]">
                      {(editName || channel.name || "C").slice(0, 1).toUpperCase()}
                    </span>
                  )}
                </div>
                <p className="text-sm font-bold text-[#181818] truncate">
                  {editName.trim() || "Channel Name"}
                </p>
                <p className="text-[11px] text-[#777777] mb-2">
                  @{channel.slug} · {plural(channel.subscriber_count, "subscriber")}
                </p>
                <p className="text-xs text-[#555555] line-clamp-2 mb-3">
                  {editTagline.trim() || "Add a short tagline for your channel."}
                </p>
                <div className="flex flex-wrap gap-1">
                  {editGsFocus.map((tag) => (
                    <span
                      key={tag}
                      className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-[#F4F4F4] text-[#363737]"
                    >
                      {getGsTagLabel(tag)}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </aside>
        </form>
      )}

      {/* TAB 3: DANGER ZONE */}
      {activeTab === "danger" && (
        <section className="rounded-2xl border border-[#FECDD3] bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-[#FECDD3] bg-[#FFF1F2]/60">
            <h2 className="text-sm font-bold text-[#9F1239] flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4" /> Danger Zone
            </h2>
            <p className="text-xs text-[#881337] mt-0.5">
              Irreversible actions for <strong>@{channel.slug}</strong>.
            </p>
          </div>
          <div className="p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 max-w-xl">
              <p className="text-sm font-semibold text-[#181818]">Delete this channel</p>
              <p className="text-xs text-[#777777] leading-relaxed">
                This permanently removes the channel page, branding, and subscriber list. Your{" "}
                <strong className="text-[#181818]">{plural(posts.length, "post")}</strong> will
                stay intact in the main Community feed under your personal handle.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowDeleteModal(true)}
              className="!min-h-[38px] px-4 rounded-lg bg-[#BE123C] hover:bg-[#9F1239] text-white text-xs font-semibold gap-1.5 shrink-0 cursor-pointer transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" /> Delete Channel
            </button>
          </div>
        </section>
      )}

      <DeleteConfirmModal
        open={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        title={channel.name}
        entityLabel="channel"
        onConfirm={handleDelete}
      />
    </div>
  );
}
