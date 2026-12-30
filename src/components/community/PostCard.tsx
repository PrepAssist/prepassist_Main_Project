"use client";

import { memo, useState } from "react";
import Link from "next/link";
import {
  ArrowBigUp,
  MessageSquare,
  Repeat2,
  Bookmark,
  Share2,
  Eye,
  Lock,
  Trash2,
  Pin,
  Flag,
  Check,
} from "lucide-react";
import {
  GS_TAG_STYLES,
  estimateReadTimeMinutes,
  formatCompactCount,
  formatRelativeTime,
  getGsTagLabel,
  type CommunityPost,
} from "@/lib/community/types";

interface PostCardProps {
  post: CommunityPost;
  currentUserId?: string | null;
  isModerator?: boolean;
  onToggleUpvote: (postId: string) => void;
  onToggleBookmark: (postId: string) => void;
  onToggleRestack: (postId: string) => void;
  onToggleFollow: (authorId: string) => void;
  onTagClick?: (tag: string) => void;
  onAdminDelete?: (post: CommunityPost) => void;
  onReport: (post: CommunityPost) => void;
  upvoting?: boolean;
}

function PostCard({
  post,
  currentUserId,
  isModerator,
  onToggleUpvote,
  onToggleBookmark,
  onToggleRestack,
  onToggleFollow,
  onTagClick,
  onAdminDelete,
  onReport,
  upvoting,
}: PostCardProps) {
  const [copied, setCopied] = useState(false);
  const readMins = estimateReadTimeMinutes(post);
  const isOwnPost = Boolean(currentUserId && currentUserId === post.author_id);
  const initial = (post.author_handle || "A").slice(0, 1).toUpperCase();

  const handleShare = async () => {
    const url = `${window.location.origin}/community/${post.id}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: post.title, url });
        return;
      }
    } catch {
      // fall through to clipboard
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <article className="py-7 sm:py-8 px-1 sm:px-2 hover:bg-[#FAFAFA]/70 transition-colors">
      {/* Author Meta Row — Substack style */}
      <div className="flex items-center gap-2.5 mb-3.5">
        <Link
          href={`/community/u/${encodeURIComponent(post.author_handle)}`}
          className="!min-h-0 w-6 h-6 rounded-full bg-[#FFEFE7] text-[#FF6719] text-[11px] font-bold shrink-0"
        >
          {initial}
        </Link>

        <div className="min-w-0 flex-1 flex items-center gap-1.5 text-[13px] truncate">
          <Link
            href={`/community/u/${encodeURIComponent(post.author_handle)}`}
            className="!min-h-0 font-semibold text-[#181818] hover:underline transition-colors truncate"
          >
            @{post.author_handle}
          </Link>
          {post.channel_slug && post.channel_name && (
            <>
              <span className="text-[#999999]">in</span>
              <span className="font-medium text-[#363737] truncate">
                {post.channel_name}
              </span>
            </>
          )}
          <span className="text-[#CCCCCC]">·</span>
          <span className="text-[#777777] text-xs shrink-0">
            {formatRelativeTime(post.created_at)}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isOwnPost && (
            <button
              type="button"
              onClick={() => onToggleFollow(post.author_id)}
              className={`!min-h-[26px] px-1 text-xs font-semibold transition-colors shrink-0 ${
                post.viewer_is_following_author
                  ? "text-[#777777] hover:text-[#181818]"
                  : "text-[#FF6719] hover:text-[#E0530B]"
              }`}
            >
              {post.viewer_is_following_author ? "Following" : "Follow"}
            </button>
          )}
        </div>
      </div>

      {/* Content + Thumbnail (Exact Substack Explore/Home horizontal split) */}
      <Link
        href={`/community/${post.id}`}
        className="!flex !min-h-0 !items-start group flex-col-reverse sm:flex-row gap-4 sm:gap-6"
      >
        <div className="flex-1 min-w-0 space-y-2 w-full">
          <h2 className="font-serif text-[19px] sm:text-[21px] font-bold text-[#181818] group-hover:text-[#FF6719] tracking-[-0.015em] leading-[1.3] line-clamp-2 transition-colors duration-150">
            {post.title}
          </h2>

          <p className="text-[14.5px] text-[#555555] leading-[1.55] line-clamp-3 sm:line-clamp-4">
            {post.summary}
          </p>

          <div className="pt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#777777]">
            <span className="font-medium text-[#363737]">{getGsTagLabel(post.gs_tag)}</span>
            <span className="text-[#CCCCCC]">·</span>
            <span>UPSC {post.author_target_year}</span>
            <span className="text-[#CCCCCC]">·</span>
            <span>{readMins} min read</span>
            {post.is_pinned && (
              <>
                <span className="text-[#CCCCCC]">·</span>
                <span className="inline-flex items-center gap-1 font-medium text-[#FF6719]">
                  <Pin className="w-3 h-3" /> Pinned
                </span>
              </>
            )}
            {post.visibility === "private" && (
              <>
                <span className="text-[#CCCCCC]">·</span>
                <span className="inline-flex items-center gap-1 font-medium text-[#92400E]">
                  <Lock className="w-3 h-3" /> Private
                </span>
              </>
            )}
            {Number(post.cited_by_count || 0) > 0 && (
              <>
                <span className="text-[#CCCCCC]">·</span>
                <span className="text-[#FF6719] font-medium">
                  Cited by {post.cited_by_count}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="w-full sm:w-[172px] aspect-[16/9] sm:aspect-[4/3] rounded-xl overflow-hidden bg-[#F5F5F5] border border-[#EEEEEE] shrink-0 flex items-center justify-center">
          <img
            src={post.cover_image_url || "/community-covers/parliament.svg"}
            alt={post.title}
            className={
              post.cover_type === "user_upload"
                ? "w-full h-full object-contain transition-transform duration-200 ease-out group-hover:scale-[1.03]"
                : "w-full h-full object-cover transition-transform duration-200 ease-out group-hover:scale-[1.03]"
            }
            loading="lazy"
            onError={(e) => {
              const img = e.currentTarget;
              if (!img.src.endsWith("/community-covers/parliament.svg")) {
                img.src = "/community-covers/parliament.svg";
              }
            }}
          />
        </div>
      </Link>

      {/* Subtle #tags row (plain Substack metadata style) */}
      {Array.isArray(post.tags) && post.tags.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1">
          {post.tags.slice(0, 4).map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => onTagClick?.(tag)}
              className="!min-h-[20px] px-0 text-[12px] font-medium text-[#777777] hover:text-[#FF6719] transition-colors"
            >
              #{tag}
            </button>
          ))}
        </div>
      )}

      {/* Minimal Substack Action Strip */}
      <div className="mt-3.5 flex items-center justify-between gap-2 text-[#666666]">
        <div className="flex items-center gap-1 sm:gap-3">
          <button
            type="button"
            disabled={upvoting}
            onClick={() => onToggleUpvote(post.id)}
            className={`!min-h-[32px] px-2 -ml-2 rounded-full text-xs font-medium gap-1.5 transition-colors ${
              post.viewer_has_upvoted
                ? "text-[#FF6719]"
                : "hover:text-[#181818] hover:bg-[#F2F2F2]"
            }`}
            aria-label="Upvote"
          >
            <ArrowBigUp
              className={`w-[18px] h-[18px] ${post.viewer_has_upvoted ? "fill-[#FF6719]" : ""}`}
            />
            <span>{formatCompactCount(post.upvote_count)}</span>
          </button>

          <Link
            href={`/community/${post.id}#comments`}
            className="!min-h-[32px] px-2 rounded-full text-xs font-medium gap-1.5 hover:text-[#181818] hover:bg-[#F2F2F2] transition-colors"
            aria-label="Comments"
          >
            <MessageSquare className="w-[16px] h-[16px]" />
            <span>{formatCompactCount(post.comment_count)}</span>
          </Link>

          {post.visibility !== "private" && (
            <button
              type="button"
              onClick={() => onToggleRestack(post.id)}
              className={`!min-h-[32px] px-2 rounded-full text-xs font-medium gap-1.5 transition-colors ${
                post.viewer_has_restacked
                  ? "text-[#059669]"
                  : "hover:text-[#181818] hover:bg-[#F2F2F2]"
              }`}
              aria-label="Restack"
              title="Restack / Re-feed"
            >
              <Repeat2 className="w-[17px] h-[17px]" />
              <span>{formatCompactCount(post.restack_count)}</span>
            </button>
          )}

          <span
            className="inline-flex items-center gap-1 px-1.5 text-xs text-[#777777]"
            title="Views"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>{formatCompactCount(post.view_count)}</span>
          </span>
        </div>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => onToggleBookmark(post.id)}
            className={`!min-h-[32px] px-2 rounded-full transition-colors ${
              post.viewer_has_bookmarked
                ? "text-[#FF6719]"
                : "hover:text-[#181818] hover:bg-[#F2F2F2]"
            }`}
            aria-label="Bookmark"
            title={post.viewer_has_bookmarked ? "Saved" : "Save for later"}
          >
            <Bookmark
              className={`w-[16px] h-[16px] ${post.viewer_has_bookmarked ? "fill-[#FF6719]" : ""}`}
            />
          </button>

          <button
            type="button"
            onClick={handleShare}
            className="!min-h-[32px] px-2 rounded-full text-xs font-medium gap-1 hover:text-[#181818] hover:bg-[#F2F2F2] transition-colors"
            aria-label="Share"
            title="Copy link"
          >
            {copied ? (
              <Check className="w-[16px] h-[16px] text-[#059669]" />
            ) : (
              <Share2 className="w-[16px] h-[16px]" />
            )}
          </button>

          {isModerator && onAdminDelete && (
            <button
              type="button"
              onClick={() => onAdminDelete(post)}
              className="!min-h-[32px] px-2 rounded-full text-[#BE123C] hover:bg-[#FFF1F2] transition-colors"
              aria-label="Admin delete post"
              title="Delete post (admin)"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}

          {!isOwnPost && (
            <button
              type="button"
              onClick={() => onReport(post)}
              className="!min-h-[32px] px-2 rounded-full hover:text-[#BE123C] hover:bg-[#FFF1F2] transition-colors"
              aria-label="Report"
              title="Report / Takedown"
            >
              <Flag className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

export default memo(PostCard);
