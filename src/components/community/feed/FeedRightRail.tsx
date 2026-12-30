"use client";

import { memo, useState } from "react";
import Link from "next/link";
import { Bookmark, Search, ShieldCheck, X } from "lucide-react";
import { getGsTagLabel, type CommunityProfile, type GsTag } from "@/lib/community/types";

export interface RightRailTrendingItem {
  id: string;
  title: string;
  gs_tag: GsTag;
  author_handle: string;
  upvote_count: number;
  comment_count: number;
}

export interface RightRailChannel {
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

interface FeedRightRailProps {
  searchInput: string;
  onSearchChange: (val: string) => void;
  bookmarkCount: number;
  onOpenReadingList: () => void;
  onOpenChannels: () => void;
  channels: RightRailChannel[];
  onToggleChannelSubscribe: (channel: RightRailChannel) => void;
  followingWriters: CommunityProfile[];
  recommendedWriters: CommunityProfile[];
  onToggleFollow: (userId: string) => void;
  trending: RightRailTrendingItem[];
  onOpenGrievance: () => void;
}

function FeedRightRail({
  searchInput,
  onSearchChange,
  bookmarkCount,
  onOpenReadingList,
  onOpenChannels,
  channels,
  onToggleChannelSubscribe,
  followingWriters,
  recommendedWriters,
  onToggleFollow,
  trending,
  onOpenGrievance,
}: FeedRightRailProps) {
  const [brokenLogos, setBrokenLogos] = useState<Set<string>>(() => new Set());
  return (
    <aside className="hidden xl:flex flex-col gap-4 sticky top-0 self-start pt-5 pb-6 min-w-0 w-full">
      {/* Search Pill */}
      <div className="relative">
        <Search className="w-4 h-4 text-[#777777] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={searchInput}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search briefs or @handle"
          className="w-full rounded-full bg-[#F2F2F2] border border-transparent focus:border-[#E5E5E5] focus:bg-[#FFFFFF] pl-10 pr-8 py-2 text-sm text-[#181818] placeholder:text-[#777777] focus:outline-none transition-colors"
        />
        {searchInput && (
          <button
            type="button"
            onClick={() => onSearchChange("")}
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
        onClick={onOpenReadingList}
        className="w-full !justify-between rounded-xl bg-[#FFFFFF] hover:bg-[#FAFAFA] hover:border-[#D4D4D4] border border-[#EBEBEB] px-4 py-3 text-sm font-semibold text-[#181818] transition-all duration-150 cursor-pointer active:scale-[0.99]"
      >
        <span className="flex items-center gap-2.5">
          <Bookmark className="w-4 h-4 text-[#FF6719]" />
          Reading list
        </span>
        <span className="text-xs font-bold text-[#777777]">{bookmarkCount}</span>
      </button>

      {/* Channels */}
      {channels.length > 0 && (
        <div className="rounded-2xl border border-[#EBEBEB] hover:border-[#DCDCDC] bg-[#FFFFFF] p-4 space-y-3 transition-colors duration-150">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[15px] font-bold text-[#181818]">Channels</h3>
            <button
              type="button"
              onClick={onOpenChannels}
              className="!min-h-0 text-xs font-semibold text-[#777777] hover:text-[#181818]"
            >
              See all
            </button>
          </div>
          <div className="space-y-3">
            {channels.map((ch) => (
              <div key={ch.id} className="flex items-center justify-between gap-2.5">
                <Link
                  href={`/community/c/${encodeURIComponent(ch.slug)}`}
                  className="!flex !justify-start !min-h-0 items-center gap-2.5 min-w-0"
                >
                  {ch.logo_url && !brokenLogos.has(ch.id) ? (
                    <img
                      src={ch.logo_url}
                      alt={ch.name}
                      onError={() =>
                        setBrokenLogos((prev) => {
                          const next = new Set(prev);
                          next.add(ch.id);
                          return next;
                        })
                      }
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
                    onClick={() => onToggleChannelSubscribe(ch)}
                    className={`!min-h-[30px] px-2.5 rounded-lg text-xs font-semibold shrink-0 transition-all duration-150 active:scale-[0.96] cursor-pointer ${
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

      {/* Following (compact icon + username only) */}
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

      {/* Recommended for you */}
      {recommendedWriters.length > 0 && (
        <div className="rounded-2xl border border-[#EBEBEB] bg-[#FFFFFF] p-4 space-y-3">
          <h3 className="text-[15px] font-bold text-[#181818]">Recommended for you</h3>
          <div className="space-y-3">
            {recommendedWriters.map((w) => (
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
                  onClick={() => onToggleFollow(w.user_id)}
                  className="!min-h-[30px] px-3 rounded-lg text-xs font-semibold shrink-0 transition-all duration-150 active:scale-[0.96] cursor-pointer bg-[#FFEFE7] text-[#FF6719] hover:bg-[#FFE0D1]"
                >
                  Follow
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Rising in Community */}
      {trending.length > 0 && (
        <div className="rounded-2xl border border-[#EBEBEB] bg-[#FFFFFF] p-4 space-y-3">
          <h3 className="text-[15px] font-bold text-[#181818]">Rising in Community</h3>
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
                    @{item.author_handle} · {getGsTagLabel(item.gs_tag)}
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
          onClick={onOpenGrievance}
          className="!min-h-0 hover:text-[#181818] gap-1.5"
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          Copyright &amp; Grievance
        </button>
      </div>
    </aside>
  );
}

export default memo(FeedRightRail);
