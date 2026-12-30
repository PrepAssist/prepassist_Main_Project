"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BookMarked,
  Check,
  Loader2,
  Newspaper,
  Settings,
  UserCheck,
  Users,
} from "lucide-react";
import { getAuthToken } from "@/lib/auth";
import { safeJson, type CommunityProfile } from "@/lib/community/types";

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

  const [following, setFollowing] = useState<ConnectionUser[]>([]);
  const [followers, setFollowers] = useState<ConnectionUser[]>([]);
  const [subscribedChannels, setSubscribedChannels] = useState<SubscribedChannel[]>([]);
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
  });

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
    <div className="w-full max-w-[1040px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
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
                  <p className="text-[11px] font-medium text-[#C2410C]">Posts →</p>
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
                  {(myChannel.avatar_url || myChannel.logo_url) ? (
                    <img
                      src={myChannel.avatar_url || myChannel.logo_url || ""}
                      alt={myChannel.name}
                      onError={(e) => {
                        e.currentTarget.style.display = "none";
                      }}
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

          {/* Bottom 3-Column Network Grid: Following | Followers | Subscribed Channels */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-start">
            {/* Column 1: Following */}
            <section className="rounded-2xl border border-[#EBEBEB] bg-[#FFFFFF] p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-[#F0F0F0] pb-2.5">
                <h2 className="text-[15px] font-bold text-[#181818] flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-[#FF6719]" />
                  Following
                </h2>
                <span className="text-xs font-bold text-[#777777] tabular-nums">
                  {following.length}
                </span>
              </div>

              {following.length === 0 ? (
                <p className="text-xs text-[#777777] py-4 text-center">
                  You aren&apos;t following anyone yet.
                </p>
              ) : (
                <div className="space-y-1">
                  {following.map((u) => (
                    <Link
                      key={u.user_id}
                      href={`/community/u/${encodeURIComponent(u.handle)}`}
                      className="!flex !justify-start !min-h-[40px] items-center gap-2.5 px-2 -mx-2 rounded-lg hover:bg-[#F5F5F5] transition-colors min-w-0"
                    >
                      <div className="w-7 h-7 rounded-full bg-[#FFEFE7] text-[#FF6719] text-xs font-bold flex items-center justify-center shrink-0">
                        {u.handle.slice(0, 1).toUpperCase()}
                      </div>
                      <span className="text-sm font-semibold text-[#181818] truncate">
                        @{u.handle}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </section>

            {/* Column 2: Followers */}
            <section className="rounded-2xl border border-[#EBEBEB] bg-[#FFFFFF] p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-[#F0F0F0] pb-2.5">
                <h2 className="text-[15px] font-bold text-[#181818] flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#FF6719]" />
                  Followers
                </h2>
                <span className="text-xs font-bold text-[#777777] tabular-nums">
                  {followers.length}
                </span>
              </div>

              {followers.length === 0 ? (
                <p className="text-xs text-[#777777] py-4 text-center">
                  No followers yet.
                </p>
              ) : (
                <div className="space-y-1">
                  {followers.map((u) => (
                    <Link
                      key={u.user_id}
                      href={`/community/u/${encodeURIComponent(u.handle)}`}
                      className="!flex !justify-start !min-h-[40px] items-center gap-2.5 px-2 -mx-2 rounded-lg hover:bg-[#F5F5F5] transition-colors min-w-0"
                    >
                      <div className="w-7 h-7 rounded-full bg-[#F2F2F2] text-[#181818] text-xs font-bold flex items-center justify-center shrink-0">
                        {u.handle.slice(0, 1).toUpperCase()}
                      </div>
                      <span className="text-sm font-semibold text-[#181818] truncate">
                        @{u.handle}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </section>

            {/* Column 3: Subscribed Channels */}
            <section className="rounded-2xl border border-[#EBEBEB] bg-[#FFFFFF] p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-[#F0F0F0] pb-2.5">
                <h2 className="text-[15px] font-bold text-[#181818] flex items-center gap-2">
                  <BookMarked className="w-4 h-4 text-[#FF6719]" />
                  Subscribed Channels
                </h2>
                <span className="text-xs font-bold text-[#777777] tabular-nums">
                  {subscribedChannels.length}
                </span>
              </div>

              {subscribedChannels.length === 0 ? (
                <p className="text-xs text-[#777777] py-4 text-center">
                  No subscribed channels yet.
                </p>
              ) : (
                <div className="space-y-1">
                  {subscribedChannels.map((ch) => (
                    <Link
                      key={ch.id}
                      href={`/community/c/${encodeURIComponent(ch.slug)}`}
                      className="!flex !justify-start !min-h-[44px] items-center gap-2.5 px-2 -mx-2 rounded-lg hover:bg-[#F5F5F5] transition-colors min-w-0"
                    >
                      {ch.logo_url ? (
                        <img
                          src={ch.logo_url}
                          alt={ch.name}
                          className="w-7 h-7 rounded-lg object-cover border border-[#EBEBEB] shrink-0"
                        />
                      ) : (
                        <div className="w-7 h-7 rounded-lg bg-[#FFEFE7] text-[#FF6719] text-xs font-bold flex items-center justify-center shrink-0">
                          {ch.name.slice(0, 1).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#181818] truncate leading-tight">
                          {ch.name}
                        </p>
                        {ch.owner_handle && (
                          <p className="text-[11px] text-[#777777] truncate">
                            @{ch.owner_handle}
                          </p>
                        )}
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
