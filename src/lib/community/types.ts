export type GsTag = 'GS1' | 'GS2' | 'GS3' | 'GS4' | 'Prelims' | 'Essay';

export const GS_TAGS: GsTag[] = ['GS1', 'GS2', 'GS3', 'GS4', 'Prelims', 'Essay'];

export const GS_TAG_LABELS: Record<GsTag, string> = {
  GS1: 'News',
  GS2: 'Opinion',
  GS3: 'Discussion',
  GS4: 'Analysis',
  Prelims: 'Brief',
  Essay: 'Essay',
};

export function getGsTagLabel(tag: string | undefined | null): string {
  if (!tag) return 'News';
  return GS_TAG_LABELS[tag as GsTag] || tag;
}

export const GS_TAG_STYLES: Record<GsTag, string> = {
  GS1: 'bg-[#F3EEE5] text-[#57534E] border-[#E5DFD3]',
  GS2: 'bg-[#F3EEE5] text-[#57534E] border-[#E5DFD3]',
  GS3: 'bg-[#F3EEE5] text-[#57534E] border-[#E5DFD3]',
  GS4: 'bg-[#F3EEE5] text-[#57534E] border-[#E5DFD3]',
  Prelims: 'bg-[#F3EEE5] text-[#57534E] border-[#E5DFD3]',
  Essay: 'bg-[#F3EEE5] text-[#57534E] border-[#E5DFD3]',
};

export type CommunityRole = 'student' | 'mod' | 'admin';
export type PostStatus = 'active' | 'removed' | 'flagged' | 'draft';
export type PostVisibility = 'public' | 'private';
export type CoverType = 'preset' | 'user_upload';
export type ChannelStatus = 'active' | 'suspended' | 'removed';

export interface CommunityChannel {
  id: string;
  owner_id: string;
  owner_handle: string;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  gs_focus: GsTag[];
  avatar_url: string | null;
  banner_url: string | null;
  pinned_post_id: string | null;
  subscriber_count: number;
  post_count: number;
  status: ChannelStatus;
  created_at: string;
  created_at_ms: number;
  updated_at: string;
  updated_at_ms: number;
  viewer_is_subscribed?: boolean;
}
export type ReportEntityType = 'post' | 'comment';
export type ReportReason =
  | 'Copyright / IP Violation'
  | 'Spam / Promo Link'
  | 'Off-topic'
  | 'Abuse';

export const REPORT_REASONS: ReportReason[] = [
  'Copyright / IP Violation',
  'Spam / Promo Link',
  'Off-topic',
  'Abuse',
];

export type ReportStatus = 'open' | 'resolved' | 'dismissed';

export interface CommunityProfile {
  user_id: string;
  handle: string;
  handle_lower?: string;
  bio?: string;
  target_year: number;
  optional_subject: string;
  role: CommunityRole;
  is_muted?: boolean;
  is_suspended?: boolean;
  suspended_reason?: string;
  suspended_at?: string;
  follower_count?: number;
  following_count?: number;
  post_count?: number;
  created_at: string;
  updated_at: string;
  viewer_is_following?: boolean;
}

export interface CommunitySettings {
  banner_enabled: boolean;
  banner_text: string;
  banner_link_url?: string;
  banner_link_label?: string;
  banner_tone: 'info' | 'warning' | 'urgent';
  disable_new_posts: boolean;
  disable_new_comments: boolean;
  disable_new_channels: boolean;
  maintenance_mode: boolean;
  maintenance_message?: string;
  updated_at?: string;
  updated_by?: string;
}

export interface CommunityAdminLog {
  id: string;
  actor_uid: string;
  actor_email: string;
  action: string;
  target_type: 'post' | 'comment' | 'user' | 'channel' | 'report' | 'settings';
  target_id: string;
  target_label?: string;
  reason?: string;
  details?: Record<string, any>;
  created_at: string;
  created_at_ms: number;
}

export interface MainsAnalysis {
  background: string;
  arguments_for: string[];
  challenges: string[];
  way_forward: string[];
  static_links: string[];
}

export interface DepthContext {
  explainer_paragraphs: string[];
  prelims_facts: string[];
  data_committees: string[];
}

export interface RelatedPostRef {
  post_id: string;
  score: number;
  tier: 'related' | 'similar';
}

export interface ResolvedResourceCard {
  post_id: string;
  unavailable: boolean;
  title?: string;
  summary?: string;
  gs_tag?: GsTag;
  author_handle?: string;
  created_at?: string;
  score?: number;
  tier?: 'related' | 'similar';
}

export interface CommunityPost {
  id: string;
  author_id: string;
  author_handle: string;
  author_target_year: number;
  title: string;
  summary: string;
  takeaways_json: string[];
  discussion_prompt: string;
  notes?: string;
  mains_analysis?: MainsAnalysis | null;
  depth_context?: DepthContext | null;
  gs_tag: GsTag;
  tags?: string[];
  taxonomy_tags?: string[];
  pinned_resource_ids?: string[];
  dismissed_related_ids?: string[];
  related_posts?: RelatedPostRef[];
  cited_by_count?: number;
  channel_id?: string | null;
  channel_slug?: string | null;
  channel_name?: string | null;
  source_url: string | null;
  cover_image_url: string;
  cover_type: CoverType;
  upvote_count: number;
  comment_count: number;
  restack_count?: number;
  view_count?: number;
  is_pinned: boolean;
  status: PostStatus;
  visibility?: PostVisibility;
  spam_flags?: string[];
  created_at: string;
  created_at_ms: number;
  updated_at?: string;
  updated_at_ms?: number;
  viewer_has_upvoted?: boolean;
  viewer_has_bookmarked?: boolean;
  viewer_has_restacked?: boolean;
  viewer_is_following_author?: boolean;
}

export interface CommunityComment {
  id: string;
  post_id: string;
  author_id: string;
  author_handle: string;
  author_target_year: number;
  parent_id: string | null;
  body: string;
  upvote_count: number;
  status: PostStatus;
  spam_flags?: string[];
  created_at: string;
  created_at_ms: number;
  viewer_has_upvoted?: boolean;
  replies?: CommunityComment[];
}

export interface CommunityReport {
  id: string;
  reporter_id: string;
  entity_type: ReportEntityType;
  entity_id: string;
  post_id?: string | null;
  reason: ReportReason;
  details: string | null;
  status: ReportStatus;
  created_at: string;
  resolved_at?: string | null;
  resolved_by?: string | null;
  target_preview?: {
    title?: string;
    body?: string;
    author_id?: string;
    author_handle?: string;
    status?: string;
    is_pinned?: boolean;
  } | null;
}

export interface ExtractedDraft {
  title: string;
  summary: string;
  gs_tag: GsTag;
  tags?: string[];
  taxonomy_tags?: string[];
  takeaways: string[];
  discussion_prompt: string;
  mains_analysis?: MainsAnalysis | null;
  depth_context?: DepthContext | null;
  source_url?: string | null;
  source_type: 'image_ocr' | 'url' | 'text';
}

export interface PresetCover {
  id: string;
  label: string;
  subtitle: string;
  url: string;
  defaultTag: GsTag;
}

export const PRESET_COVERS: PresetCover[] = [
  {
    id: 'parliament',
    label: 'Parliament',
    subtitle: 'Polity & Governance',
    url: '/community-covers/parliament.svg',
    defaultTag: 'GS2',
  },
  {
    id: 'economy',
    label: 'Economy',
    subtitle: 'Growth & Fiscal Policy',
    url: '/community-covers/economy.svg',
    defaultTag: 'GS3',
  },
  {
    id: 'environment',
    label: 'Environment',
    subtitle: 'Climate & Ecology',
    url: '/community-covers/environment.svg',
    defaultTag: 'GS3',
  },
  {
    id: 'ir',
    label: 'International',
    subtitle: 'Geopolitics & Diplomacy',
    url: '/community-covers/ir.svg',
    defaultTag: 'GS2',
  },
  {
    id: 'judiciary',
    label: 'Judiciary',
    subtitle: 'Constitution & Law',
    url: '/community-covers/judiciary.svg',
    defaultTag: 'GS2',
  },
  {
    id: 'general',
    label: 'General Studies',
    subtitle: 'Society, Ethics & Essay',
    url: '/community-covers/general.svg',
    defaultTag: 'GS1',
  },
];

export const DEFAULT_COVER_URL = PRESET_COVERS[0].url;

export function getPresetCoverForTag(tag: GsTag): string {
  switch (tag) {
    case 'GS1':
      return '/community-covers/general.svg';
    case 'GS2':
      return '/community-covers/parliament.svg';
    case 'GS3':
      return '/community-covers/economy.svg';
    case 'GS4':
      return '/community-covers/judiciary.svg';
    case 'Essay':
      return '/community-covers/general.svg';
    case 'Prelims':
    default:
      return '/community-covers/ir.svg';
  }
}

export function formatRelativeTime(isoString: string): string {
  const ts = new Date(isoString).getTime();
  if (Number.isNaN(ts)) return 'just now';
  const diffSec = Math.floor((Date.now() - ts) / 1000);
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(ts).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
  });
}

export function safeExternalUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function estimateReadTimeMinutes(
  post: Pick<CommunityPost, 'title' | 'summary' | 'takeaways_json' | 'notes' | 'discussion_prompt' | 'mains_analysis' | 'depth_context'>
): number {
  const ma = post.mains_analysis;
  const dc = post.depth_context;
  const parts = [
    post.title || '',
    post.summary || '',
    ...(Array.isArray(post.takeaways_json) ? post.takeaways_json : []),
    post.notes || '',
    post.discussion_prompt || '',
    ma?.background || '',
    ...(Array.isArray(ma?.arguments_for) ? ma.arguments_for : []),
    ...(Array.isArray(ma?.challenges) ? ma.challenges : []),
    ...(Array.isArray(ma?.way_forward) ? ma.way_forward : []),
    ...(Array.isArray(ma?.static_links) ? ma.static_links : []),
    ...(Array.isArray(dc?.explainer_paragraphs) ? dc.explainer_paragraphs : []),
    ...(Array.isArray(dc?.prelims_facts) ? dc.prelims_facts : []),
    ...(Array.isArray(dc?.data_committees) ? dc.data_committees : []),
  ];
  const words = parts.join(' ').trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

export function parseHashtags(raw: string | string[] | null | undefined): string[] {
  const tokens = Array.isArray(raw) ? raw : String(raw || '').split(/[\s,]+/);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of tokens) {
    const cleaned = String(t || '')
      .trim()
      .toLowerCase()
      .replace(/^#+/, '')
      .replace(/[^a-z0-9_-]/g, '')
      .slice(0, 28);
    if (cleaned.length >= 2 && !seen.has(cleaned)) {
      seen.add(cleaned);
      out.push(cleaned);
      if (out.length >= 8) break;
    }
  }
  return out;
}

export function formatCompactCount(n: number | undefined | null): string {
  const num = Number(n || 0);
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(num);
}

export function isValidFirestoreId(id: string | null | undefined): boolean {
  if (!id || typeof id !== 'string') return false;
  const trimmed = id.trim();
  if (!trimmed || trimmed.length > 128) return false;
  if (trimmed === '.' || trimmed === '..') return false;
  if (trimmed.includes('/') || trimmed.includes('\\') || trimmed.includes('\0')) return false;
  return /^[a-zA-Z0-9_-]+$/.test(trimmed);
}

export async function safeJson<T = any>(res: Response): Promise<T> {
  const text = await res.text();
  if (!text) return {} as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(res.ok ? 'Invalid server response.' : `Request failed (HTTP ${res.status}).`);
  }
}

export const GRIEVANCE_EMAIL = 'grievance@prepassist.com';
