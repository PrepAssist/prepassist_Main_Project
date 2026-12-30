"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { X, UserCheck, Loader2, Users, FileText, Globe, Lock } from "lucide-react";
import { getGsTagLabel, safeJson, type CommunityProfile, type GsTag, type PostVisibility } from "@/lib/community/types";
import { getAuthToken } from "@/lib/auth";

interface ProfileModalProps {
  open: boolean;
  onClose: () => void;
  profile: CommunityProfile | null;
  onSaved: (profile: CommunityProfile) => void;
}

type ModalView = "edit" | "followers" | "following" | "posts";

interface ConnectionUser {
  user_id: string;
  handle: string;
  target_year: number;
  optional_subject?: string;
  viewer_is_following: boolean;
}

interface OwnPostItem {
  id: string;
  title: string;
  gs_tag: GsTag;
  visibility: PostVisibility;
  created_at: string;
}

export default function ProfileModal({
  open,
  onClose,
  profile,
  onSaved,
}: ProfileModalProps) {
  const router = useRouter();
  const currentYear = new Date().getFullYear();
  const [view, setView] = useState<ModalView>("edit");
  const [handle, setHandle] = useState("");
  const [bio, setBio] = useState("");
  const [targetYear, setTargetYear] = useState(currentYear + 1);
  const [optionalSubject, setOptionalSubject] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [counts, setCounts] = useState({
    follower_count: 0,
    following_count: 0,
    post_count: 0,
  });
  const [listLoading, setListLoading] = useState(false);
  const [users, setUsers] = useState<ConnectionUser[]>([]);
  const [ownPosts, setOwnPosts] = useState<OwnPostItem[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadViewData = useCallback(async (targetView: "counts" | "followers" | "following" | "posts") => {
    setListLoading(targetView !== "counts");
    try {
      const token = await getAuthToken();
      if (!token) return;
      const res = await fetch(`/api/community/profile/connections?type=${targetView}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "Could not load details.");
      if (data.counts) setCounts(data.counts);
      if (targetView === "followers" || targetView === "following") {
        setUsers(Array.isArray(data.users) ? data.users : []);
      }
      if (targetView === "posts") {
        setOwnPosts(Array.isArray(data.posts) ? data.posts : []);
      }
    } catch (err: any) {
      if (targetView !== "counts") setError(err?.message || "Failed to load list.");
    } finally {
      setListLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      setError(null);
      setView("edit");
      if (profile) {
        setHandle(profile.handle || "");
        setBio(profile.bio || "");
        setTargetYear(profile.target_year || currentYear + 1);
        setOptionalSubject(profile.optional_subject || "");
        setCounts({
          follower_count: Number(profile.follower_count || 0),
          following_count: Number(profile.following_count || 0),
          post_count: Number(profile.post_count || 0),
        });
      }
      loadViewData("counts");
    }
  }, [profile, open, currentYear, loadViewData]);

  const switchView = (next: ModalView) => {
    setError(null);
    setView(next);
    if (next !== "edit") {
      loadViewData(next);
    }
  };

  if (!open) return null;

  const yearOptions = [
    currentYear - 1,
    currentYear,
    currentYear + 1,
    currentYear + 2,
    currentYear + 3,
    currentYear + 4,
    currentYear + 5,
    currentYear + 6,
  ];

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const token = await getAuthToken();
      if (!token) {
        setError("Please sign in to update your profile.");
        setSaving(false);
        return;
      }
      const res = await fetch("/api/community/profile", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          handle,
          bio,
          target_year: targetYear,
          optional_subject: optionalSubject,
        }),
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "Failed to save profile.");
      onSaved(data.profile);
      onClose();
    } catch (err: any) {
      setError(err?.message || "Could not update profile.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleFollowUser = async (targetUser: ConnectionUser) => {
    setBusyId(targetUser.user_id);
    setError(null);
    try {
      const token = await getAuthToken();
      if (!token) return;
      const res = await fetch("/api/community/follow", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ target_user_id: targetUser.user_id }),
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "Could not update follow status.");
      const isNowFollowing = Boolean(data.following);
      setUsers((prev) =>
        view === "following" && !isNowFollowing
          ? prev.filter((u) => u.user_id !== targetUser.user_id)
          : prev.map((u) =>
              u.user_id === targetUser.user_id
                ? { ...u, viewer_is_following: isNowFollowing }
                : u
            )
      );
      setCounts((prev) => ({
        ...prev,
        following_count: Math.max(0, prev.following_count + (isNowFollowing ? 1 : -1)),
      }));
    } catch (err: any) {
      setError(err?.message || "Follow update failed.");
    } finally {
      setBusyId(null);
    }
  };

  const handleSetPostVisibility = async (postId: string, nextVisibility: PostVisibility) => {
    setBusyId(postId);
    setError(null);
    try {
      const token = await getAuthToken();
      if (!token) return;
      const res = await fetch(`/api/community/posts/${encodeURIComponent(postId)}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ visibility: nextVisibility }),
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "Could not update visibility.");
      setOwnPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, visibility: nextVisibility } : p))
      );
    } catch (err: any) {
      setError(err?.message || "Could not update post visibility.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[120] bg-[#1A1917]/40 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-[#FFFFFF] border border-[#E5DFD3] rounded-2xl shadow-lg shadow-[#1A1917]/10 overflow-hidden max-h-[88vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E5DFD3] shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-[#FFF1EB] text-[#FF6719]">
              <UserCheck className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[#1A1917]">Community Profile</h3>
              <p className="text-xs text-[#6B645C]">Displayed on your posts and replies</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="!min-h-0 p-2 rounded-lg text-[#6B645C] hover:text-[#1A1917] hover:bg-[#EAE2D6] transition-colors"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Clickable Stats Strip: Followers · Following · Posts */}
        <div className="grid grid-cols-3 gap-2 px-5 py-3 bg-[#FAF7F2] border-b border-[#E5DFD3] shrink-0">
          <button
            type="button"
            onClick={() => switchView(view === "followers" ? "edit" : "followers")}
            className={`!flex !flex-col !min-h-[52px] rounded-xl border transition-colors ${
              view === "followers"
                ? "bg-[#FFF1EB] border-[#FF6719] text-[#C2410C]"
                : "bg-[#FFFFFF] border-[#E5DFD3] text-[#1A1917] hover:border-[#FFD8C4]"
            }`}
          >
            <span className="text-base font-bold leading-tight">{counts.follower_count}</span>
            <span className="text-[11px] font-medium text-[#6B645C]">Followers</span>
          </button>
          <button
            type="button"
            onClick={() => switchView(view === "following" ? "edit" : "following")}
            className={`!flex !flex-col !min-h-[52px] rounded-xl border transition-colors ${
              view === "following"
                ? "bg-[#FFF1EB] border-[#FF6719] text-[#C2410C]"
                : "bg-[#FFFFFF] border-[#E5DFD3] text-[#1A1917] hover:border-[#FFD8C4]"
            }`}
          >
            <span className="text-base font-bold leading-tight">{counts.following_count}</span>
            <span className="text-[11px] font-medium text-[#6B645C]">Following</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              router.push("/community/my-posts");
            }}
            className="!flex !flex-col !min-h-[52px] rounded-xl border transition-colors bg-[#FFFFFF] border-[#E5DFD3] text-[#1A1917] hover:bg-[#FFF1EB] hover:border-[#FF6719]"
          >
            <span className="text-base font-bold leading-tight">{counts.post_count}</span>
            <span className="text-[11px] font-medium text-[#6B645C]">Posts →</span>
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="overflow-y-auto flex-1">
          {view === "edit" ? (
            <form onSubmit={handleSave} className="p-5 space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#6B645C]">Display Handle</label>
                <div className="flex items-center rounded-xl bg-[#F3EEE5] border border-[#E5DFD3] px-3 focus-within:border-[#FF6719]">
                  <span className="text-[#6B645C] font-bold text-sm mr-1">@</span>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={28}
                    value={handle}
                    onChange={(e) => setHandle(e.target.value)}
                    placeholder="aspirant_ias"
                    className="w-full bg-transparent py-2.5 text-sm text-[#1A1917] placeholder:text-[#6B645C] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#6B645C]">UPSC Target Year</label>
                <select
                  value={targetYear}
                  onChange={(e) => setTargetYear(Number(e.target.value))}
                  className="w-full rounded-xl bg-[#F3EEE5] border border-[#E5DFD3] px-3.5 py-2.5 text-sm text-[#1A1917] focus:outline-none focus:border-[#FF6719]"
                >
                  {yearOptions.map((yr) => (
                    <option key={yr} value={yr}>
                      UPSC {yr}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#6B645C]">Short Bio (Optional)</label>
                <textarea
                  rows={2}
                  maxLength={180}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="e.g., Focusing on Polity, Economy, and Mains answer writing."
                  className="w-full rounded-xl bg-[#F3EEE5] border border-[#E5DFD3] px-3.5 py-2.5 text-sm text-[#1A1917] placeholder:text-[#6B645C] focus:outline-none focus:border-[#FF6719]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#6B645C]">
                  Optional Subject (Optional)
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={optionalSubject}
                  onChange={(e) => setOptionalSubject(e.target.value)}
                  placeholder="e.g., PSIR, Sociology, Geography"
                  className="w-full rounded-xl bg-[#F3EEE5] border border-[#E5DFD3] px-3.5 py-2.5 text-sm text-[#1A1917] placeholder:text-[#6B645C] focus:outline-none focus:border-[#FF6719]"
                />
              </div>

              {error && <p className="text-xs text-[#BE123C] font-semibold">{error}</p>}

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 rounded-xl bg-[#F3EEE5] hover:bg-[#EAE2D6] border border-[#E5DFD3] text-[#292524] font-bold text-sm px-4 py-2.5 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] disabled:opacity-50 text-white font-bold text-sm px-4 py-2.5 transition-colors gap-2"
                >
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  Save Profile
                </button>
              </div>
            </form>
          ) : (
            <div className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#57534E] inline-flex items-center gap-1.5">
                  {view === "posts" ? (
                    <>
                      <FileText className="w-3.5 h-3.5 text-[#C2410C]" /> All Your Posts
                    </>
                  ) : (
                    <>
                      <Users className="w-3.5 h-3.5 text-[#C2410C]" />{" "}
                      {view === "followers" ? "Followers" : "Following"}
                    </>
                  )}
                </h4>
                <button
                  type="button"
                  onClick={() => switchView("edit")}
                  className="!min-h-[28px] px-2.5 rounded-lg bg-[#F3EEE5] hover:bg-[#EAE2D6] text-[11px] font-semibold text-[#44403C]"
                >
                  ← Edit Profile
                </button>
              </div>

              {error && <p className="text-xs text-[#BE123C] font-semibold">{error}</p>}

              {listLoading ? (
                <div className="py-10 flex items-center justify-center gap-2 text-xs text-[#6B645C]">
                  <Loader2 className="w-4 h-4 animate-spin text-[#C2410C]" /> Loading...
                </div>
              ) : view === "posts" ? (
                ownPosts.length === 0 ? (
                  <p className="py-8 text-center text-xs text-[#6B645C]">
                    You haven&apos;t published any posts yet.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {ownPosts.map((p) => {
                      const isPublic = p.visibility !== "private";
                      const isBusy = busyId === p.id;
                      return (
                        <div
                          key={p.id}
                          className="rounded-xl bg-[#FAF7F2] border border-[#E5DFD3] p-3 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <Link
                              href={`/community/${encodeURIComponent(p.id)}`}
                              onClick={onClose}
                              className="!block !min-h-0 text-xs font-semibold text-[#1A1917] hover:text-[#C2410C] line-clamp-2"
                            >
                              {p.title}
                            </Link>
                            <span className="text-[10px] font-bold text-[#57534E] shrink-0">
                              {getGsTagLabel(p.gs_tag)}
                            </span>
                          </div>
                          <div className="flex items-center gap-4 pt-1 border-t border-[#E5DFD3]">
                            <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#1A1917] cursor-pointer">
                              <input
                                type="radio"
                                name={`visibility-${p.id}`}
                                checked={isPublic}
                                disabled={isBusy}
                                onChange={() => {
                                  if (!isPublic) handleSetPostVisibility(p.id, "public");
                                }}
                                className="h-3.5 w-3.5 accent-[#C2410C]"
                              />
                              <Globe className="w-3 h-3 text-[#047857]" /> Public
                            </label>
                            <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#1A1917] cursor-pointer">
                              <input
                                type="radio"
                                name={`visibility-${p.id}`}
                                checked={!isPublic}
                                disabled={isBusy}
                                onChange={() => {
                                  if (isPublic) handleSetPostVisibility(p.id, "private");
                                }}
                                className="h-3.5 w-3.5 accent-[#B45309]"
                              />
                              <Lock className="w-3 h-3 text-[#B45309]" /> Private
                            </label>
                            {isBusy && (
                              <Loader2 className="w-3 h-3 animate-spin text-[#C2410C] ml-auto" />
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )
              ) : users.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#6B645C]">
                  {view === "followers"
                    ? "No followers yet."
                    : "You aren't following anyone yet."}
                </p>
              ) : (
                <div className="space-y-2">
                  {users.map((u) => (
                    <div
                      key={u.user_id}
                      className="rounded-xl bg-[#FAF7F2] border border-[#E5DFD3] px-3 py-2.5 flex items-center justify-between gap-2"
                    >
                      <Link
                        href={`/community/u/${encodeURIComponent(u.handle)}`}
                        onClick={onClose}
                        className="!flex !min-h-0 items-center gap-2.5 min-w-0"
                      >
                        <div className="w-8 h-8 rounded-full bg-[#FFF1EB] border border-[#FFD8C4] text-[#C2410C] text-xs font-bold flex items-center justify-center shrink-0">
                          {u.handle.slice(0, 1).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#1A1917] truncate">
                            @{u.handle}
                          </p>
                          <p className="text-[10px] text-[#6B645C]">
                            UPSC {u.target_year}
                            {u.optional_subject ? ` · ${u.optional_subject}` : ""}
                          </p>
                        </div>
                      </Link>
                      <button
                        type="button"
                        disabled={busyId === u.user_id}
                        onClick={() => handleToggleFollowUser(u)}
                        className={`!min-h-[28px] px-2.5 rounded-full text-[11px] font-semibold border shrink-0 ${
                          u.viewer_is_following
                            ? "bg-[#F3EEE5] border-[#DBD3C5] text-[#57534E] hover:text-[#1A1917]"
                            : "bg-[#C2410C] hover:bg-[#9A3412] border-[#C2410C] text-white"
                        }`}
                      >
                        {u.viewer_is_following
                          ? "Following"
                          : view === "followers"
                          ? "Follow back"
                          : "Follow"}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
