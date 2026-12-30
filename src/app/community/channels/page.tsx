"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  BookMarked,
  Crown,
  Loader2,
  Plus,
  Search,
  Users,
  FileText,
  X,
  Check,
  Sparkles,
} from "lucide-react";
import { getAuthToken } from "@/lib/auth";
import {
  GS_TAGS,
  getGsTagLabel,
  PRESET_COVERS,
  formatCompactCount,
  safeJson,
  type CommunityChannel,
  type GsTag,
} from "@/lib/community/types";

export default function CommunityChannelsPage() {
  const router = useRouter();
  const [channels, setChannels] = useState<CommunityChannel[]>([]);
  const [myChannel, setMyChannel] = useState<CommunityChannel | null>(null);
  const [isUltimate, setIsUltimate] = useState(false);
  const [planTier, setPlanTier] = useState<string>("free");
  const [canCreate, setCanCreate] = useState(false);

  const [searchInput, setSearchInput] = useState("");
  const [gsFilter, setGsFilter] = useState<string>("All");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [subBusyId, setSubBusyId] = useState<string | null>(null);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);

  // Create form state
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [tagline, setTagline] = useState("");
  const [description, setDescription] = useState("");
  const [gsFocus, setGsFocus] = useState<GsTag[]>(["GS2"]);
  const [bannerUrl, setBannerUrl] = useState<string>(PRESET_COVERS[0].url);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadChannels = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getAuthToken();
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;

      const params = new URLSearchParams();
      if (searchInput.trim()) params.set("q", searchInput.trim());
      if (gsFilter !== "All") params.set("gs_tag", gsFilter);

      const res = await fetch(`/api/community/channels?${params.toString()}`, { headers });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "Could not load channels.");

      setChannels(Array.isArray(data.channels) ? data.channels : []);
      setMyChannel(data.my_channel || null);
      setIsUltimate(Boolean(data.is_ultimate));
      setPlanTier(String(data.plan_tier || "free"));
      setCanCreate(Boolean(data.can_create_channel));
    } catch (err: any) {
      setError(err?.message || "Failed to load channels.");
    } finally {
      setLoading(false);
    }
  }, [searchInput, gsFilter]);

  useEffect(() => {
    const t = setTimeout(() => {
      loadChannels();
    }, 250);
    return () => clearTimeout(t);
  }, [loadChannels]);

  const handleToggleSubscribe = async (channel: CommunityChannel) => {
    setSubBusyId(channel.id);
    setError(null);
    try {
      const token = await getAuthToken();
      if (!token) {
        setError("Please sign in to subscribe to channels.");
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

      setChannels((prev) =>
        prev.map((c) =>
          c.id === channel.id
            ? {
                ...c,
                viewer_is_subscribed: data.subscribed,
                subscriber_count: data.subscriber_count,
              }
            : c
        )
      );
    } catch (err: any) {
      setError(err?.message || "Subscription update failed.");
    } finally {
      setSubBusyId(null);
    }
  };

  const handleCreateChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setCreating(true);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error("Please sign in to create a channel.");

      const res = await fetch("/api/community/channels", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: name.trim(),
          slug: slug.trim() || name.trim(),
          tagline: tagline.trim(),
          description: description.trim(),
          gs_focus: gsFocus,
          banner_url: bannerUrl,
        }),
      });
      const data = await safeJson(res);
      if (!res.ok) {
        if (data.upgrade_required) {
          setShowCreateModal(false);
          setShowUpgradeModal(true);
          return;
        }
        throw new Error(data.error || "Could not create channel.");
      }

      setShowCreateModal(false);
      router.push(`/community/c/${encodeURIComponent(data.channel.slug)}`);
    } catch (err: any) {
      setFormError(err?.message || "Failed to create channel.");
    } finally {
      setCreating(false);
    }
  };

  const toggleGsFocus = (tag: GsTag) => {
    setGsFocus((prev) =>
      prev.includes(tag)
        ? prev.length > 1
          ? prev.filter((t) => t !== tag)
          : prev
        : prev.length >= 3
        ? [...prev.slice(1), tag]
        : [...prev, tag]
    );
  };

  return (
    <div className="w-full space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[#EBEBEB]">
        <div className="space-y-1">
          <div className="lg:hidden">
            <Link
              href="/community"
              onClick={(e) => {
                if (typeof window !== "undefined" && window.location.pathname === "/community") {
                  e.preventDefault();
                  window.dispatchEvent(new CustomEvent("community:tab-change", { detail: "latest" }));
                }
              }}
              className="!flex !justify-start !min-h-[28px] text-xs font-semibold text-[#777777] hover:text-[#181818] gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Community
            </Link>
          </div>
          <h1 className="font-serif text-3xl font-bold text-[#181818] tracking-[-0.02em]">
            Channels
          </h1>
          <p className="text-sm text-[#666666]">
            UPSC publications curated by Ultimate members. Free to read and subscribe.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {canCreate && !myChannel && (
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setShowCreateModal(true);
              }}
              className="!min-h-[36px] px-4 rounded-full bg-[#FF6719] hover:bg-[#E55810] text-white text-xs font-semibold gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" /> Create Channel
            </button>
          )}
          <Link
            href="/community/profile"
            className="!min-h-[36px] px-4 rounded-full bg-[#F4F4F4] hover:bg-[#EAEAEA] text-[#181818] text-xs font-semibold"
          >
            Manage my channel in Profile
          </Link>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-[#FFF1F2] border border-[#FECDD3] p-3.5 text-xs text-[#9F1239] font-semibold">
          {error}
        </div>
      )}

      {/* Search & GS Filters */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-[#777777] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search channels..."
            className="w-full rounded-full bg-[#F2F2F2] border border-transparent focus:border-[#E5E5E5] focus:bg-[#FFFFFF] pl-10 pr-4 py-2 text-sm text-[#181818] placeholder:text-[#777777] focus:outline-none transition-colors"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {["All", ...GS_TAGS.filter((t) => t !== "Essay")].map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => setGsFilter(tag)}
              className={`!min-h-[32px] px-3 rounded-lg text-xs font-semibold transition-colors ${
                gsFilter === tag
                  ? "bg-[#181818] text-white"
                  : "bg-[#F4F4F4] text-[#363737] hover:bg-[#EAEAEA]"
              }`}
            >
              {tag === "All" ? "All" : getGsTagLabel(tag)}
            </button>
          ))}
        </div>
      </div>

      {/* Directory Grid */}
      {loading ? (
        <div className="py-16 flex items-center justify-center gap-2 text-sm text-[#777777]">
          <Loader2 className="w-4 h-4 animate-spin text-[#FF6719]" /> Loading channels...
        </div>
      ) : channels.length === 0 ? (
        <div className="rounded-2xl border border-[#EBEBEB] bg-[#FFFFFF] p-12 text-center space-y-2">
          <BookMarked className="w-7 h-7 text-[#FF6719] mx-auto" />
          <h2 className="text-base font-bold text-[#181818]">No channels found</h2>
          <p className="text-sm text-[#777777] max-w-sm mx-auto">
            Try another filter or check back once more Ultimate members launch channels.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {channels.map((ch) => {
            const isOwner = myChannel?.id === ch.id;
            return (
              <div
                key={ch.id}
                className="rounded-2xl border border-[#EBEBEB] hover:border-[#D6D6D6] bg-[#FFFFFF] overflow-hidden flex flex-col justify-between transition-colors"
              >
                <Link href={`/community/c/${encodeURIComponent(ch.slug)}`} className="!block !min-h-0">
                  <div className="relative h-28 w-full bg-[#F5F5F5] overflow-visible">
                    <img
                      src={ch.banner_url || PRESET_COVERS[0].url}
                      alt={ch.name}
                      onError={(e) => {
                        const img = e.currentTarget;
                        if (!img.src.endsWith(PRESET_COVERS[0].url)) {
                          img.src = PRESET_COVERS[0].url;
                        }
                      }}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute -bottom-6 left-4 w-12 h-12 rounded-xl overflow-hidden border-[3px] border-[#FFFFFF] bg-[#FFEFE7] shadow-sm flex items-center justify-center">
                      {ch.avatar_url ? (
                        <img
                          src={ch.avatar_url}
                          alt={`${ch.name} profile`}
                          onError={(e) => {
                            e.currentTarget.style.display = "none";
                          }}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="text-base font-bold text-[#FF6719]">
                          {ch.name.slice(0, 1).toUpperCase()}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="px-4 pt-9 pb-4 space-y-1.5">
                    <h3 className="font-serif text-[19px] font-bold text-[#181818] leading-snug truncate">
                      {ch.name}
                    </h3>
                    <p className="text-xs text-[#777777] truncate">
                      @{ch.slug} · by @{ch.owner_handle}
                    </p>
                    <p className="text-[13.5px] text-[#555555] line-clamp-2 leading-relaxed pt-0.5">
                      {ch.tagline}
                    </p>
                    {(ch.gs_focus || []).length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {(ch.gs_focus || []).map((t) => (
                          <span
                            key={t}
                            className="px-2 py-0.5 rounded-md bg-[#F4F4F4] text-[11px] font-semibold text-[#555555]"
                          >
                            {getGsTagLabel(t)}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </Link>

                <div className="px-4 py-3 border-t border-[#F0F0F0] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3 text-xs font-medium text-[#777777]">
                    <span className="inline-flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" /> {formatCompactCount(ch.subscriber_count)}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <FileText className="w-3.5 h-3.5" /> {formatCompactCount(ch.post_count)}
                    </span>
                  </div>

                  {isOwner ? (
                    <Link
                      href={`/community/c/${encodeURIComponent(ch.slug)}/settings`}
                      className="!min-h-[30px] px-3 rounded-lg bg-[#F4F4F4] hover:bg-[#EAEAEA] text-xs font-semibold text-[#181818]"
                    >
                      Settings
                    </Link>
                  ) : (
                    <button
                      type="button"
                      disabled={subBusyId === ch.id}
                      onClick={() => handleToggleSubscribe(ch)}
                      className={`!min-h-[30px] px-3 rounded-lg text-xs font-semibold transition-colors gap-1 ${
                        ch.viewer_is_subscribed
                          ? "bg-[#F2F2F2] text-[#555555] hover:text-[#181818]"
                          : "bg-[#FF6719] hover:bg-[#E55810] text-white"
                      }`}
                    >
                      {ch.viewer_is_subscribed ? (
                        <>
                          <Check className="w-3 h-3" /> Subscribed
                        </>
                      ) : (
                        "Subscribe"
                      )}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Channel Modal (Active Ultimate Users) */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-[120] bg-[#1A1917]/40 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowCreateModal(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-[#FFFFFF] border border-[#E5DFD3] shadow-lg overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#E5DFD3] flex items-center justify-between">
              <h2 className="text-base font-bold text-[#1A1917]">Create Your Channel</h2>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setShowCreateModal(false)}
                className="!min-h-[32px] !min-w-[32px] rounded-lg hover:bg-[#F3EEE5] text-[#57534E]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateChannel} className="p-5 space-y-4 overflow-y-auto">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#57534E]">Channel Name</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={60}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Polity Weekly"
                  className="w-full rounded-lg bg-[#F3EEE5] border border-[#E5DFD3] px-3.5 py-2 text-sm text-[#1A1917] placeholder:text-[#6B645C] focus:outline-none focus:border-[#FF6719]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#57534E]">
                  Channel URL Handle (slug)
                </label>
                <div className="flex items-center rounded-lg bg-[#F3EEE5] border border-[#E5DFD3] overflow-hidden focus-within:border-[#FF6719]">
                  <span className="px-3 text-xs text-[#6B645C] border-r border-[#E5DFD3]">
                    /community/c/
                  </span>
                  <input
                    type="text"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"))}
                    placeholder="polity-weekly"
                    maxLength={32}
                    className="flex-1 bg-transparent px-3 py-2 text-sm text-[#1A1917] placeholder:text-[#6B645C] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#57534E]">Tagline</label>
                <input
                  type="text"
                  required
                  minLength={10}
                  maxLength={220}
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  placeholder="Crisp weekly breakdowns of Parliament, SC rulings, and federalism."
                  className="w-full rounded-lg bg-[#F3EEE5] border border-[#E5DFD3] px-3.5 py-2 text-sm text-[#1A1917] placeholder:text-[#6B645C] focus:outline-none focus:border-[#FF6719]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#57534E]">About (optional)</label>
                <textarea
                  rows={3}
                  maxLength={1500}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Tell readers what to expect and how often you publish..."
                  className="w-full rounded-lg bg-[#F3EEE5] border border-[#E5DFD3] px-3.5 py-2 text-sm text-[#1A1917] placeholder:text-[#6B645C] focus:outline-none focus:border-[#FF6719]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#57534E]">
                  Categories (pick up to 3)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {GS_TAGS.map((tag) => {
                    const active = gsFocus.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleGsFocus(tag)}
                        className={`!min-h-[30px] px-3 rounded-full text-xs font-semibold border ${
                          active
                            ? "bg-[#C2410C] border-[#C2410C] text-white"
                            : "bg-[#FFFFFF] border-[#E5DFD3] text-[#57534E]"
                        }`}
                      >
                        {getGsTagLabel(tag)}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#57534E]">Banner Theme</label>
                <div className="grid grid-cols-3 gap-2">
                  {PRESET_COVERS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setBannerUrl(c.url)}
                      className={`!block !min-h-0 rounded-lg overflow-hidden border ${
                        bannerUrl === c.url
                          ? "border-[#FF6719] ring-2 ring-[#FF6719]/25"
                          : "border-[#E5DFD3]"
                      }`}
                    >
                      <img src={c.url} alt={c.label} className="w-full h-12 object-cover" />
                    </button>
                  ))}
                </div>
              </div>

              {formError && (
                <div className="rounded-lg bg-[#FFF1F2] border border-[#FECDD3] p-3 text-xs text-[#9F1239] font-medium">
                  {formError}
                </div>
              )}

              <button
                type="submit"
                disabled={creating}
                className="w-full rounded-lg bg-[#C2410C] hover:bg-[#9A3412] disabled:opacity-50 text-white font-semibold text-sm py-2.5 gap-2"
              >
                {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                Launch Channel
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Upgrade to Ultimate Modal (Free / Starter / Pro / Expired Users) */}
      {showUpgradeModal && (
        <div
          className="fixed inset-0 z-[120] bg-[#1A1917]/40 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowUpgradeModal(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[#FFFFFF] border border-[#E5DFD3] shadow-lg p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="w-11 h-11 rounded-xl bg-[#FFF1EB] border border-[#FFD8C4] flex items-center justify-center text-[#C2410C]">
                <Crown className="w-5 h-5" />
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setShowUpgradeModal(false)}
                className="!min-h-[32px] !min-w-[32px] rounded-lg hover:bg-[#F3EEE5] text-[#57534E]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg font-bold text-[#1A1917]">
                Channels are exclusive to Ultimate
              </h2>
              <p className="text-sm text-[#57534E] leading-relaxed">
                Your current plan is <span className="font-semibold text-[#1A1917] uppercase">{planTier}</span>. Upgrade to the <strong>UPSC Ultimate Plan</strong> to launch your own Substack-style publication, pin a welcome post, and grow subscribers.
              </p>
            </div>
            <div className="flex items-center gap-2 pt-2">
              <Link
                href="/pricing"
                className="flex-1 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white font-semibold text-sm py-2.5 px-4 gap-1.5"
              >
                <Crown className="w-4 h-4" /> Upgrade to Ultimate
              </Link>
              <button
                type="button"
                onClick={() => setShowUpgradeModal(false)}
                className="rounded-lg bg-[#F3EEE5] hover:bg-[#EAE2D6] border border-[#E5DFD3] text-[#44403C] font-semibold text-sm py-2.5 px-4"
              >
                Later
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
