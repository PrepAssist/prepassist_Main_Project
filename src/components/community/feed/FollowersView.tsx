"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2, UserPlus, Users } from "lucide-react";
import { getAuthToken } from "@/lib/auth";
import { safeJson } from "@/lib/community/types";

interface FollowerUser {
  user_id: string;
  handle: string;
  target_year: number;
  optional_subject?: string;
  viewer_is_following: boolean;
}

export default function FollowersView() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [requiresAuth, setRequiresAuth] = useState(false);
  const [followers, setFollowers] = useState<FollowerUser[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const token = await getAuthToken();
        if (!token) {
          if (active) setRequiresAuth(true);
          return;
        }
        const res = await fetch("/api/community/profile/connections?type=followers", {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await safeJson(res);
        if (!active) return;
        if (!res.ok) throw new Error(data.error || "Could not load followers.");
        setFollowers(Array.isArray(data.users) ? data.users : []);
      } catch (err: any) {
        if (active) setError(err?.message || "Failed to load followers.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleToggleFollow = async (targetUserId: string) => {
    if (busyId) return;
    setBusyId(targetUserId);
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
        body: JSON.stringify({ target_user_id: targetUserId }),
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || "Could not update follow status.");
      setFollowers((prev) =>
        prev.map((u) =>
          u.user_id === targetUserId
            ? { ...u, viewer_is_following: Boolean(data.following) }
            : u
        )
      );
      window.dispatchEvent(
        new CustomEvent("community:follow-change", {
          detail: {
            targetUserId,
            following: Boolean(data.following),
            followerCount: data.follower_count,
          },
        })
      );
    } catch (err: any) {
      setError(err?.message || "Could not update follow status.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="w-full space-y-5">
      <div className="pb-3 border-b border-[#EBEBEB] flex items-center justify-between gap-2">
        <div className="space-y-0.5">
          <h1 className="font-serif text-2xl font-bold text-[#181818]">Followers</h1>
          <p className="text-xs text-[#777777]">People following your Community briefs</p>
        </div>
        {!loading && !requiresAuth && (
          <span className="text-xs font-bold text-[#777777] tabular-nums">
            {followers.length}
          </span>
        )}
      </div>

      {error && (
        <div className="rounded-xl bg-[#FFF1F2] border border-[#FECDD3] px-3.5 py-2.5 text-xs font-medium text-[#9F1239]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-16 flex items-center justify-center gap-2 text-sm text-[#777777]">
          <Loader2 className="w-4 h-4 animate-spin text-[#FF6719]" />
          Loading followers...
        </div>
      ) : requiresAuth ? (
        <div className="rounded-2xl border border-[#EBEBEB] bg-[#FFFFFF] p-10 text-center space-y-2">
          <Users className="w-7 h-7 text-[#666666] mx-auto" />
          <h2 className="text-base font-bold text-[#181818]">Sign in required</h2>
          <p className="text-sm text-[#777777]">Sign in to view your followers.</p>
        </div>
      ) : followers.length === 0 ? (
        <div className="rounded-2xl border border-[#EBEBEB] bg-[#FFFFFF] p-12 text-center space-y-2">
          <Users className="w-7 h-7 text-[#666666] mx-auto" />
          <h2 className="text-base font-bold text-[#181818]">No followers yet</h2>
          <p className="text-sm text-[#777777]">
            Share original GS briefs to grow your readership.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-[#EBEBEB] bg-[#FFFFFF] divide-y divide-[#F0F0F0]">
          {followers.map((u) => (
            <div key={u.user_id} className="px-4 py-3.5 flex items-center justify-between gap-3">
              <Link
                href={`/community/u/${encodeURIComponent(u.handle)}`}
                className="!flex !justify-start !min-h-0 items-center gap-3 min-w-0"
              >
                <div className="w-10 h-10 rounded-full bg-[#FFEFE7] text-[#FF6719] text-sm font-bold flex items-center justify-center shrink-0">
                  {u.handle.slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#181818] truncate">@{u.handle}</p>
                  <p className="text-xs text-[#777777] truncate">
                    UPSC {u.target_year}
                    {u.optional_subject ? ` · ${u.optional_subject}` : ""}
                  </p>
                </div>
              </Link>

              <button
                type="button"
                disabled={busyId === u.user_id}
                onClick={() => handleToggleFollow(u.user_id)}
                className={`!min-h-[32px] px-3 rounded-lg text-xs font-semibold shrink-0 transition-colors gap-1.5 disabled:opacity-60 ${
                  u.viewer_is_following
                    ? "bg-[#F2F2F2] text-[#555555] hover:text-[#181818]"
                    : "bg-[#FFEFE7] text-[#FF6719] hover:bg-[#FFE0D1]"
                }`}
              >
                {u.viewer_is_following ? (
                  "Following"
                ) : (
                  <>
                    <UserPlus className="w-3.5 h-3.5" /> Follow back
                  </>
                )}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
