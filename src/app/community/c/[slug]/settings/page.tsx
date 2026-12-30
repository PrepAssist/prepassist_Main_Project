"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  Crown,
  Eye,
  FileText,
  Heart,
  Loader2,
  MessageSquare,
  Repeat2,
  Trash2,
  Users,
} from "lucide-react";
import { getAuthToken } from "@/lib/auth";
import {
  GS_TAGS,
  PRESET_COVERS,
  formatCompactCount,
  safeJson,
  type CommunityChannel,
  type CommunityPost,
  type GsTag,
} from "@/lib/community/types";
import DeleteConfirmModal from "@/components/community/DeleteConfirmModal";

export default function ChannelSettingsPage() {
  const params = useParams();
  const router = useRouter();
  const slug = String(params?.slug || "");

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

  const loadChannel = useCallback(async () => {
    if (!slug) return;
    setLoading(true);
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
      setEditPinnedId(ch.pinned_post_id || "");
    } catch (err: any) {
      setError(err?.message || "Failed to load channel settings.");
    } finally {
      setLoading(false);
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
      await loadChannel();
    } catch (err: any) {
      setError(err?.message || "Update failed.");
    } finally {
      setSaving(false);
    }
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

  const totalViews = posts.reduce((acc, p) => acc + Number(p.view_count || 0), 0);
  const totalUpvotes = posts.reduce((acc, p) => acc + Number(p.upvote_count || 0), 0);
  const totalComments = posts.reduce((acc, p) => acc + Number(p.comment_count || 0), 0);
  const totalRestacks = posts.reduce((acc, p) => acc + Number(p.restack_count || 0), 0);

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 flex items-center justify-center gap-2 text-sm text-[#777777]">
        <Loader2 className="w-4 h-4 animate-spin text-[#FF6719]" />
        Loading channel settings...
      </div>
    );
  }

  if (!channel || !isOwner) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center space-y-3">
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

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <Link
            href={`/community/c/${encodeURIComponent(channel.slug)}`}
            className="!flex !justify-start !min-h-[28px] text-xs font-semibold text-[#777777] hover:text-[#181818] gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to {channel.name}
          </Link>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#181818]">
            Channel Settings &amp; Analytics
          </h1>
          <p className="text-xs text-[#777777]">
            @{channel.slug} · Track performance, customize branding, or delete your channel
          </p>
        </div>

        {ownerPlanActive && (
          <Link
            href={`/community/new?channel=${encodeURIComponent(channel.slug)}`}
            className="!min-h-[38px] px-4 rounded-lg bg-[#FF6719] hover:bg-[#E55810] text-white text-xs font-semibold"
          >
            + New Post
          </Link>
        )}
      </div>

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
            className="!min-h-[34px] px-4 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white text-xs font-semibold shrink-0"
          >
            Renew Ultimate
          </Link>
        </div>
      )}

      {/* Analytics Summary Cards */}
      <section className="rounded-2xl border border-[#EBEBEB] bg-[#FFFFFF] p-5 space-y-3">
        <h2 className="text-sm font-bold text-[#181818]">Channel Analytics</h2>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div className="rounded-xl bg-[#F7F7F7] p-3.5 space-y-1">
            <p className="text-[11px] font-medium text-[#777777] flex items-center gap-1">
              <Users className="w-3.5 h-3.5 text-[#FF6719]" /> Subscribers
            </p>
            <p className="text-xl font-bold text-[#181818] tabular-nums">
              {formatCompactCount(channel.subscriber_count)}
            </p>
          </div>
          <div className="rounded-xl bg-[#F7F7F7] p-3.5 space-y-1">
            <p className="text-[11px] font-medium text-[#777777] flex items-center gap-1">
              <FileText className="w-3.5 h-3.5 text-[#FF6719]" /> Posts
            </p>
            <p className="text-xl font-bold text-[#181818] tabular-nums">
              {formatCompactCount(channel.post_count || posts.length)}
            </p>
          </div>
          <div className="rounded-xl bg-[#F7F7F7] p-3.5 space-y-1">
            <p className="text-[11px] font-medium text-[#777777] flex items-center gap-1">
              <Eye className="w-3.5 h-3.5 text-[#FF6719]" /> Total Views
            </p>
            <p className="text-xl font-bold text-[#181818] tabular-nums">
              {formatCompactCount(totalViews)}
            </p>
          </div>
          <div className="rounded-xl bg-[#F7F7F7] p-3.5 space-y-1">
            <p className="text-[11px] font-medium text-[#777777] flex items-center gap-1">
              <Heart className="w-3.5 h-3.5 text-[#FF6719]" /> Upvotes
            </p>
            <p className="text-xl font-bold text-[#181818] tabular-nums">
              {formatCompactCount(totalUpvotes)}
            </p>
          </div>
          <div className="rounded-xl bg-[#F7F7F7] p-3.5 space-y-1 col-span-2 sm:col-span-1">
            <p className="text-[11px] font-medium text-[#777777] flex items-center gap-1">
              <MessageSquare className="w-3.5 h-3.5 text-[#FF6719]" /> Comments
            </p>
            <p className="text-xl font-bold text-[#181818] tabular-nums">
              {formatCompactCount(totalComments)}
            </p>
          </div>
        </div>
        {totalRestacks > 0 && (
          <p className="text-xs text-[#777777] flex items-center gap-1.5 pt-1">
            <Repeat2 className="w-3.5 h-3.5" /> {formatCompactCount(totalRestacks)} total restacks across published posts
          </p>
        )}
      </section>

      {/* Top Posts Breakdown */}
      {posts.length > 0 && (
        <section className="rounded-2xl border border-[#EBEBEB] bg-[#FFFFFF] p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#181818]">Post Performance</h2>
          <div className="divide-y divide-[#F0F0F0]">
            {[...posts]
              .sort((a, b) => Number(b.view_count || 0) - Number(a.view_count || 0))
              .slice(0, 8)
              .map((p) => (
                <Link
                  key={p.id}
                  href={`/community/${encodeURIComponent(p.id)}`}
                  className="!flex !justify-between !items-center !min-h-0 py-2.5 gap-3 hover:text-[#FF6719] transition-colors"
                >
                  <span className="text-sm font-medium text-[#181818] truncate">{p.title}</span>
                  <span className="text-xs text-[#777777] tabular-nums shrink-0">
                    {formatCompactCount(p.view_count)} views · {formatCompactCount(p.upvote_count)} upvotes ·{" "}
                    {formatCompactCount(p.comment_count)} comments
                  </span>
                </Link>
              ))}
          </div>
        </section>
      )}

      {/* Channel Settings Form */}
      <form
        onSubmit={handleSave}
        className="rounded-2xl border border-[#EBEBEB] bg-[#FFFFFF] p-5 sm:p-6 space-y-5"
      >
        <h2 className="text-sm font-bold text-[#181818]">Branding &amp; Details</h2>

        {error && (
          <div className="rounded-xl bg-[#FFF1F2] border border-[#FECDD3] px-3.5 py-2.5 text-xs font-medium text-[#9F1239]">
            {error}
          </div>
        )}
        {savedNotice && (
          <div className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] px-3.5 py-2.5 text-xs font-medium text-[#065F46] flex items-center gap-1.5">
            <Check className="w-4 h-4" /> Channel settings saved.
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-[#555555]">Channel Name</label>
            <input
              type="text"
              required
              minLength={3}
              maxLength={60}
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="w-full rounded-xl bg-[#F7F7F7] border border-[#E5E5E5] px-3.5 py-2.5 text-sm text-[#181818] focus:outline-none focus:border-[#FF6719]"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-[#555555]">Tagline</label>
            <input
              type="text"
              required
              minLength={10}
              maxLength={220}
              value={editTagline}
              onChange={(e) => setEditTagline(e.target.value)}
              className="w-full rounded-xl bg-[#F7F7F7] border border-[#E5E5E5] px-3.5 py-2.5 text-sm text-[#181818] focus:outline-none focus:border-[#FF6719]"
            />
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-xs font-semibold text-[#555555]">About Description</label>
          <textarea
            rows={3}
            maxLength={1500}
            value={editDesc}
            onChange={(e) => setEditDesc(e.target.value)}
            className="w-full rounded-xl bg-[#F7F7F7] border border-[#E5E5E5] px-3.5 py-2.5 text-sm text-[#181818] focus:outline-none focus:border-[#FF6719]"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-[#555555]">GS Focus (up to 3)</label>
          <div className="flex flex-wrap gap-1.5">
            {GS_TAGS.filter((t) => t !== "Essay").map((tag) => {
              const active = editGsFocus.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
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
                  className={`!min-h-[32px] px-3.5 rounded-lg text-xs font-semibold transition-colors ${
                    active
                      ? "bg-[#181818] text-white"
                      : "bg-[#F4F4F4] text-[#363737] hover:bg-[#EAEAEA]"
                  }`}
                >
                  {tag}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <label className="text-xs font-semibold text-[#555555]">Channel Profile Image</label>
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
            <div className="flex flex-wrap items-center gap-2">
              <label
                className={`inline-flex items-center min-h-[34px] px-3.5 rounded-lg bg-[#F4F4F4] text-xs font-semibold text-[#181818] ${
                  !ownerPlanActive || uploadingMedia !== null
                    ? "opacity-50 cursor-not-allowed"
                    : "cursor-pointer hover:bg-[#EAEAEA]"
                }`}
              >
                {uploadingMedia === "avatar" ? "Uploading..." : "Upload Profile Image"}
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
                  className="!min-h-[34px] px-2.5 rounded-lg text-xs font-semibold text-[#9F1239] hover:bg-[#FFF1F2]"
                >
                  Remove
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-semibold text-[#555555]">Cover Image / Banner</label>
            <label
              className={`inline-flex items-center min-h-[32px] px-3 rounded-lg bg-[#F4F4F4] text-xs font-semibold text-[#181818] ${
                !ownerPlanActive || uploadingMedia !== null
                  ? "opacity-50 cursor-not-allowed"
                  : "cursor-pointer hover:bg-[#EAEAEA]"
              }`}
            >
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
          <div className="h-28 w-full rounded-xl overflow-hidden border border-[#EBEBEB] bg-[#F5F5F5]">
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
                className={`!block !min-h-0 rounded-lg overflow-hidden border disabled:opacity-50 disabled:cursor-not-allowed ${
                  editBannerUrl === c.url
                    ? "border-[#FF6719] ring-2 ring-[#FF6719]/25"
                    : "border-[#EBEBEB]"
                }`}
              >
                <img src={c.url} alt={c.label} className="w-full h-12 object-cover" />
              </button>
            ))}
          </div>
        </div>

        {posts.length > 0 && (
          <div className="space-y-1">
            <label className="text-xs font-semibold text-[#555555]">Pinned Welcome Post</label>
            <select
              value={editPinnedId}
              onChange={(e) => setEditPinnedId(e.target.value)}
              className="w-full rounded-xl bg-[#F7F7F7] border border-[#E5E5E5] px-3 py-2.5 text-sm text-[#181818] focus:outline-none focus:border-[#FF6719]"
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

        <div className="flex justify-end pt-1">
          <button
            type="submit"
            disabled={saving || !ownerPlanActive}
            className="!min-h-[40px] px-6 rounded-lg bg-[#FF6719] hover:bg-[#E55810] text-white text-sm font-semibold gap-2 disabled:opacity-60"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            Save Settings
          </button>
        </div>
      </form>

      {/* Danger Zone */}
      <section className="rounded-2xl border border-[#FECDD3] bg-[#FFF1F2]/50 p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-0.5">
          <h2 className="text-sm font-bold text-[#9F1239]">Delete Channel</h2>
          <p className="text-xs text-[#881337]">
            Posts stay intact in the Community feed, but this channel page will be permanently removed.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowDeleteModal(true)}
          className="!min-h-[38px] px-4 rounded-lg bg-[#BE123C] hover:bg-[#9F1239] text-white text-xs font-semibold gap-1.5 shrink-0"
        >
          <Trash2 className="w-3.5 h-3.5" /> Delete Channel
        </button>
      </section>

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
