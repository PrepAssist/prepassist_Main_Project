"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BookMarked,
  Check,
  Eye,
  Heart,
  Loader2,
  Lock,
  MessageSquare,
  Newspaper,
  Settings,
  UserCheck,
  Users,
} from "lucide-react";
import { getAuthToken } from "@/lib/auth";
import { formatCompactCount, getGsTagLabel, safeJson, type CommunityProfile } from "@/lib/community/types";

type ProfileTab = "posts" | "likes" | "replies" | "following" | "followers" | "channels";

interface ConnectionUser {
  user_id: string;
  handle: string;
  target_year: number;
  optional_subject?: string;
  viewer_is_following: boolean;
}

interface SubscribedChannel {
  id: string;
  slug: string;
  name: string;
  owner_handle: string;
  logo_url: string | null;
  subscriber_count: number;
}

interface ProfilePostItem {
  id: string;
  title: string;
  summary: string;
  gs_tag: string;
  status: "active" | "draft";
  visibility: "public" | "private";
  upvote_count: number;
  comment_count: number;
  view_count: number;
  created_at: string;
  created_at_ms: number;
}

interface ProfileLikeItem {
  id: string;
  title: string;
  summary: string;
  gs_tag: string;
  author_handle: string;
  upvote_count: number;
  comment_count: number;
  view_count: number;
  created_at: string;
  created_at_ms: number;
}

interface ProfileReplyItem {
  id: string;
  post_id: string;
  post_title: string;
  body: string;
  upvote_count: number;
  parent_id: string | null;
  created_at: string;
  created_at_ms: number;
}

function plural(count: number | undefined, singular: string, pluralForm = `${singular}s`): string {
  const n = Number(count || 0);
  return `${formatCompactCount(n)} ${n === 1 ? singular : pluralForm}`;
}

export default function CommunityProfilePage() {
  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: 7 }, (_, i) => currentYear + i);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [requiresAuth, setRequiresAuth] = useState(false);

  const [profile, setProfile] = useState<CommunityProfile | null>(null);
  const [handle, setHandle] = useState("");
  const [targetYear, setTargetYear] = useState(currentYear + 1);
  const [bio, setBio] = useState("");
  const [optionalSubject, setOptionalSubject] = useState("");

  const [activeTab, setActiveTab] = useState<ProfileTab>("posts");
  const [following, setFollowing] = useState<ConnectionUser[]>([]);
  const [followers, setFollowers] = useState<ConnectionUser[]>([]);
  const [subscribedChannels, setSubscribedChannels] = useState<SubscribedChannel[]>([]);
  const [posts, setPosts] = useState<ProfilePostItem[]>([]);
  const [likes, setLikes] = useState<ProfileLikeItem[]>([]);
  const [replies, setReplies] = useState<ProfileReplyItem[]>([]);
  const [tabLoading, setTabLoading] = useState<Partial<Record<ProfileTab, boolean>>>({});
  const [tabLoaded, setTabLoaded] = useState<Partial<Record<ProfileTab, boolean>>>({});
  const [tabError, setTabError] = useState<Partial<Record<ProfileTab, string>>>({});
  const [brokenMyChannelImg, setBrokenMyChannelImg] = useState(false);
  const [brokenSubLogos, setBrokenSubLogos] = useState<Record<string, boolean>>({});
  const [myChannel, setMyChannel] = useState<{
    id: string;
    slug: string;
    name: string;
    tagline?: string;
    avatar_url?: string | null;
    logo_url?: string | null;
    subscriber_count?: number;
    post_count?: number;
  } | null>(null);
  const [canCreateChannel, setCanCreateChannel] = useState(false);
  const [counts, setCounts] = useState({
    follower_count: 0,
    following_count: 0,
    post_count: 0,
    subscribed_channel_count: 0,
    like_count: 0,
    reply_count: 0,
  });

  const loadTabData = useCallback(async (tab: "posts" | "likes" | "replies") => {
    setTabLoading((prev) => ({ ...prev, [tab]: true }));
    setTabError((prev) => ({ ...prev, [tab]: undefined }));
    try {
      const token = await getAuthToken();
      if (!token) return;
      const res = await fetch(`/api/community/profile/connections?type=${tab}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || `Could not load ${tab}.`);
      if (tab === "posts") {
        setPosts(Array.isArray(data.posts) ? data.posts : []);
      } else if (tab === "likes") {
        const list = Array.isArray(data.likes) ? data.likes : [];
        setLikes(list);
        setCounts((prev) => ({ ...prev, like_count: list.length }));
      } else {
        const list = Array.isArray(data.replies) ? data.replies : [];
        setReplies(list);
        setCounts((prev) => ({ ...prev, reply_count: list.length }));
      }
      setTabLoaded((prev) => ({ ...prev, [tab]: true }));
    } catch (err: any) {
      setTabError((prev) => ({
        ...prev,
        [tab]: err?.message || `Failed to load ${tab}.`,
      }));
    } finally {
      setTabLoading((prev) => ({ ...prev, [tab]: false }));
    }
  }, []);

  useEffect(() => {
    if (loading || requiresAuth) return;
    if (activeTab === "posts" || activeTab === "likes" || activeTab === "replies") {
      if (!tabLoaded[activeTab] && !tabLoading[activeTab] && !tabError[activeTab]) {
        loadTabData(activeTab);
      }
    }
  }, [activeTab, loading, requiresAuth, tabLoaded, tabLoading, tabError, loadTabData]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const token = await getAuthToken();
        if (!token) {
          if (active) setRequiresAuth(true);
          return;
        }
        const headers = { Authorization: `Bearer ${token}` };
        const [profileRes, connRes, myChRes] = await Promise.all([
          fetch("/api/community/profile", { headers }),
          fetch("/api/community/profile/connections?type=all", { headers }),
          fetch("/api/community/channels?mine=1", { headers }),
        ]);

        const [pd, cd, mcd] = await Promise.all([
          safeJson(profileRes),
          safeJson(connRes),
          safeJson(myChRes),
        ]);
        if (!active) return;

        if (!profileRes.ok) throw new Error(pd.error || "Could not load profile.");
        if (pd.profile) {
          setProfile(pd.profile);
          setHandle(pd.profile.handle || "");
          setTargetYear(Number(pd.profile.target_year) || currentYear + 1);
          setBio(pd.profile.bio || "");
          setOptionalSubject(pd.profile.optional_subject || "");
        }

        if (connRes.ok) {
          setFollowing(cd.following || []);
          setFollowers(cd.followers || []);
          setSubscribedChannels(cd.subscribed_channels || []);
          if (cd.counts) setCounts(cd.counts);
        } else {
          setError(cd.error || "Could not load followers, following, or subscribed channels.");
        }

        if (myChRes.ok) {
          setMyChannel(mcd.my_channel || null);
          setCanCreateChannel(Boolean(mcd.can_create_channel));
        } else {
          setError((prev) => prev || mcd.error || "Could not load your channel details.");
        }
      } catch (err: any) {
        if (active) setError(err?.message || "Failed to load profile.");
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [currentYear]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedNotice(false);
    setSaving(true);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error("Please sign in to update your profile.");

      const res = await fetch("/api/community/profile", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          handle: handle.trim(),
          target_year: targetYear,
          bio: bio.trim(),
          optional_subject: optionalSubject.trim(),
        }),
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "Could not save profile.");
      if (data.profile) setProfile(data.profile);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
    } catch (err: any) {
      setError(err?.message || "Something went wrong.");
    } finally {
      setSaving(false);
    }
  };

  const initial = (handle || profile?.handle || "Y").slice(0, 1).toUpperCase();

  return (
    <div className="w-full space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between lg:justify-end gap-3">
        <div className="lg:hidden">
          <Link
            href="/community"
            onClick={(e) => {
              if (typeof window !== "undefined" && window.location.pathname === "/community") {
                e.preventDefault();
                window.dispatchEvent(new CustomEvent("community:tab-change", { detail: "latest" }));
              }
            }}
            className="!min-h-[36px] rounded-full bg-[#F4F4F4] hover:bg-[#EAEAEA] text-[#181818] text-xs font-semibold px-3.5 gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Community
          </Link>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/community?tab=drafts"
            onClick={(e) => {
              if (typeof window !== "undefined" && window.location.pathname === "/community") {
                e.preventDefault();
                window.dispatchEvent(new CustomEvent("community:tab-change", { detail: "drafts" }));
              }
            }}
            className="!min-h-[36px] rounded-full bg-[#F4F4F4] hover:bg-[#EAEAEA] text-[#181818] text-xs font-semibold px-3.5"
          >
            Drafts
          </Link>
          <Link
            href="/community?tab=private"
            onClick={(e) => {
              if (typeof window !== "undefined" && window.location.pathname === "/community") {
                e.preventDefault();
                window.dispatchEvent(new CustomEvent("community:tab-change", { detail: "private" }));
              }
            }}
            className="!min-h-[36px] rounded-full bg-[#F4F4F4] hover:bg-[#EAEAEA] text-[#181818] text-xs font-semibold px-3.5"
          >
            Private
          </Link>
          <Link
            href="/community/my-posts"
            className="!min-h-[36px] rounded-full bg-[#F4F4F4] hover:bg-[#EAEAEA] text-[#181818] text-xs font-semibold px-3.5 gap-1.5"
          >
            <Newspaper className="w-3.5 h-3.5" />
            My Posts ({counts.post_count})
          </Link>
        </div>
      </div>

      {loading ? (
        <div className="py-20 flex items-center justify-center gap-2 text-sm text-[#777777]">
          <Loader2 className="w-4 h-4 animate-spin text-[#FF6719]" />
          Loading profile...
        </div>
      ) : requiresAuth ? (
        <div className="rounded-2xl border border-[#EBEBEB] bg-[#FFFFFF] p-10 text-center space-y-2">
          <h1 className="text-lg font-bold text-[#181818]">Sign in required</h1>
          <p className="text-sm text-[#777777]">
            Sign in to edit your Community profile and view your network.
          </p>
        </div>
      ) : (
        <>
          {/* Profile Header + Stats + Edit Form */}
          <div className="rounded-2xl border border-[#EBEBEB] bg-[#FFFFFF] overflow-hidden">
            <div className="p-5 sm:p-6 border-b border-[#EBEBEB] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-14 h-14 rounded-full bg-[#FFEFE7] text-[#FF6719] text-xl font-bold flex items-center justify-center shrink-0">
                  {initial}
                </div>
                <div className="min-w-0">
                  <h1 className="font-serif text-2xl font-bold text-[#181818] truncate">
                    @{profile?.handle || handle || "profile"}
                  </h1>
                  <p className="text-sm text-[#777777]">
                    UPSC {targetYear}
                    {optionalSubject ? ` · ${optionalSubject}` : ""}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2 sm:gap-3">
                <div className="rounded-xl bg-[#F7F7F7] px-3 py-2 text-center">
                  <p className="text-base font-bold text-[#181818] tabular-nums">
                    {counts.following_count}
                  </p>
                  <p className="text-[11px] font-medium text-[#777777]">Following</p>
                </div>
                <div className="rounded-xl bg-[#F7F7F7] px-3 py-2 text-center">
                  <p className="text-base font-bold text-[#181818] tabular-nums">
                    {counts.follower_count}
                  </p>
                  <p className="text-[11px] font-medium text-[#777777]">Followers</p>
                </div>
                <div className="rounded-xl bg-[#F7F7F7] px-3 py-2 text-center">
                  <p className="text-base font-bold text-[#181818] tabular-nums">
                    {counts.subscribed_channel_count}
                  </p>
                  <p className="text-[11px] font-medium text-[#777777]">Channels</p>
                </div>
                <Link
                  href="/community/my-posts"
                  className="!flex !flex-col !min-h-0 rounded-xl bg-[#FFEFE7] hover:bg-[#FFE0D1] px-3 py-2 text-center transition-colors"
                >
                  <p className="text-base font-bold text-[#FF6719] tabular-nums">
                    {counts.post_count}
                  </p>
                  <p className="text-[11px] font-medium text-[#E55810]">Posts →</p>
                </Link>
              </div>
            </div>

            <form onSubmit={handleSave} className="p-5 sm:p-6 space-y-4">
              {error && (
                <div className="rounded-xl bg-[#FFF1F2] border border-[#FECDD3] px-3.5 py-2.5 text-xs font-medium text-[#9F1239]">
                  {error}
                </div>
              )}
              {savedNotice && (
                <div className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] px-3.5 py-2.5 text-xs font-medium text-[#065F46] flex items-center gap-1.5">
                  <Check className="w-4 h-4" /> Profile saved.
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#555555] mb-1.5">
                    Display Handle
                  </label>
                  <div className="flex items-center rounded-xl bg-[#F7F7F7] border border-[#E5E5E5] focus-within:border-[#FF6719] px-3">
                    <span className="text-[#777777] text-sm font-medium">@</span>
                    <input
                      type="text"
                      value={handle}
                      onChange={(e) => setHandle(e.target.value)}
                      maxLength={24}
                      required
                      className="w-full bg-transparent px-1.5 py-2.5 text-sm text-[#181818] focus:outline-none"
                      placeholder="arjun_upsc"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#555555] mb-1.5">
                    UPSC Target Year
                  </label>
                  <select
                    value={targetYear}
                    onChange={(e) => setTargetYear(Number(e.target.value))}
                    className="w-full rounded-xl bg-[#F7F7F7] border border-[#E5E5E5] px-3 py-2.5 text-sm text-[#181818] focus:outline-none focus:border-[#FF6719]"
                  >
                    {years.map((y) => (
                      <option key={y} value={y}>
                        UPSC {y}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#555555] mb-1.5">
                    Optional Subject (Optional)
                  </label>
                  <input
                    type="text"
                    value={optionalSubject}
                    onChange={(e) => setOptionalSubject(e.target.value)}
                    maxLength={60}
                    className="w-full rounded-xl bg-[#F7F7F7] border border-[#E5E5E5] px-3 py-2.5 text-sm text-[#181818] placeholder:text-[#777777] focus:outline-none focus:border-[#FF6719]"
                    placeholder="e.g., PSIR, Sociology, Geography"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#555555] mb-1.5">
                    Short Bio (Optional)
                  </label>
                  <input
                    type="text"
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    maxLength={180}
                    className="w-full rounded-xl bg-[#F7F7F7] border border-[#E5E5E5] px-3 py-2.5 text-sm text-[#181818] placeholder:text-[#777777] focus:outline-none focus:border-[#FF6719]"
                    placeholder="e.g., Focusing on Polity, Economy, and Mains."
                  />
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={saving || handle.trim().length < 3}
                  className="!min-h-[40px] rounded-lg bg-[#FF6719] hover:bg-[#E55810] text-white text-sm font-semibold px-6 gap-2 disabled:opacity-60"
                >
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  Save Profile
                </button>
              </div>
            </form>
          </div>

          {/* My Channel (compact profile image + channel name + settings icon) */}
          <div className="rounded-2xl border border-[#EBEBEB] bg-[#FFFFFF] px-5 py-4 flex items-center justify-between gap-4">
            {myChannel ? (
              <>
                <Link
                  href={`/community/c/${encodeURIComponent(myChannel.slug)}`}
                  className="!flex !justify-start !min-h-0 items-center gap-3.5 min-w-0 hover:opacity-85 transition-opacity"
                >
                  {(myChannel.avatar_url || myChannel.logo_url) && !brokenMyChannelImg ? (
                    <img
                      src={myChannel.avatar_url || myChannel.logo_url || ""}
                      alt={myChannel.name}
                      onError={() => setBrokenMyChannelImg(true)}
                      className="w-11 h-11 rounded-xl object-cover border border-[#EBEBEB] shrink-0"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-xl bg-[#FFEFE7] text-[#FF6719] text-base font-bold flex items-center justify-center shrink-0">
                      {myChannel.name.slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <h2 className="font-serif text-lg font-bold text-[#181818] truncate">
                    {myChannel.name}
                  </h2>
                </Link>
                <Link
                  href={`/community/c/${encodeURIComponent(myChannel.slug)}/settings`}
                  aria-label="Channel Settings"
                  title="Channel Settings"
                  className="!min-h-[38px] !min-w-[38px] rounded-full bg-[#F4F4F4] hover:bg-[#EAEAEA] text-[#181818] shrink-0 transition-colors"
                >
                  <Settings className="w-[18px] h-[18px]" />
                </Link>
              </>
            ) : (
              <>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#777777]">
                    My Channel
                  </p>
                  <p className="text-sm font-semibold text-[#181818] mt-0.5">
                    {canCreateChannel
                      ? "You can launch your own Substack-style UPSC channel."
                      : "Channels can be created by active Ultimate members."}
                  </p>
                </div>
                <Link
                  href={canCreateChannel ? "/community/channels" : "/pricing"}
                  className="!min-h-[38px] rounded-lg bg-[#F4F4F4] hover:bg-[#EAEAEA] text-[#181818] text-xs font-semibold px-4 shrink-0"
                >
                  {canCreateChannel ? "Create Channel" : "View Ultimate Plan"}
                </Link>
              </>
            )}
          </div>

          {/* Tabbed Activity & Network Section */}
          <section className="rounded-2xl border border-[#EBEBEB] bg-[#FFFFFF] overflow-hidden">
            <div className="flex items-center gap-1 px-4 border-b border-[#EBEBEB] overflow-x-auto no-scrollbar">
              {(
                [
                  { id: "posts", label: "Posts", count: counts.post_count, icon: Newspaper },
                  { id: "likes", label: "Likes", count: counts.like_count, icon: Heart },
                  { id: "replies", label: "Replies", count: counts.reply_count, icon: MessageSquare },
                  { id: "following", label: "Following", count: following.length, icon: UserCheck },
                  { id: "followers", label: "Followers", count: followers.length, icon: Users },
                  { id: "channels", label: "Channels", count: subscribedChannels.length, icon: BookMarked },
                ] as const
              ).map(({ id, label, count, icon: Icon }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveTab(id)}
                    className={`!min-h-[44px] px-3 text-[13.5px] border-b-2 transition-colors whitespace-nowrap shrink-0 gap-1.5 cursor-pointer ${
                      active
                        ? "border-[#181818] text-[#181818] font-bold"
                        : "border-transparent text-[#777777] hover:text-[#181818] font-medium"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {label}
                    <span
                      className={`text-[11px] font-semibold tabular-nums px-1.5 py-0.5 rounded-md ${
                        active ? "bg-[#F4F4F4] text-[#181818]" : "text-[#999999]"
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="p-4 sm:p-5">
              {(activeTab === "posts" || activeTab === "likes" || activeTab === "replies") &&
                tabError[activeTab] && (
                  <div className="rounded-xl bg-[#FFF1F2] border border-[#FECDD3] px-4 py-3 flex items-center justify-between gap-3 text-xs text-[#9F1239]">
                    <span>{tabError[activeTab]}</span>
                    <button
                      type="button"
                      onClick={() => loadTabData(activeTab)}
                      className="!min-h-[30px] px-3 rounded-lg bg-white border border-[#FECDD3] text-[#9F1239] font-semibold hover:bg-[#FFF1F2] cursor-pointer shrink-0"
                    >
                      Retry
                    </button>
                  </div>
                )}

              {/* POSTS TAB */}
              {activeTab === "posts" && !tabError.posts && (
                tabLoading.posts && !tabLoaded.posts ? (
                  <div className="py-10 flex items-center justify-center gap-2 text-xs text-[#777777]">
                    <Loader2 className="w-4 h-4 animate-spin text-[#FF6719]" />
                    Loading posts...
                  </div>
                ) : posts.length === 0 ? (
                  <p className="text-xs text-[#777777] py-8 text-center">
                    You haven&apos;t published any posts yet.
                  </p>
                ) : (
                  <div className="divide-y divide-[#F0F0F0]">
                    {posts.map((p) => (
                      <Link
                        key={p.id}
                        href={
                          p.status === "draft"
                            ? `/community/new?edit=${encodeURIComponent(p.id)}`
                            : `/community/${encodeURIComponent(p.id)}`
                        }
                        className="!block !min-h-0 py-3 first:pt-0 last:pb-0 group"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-bold text-[#181818] group-hover:text-[#FF6719] transition-colors">
                                {p.title}
                              </span>
                              {p.status === "draft" && (
                                <span className="text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-[#F4F4F4] text-[#555555]">
                                  Draft
                                </span>
                              )}
                              {p.visibility === "private" && (
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-[#FFF4EE] text-[#FF6719]">
                                  <Lock className="w-2.5 h-2.5" /> Private
                                </span>
                              )}
                            </div>
                            {p.summary && (
                              <p className="text-xs text-[#666666] line-clamp-2">{p.summary}</p>
                            )}
                          </div>
                          <div className="flex items-center gap-2.5 text-[11px] text-[#777777] tabular-nums shrink-0">
                            <span className="px-2 py-0.5 rounded-md bg-[#F4F4F4] font-semibold text-[#555555]">
                              {getGsTagLabel(p.gs_tag)}
                            </span>
                            {p.status !== "draft" && (
                              <>
                                <span className="inline-flex items-center gap-1">
                                  <Eye className="w-3 h-3" /> {formatCompactCount(p.view_count)}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <Heart className="w-3 h-3" /> {formatCompactCount(p.upvote_count)}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <MessageSquare className="w-3 h-3" /> {formatCompactCount(p.comment_count)}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </Link>
                    ))}
                  </div>
                )
              )}

              {/* LIKES TAB */}
              {activeTab === "likes" && !tabError.likes && (
                tabLoading.likes && !tabLoaded.likes ? (
                  <div className="py-10 flex items-center justify-center gap-2 text-xs text-[#777777]">
                    <Loader2 className="w-4 h-4 animate-spin text-[#FF6719]" />
                    Loading likes...
                  </div>
                ) : likes.length === 0 ? (
                  <p className="text-xs text-[#777777] py-8 text-center">
                    Posts you upvote will appear here.
                  </p>
                ) : (
                  <div className="divide-y divide-[#F0F0F0]">
                    {likes.map((p) => (
                      <Link
                        key={p.id}
                        href={`/community/${encodeURIComponent(p.id)}`}
                        className="!block !min-h-0 py-3 first:pt-0 last:pb-0 group"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                          <div className="min-w-0 space-y-1">
                            <p className="text-sm font-bold text-[#181818] group-hover:text-[#FF6719] transition-colors">
                              {p.title}
                            </p>
                            <p className="text-xs text-[#777777]">
                              {p.author_handle ? `@${p.author_handle} · ` : ""}
                              {getGsTagLabel(p.gs_tag)}
                            </p>
                          </div>
                          <div className="flex items-center gap-2.5 text-[11px] text-[#777777] tabular-nums shrink-0">
                            <span>{plural(p.upvote_count, "upvote")}</span>
                            <span>·</span>
                            <span>{plural(p.comment_count, "reply", "replies")}</span>
                          </div>
                        </div>
                      </Link>
                    ))}
                  </div>
                )
              )}

              {/* REPLIES TAB */}
              {activeTab === "replies" && !tabError.replies && (
                tabLoading.replies && !tabLoaded.replies ? (
                  <div className="py-10 flex items-center justify-center gap-2 text-xs text-[#777777]">
                    <Loader2 className="w-4 h-4 animate-spin text-[#FF6719]" />
                    Loading replies...
                  </div>
                ) : replies.length === 0 ? (
                  <p className="text-xs text-[#777777] py-8 text-center">
                    Comments and replies you post will appear here.
                  </p>
                ) : (
                  <div className="divide-y divide-[#F0F0F0]">
                    {replies.map((r) => (
                      <Link
                        key={r.id}
                        href={`/community/${encodeURIComponent(r.post_id)}`}
                        className="!block !min-h-0 py-3 first:pt-0 last:pb-0 group space-y-1"
                      >
                        <p className="text-[11px] font-semibold text-[#777777] truncate">
                          Replied on{" "}
                          <span className="text-[#181818] group-hover:text-[#FF6719] transition-colors">
                            {r.post_title}
                          </span>
                        </p>
                        <p className="text-sm text-[#181818] line-clamp-3 leading-relaxed">
                          {r.body}
                        </p>
                        <p className="text-[11px] text-[#999999] tabular-nums">
                          {plural(r.upvote_count, "upvote")}
                        </p>
                      </Link>
                    ))}
                  </div>
                )
              )}

              {/* FOLLOWING TAB */}
              {activeTab === "following" && (
                following.length === 0 ? (
                  <p className="text-xs text-[#777777] py-8 text-center">
                    You aren&apos;t following anyone yet.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {following.map((u) => (
                      <Link
                        key={u.user_id}
                        href={`/community/u/${encodeURIComponent(u.handle)}`}
                        className="!flex !justify-start !min-h-[48px] items-center gap-3 px-3 rounded-xl border border-[#F0F0F0] hover:bg-[#F7F7F7] transition-colors min-w-0"
                      >
                        <div className="w-8 h-8 rounded-full bg-[#FFEFE7] text-[#FF6719] text-xs font-bold flex items-center justify-center shrink-0">
                          {u.handle.slice(0, 1).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#181818] truncate leading-tight">
                            @{u.handle}
                          </p>
                          <p className="text-[11px] text-[#777777] truncate">
                            UPSC {u.target_year}
                            {u.optional_subject ? ` · ${u.optional_subject}` : ""}
                          </p>
                        </div>
                      </Link>
                    ))}
                  </div>
                )
              )}

              {/* FOLLOWERS TAB */}
              {activeTab === "followers" && (
                followers.length === 0 ? (
                  <p className="text-xs text-[#777777] py-8 text-center">
                    No followers yet.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {followers.map((u) => (
                      <Link
                        key={u.user_id}
                        href={`/community/u/${encodeURIComponent(u.handle)}`}
                        className="!flex !justify-start !min-h-[48px] items-center gap-3 px-3 rounded-xl border border-[#F0F0F0] hover:bg-[#F7F7F7] transition-colors min-w-0"
                      >
                        <div className="w-8 h-8 rounded-full bg-[#F2F2F2] text-[#181818] text-xs font-bold flex items-center justify-center shrink-0">
                          {u.handle.slice(0, 1).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#181818] truncate leading-tight">
                            @{u.handle}
                          </p>
                          <p className="text-[11px] text-[#777777] truncate">
                            UPSC {u.target_year}
                            {u.optional_subject ? ` · ${u.optional_subject}` : ""}
                          </p>
                        </div>
                      </Link>
                    ))}
                  </div>
                )
              )}

              {/* CHANNELS TAB */}
              {activeTab === "channels" && (
                subscribedChannels.length === 0 ? (
                  <p className="text-xs text-[#777777] py-8 text-center">
                    No subscribed channels yet.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {subscribedChannels.map((ch) => (
                      <Link
                        key={ch.id}
                        href={`/community/c/${encodeURIComponent(ch.slug)}`}
                        className="!flex !justify-start !min-h-[52px] items-center gap-3 px-3 rounded-xl border border-[#F0F0F0] hover:bg-[#F7F7F7] transition-colors min-w-0"
                      >
                        {ch.logo_url && !brokenSubLogos[ch.id] ? (
                          <img
                            src={ch.logo_url}
                            alt={ch.name}
                            onError={() =>
                              setBrokenSubLogos((prev) => ({ ...prev, [ch.id]: true }))
                            }
                            className="w-8 h-8 rounded-lg object-cover border border-[#EBEBEB] shrink-0"
                          />
                        ) : (
                          <div className="w-8 h-8 rounded-lg bg-[#FFEFE7] text-[#FF6719] text-xs font-bold flex items-center justify-center shrink-0">
                            {ch.name.slice(0, 1).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#181818] truncate leading-tight">
                            {ch.name}
                          </p>
                          <p className="text-[11px] text-[#777777] truncate">
                            {ch.owner_handle ? `@${ch.owner_handle} · ` : ""}
                            {plural(ch.subscriber_count, "sub")}
                          </p>
                        </div>
                      </Link>
                    ))}
                  </div>
                )
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
