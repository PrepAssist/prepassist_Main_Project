"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertTriangle,
  Bookmark,
  BookMarked,
  Clock,
  FileEdit,
  Flame,
  Info,
  Lock,
  PenSquare,
  Shield,
  ShieldAlert,
  Upload,
  UserCheck,
  UserCircle2,
  Users,
  Wrench,
  X,
} from "lucide-react";
import { getAuthToken } from "@/lib/auth";
import { safeJson } from "@/lib/community/types";

type BannerTone = "info" | "warning" | "urgent";

interface ShellCommunitySettings {
  banner_enabled?: boolean;
  banner_text?: string;
  banner_link_url?: string;
  banner_link_label?: string;
  banner_tone?: BannerTone;
  maintenance_mode?: boolean;
  maintenance_message?: string;
}

function getSafeBannerHref(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:") {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

const BANNER_TONE_STYLES: Record<
  BannerTone,
  {
    wrapper: string;
    icon: string;
    link: string;
    dismiss: string;
  }
> = {
  info: {
    wrapper: "border-slate-200 bg-slate-50 text-slate-800",
    icon: "text-slate-500",
    link: "text-slate-900 decoration-slate-400 hover:decoration-slate-900",
    dismiss: "text-slate-500 hover:text-slate-800 hover:bg-slate-200/70",
  },
  warning: {
    wrapper: "border-amber-200 bg-amber-50 text-amber-900",
    icon: "text-amber-600",
    link: "text-amber-950 decoration-amber-500 hover:decoration-amber-950",
    dismiss: "text-amber-700 hover:text-amber-950 hover:bg-amber-200/70",
  },
  urgent: {
    wrapper: "border-rose-200 bg-rose-50 text-rose-900",
    icon: "text-rose-600",
    link: "text-rose-950 decoration-rose-400 hover:decoration-rose-950",
    dismiss: "text-rose-700 hover:text-rose-950 hover:bg-rose-200/70",
  },
};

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
  const [communitySettings, setCommunitySettings] = useState<ShellCommunitySettings | null>(null);
  const [viewerSuspended, setViewerSuspended] = useState(false);
  const [viewerSuspendedReason, setViewerSuspendedReason] = useState("");
  const [bannerDismissed, setBannerDismissed] = useState(false);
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

  // Fetch community settings once on mount (Bearer token if signed in, else unauthenticated GET)
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const token = await getAuthToken().catch(() => null);
        const headers: Record<string, string> = {};
        if (token) headers.Authorization = `Bearer ${token}`;
        const res = await fetch("/api/community/settings", { headers });
        if (!res.ok) return;
        const data = await safeJson(res);
        if (!active) return;
        if (data?.settings && typeof data.settings === "object") {
          setCommunitySettings(data.settings as ShellCommunitySettings);
        }
        if (typeof data?.viewer_is_moderator === "boolean") {
          setIsMod(data.viewer_is_moderator);
        }
        setViewerSuspended(Boolean(data?.viewer_suspended));
        setViewerSuspendedReason(
          typeof data?.viewer_suspended_reason === "string"
            ? data.viewer_suspended_reason.trim()
            : ""
        );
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

  const showMaintenanceNotice =
    !viewerSuspended && communitySettings?.maintenance_mode === true && !isMod;
  const bannerText = communitySettings?.banner_text?.trim() || "";
  const bannerTone: BannerTone =
    communitySettings?.banner_tone === "warning" || communitySettings?.banner_tone === "urgent"
      ? communitySettings.banner_tone
      : "info";
  const bannerHref = getSafeBannerHref(communitySettings?.banner_link_url);
  const bannerLinkLabel = communitySettings?.banner_link_label?.trim() || "Learn more";
  const showBanner =
    !viewerSuspended &&
    !showMaintenanceNotice &&
    communitySettings?.banner_enabled === true &&
    Boolean(bannerText) &&
    !bannerDismissed;
  const toneStyle = BANNER_TONE_STYLES[bannerTone];
  const BannerIcon =
    bannerTone === "urgent" ? ShieldAlert : bannerTone === "warning" ? AlertTriangle : Info;

  const bannerNode = showBanner ? (
    <div
      role="status"
      className={`mt-4 mb-2 flex w-full items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-[13px] leading-snug ${toneStyle.wrapper}`}
    >
      <BannerIcon className={`mt-0.5 h-4 w-4 shrink-0 ${toneStyle.icon}`} />
      <div className="min-w-0 flex-1">
        <span>{bannerText}</span>
        {bannerHref && (
          <>
            {" "}
            {bannerHref.startsWith("/") ? (
              <Link
                href={bannerHref}
                className={`inline font-medium underline underline-offset-2 ${toneStyle.link}`}
              >
                {bannerLinkLabel}
              </Link>
            ) : (
              <a
                href={bannerHref}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline font-medium underline underline-offset-2 ${toneStyle.link}`}
              >
                {bannerLinkLabel}
              </a>
            )}
          </>
        )}
      </div>
      <button
        type="button"
        onClick={() => setBannerDismissed(true)}
        aria-label="Dismiss announcement"
        className={`-my-0.5 -mr-1 inline-flex !min-h-0 !min-w-0 h-6 w-6 shrink-0 items-center justify-center rounded transition-colors cursor-pointer ${toneStyle.dismiss}`}
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  ) : null;

  const renderContent = () => {
    if (viewerSuspended) {
      return (
        <div className="w-full py-10">
          <div
            role="alert"
            className="w-full rounded-xl border border-rose-200 bg-rose-50/60 px-6 py-8 text-center"
          >
            <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-full border border-rose-200 bg-white text-rose-600">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <h1 className="text-[18px] font-semibold tracking-[-0.01em] text-slate-900">
              Account suspended from Community Hub
            </h1>
            <p className="mx-auto mt-2 max-w-lg text-[14px] leading-relaxed text-slate-600">
              Your account is currently suspended from accessing the Community Hub.
            </p>
            {viewerSuspendedReason && (
              <div className="mx-auto mt-4 max-w-lg rounded-lg border border-rose-200/80 bg-white px-4 py-3 text-left text-[13px] leading-relaxed text-slate-700">
                <span className="font-medium text-slate-900">Reason: </span>
                {viewerSuspendedReason}
              </div>
            )}
            <div className="mt-6 flex justify-center">
              <Link
                href="/dashboard"
                className="inline-flex !min-h-[38px] items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-[14px] font-medium text-slate-900 transition-colors hover:bg-slate-50"
              >
                Back to Dashboard
              </Link>
            </div>
          </div>
        </div>
      );
    }

    if (showMaintenanceNotice) {
      return (
        <div className="w-full py-10">
          <div
            role="status"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-6 py-8 text-center"
          >
            <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600">
              <Wrench className="h-5 w-5" />
            </div>
            <h1 className="text-[18px] font-semibold tracking-[-0.01em] text-slate-900">
              Community Hub is under maintenance
            </h1>
            <p className="mx-auto mt-2 max-w-lg text-[14px] leading-relaxed text-slate-600">
              {communitySettings?.maintenance_message?.trim() ||
                "We are making a few updates and will be back shortly. Thank you for your patience."}
            </p>
            <div className="mt-6 flex justify-center">
              <Link
                href="/dashboard"
                className="inline-flex !min-h-[38px] items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-[14px] font-medium text-slate-900 transition-colors hover:bg-slate-50"
              >
                Back to Dashboard
              </Link>
            </div>
          </div>
        </div>
      );
    }

    return (
      <>
        {bannerNode}
        {children}
      </>
    );
  };

  if (!showPersistentRail) {
    return (
      <div
        className="min-h-screen w-full bg-[#FFFFFF] text-[#181818] selection:bg-[#FF6719]/20 selection:text-[#181818]"
        style={{ colorScheme: "light" }}
      >
        {viewerSuspended || showMaintenanceNotice ? (
          <div className="mx-auto w-full max-w-[760px] px-4 sm:px-6">{renderContent()}</div>
        ) : bannerNode ? (
          <>
            <div className="mx-auto w-full max-w-[1260px] px-4 sm:px-6">{bannerNode}</div>
            {children}
          </>
        ) : (
          children
        )}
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
        <div className="flex-1 min-w-0 min-h-screen">{renderContent()}</div>
      </div>
    </div>
  );
}
