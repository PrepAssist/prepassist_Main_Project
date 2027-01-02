"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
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
  getGsTagLabel,
  safeJson,
  type CommunityPost,
  type CommunityProfile,
  type GsTag,
} from "@/lib/community/types";
import PostCard from "@/components/community/PostCard";
import ReportModal from "@/components/community/ReportModal";
import GrievanceModal from "@/components/community/GrievanceModal";
import FeedRightRail from "@/components/community/feed/FeedRightRail";
import FollowersView from "@/components/community/feed/FollowersView";
import ChannelsDirectoryPage from "@/app/community/channels/page";
import CommunityProfileView from "@/app/community/profile/page";

type FeedTab = "latest" | "top" | "following" | "bookmarks" | "drafts" | "private";
type ActiveView = FeedTab | "followers" | "channels" | "profile";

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
  const [activeView, setActiveView] = useState<ActiveView>("latest");
  const [hydrated, setHydrated] = useState(false);
  const [tab, setTab] = useState<FeedTab>("latest");
  const [gsFilter, setGsFilter] = useState<string>("All");
  const [tagFilter, setTagFilter] = useState<string>("");

  // Read initial ?tab= / ?tag= after hydration so SSR and client initial HTML match
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const t = sp.get("tab");
    if (
      t === "top" ||
      t === "following" ||
      t === "bookmarks" ||
      t === "drafts" ||
      t === "private"
    ) {
      setTab(t);
      setActiveView(t);
    } else if (t === "followers" || t === "channels" || t === "profile") {
      setActiveView(t);
    }
    const tg = (sp.get("tag") || "").trim().toLowerCase().replace(/^#+/, "");
    if (tg) setTagFilter(tg);
    setHydrated(true);
  }, []);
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

  // Sync tab changes triggered from the persistent CommunityShell left rail (zero page reload!)
  useEffect(() => {
    const onTabChange = (e: Event) => {
      const next = (e as CustomEvent<string>).detail;
      if (
        next === "latest" ||
        next === "top" ||
        next === "following" ||
        next === "bookmarks" ||
        next === "drafts" ||
        next === "private"
      ) {
        setTab(next);
        setActiveView(next);
      } else if (next === "followers" || next === "channels" || next === "profile") {
        setActiveView(next);
      }
    };
    const onPopState = () => {
      const sp = new URLSearchParams(window.location.search);
      const t = sp.get("tab");
      if (
        t === "top" ||
        t === "following" ||
        t === "bookmarks" ||
        t === "drafts" ||
        t === "private"
      ) {
        setTab(t);
        setActiveView(t);
      } else if (t === "followers" || t === "channels" || t === "profile") {
        setActiveView(t);
      } else {
        setTab("latest");
        setActiveView("latest");
      }
      setTagFilter((sp.get("tag") || "").trim().toLowerCase().replace(/^#+/, ""));
    };
    window.addEventListener("community:tab-change", onTabChange);
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("community:tab-change", onTabChange);
      window.removeEventListener("popstate", onPopState);
    };
  }, []);

  const updateUrlParams = useCallback((nextTab: FeedTab, _nextTag: string) => {
    // Pure client-side event sync — never touches Next.js router or history.replaceState
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("community:tab-change", { detail: nextTab }));
    }
  }, []);

  const [trending, setTrending] = useState<TrendingItem[]>([]);
  const [followingWriters, setFollowingWriters] = useState<CommunityProfile[]>([]);
  const [writers, setWriters] = useState<CommunityProfile[]>([]);
  const [channels, setChannels] = useState<DiscoverChannel[]>([]);
  const [bookmarkCount, setBookmarkCount] = useState(0);

  const [profile, setProfile] = useState<CommunityProfile | null>(null);
  const [isMod, setIsMod] = useState(false);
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
    const onFollowChange = (e: Event) => {
      const detail = (e as CustomEvent<{ targetUserId: string; following: boolean }>).detail;
      if (!detail?.targetUserId) return;
      feedCacheRef.current.clear();
      setPosts((prev) =>
        prev.map((p) =>
          p.author_id === detail.targetUserId
            ? { ...p, viewer_is_following_author: detail.following }
            : p
        )
      );
      loadProfileAndDiscover();
    };
    window.addEventListener("community:follow-change", onFollowChange);
    return () => window.removeEventListener("community:follow-change", onFollowChange);
  }, [loadProfileAndDiscover]);

  useEffect(() => {
    if (!hydrated) return;
    fetchFeed({ reset: true });
  }, [hydrated, fetchFeed]);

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
      feedCacheRef.current.clear();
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
      feedCacheRef.current.clear();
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
      feedCacheRef.current.clear();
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

      feedCacheRef.current.clear();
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

  const handleOpenChannels = useCallback(() => {
    setActiveView("channels");
    window.dispatchEvent(new CustomEvent("community:tab-change", { detail: "channels" }));
  }, []);

  const handleOpenReadingList = useCallback(() => {
    setTab("bookmarks");
    setActiveView("bookmarks");
    updateUrlParams("bookmarks", tagFilter);
  }, [tagFilter, updateUrlParams]);

  const handleOpenGrievance = useCallback(() => {
    setShowGrievanceModal(true);
  }, []);

  const handleTagClick = useCallback(
    (tag: string) => {
      setTagFilter(tag);
      updateUrlParams(tab, tag);
    },
    [tab, updateUrlParams]
  );

  const handleReportPost = useCallback((p: CommunityPost) => {
    setReportTarget(p);
  }, []);

  const handleAdminDelete = async (post: CommunityPost) => {
    if (!confirm(`Delete "${post.title}" from the Community feed?`)) return;
    try {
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
        feedCacheRef.current.clear();
        setPosts((prev) => prev.filter((p) => p.id !== post.id));
        setTrending((prev) => prev.filter((t) => t.id !== post.id));
      } else {
        const data = await safeJson(res).catch(() => ({}));
        setError(data?.error || "Could not delete post.");
      }
    } catch {
      setError("Could not delete post. Please try again.");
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

  if (activeView === "followers") {
    return (
      <div className="w-full py-4 sm:py-5 overflow-x-clip">
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,640px)_280px] gap-6 xl:gap-8 items-start justify-center">
          <div className="min-w-0 w-full max-w-[640px] mx-auto">
            <FollowersView />
          </div>
          <FeedRightRail
            searchInput={searchInput}
            onSearchChange={setSearchInput}
            bookmarkCount={bookmarkCount}
            onOpenReadingList={handleOpenReadingList}
            onOpenChannels={handleOpenChannels}
            channels={channels}
            onToggleChannelSubscribe={handleToggleChannelSubscribe}
            followingWriters={followingWriters}
            recommendedWriters={writers}
            onToggleFollow={handleToggleFollow}
            trending={trending}
            onOpenGrievance={handleOpenGrievance}
          />
        </div>
      </div>
    );
  }

  if (activeView === "channels") {
    return (
      <div className="w-full py-4 sm:py-5 overflow-x-clip">
        <ChannelsDirectoryPage />
      </div>
    );
  }

  if (activeView === "profile") {
    return (
      <div className="w-full py-4 sm:py-5 overflow-x-clip">
        <CommunityProfileView />
      </div>
    );
  }

  return (
    <div className="w-full pt-5 pb-8 overflow-x-clip">
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,640px)_280px] gap-6 xl:gap-8 items-start justify-center">
        {/* Center Column: Exact Substack Reading & Feed Stream (left rail is persistent in CommunityShell) */}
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
              <button
                type="button"
                onClick={() => {
                  setActiveView("channels");
                  window.dispatchEvent(new CustomEvent("community:tab-change", { detail: "channels" }));
                }}
                className="!min-h-[34px] rounded-full bg-[#F4F4F4] hover:bg-[#EBEBEB] text-[#181818] text-xs font-semibold px-3"
              >
                Channels
              </button>
              <button
                type="button"
                aria-label="Profile"
                onClick={() => {
                  setActiveView("profile");
                  window.dispatchEvent(new CustomEvent("community:tab-change", { detail: "profile" }));
                }}
                className="!min-h-[34px] rounded-full bg-[#F4F4F4] hover:bg-[#EBEBEB] text-[#181818] text-xs font-semibold px-3"
              >
                Profile
              </button>
              <Link
                href="/community/new"
                className="!min-h-[34px] rounded-lg bg-[#FF6719] hover:bg-[#E55810] text-white text-xs font-semibold px-3.5"
              >
                Create
              </Link>
            </div>
          </div>

          {/* Search Bar & Grievance Trigger (< xl) */}
          <div className="xl:hidden flex items-center gap-2 mb-3">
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
                  {tag === "All" ? "All" : getGsTagLabel(tag)}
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
              const active = activeView === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setTab(id);
                    setActiveView(id);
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
                setActiveView("bookmarks");
                updateUrlParams("bookmarks", tagFilter);
              }}
              className={`!min-h-[42px] px-3 text-[14px] border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeView === "bookmarks"
                  ? "border-[#181818] text-[#181818] font-bold"
                  : "border-transparent text-[#777777] hover:text-[#181818] font-medium"
              }`}
            >
              Saved
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveView("followers");
                window.dispatchEvent(new CustomEvent("community:tab-change", { detail: "followers" }));
              }}
              className={`!min-h-[42px] px-3 text-[14px] border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                (activeView as ActiveView) === "followers"
                  ? "border-[#181818] text-[#181818] font-bold"
                  : "border-transparent text-[#777777] hover:text-[#181818] font-medium"
              }`}
            >
              Followers
            </button>
            <button
              type="button"
              onClick={() => {
                setTab("private");
                setActiveView("private");
                updateUrlParams("private", tagFilter);
              }}
              className={`!min-h-[42px] px-3 text-[14px] border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeView === "private"
                  ? "border-[#181818] text-[#181818] font-bold"
                  : "border-transparent text-[#777777] hover:text-[#181818] font-medium"
              }`}
            >
              Private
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
              <div className="divide-y divide-[#CFCFCF]">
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
              <div className="divide-y divide-[#CFCFCF]">
                {posts.map((post) =>
                  tab === "private" ? (
                    <div
                      key={post.id}
                      className="py-4 px-2 sm:px-3 flex flex-wrap items-center justify-between gap-3 hover:bg-[#FAFAFA] transition-colors rounded-lg"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FFFBEB] border border-[#FDE68A] text-[10px] font-bold text-[#92400E]">
                            <Lock className="w-3 h-3" /> Private
                          </span>
                          <span className="text-[11px] font-semibold text-[#57534E]">
                            {getGsTagLabel(post.gs_tag)}
                          </span>
                        </div>
                        <Link
                          href={`/community/${encodeURIComponent(post.id)}`}
                          className="!block !min-h-0 font-serif text-sm sm:text-base font-bold text-[#181818] hover:text-[#FF6719] truncate transition-colors"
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
                            try {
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
                                feedCacheRef.current.clear();
                                setPosts((prev) => prev.filter((p) => p.id !== post.id));
                              } else {
                                const d = await safeJson(res).catch(() => ({}));
                                setError(d?.error || "Could not make post public.");
                              }
                            } catch {
                              setError("Could not make post public. Please try again.");
                            }
                          }}
                          className="!min-h-[34px] px-3.5 rounded-lg bg-[#FF6719] hover:bg-[#E55810] text-white text-xs font-semibold gap-1.5 cursor-pointer transition-all active:scale-[0.98]"
                        >
                          <Globe className="w-3.5 h-3.5" /> Make Public
                        </button>
                        <Link
                          href={`/community/new?edit=${encodeURIComponent(post.id)}`}
                          className="!min-h-[34px] px-3 rounded-lg bg-[#F4F4F4] hover:bg-[#EAEAEA] text-[#181818] text-xs font-semibold transition-colors"
                        >
                          Edit
                        </Link>
                      </div>
                    </div>
                  ) : tab === "drafts" ? (
                    <div
                      key={post.id}
                      className="py-4 px-2 sm:px-3 flex flex-wrap items-center justify-between gap-3 hover:bg-[#FAFAFA] transition-colors rounded-lg"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-md bg-[#FFEFE7] text-[10px] font-bold text-[#FF6719]">
                            Draft
                          </span>
                          <span className="text-[11px] font-semibold text-[#57534E]">
                            {getGsTagLabel(post.gs_tag)}
                          </span>
                        </div>
                        <Link
                          href={`/community/new?edit=${encodeURIComponent(post.id)}`}
                          className="!block !min-h-0 font-serif text-sm sm:text-base font-bold text-[#181818] hover:text-[#FF6719] truncate transition-colors"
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
                          className="!min-h-[34px] px-3.5 rounded-lg bg-[#FF6719] hover:bg-[#E55810] text-white text-xs font-semibold transition-all active:scale-[0.98]"
                        >
                          Resume
                        </Link>
                        <button
                          type="button"
                          aria-label="Delete draft"
                          onClick={async () => {
                            if (!confirm(`Delete draft "${post.title || "Untitled draft"}"?`)) return;
                            try {
                              const token = await getAuthToken();
                              if (!token) return;
                              const res = await fetch(`/api/community/posts/${encodeURIComponent(post.id)}`, {
                                method: "DELETE",
                                headers: { Authorization: `Bearer ${token}` },
                              });
                              if (res.ok) {
                                feedCacheRef.current.clear();
                                setPosts((prev) => prev.filter((p) => p.id !== post.id));
                              } else {
                                const d = await safeJson(res).catch(() => ({}));
                                setError(d?.error || "Could not delete draft.");
                              }
                            } catch {
                              setError("Could not delete draft. Please try again.");
                            }
                          }}
                          className="!min-h-[34px] px-3 rounded-lg bg-[#F4F4F4] hover:bg-[#FFF1F2] text-[#555555] hover:text-[#BE123C] text-xs font-semibold cursor-pointer transition-colors"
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
                      onTagClick={handleTagClick}
                      onAdminDelete={handleAdminDelete}
                      onReport={handleReportPost}
                      upvoting={upvotingId === post.id}
                    />
                  )
                )}
              </div>
            )}

            {cursor && !loading && (
              <div className="p-4 border-t border-[#EBEBEB] flex justify-center">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => fetchFeed({ reset: false, nextCursor: cursor })}
                  className="!min-h-[40px] rounded-full bg-[#F4F4F4] hover:bg-[#EAEAEA] text-[#181818] text-xs font-semibold px-6 gap-2 disabled:opacity-60 cursor-pointer transition-all active:scale-[0.98]"
                >
                  {loadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Load more
                </button>
              </div>
            )}
          </div>
        </div>

        <FeedRightRail
          searchInput={searchInput}
          onSearchChange={setSearchInput}
          bookmarkCount={bookmarkCount}
          onOpenReadingList={handleOpenReadingList}
          onOpenChannels={handleOpenChannels}
          channels={channels}
          onToggleChannelSubscribe={handleToggleChannelSubscribe}
          followingWriters={followingWriters}
          recommendedWriters={writers}
          onToggleFollow={handleToggleFollow}
          trending={trending}
          onOpenGrievance={handleOpenGrievance}
        />
      </div>

      {/* Modals */}
      <ReportModal
        open={Boolean(reportTarget)}
        onClose={() => setReportTarget(null)}
        entityType="post"
        entityId={reportTarget?.id || ""}
        entityLabel={reportTarget?.title}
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
        <div className="max-w-6xl mx-auto px-4 py-12 flex items-center justify-center gap-2 text-[#777777] text-sm">
          <Loader2 className="w-4 h-4 animate-spin text-[#FF6719]" /> Loading Community...
        </div>
      }
    >
      <CommunityFeedContent />
    </Suspense>
  );
}
