"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bookmark,
  BookMarked,
  Clock,
  FileEdit,
  Flame,
  Lock,
  PenSquare,
  Shield,
  Upload,
  UserCheck,
  UserCircle2,
  Users,
} from "lucide-react";
import { getAuthToken } from "@/lib/auth";
import { safeJson } from "@/lib/community/types";

type FeedTab = "latest" | "top" | "following" | "followers" | "bookmarks" | "drafts" | "private" | "channels" | "profile";

const NAV_TABS: Array<{ id: FeedTab; label: string; icon: any }> = [
  { id: "latest", label: "Home", icon: Clock },
  { id: "top", label: "Top", icon: Flame },
  { id: "following", label: "Following", icon: Users },
  { id: "followers", label: "Followers", icon: UserCheck },
  { id: "bookmarks", label: "Saved", icon: Bookmark },
  { id: "private", label: "Private", icon: Lock },
];

export default function CommunityShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "/community";
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<FeedTab>("latest");
  const [isMod, setIsMod] = useState(false);
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const createMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!createMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (createMenuRef.current && !createMenuRef.current.contains(e.target as Node)) {
        setCreateMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCreateMenuOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [createMenuOpen]);

  // Sync active tab from URL once on mount and whenever page.tsx dispatches a tab switch
  useEffect(() => {
    const readFromUrl = () => {
      if (typeof window === "undefined") return;
      const t = new URLSearchParams(window.location.search).get("tab");
      if (
        t === "top" ||
        t === "following" ||
        t === "followers" ||
        t === "bookmarks" ||
        t === "drafts" ||
        t === "private" ||
        t === "channels" ||
        t === "profile"
      ) {
        setActiveTab(t);
      } else {
        setActiveTab("latest");
      }
    };
    readFromUrl();
    const onTabEvent = (e: Event) => {
      const next = (e as CustomEvent<string>).detail;
      if (
        next === "latest" ||
        next === "top" ||
        next === "following" ||
        next === "followers" ||
        next === "bookmarks" ||
        next === "drafts" ||
        next === "private" ||
        next === "channels" ||
        next === "profile"
      ) {
        setActiveTab(next);
      }
    };
    window.addEventListener("community:tab-change", onTabEvent);
    window.addEventListener("popstate", readFromUrl);
    return () => {
      window.removeEventListener("community:tab-change", onTabEvent);
      window.removeEventListener("popstate", readFromUrl);
    };
  }, [pathname]);

  // Fetch moderator flag once for the persistent shell (never re-fetched on tab switches)
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const token = await getAuthToken();
        if (!token) return;
        const res = await fetch("/api/community/profile", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data = await safeJson(res);
        if (active) setIsMod(Boolean(data.is_moderator));
      } catch {
        // non-fatal
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const isFeedPage = pathname === "/community";
  const isChannelsPage = pathname.startsWith("/community/channels") || pathname.startsWith("/community/c/");
  const isProfilePage = pathname.startsWith("/community/profile") || pathname.startsWith("/community/my-posts");
  const isModPage = pathname.startsWith("/community/moderation");
  // Show persistent left rail on main hub pages (feed, channels, profile, moderation)
  const showPersistentRail = isFeedPage || isChannelsPage || isProfilePage || isModPage;

  const handleSelectTab = (id: FeedTab) => {
    setActiveTab(id);
    if (isFeedPage) {
      // Pure React state switch — never calls Next.js router or history.replaceState
      window.dispatchEvent(new CustomEvent("community:tab-change", { detail: id }));
      window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
    } else {
      router.push(id === "latest" ? "/community" : `/community?tab=${id}`);
    }
  };

  if (!showPersistentRail) {
    return (
      <div
        className="min-h-screen w-full bg-[#FFFFFF] text-[#181818] selection:bg-[#FF6719]/20 selection:text-[#181818]"
        style={{ colorScheme: "light" }}
      >
        {children}
      </div>
    );
  }

  return (
    <div
      className="min-h-screen w-full bg-[#FFFFFF] text-[#181818] selection:bg-[#FF6719]/20 selection:text-[#181818]"
      style={{ colorScheme: "light" }}
    >
      <div className="w-full max-w-[1260px] mx-auto pl-4 sm:pl-6 lg:pl-0 pr-4 sm:pr-6 flex items-start gap-5 xl:gap-8">
        {/* Persistent Left Rail — pinned to top-0 with h-screen so it never jerks on tab height changes (no overflow clipping so Create menu renders cleanly) */}
        <aside className="hidden lg:flex flex-col sticky top-0 min-h-screen gap-0.5 w-[216px] shrink-0 pt-5 pb-6 pl-2 pr-2 min-w-0">
          <Link
            href="/community"
            onClick={(e) => {
              if (isFeedPage) {
                e.preventDefault();
                handleSelectTab("latest");
              }
            }}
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

          {NAV_TABS.map(({ id, label, icon: Icon }) => {
            const active = isFeedPage && activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleSelectTab(id)}
                className={`!flex !justify-start !min-h-[42px] px-3 rounded-xl text-[15px] gap-3.5 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6719]/30 ${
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

          <button
            type="button"
            onClick={() => handleSelectTab("channels")}
            className={`!flex !justify-start !min-h-[42px] px-3 rounded-xl text-[15px] gap-3.5 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6719]/30 ${
              isChannelsPage || (isFeedPage && activeTab === "channels")
                ? "text-[#181818] font-bold bg-[#F7F7F7]"
                : "text-[#555555] hover:text-[#181818] hover:bg-[#F7F7F7] font-medium"
            }`}
          >
            <BookMarked
              className={`w-[20px] h-[20px] shrink-0 ${
                isChannelsPage || (isFeedPage && activeTab === "channels")
                  ? "text-[#181818]"
                  : "text-[#666666]"
              }`}
            />
            Channels
          </button>

          <button
            type="button"
            onClick={() => handleSelectTab("profile")}
            className={`!flex !justify-start !min-h-[42px] px-3 rounded-xl text-[15px] gap-3.5 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6719]/30 ${
              isProfilePage || (isFeedPage && activeTab === "profile")
                ? "text-[#181818] font-bold bg-[#F7F7F7]"
                : "text-[#555555] hover:text-[#181818] hover:bg-[#F7F7F7] font-medium"
            }`}
          >
            <UserCircle2
              className={`w-[20px] h-[20px] shrink-0 ${
                isProfilePage || (isFeedPage && activeTab === "profile")
                  ? "text-[#181818]"
                  : "text-[#666666]"
              }`}
            />
            <span>Profile</span>
          </button>

          {isMod && (
            <Link
              href="/community/moderation"
              className={`!flex !justify-start !min-h-[42px] px-3 rounded-xl text-[15px] gap-3.5 transition-colors ${
                isModPage
                  ? "text-[#92400E] font-bold bg-[#FFFBEB]"
                  : "text-[#92400E] hover:bg-[#FFFBEB] font-medium"
              }`}
            >
              <Shield className="w-[20px] h-[20px] shrink-0" />
              Moderation
            </Link>
          )}

          <div ref={createMenuRef} className="relative mt-4">
            <button
              type="button"
              aria-expanded={createMenuOpen}
              onClick={() => setCreateMenuOpen((o) => !o)}
              className="!min-h-[42px] rounded-lg bg-[#FF6719] hover:bg-[#E55810] text-white text-[15px] font-semibold px-5 gap-2 transition-all duration-150 ease-out active:scale-[0.98] w-full cursor-pointer shadow-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6719]/40"
            >
              <PenSquare className="w-4 h-4" />
              Create
            </button>

            {createMenuOpen && (
              <div className="absolute top-full left-2 right-0 mt-2 rounded-md border border-[#EBEBEB] bg-[#FFFFFF] shadow-lg shadow-black/10 p-1.5 z-50 space-y-1">
                <Link
                  href="/community/new?mode=photo"
                  onClick={() => setCreateMenuOpen(false)}
                  className="!flex !justify-start !min-h-[42px] w-full px-4 rounded text-sm font-semibold text-[#181818] hover:bg-[#FFEFE7] hover:text-[#FF6719] gap-3 transition-colors whitespace-nowrap"
                >
                  <Upload className="w-4 h-4 shrink-0 text-[#FF6719]" />
                  <span>Photo → Analysis</span>
                </Link>
                <Link
                  href="/community/new?mode=write"
                  onClick={() => setCreateMenuOpen(false)}
                  className="!flex !justify-start !min-h-[42px] w-full px-4 rounded text-sm font-semibold text-[#181818] hover:bg-[#FFEFE7] hover:text-[#FF6719] gap-3 transition-colors whitespace-nowrap"
                >
                  <FileEdit className="w-4 h-4 shrink-0 text-[#FF6719]" />
                  <span>Write Blog / Note</span>
                </Link>
              </div>
            )}
          </div>
        </aside>

        {/* Main Content Slot — ONLY this area updates when switching tabs/pages */}
        <div className="flex-1 min-w-0 min-h-screen">{children}</div>
      </div>
    </div>
  );
}
