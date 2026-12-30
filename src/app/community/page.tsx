"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Flame,
  Clock,
  Users,
  Bookmark,
  BookMarked,
  FileEdit,
  Lock,
  Globe,
  PenSquare,
  Search,
  ShieldCheck,
  Shield,
  UserCircle2,
  Loader2,
  Newspaper,
  X,
} from "lucide-react";
import { getAuthToken } from "@/lib/auth";
import {
  GS_TAGS,
  safeJson,
  type CommunityPost,
  type CommunityProfile,
  type GsTag,
} from "@/lib/community/types";
import PostCard from "@/components/community/PostCard";
import ReportModal from "@/components/community/ReportModal";
import ProfileModal from "@/components/community/ProfileModal";
import GrievanceModal from "@/components/community/GrievanceModal";

type FeedTab = "latest" | "top" | "following" | "bookmarks" | "drafts" | "private";

interface Cursor {
  createdAtMs: number;
  id: string;
  upvotes?: number;
}

interface TrendingItem {
  id: string;
  title: string;
  gs_tag: GsTag;
  author_handle: string;
  upvote_count: number;
  comment_count: number;
}

interface DiscoverChannel {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  logo_url: string | null;
  owner_id: string;
  owner_handle: string;
  subscriber_count: number;
  post_count: number;
  viewer_is_subscribed: boolean;
  viewer_is_owner: boolean;
}

function CommunityFeedContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialTabParam = searchParams.get("tab");
  const initialTab: FeedTab =
    initialTabParam === "top" ||
    initialTabParam === "following" ||
    initialTabParam === "bookmarks" ||
    initialTabParam === "drafts" ||
    initialTabParam === "private"
      ? initialTabParam
      : "latest";
  const initialTag = (searchParams.get("tag") || "").trim().toLowerCase().replace(/^#+/, "");

  const [tab, setTab] = useState<FeedTab>(initialTab);
  const [gsFilter, setGsFilter] = useState<string>("All");
  const [tagFilter, setTagFilter] = useState<string>(initialTag);
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [cursor, setCursor] = useState<Cursor | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [requiresAuth, setRequiresAuth] = useState(false);
  const [upvotingId, setUpvotingId] = useState<string | null>(null);
  const fetchSeqRef = useRef(0);
  const busyActionRef = useRef<Set<string>>(new Set());
  const feedCacheRef = useRef<
    Map<string, { posts: CommunityPost[]; cursor: Cursor | null; requiresAuth: boolean }>
  >(new Map());

  // Sync filters when navigating to /community?tag=... or /community while already mounted
  useEffect(() => {
    const t = searchParams.get("tab");
    if (
      t === "latest" ||
      t === "top" ||
      t === "following" ||
      t === "bookmarks" ||
      t === "drafts" ||
      t === "private"
    ) {
      setTab(t);
    } else if (!t) {
      setTab("latest");
    }
    const tg = (searchParams.get("tag") || "").trim().toLowerCase().replace(/^#+/, "");
    setTagFilter(tg);
  }, [searchParams]);

  const updateUrlParams = useCallback((nextTab: FeedTab, nextTag: string) => {
    const p = new URLSearchParams();
    if (nextTab !== "latest") p.set("tab", nextTab);
    if (nextTag) p.set("tag", nextTag);
    const qs = p.toString();
    const nextUrl = qs ? `/community?${qs}` : "/community";
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", nextUrl);
    }
  }, []);

  const [trending, setTrending] = useState<TrendingItem[]>([]);
  const [followingWriters, setFollowingWriters] = useState<CommunityProfile[]>([]);
  const [writers, setWriters] = useState<CommunityProfile[]>([]);
  const [channels, setChannels] = useState<DiscoverChannel[]>([]);
  const [bookmarkCount, setBookmarkCount] = useState(0);

  const [profile, setProfile] = useState<CommunityProfile | null>(null);
  const [isMod, setIsMod] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showGrievanceModal, setShowGrievanceModal] = useState(false);
  const [reportTarget, setReportTarget] = useState<CommunityPost | null>(null);

  const loadProfileAndDiscover = useCallback(async () => {
    try {
      const token = await getAuthToken();
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;

      const [profileRes, discoverRes] = await Promise.all([
        token ? fetch("/api/community/profile", { headers }) : Promise.resolve(null),
        fetch("/api/community/discover", { headers }),
      ]);

      if (profileRes && profileRes.ok) {
        const pd = await safeJson(profileRes);
        if (pd.profile) setProfile(pd.profile);
        setIsMod(Boolean(pd.is_moderator));
      }
      if (discoverRes.ok) {
        const dd = await safeJson(discoverRes);
        setTrending(dd.trending || []);
        setFollowingWriters(dd.following || []);
        setWriters(dd.writers || []);
        setChannels(dd.channels || []);
        setBookmarkCount(Number(dd.bookmark_count || 0));
      }
    } catch {
      // non-fatal
    }
  }, []);

  const fetchFeed = useCallback(
    async (opts: { reset: boolean; nextCursor?: Cursor | null }) => {
      const seq = ++fetchSeqRef.current;
      const cacheKey = `${tab}|${gsFilter}|${tagFilter}|${searchQuery}`;
      if (opts.reset) {
        const cached = feedCacheRef.current.get(cacheKey);
        if (cached) {
          // Instant tab switch with zero flash; refresh silently in background
          setPosts(cached.posts);
          setCursor(cached.cursor);
          setRequiresAuth(cached.requiresAuth);
          setLoading(false);
        } else {
          setLoading(true);
        }
        setError(null);
      } else {
        setLoadingMore(true);
      }

      try {
        const params = new URLSearchParams({
          tab,
          gs_tag: gsFilter,
          limit: "12",
        });
        if (searchQuery) params.set("q", searchQuery);
        if (tagFilter) params.set("tag", tagFilter);
        if (!opts.reset && opts.nextCursor) {
          params.set("cursorCreatedAt", String(opts.nextCursor.createdAtMs));
          params.set("cursorId", opts.nextCursor.id);
          if (opts.nextCursor.upvotes !== undefined) {
            params.set("cursorUpvotes", String(opts.nextCursor.upvotes));
          }
        }

        const token = await getAuthToken();
        const headers: Record<string, string> = {};
        if (token) headers.Authorization = `Bearer ${token}`;

        const res = await fetch(`/api/community/posts?${params.toString()}`, {
          headers,
        });
        const data = await safeJson(res);
        if (seq !== fetchSeqRef.current) return;
        if (!res.ok) throw new Error(data.error || "Failed to load posts.");

        setRequiresAuth(Boolean(data.requires_auth));
        if (opts.reset) {
          const freshPosts = data.posts || [];
          setPosts(freshPosts);
          feedCacheRef.current.set(cacheKey, {
            posts: freshPosts,
            cursor: data.nextCursor || null,
            requiresAuth: Boolean(data.requires_auth),
          });
        } else {
          setPosts((prev) => {
            const seen = new Set(prev.map((p) => p.id));
            const merged = [...prev];
            for (const p of data.posts || []) {
              if (!seen.has(p.id)) merged.push(p);
            }
            return merged;
          });
        }
        setCursor(data.nextCursor || null);
        if (typeof data.is_moderator === "boolean") {
          setIsMod(data.is_moderator);
        }
      } catch (err: any) {
        if (seq !== fetchSeqRef.current) return;
        setError(err?.message || "Could not load feed.");
      } finally {
        if (seq === fetchSeqRef.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [tab, gsFilter, searchQuery, tagFilter]
  );

  useEffect(() => {
    loadProfileAndDiscover();
  }, [loadProfileAndDiscover]);

  useEffect(() => {
    fetchFeed({ reset: true });
  }, [fetchFeed]);

  // Debounce search query
  useEffect(() => {
    const t = setTimeout(() => {
      setSearchQuery(searchInput.trim());
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const handleToggleUpvote = async (postId: string) => {
    const lockKey = `up:${postId}`;
    if (busyActionRef.current.has(lockKey)) return;
    const token = await getAuthToken();
    if (!token) {
      setError("Sign in to upvote.");
      return;
    }

    busyActionRef.current.add(lockKey);
    setUpvotingId(postId);
    const prevPost = posts.find((p) => p.id === postId);
    setPosts((prev) =>
      prev.map((p) => {
        if (p.id !== postId) return p;
        const next = !p.viewer_has_upvoted;
        return {
          ...p,
          viewer_has_upvoted: next,
          upvote_count: Math.max(0, (p.upvote_count || 0) + (next ? 1 : -1)),
        };
      })
    );

    try {
      const res = await fetch("/api/community/upvote", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ entity_type: "post", entity_id: postId }),
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error);
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? { ...p, viewer_has_upvoted: data.upvoted, upvote_count: data.upvote_count }
            : p
        )
      );
    } catch {
      if (prevPost) {
        setPosts((prev) => prev.map((p) => (p.id === postId ? prevPost : p)));
      }
      setError("Could not update upvote. Please try again.");
    } finally {
      busyActionRef.current.delete(lockKey);
      setUpvotingId(null);
    }
  };

  const handleToggleBookmark = async (postId: string) => {
    const lockKey = `bm:${postId}`;
    if (busyActionRef.current.has(lockKey)) return;
    const token = await getAuthToken();
    if (!token) {
      setError("Sign in to bookmark posts.");
      return;
    }

    busyActionRef.current.add(lockKey);
    const prevPost = posts.find((p) => p.id === postId);
    setPosts((prev) =>
      prev.map((p) =>
        p.id === postId ? { ...p, viewer_has_bookmarked: !p.viewer_has_bookmarked } : p
      )
    );

    try {
      const res = await fetch("/api/community/bookmark", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ post_id: postId }),
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error);
      setPosts((prev) => {
        const updated = prev.map((p) =>
          p.id === postId ? { ...p, viewer_has_bookmarked: data.bookmarked } : p
        );
        return tab === "bookmarks" && !data.bookmarked
          ? updated.filter((p) => p.id !== postId)
          : updated;
      });
      setBookmarkCount((c) => Math.max(0, c + (data.bookmarked ? 1 : -1)));
    } catch {
      if (prevPost) {
        setPosts((prev) => prev.map((p) => (p.id === postId ? prevPost : p)));
      }
      setError("Could not update bookmark. Please try again.");
    } finally {
      busyActionRef.current.delete(lockKey);
    }
  };

  const handleToggleRestack = async (postId: string) => {
    const lockKey = `rs:${postId}`;
    if (busyActionRef.current.has(lockKey)) return;
    const token = await getAuthToken();
    if (!token) {
      setError("Sign in to restack.");
      return;
    }

    busyActionRef.current.add(lockKey);
    const prevPost = posts.find((p) => p.id === postId);
    setPosts((prev) =>
      prev.map((p) => {
        if (p.id !== postId) return p;
        const next = !p.viewer_has_restacked;
        return {
          ...p,
          viewer_has_restacked: next,
          restack_count: Math.max(0, (p.restack_count || 0) + (next ? 1 : -1)),
        };
      })
    );

    try {
      const res = await fetch("/api/community/restack", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ post_id: postId }),
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error);
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? { ...p, viewer_has_restacked: data.restacked, restack_count: data.restack_count }
            : p
        )
      );
    } catch {
      if (prevPost) {
        setPosts((prev) => prev.map((p) => (p.id === postId ? prevPost : p)));
      }
      setError("Could not update restack. Please try again.");
    } finally {
      busyActionRef.current.delete(lockKey);
    }
  };

  const handleToggleFollow = async (targetUserId: string) => {
    const lockKey = `fw:${targetUserId}`;
    if (busyActionRef.current.has(lockKey)) return;
    const token = await getAuthToken();
    if (!token) {
      setError("Sign in to follow writers.");
      return;
    }

    busyActionRef.current.add(lockKey);
    try {
      const res = await fetch("/api/community/follow", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ target_user_id: targetUserId }),
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error);

      setPosts((prev) =>
        prev.map((p) =>
          p.author_id === targetUserId
            ? { ...p, viewer_is_following_author: data.following }
            : p
        )
      );

      // Immediately move user between "Following" and "Recommended for you"
      const targetProfile =
        writers.find((w) => w.user_id === targetUserId) ||
        followingWriters.find((w) => w.user_id === targetUserId);
      if (data.following) {
        setWriters((prev) => prev.filter((w) => w.user_id !== targetUserId));
        if (targetProfile) {
          setFollowingWriters((prev) => {
            if (prev.some((w) => w.user_id === targetUserId)) return prev;
            return [
              {
                ...targetProfile,
                viewer_is_following: true,
                follower_count: data.follower_count,
              },
              ...prev,
            ];
          });
        }
      } else {
        setFollowingWriters((prev) => prev.filter((w) => w.user_id !== targetUserId));
        if (targetProfile) {
          setWriters((prev) => {
            if (prev.some((w) => w.user_id === targetUserId)) return prev;
            return [
              {
                ...targetProfile,
                viewer_is_following: false,
                follower_count: data.follower_count,
              },
              ...prev,
            ].slice(0, 5);
          });
        }
      }
    } catch (err: any) {
      setError(err?.message || "Could not update follow status.");
    } finally {
      busyActionRef.current.delete(lockKey);
    }
  };

  const handleToggleChannelSubscribe = async (channel: DiscoverChannel) => {
    const lockKey = `ch:${channel.slug}`;
    if (busyActionRef.current.has(lockKey)) return;
    const token = await getAuthToken();
    if (!token) {
      setError("Sign in to subscribe to channels.");
      return;
    }

    busyActionRef.current.add(lockKey);
    try {
      const res = await fetch(
        `/api/community/channels/${encodeURIComponent(channel.slug)}/subscribe`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error);
      setChannels((prev) =>
        prev.map((c) =>
          c.id === channel.id
            ? {
                ...c,
                viewer_is_subscribed: Boolean(data.subscribed),
                subscriber_count: Number(data.subscriber_count ?? c.subscriber_count),
              }
            : c
        )
      );
    } catch (err: any) {
      setError(err?.message || "Could not update channel subscription.");
    } finally {
      busyActionRef.current.delete(lockKey);
    }
  };

  const handleAdminDelete = async (post: CommunityPost) => {
    if (!confirm(`Delete "${post.title}" from the Community feed?`)) return;
    const token = await getAuthToken();
    if (!token) return;
    const res = await fetch("/api/community/moderation", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ action: "remove_post", target_id: post.id }),
    });
    if (res.ok) {
      setPosts((prev) => prev.filter((p) => p.id !== post.id));
      setTrending((prev) => prev.filter((t) => t.id !== post.id));
    } else {
      const data = await safeJson(res).catch(() => ({}));
      setError(data?.error || "Could not delete post.");
    }
  };

  const tabItems: Array<{ id: FeedTab; label: string; icon: any }> = [
    { id: "latest", label: "Home", icon: Clock },
    { id: "top", label: "Top", icon: Flame },
    { id: "following", label: "Following", icon: Users },
    { id: "bookmarks", label: "Saved", icon: Bookmark },
  ];

  const feedUnderlineTabs: Array<{ id: FeedTab; label: string }> = [
    { id: "top", label: "Top" },
    { id: "latest", label: "Recent" },
    { id: "following", label: "Following" },
  ];

  return (
    <div className="w-full max-w-[1220px] mx-auto px-3 sm:px-6 py-4 sm:py-5 overflow-x-clip">
      <div className="grid grid-cols-1 lg:grid-cols-[200px_minmax(0,1fr)] min-[1400px]:grid-cols-[208px_minmax(0,640px)_280px] gap-6 min-[1400px]:gap-8 items-start justify-center">
        {/* Left Rail: Authentic Substack Vertical Navigation */}
        <aside className="hidden lg:flex flex-col sticky top-4 gap-0.5 pr-2 min-w-0">
          {/* PrepAssist Community Logo */}
          <Link
            href="/community"
            className="!flex !justify-start !min-h-[44px] px-3 mb-2 gap-2.5 text-[#181818]"
          >
            <img
              src="/og-community-logo.jpg"
              alt="PrepAssist"
              className="w-7 h-7 rounded-md object-contain shrink-0"
            />
            <span className="font-serif text-[20px] font-bold tracking-[-0.02em] leading-none">
              Community
            </span>
          </Link>

          {tabItems.map(({ id, label, icon: Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setTab(id);
                  updateUrlParams(id, tagFilter);
                }}
                className={`!flex !justify-start !min-h-[42px] px-3 rounded-xl text-[15px] gap-3.5 transition-colors ${
                  active
                    ? "text-[#181818] font-bold bg-[#F7F7F7]"
                    : "text-[#555555] hover:text-[#181818] hover:bg-[#F7F7F7] font-medium"
                }`}
              >
                <Icon
                  className={`w-[20px] h-[20px] shrink-0 ${
                    active ? "text-[#181818]" : "text-[#666666]"
                  }`}
                />
                {label}
              </button>
            );
          })}

          <Link
            href="/community/channels"
            className="!flex !justify-start !min-h-[42px] px-3 rounded-xl text-[15px] font-medium text-[#555555] hover:text-[#181818] hover:bg-[#F7F7F7] gap-3.5 transition-colors"
          >
            <BookMarked className="w-[20px] h-[20px] text-[#666666] shrink-0" />
            Channels
          </Link>

          <Link
            href="/community/profile"
            className="!flex !justify-start !min-h-[42px] px-3 rounded-xl text-[15px] font-medium text-[#555555] hover:text-[#181818] hover:bg-[#F7F7F7] gap-3.5 transition-colors"
          >
            <UserCircle2 className="w-[20px] h-[20px] text-[#666666] shrink-0" />
            <span>Profile</span>
          </Link>

          {isMod && (
            <Link
              href="/community/moderation"
              className="!flex !justify-start !min-h-[42px] px-3 rounded-xl text-[15px] font-medium text-[#92400E] hover:bg-[#FFFBEB] gap-3.5 transition-colors"
            >
              <Shield className="w-[20px] h-[20px] shrink-0" />
              Moderation
            </Link>
          )}

          <Link
            href="/community/new"
            className="!min-h-[42px] mt-4 rounded-lg bg-[#FF6719] hover:bg-[#E55810] text-white text-[15px] font-semibold px-5 gap-2 transition-colors w-full"
          >
            <PenSquare className="w-4 h-4" />
            Create
          </Link>
        </aside>

        {/* Center Column: Exact Substack Reading & Feed Stream */}
        <div className="min-w-0 w-full max-w-[640px] mx-auto">
          {/* Mobile / Tablet Compact Top Bar (< lg) */}
          <div className="lg:hidden flex items-center justify-between gap-2 pb-3 mb-2 border-b border-[#EBEBEB]">
            <Link
              href="/community"
              className="!flex !justify-start !min-h-[36px] gap-2 text-[#181818]"
            >
              <img
                src="/og-community-logo.jpg"
                alt="PrepAssist"
                className="w-6 h-6 rounded-md object-contain shrink-0"
              />
              <span className="font-serif text-lg font-bold tracking-[-0.02em]">
                Community
              </span>
            </Link>

            <div className="flex items-center gap-1.5">
              <Link
                href="/community/channels"
                className="!min-h-[34px] rounded-full bg-[#F4F4F4] hover:bg-[#EBEBEB] text-[#181818] text-xs font-semibold px-3"
              >
                Channels
              </Link>
              <Link
                href="/community/profile"
                aria-label="Profile"
                className="!min-h-[34px] rounded-full bg-[#F4F4F4] hover:bg-[#EBEBEB] text-[#181818] text-xs font-semibold px-3"
              >
                Profile
              </Link>
              <Link
                href="/community/new"
                className="!min-h-[34px] rounded-lg bg-[#FF6719] hover:bg-[#E55810] text-white text-xs font-semibold px-3.5"
              >
                Create
              </Link>
            </div>
          </div>

          {/* Search Bar & Grievance Trigger (< 1400px) */}
          <div className="min-[1400px]:hidden flex items-center gap-2 mb-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#777777] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search briefs or @handle"
                className="w-full rounded-full bg-[#F2F2F2] border border-transparent focus:border-[#E5E5E5] focus:bg-[#FFFFFF] pl-10 pr-8 py-2 text-sm text-[#181818] placeholder:text-[#777777] focus:outline-none"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput("")}
                  className="!min-h-0 p-1 text-[#777777] hover:text-[#181818] absolute right-2.5 top-1/2 -translate-y-1/2"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowGrievanceModal(true)}
              className="!min-h-[38px] rounded-full bg-[#F2F2F2] text-[#555555] hover:text-[#181818] px-3 shrink-0"
              aria-label="Copyright & Grievance"
              title="Copyright & Grievance"
            >
              <ShieldCheck className="w-4 h-4 text-[#059669]" />
            </button>
          </div>

          {/* Substack Top Category Pills Row */}
          <div className="flex flex-wrap items-center gap-1.5 pb-3 border-b border-[#EBEBEB]">
            {["All", ...GS_TAGS.filter((t) => t !== "Essay")].map((tag) => {
              const active = gsFilter === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setGsFilter(tag)}
                  className={`!min-h-[32px] shrink-0 px-2.5 rounded-lg text-[12.5px] font-semibold transition-colors ${
                    active
                      ? "bg-[#181818] text-white"
                      : "bg-[#F4F4F4] text-[#363737] hover:bg-[#EAEAEA]"
                  }`}
                >
                  {tag}
                </button>
              );
            })}
            {tagFilter && (
              <button
                type="button"
                onClick={() => {
                  setTagFilter("");
                  updateUrlParams(tab, "");
                }}
                className="!min-h-[32px] shrink-0 px-2.5 rounded-lg text-xs font-semibold bg-[#FFEFE7] text-[#FF6719] gap-1"
              >
                #{tagFilter} <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* Mobile/Tablet Feed Tabs (< lg only — on desktop these live in the left rail) */}
          <div className="flex lg:hidden items-center gap-1 border-b border-[#EBEBEB] overflow-x-auto no-scrollbar">
            {feedUnderlineTabs.map(({ id, label }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setTab(id);
                    updateUrlParams(id, tagFilter);
                  }}
                  className={`!min-h-[42px] px-3 text-[14px] border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? "border-[#181818] text-[#181818] font-bold"
                      : "border-transparent text-[#777777] hover:text-[#181818] font-medium"
                  }`}
                >
                  {label}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => {
                setTab("bookmarks");
                updateUrlParams("bookmarks", tagFilter);
              }}
              className={`!min-h-[42px] px-3 text-[14px] border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                tab === "bookmarks"
                  ? "border-[#181818] text-[#181818] font-bold"
                  : "border-transparent text-[#777777] hover:text-[#181818] font-medium"
              }`}
            >
              Saved
            </button>
          </div>

          {/* Inline Substack Notes-style Quick Composer Strip */}
          <Link
            href="/community/new"
            className="!flex !justify-between !items-center !min-h-[58px] w-full gap-3 border-b border-[#EBEBEB] px-1 py-3.5 hover:bg-[#FAFAFA] transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-full bg-[#FFEFE7] text-[#FF6719] text-xs font-bold flex items-center justify-center shrink-0">
                {(profile?.handle || "Y").slice(0, 1).toUpperCase()}
              </div>
              <span className="text-[15px] text-[#777777] truncate">
                What&apos;s on your mind? Share a UPSC brief, clipping, or note...
              </span>
            </div>
            <span className="px-4 py-1.5 rounded-lg bg-[#FF6719] hover:bg-[#E55810] text-white text-xs font-semibold shrink-0 hidden sm:inline">
              Post
            </span>
          </Link>

          {/* Feed Container */}
          <div className="min-w-0">

            {error && (
              <div className="m-4 rounded-xl bg-[#FFF1F2] border border-[#FECDD3] p-3 text-xs text-[#9F1239] font-medium">
                {error}
              </div>
            )}

            {/* Posts List */}
            {loading ? (
              <div className="divide-y divide-[#EBEBEB]">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="py-5 px-2 animate-pulse space-y-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-6 h-6 rounded-full bg-[#EEEEEE]" />
                      <div className="h-3 w-36 bg-[#EEEEEE] rounded" />
                    </div>
                    <div className="flex gap-5">
                      <div className="flex-1 space-y-2">
                        <div className="h-5 w-4/5 bg-[#EEEEEE] rounded" />
                        <div className="h-3.5 w-full bg-[#F5F5F5] rounded" />
                        <div className="h-3.5 w-2/3 bg-[#F5F5F5] rounded" />
                      </div>
                      <div className="w-36 h-24 rounded-xl bg-[#F5F5F5] shrink-0 hidden sm:block" />
                    </div>
                  </div>
                ))}
              </div>
            ) : posts.length === 0 ? (
              <div className="py-16 px-4 text-center space-y-3">
                <div className="w-11 h-11 mx-auto rounded-full bg-[#F5F5F5] flex items-center justify-center text-[#666666]">
                  {tab === "bookmarks" ? (
                    <Bookmark className="w-5 h-5" />
                  ) : tab === "following" ? (
                    <Users className="w-5 h-5" />
                  ) : tab === "drafts" ? (
                    <FileEdit className="w-5 h-5" />
                  ) : tab === "private" ? (
                    <Lock className="w-5 h-5" />
                  ) : (
                    <Newspaper className="w-5 h-5" />
                  )}
                </div>
                <div className="space-y-1">
                  <h3 className="text-[16px] font-bold text-[#181818]">
                    {requiresAuth
                      ? "Sign in required"
                      : tab === "bookmarks"
                      ? "No saved briefs"
                      : tab === "following"
                      ? "Nothing from people you follow yet"
                      : tab === "drafts"
                      ? "No saved drafts"
                      : tab === "private"
                      ? "No private posts"
                      : searchQuery
                      ? `No results for "${searchQuery}"`
                      : "No briefs yet"}
                  </h3>
                  <p className="text-sm text-[#777777] max-w-xs mx-auto">
                    {requiresAuth
                      ? "Sign in to view your saved reading list, drafts, private posts, and followed writers."
                      : tab === "bookmarks"
                      ? "Tap the bookmark icon on any brief to save it here."
                      : tab === "following"
                      ? "Follow writers from the feed or the sidebar to see their briefs here."
                      : tab === "drafts"
                      ? "Save an in-progress brief from the composer to resume editing later."
                      : tab === "private"
                      ? "Posts you set to Private appear here so only you can view or make them public."
                      : "Post the first brief from a clipping, link, or your own notes."}
                  </p>
                </div>
                {!requiresAuth && (tab === "latest" || tab === "top") && !searchQuery && (
                  <div className="pt-2 flex justify-center">
                    <Link
                      href="/community/new"
                      className="!min-h-[38px] rounded-lg bg-[#FF6719] hover:bg-[#E55810] text-white text-sm font-semibold px-5"
                    >
                      Create your first brief
                    </Link>
                  </div>
                )}
              </div>
            ) : (
              <div className="divide-y divide-[#EBEBEB]">
                {posts.map((post) =>
                  tab === "private" ? (
                    <div
                      key={post.id}
                      className="py-4 px-4 sm:px-5 flex flex-wrap items-center justify-between gap-3 hover:bg-[#FAF7F2] transition-colors"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FFFBEB] border border-[#FDE68A] text-[10px] font-bold text-[#92400E]">
                            <Lock className="w-3 h-3" /> Private
                          </span>
                          <span className="text-[11px] font-semibold text-[#57534E]">
                            {post.gs_tag}
                          </span>
                        </div>
                        <Link
                          href={`/community/${encodeURIComponent(post.id)}`}
                          className="!block !min-h-0 text-sm sm:text-base font-bold text-[#1A1917] hover:text-[#C2410C] truncate"
                        >
                          {post.title}
                        </Link>
                        {post.summary && (
                          <p className="text-xs text-[#57534E] line-clamp-1">{post.summary}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            const token = await getAuthToken();
                            if (!token) return;
                            const res = await fetch(`/api/community/posts/${encodeURIComponent(post.id)}`, {
                              method: "PATCH",
                              headers: {
                                "Content-Type": "application/json",
                                Authorization: `Bearer ${token}`,
                              },
                              body: JSON.stringify({ visibility: "public" }),
                            });
                            if (res.ok) {
                              setPosts((prev) => prev.filter((p) => p.id !== post.id));
                            } else {
                              const d = await safeJson(res).catch(() => ({}));
                              setError(d?.error || "Could not make post public.");
                            }
                          }}
                          className="!min-h-[34px] px-3.5 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white text-xs font-semibold gap-1.5"
                        >
                          <Globe className="w-3.5 h-3.5" /> Make Public
                        </button>
                        <Link
                          href={`/community/new?edit=${encodeURIComponent(post.id)}`}
                          className="!min-h-[34px] px-3 rounded-lg bg-[#F3EEE5] hover:bg-[#EAE2D6] border border-[#E5DFD3] text-[#44403C] text-xs font-semibold"
                        >
                          Edit
                        </Link>
                      </div>
                    </div>
                  ) : tab === "drafts" ? (
                    <div
                      key={post.id}
                      className="py-4 px-4 sm:px-5 flex flex-wrap items-center justify-between gap-3 hover:bg-[#FAF7F2] transition-colors"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-full bg-[#FFF1EB] border border-[#FFD8C4] text-[10px] font-bold text-[#C2410C]">
                            Draft
                          </span>
                          <span className="text-[11px] font-semibold text-[#57534E]">
                            {post.gs_tag}
                          </span>
                        </div>
                        <Link
                          href={`/community/new?edit=${encodeURIComponent(post.id)}`}
                          className="!block !min-h-0 text-sm sm:text-base font-bold text-[#1A1917] hover:text-[#C2410C] truncate"
                        >
                          {post.title || "Untitled draft"}
                        </Link>
                        {post.summary && (
                          <p className="text-xs text-[#57534E] line-clamp-1">{post.summary}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Link
                          href={`/community/new?edit=${encodeURIComponent(post.id)}`}
                          className="!min-h-[34px] px-3.5 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white text-xs font-semibold"
                        >
                          Resume
                        </Link>
                        <button
                          type="button"
                          aria-label="Delete draft"
                          onClick={async () => {
                            if (!confirm(`Delete draft "${post.title || "Untitled draft"}"?`)) return;
                            const token = await getAuthToken();
                            if (!token) return;
                            const res = await fetch(`/api/community/posts/${encodeURIComponent(post.id)}`, {
                              method: "DELETE",
                              headers: { Authorization: `Bearer ${token}` },
                            });
                            if (res.ok) {
                              setPosts((prev) => prev.filter((p) => p.id !== post.id));
                            } else {
                              const d = await safeJson(res).catch(() => ({}));
                              setError(d?.error || "Could not delete draft.");
                            }
                          }}
                          className="!min-h-[34px] px-3 rounded-lg bg-[#F3EEE5] hover:bg-[#FFF1F2] border border-[#E5DFD3] hover:border-[#FECDD3] text-[#57534E] hover:text-[#9F1239] text-xs font-semibold"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ) : (
                    <PostCard
                      key={post.id}
                      post={post}
                      currentUserId={profile?.user_id}
                      isModerator={isMod}
                      onToggleUpvote={handleToggleUpvote}
                      onToggleBookmark={handleToggleBookmark}
                      onToggleRestack={handleToggleRestack}
                      onToggleFollow={handleToggleFollow}
                      onTagClick={(tag) => {
                        setTagFilter(tag);
                        updateUrlParams(tab, tag);
                      }}
                      onAdminDelete={handleAdminDelete}
                      onReport={(p) => setReportTarget(p)}
                      upvoting={upvotingId === post.id}
                    />
                  )
                )}
              </div>
            )}

            {cursor && !loading && (
              <div className="p-4 border-t border-[#E5DFD3] flex justify-center">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => fetchFeed({ reset: false, nextCursor: cursor })}
                  className="!min-h-[40px] rounded-lg bg-[#F3EEE5] hover:bg-[#EAE2D6] border border-[#E5DFD3] text-[#1A1917] text-xs font-semibold px-5 gap-2 disabled:opacity-60"
                >
                  {loadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Load more
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right Rail (Desktop 1400px+): Authentic Substack Search, Channels, Following, Recommended, Rising */}
        <aside className="hidden min-[1400px]:flex flex-col gap-4 sticky top-4 min-w-0 w-full">
          {/* Substack Pill Search */}
          <div className="relative">
            <Search className="w-4 h-4 text-[#777777] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search briefs or @handle"
              className="w-full rounded-full bg-[#F2F2F2] border border-transparent focus:border-[#E5E5E5] focus:bg-[#FFFFFF] pl-10 pr-8 py-2 text-sm text-[#181818] placeholder:text-[#777777] focus:outline-none transition-colors"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput("")}
                className="!min-h-0 p-1 text-[#777777] hover:text-[#181818] absolute right-2.5 top-1/2 -translate-y-1/2"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Reading List Shortcut */}
          <button
            type="button"
            onClick={() => {
              setTab("bookmarks");
              updateUrlParams("bookmarks", tagFilter);
            }}
            className="w-full !justify-between rounded-xl bg-[#FFFFFF] hover:bg-[#F7F7F7] border border-[#EBEBEB] px-4 py-3 text-sm font-semibold text-[#181818] transition-colors"
          >
            <span className="flex items-center gap-2.5">
              <Bookmark className="w-4 h-4 text-[#FF6719]" />
              Reading list
            </span>
            <span className="text-xs font-bold text-[#777777]">{bookmarkCount}</span>
          </button>

          {/* Channels (Substack Publications leaderboard) */}
          {channels.length > 0 && (
            <div className="rounded-2xl border border-[#EBEBEB] bg-[#FFFFFF] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[15px] font-bold text-[#181818]">Channels</h3>
                <Link
                  href="/community/channels"
                  className="!min-h-0 text-xs font-semibold text-[#777777] hover:text-[#181818]"
                >
                  See all
                </Link>
              </div>
              <div className="space-y-3">
                {channels.map((ch) => (
                  <div key={ch.id} className="flex items-center justify-between gap-2.5">
                    <Link
                      href={`/community/c/${encodeURIComponent(ch.slug)}`}
                      className="!flex !justify-start !min-h-0 items-center gap-2.5 min-w-0"
                    >
                      {ch.logo_url ? (
                        <img
                          src={ch.logo_url}
                          alt={ch.name}
                          onError={(e) => {
                            e.currentTarget.style.display = "none";
                          }}
                          className="w-8 h-8 rounded-lg object-cover border border-[#EBEBEB] shrink-0"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded-lg bg-[#FFEFE7] text-[#FF6719] text-xs font-bold flex items-center justify-center shrink-0">
                          {ch.name.slice(0, 1).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-semibold text-[#181818] truncate">
                          {ch.name}
                        </p>
                        <p className="text-[12px] text-[#777777] truncate">
                          @{ch.owner_handle} · {ch.subscriber_count}{" "}
                          {ch.subscriber_count === 1 ? "sub" : "subs"}
                        </p>
                      </div>
                    </Link>

                    {!ch.viewer_is_owner && (
                      <button
                        type="button"
                        onClick={() => handleToggleChannelSubscribe(ch)}
                        className={`!min-h-[30px] px-2.5 rounded-lg text-xs font-semibold shrink-0 transition-colors ${
                          ch.viewer_is_subscribed
                            ? "bg-[#F2F2F2] text-[#555555] hover:text-[#181818]"
                            : "bg-[#FFEFE7] text-[#FF6719] hover:bg-[#FFE0D1]"
                        }`}
                      >
                        {ch.viewer_is_subscribed ? "Subscribed" : "Subscribe"}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Following (compact icon + username links to profile, above Recommended for you) */}
          {followingWriters.length > 0 && (
            <div className="rounded-2xl border border-[#EBEBEB] bg-[#FFFFFF] p-4 space-y-2.5">
              <h3 className="text-[15px] font-bold text-[#181818]">Following</h3>
              <div className="space-y-1">
                {followingWriters.map((w) => (
                  <Link
                    key={w.user_id}
                    href={`/community/u/${encodeURIComponent(w.handle)}`}
                    className="!flex !justify-start !min-h-[38px] items-center gap-2.5 px-2 -mx-2 rounded-lg hover:bg-[#F5F5F5] transition-colors min-w-0"
                  >
                    <div className="w-7 h-7 rounded-full bg-[#FFEFE7] text-[#FF6719] text-xs font-bold flex items-center justify-center shrink-0">
                      {w.handle.slice(0, 1).toUpperCase()}
                    </div>
                    <span className="text-[13.5px] font-semibold text-[#181818] truncate">
                      @{w.handle}
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* Recommended for you (excludes anyone already in Following) */}
          {writers.length > 0 && (
            <div className="rounded-2xl border border-[#EBEBEB] bg-[#FFFFFF] p-4 space-y-3">
              <h3 className="text-[15px] font-bold text-[#181818]">
                Recommended for you
              </h3>
              <div className="space-y-3">
                {writers.map((w) => (
                  <div key={w.user_id} className="flex items-center justify-between gap-2.5">
                    <Link
                      href={`/community/u/${encodeURIComponent(w.handle)}`}
                      className="!flex !justify-start !min-h-0 items-center gap-2.5 min-w-0"
                    >
                      <div className="w-8 h-8 rounded-full bg-[#FFEFE7] text-[#FF6719] text-xs font-bold flex items-center justify-center shrink-0">
                        {w.handle.slice(0, 1).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-semibold text-[#181818] truncate">
                          @{w.handle}
                        </p>
                        <p className="text-[12px] text-[#777777] truncate">
                          UPSC {w.target_year} · {w.post_count || 0}{" "}
                          {(w.post_count || 0) === 1 ? "brief" : "briefs"}
                        </p>
                      </div>
                    </Link>

                    <button
                      type="button"
                      onClick={() => handleToggleFollow(w.user_id)}
                      className="!min-h-[30px] px-3 rounded-lg text-xs font-semibold shrink-0 transition-colors bg-[#FFEFE7] text-[#FF6719] hover:bg-[#FFE0D1]"
                    >
                      Follow
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Rising in Community (Substack numbered card) */}
          {trending.length > 0 && (
            <div className="rounded-2xl border border-[#EBEBEB] bg-[#FFFFFF] p-4 space-y-3">
              <h3 className="text-[15px] font-bold text-[#181818]">
                Rising in Community
              </h3>
              <div className="divide-y divide-[#F0F0F0]">
                {trending.map((item, idx) => (
                  <Link
                    key={item.id}
                    href={`/community/${item.id}`}
                    className="!flex !justify-start !items-start !min-h-0 group gap-3 py-2.5 first:pt-0 last:pb-0"
                  >
                    <span className="text-sm font-bold text-[#777777] tabular-nums w-4 shrink-0 pt-0.5">
                      {idx + 1}
                    </span>
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-[13.5px] font-bold text-[#181818] group-hover:text-[#FF6719] leading-snug line-clamp-2 transition-colors">
                        {item.title}
                      </p>
                      <p className="text-[12px] text-[#777777]">
                        @{item.author_handle} · {item.gs_tag}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* Footer */}
          <div className="px-1 flex items-center justify-between text-xs text-[#777777]">
            <button
              type="button"
              onClick={() => setShowGrievanceModal(true)}
              className="!min-h-0 hover:text-[#181818] gap-1.5"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Copyright &amp; Grievance
            </button>
          </div>
        </aside>
      </div>

      {/* Modals */}
      <ReportModal
        open={Boolean(reportTarget)}
        onClose={() => setReportTarget(null)}
        entityType="post"
        entityId={reportTarget?.id || ""}
        entityLabel={reportTarget?.title}
      />

      <ProfileModal
        open={showProfileModal}
        onClose={() => setShowProfileModal(false)}
        profile={profile}
        onSaved={(updated) => setProfile(updated)}
      />

      <GrievanceModal
        open={showGrievanceModal}
        onClose={() => setShowGrievanceModal(false)}
      />
    </div>
  );
}

export default function CommunityFeedPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-6xl mx-auto px-4 py-12 flex items-center justify-center gap-2 text-[#6B645C] text-sm">
          <Loader2 className="w-4 h-4 animate-spin text-[#FF6719]" /> Loading Community...
        </div>
      }
    >
      <CommunityFeedContent />
    </Suspense>
  );
}
