"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpDown,
  ArrowUpRight,
  Eye,
  FileText,
  Heart,
  MessageSquare,
  Pin,
  Repeat2,
  Users,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  formatCompactCount,
  getGsTagLabel,
  type CommunityChannel,
  type CommunityPost,
} from "@/lib/community/types";

interface ChannelAnalyticsViewProps {
  channel: CommunityChannel;
  posts: CommunityPost[];
  ownerPlanActive: boolean;
  onChangePinned: () => void;
}

type SortKey = "view_count" | "upvote_count" | "comment_count" | "engagement";
type ChartMode = "all" | "views" | "upvotes" | "comments";

function plural(count: number | undefined, singular: string, pluralForm = `${singular}s`): string {
  const n = Number(count || 0);
  return `${formatCompactCount(n)} ${n === 1 ? singular : pluralForm}`;
}

function shortLabel(title: string, maxLen = 18): string {
  const clean = title.trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

function engagementPct(post: CommunityPost): number {
  const views = Number(post.view_count || 0);
  if (views <= 0) return 0;
  const actions =
    Number(post.upvote_count || 0) +
    Number(post.comment_count || 0) +
    Number(post.restack_count || 0);
  return Math.round((actions / views) * 100);
}

const CHART_COLORS = {
  views: "#FF6719",
  upvotes: "#181818",
  comments: "#64748B",
  restacks: "#F59E0B",
};

export default function ChannelAnalyticsView({
  channel,
  posts,
  ownerPlanActive,
  onChangePinned,
}: ChannelAnalyticsViewProps) {
  const [sortKey, setSortKey] = useState<SortKey>("view_count");
  const [sortAsc, setSortAsc] = useState(false);
  const [chartMode, setChartMode] = useState<ChartMode>("all");

  const totals = useMemo(() => {
    const views = posts.reduce((acc, p) => acc + Number(p.view_count || 0), 0);
    const upvotes = posts.reduce((acc, p) => acc + Number(p.upvote_count || 0), 0);
    const comments = posts.reduce((acc, p) => acc + Number(p.comment_count || 0), 0);
    const restacks = posts.reduce((acc, p) => acc + Number(p.restack_count || 0), 0);
    const postCount = Number(channel.post_count || posts.length);
    const avgViews = postCount > 0 ? Math.round((views / postCount) * 10) / 10 : 0;
    const actions = upvotes + comments + restacks;
    const engRate = views > 0 ? Math.round((actions / views) * 100) : 0;
    const upvoteRate = views > 0 ? Math.round((upvotes / views) * 100) : 0;
    return { views, upvotes, comments, restacks, postCount, avgViews, actions, engRate, upvoteRate };
  }, [channel.post_count, posts]);

  const sortedPosts = useMemo(() => {
    return [...posts].sort((a, b) => {
      const av = sortKey === "engagement" ? engagementPct(a) : Number(a[sortKey] || 0);
      const bv = sortKey === "engagement" ? engagementPct(b) : Number(b[sortKey] || 0);
      return sortAsc ? av - bv : bv - av;
    });
  }, [posts, sortAsc, sortKey]);

  const maxViews = useMemo(
    () => Math.max(1, ...posts.map((p) => Number(p.view_count || 0))),
    [posts]
  );

  const chartData = useMemo(() => {
    return [...posts]
      .sort((a, b) => Number(b.view_count || 0) - Number(a.view_count || 0))
      .slice(0, 8)
      .map((p) => ({
        id: p.id,
        name: shortLabel(p.title, 18),
        fullTitle: p.title,
        views: Number(p.view_count || 0),
        upvotes: Number(p.upvote_count || 0),
        comments: Number(p.comment_count || 0),
      }));
  }, [posts]);

  const mixData = useMemo(() => {
    const items = [
      { name: "Upvotes", value: totals.upvotes, color: CHART_COLORS.upvotes },
      { name: "Comments", value: totals.comments, color: CHART_COLORS.comments },
      { name: "Restacks", value: totals.restacks, color: CHART_COLORS.restacks },
    ].filter((d) => d.value > 0);
    return items;
  }, [totals.comments, totals.restacks, totals.upvotes]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc((prev) => !prev);
    else {
      setSortKey(key);
      setSortAsc(false);
    }
  };

  const kpis = [
    {
      label: "Subscribers",
      value: formatCompactCount(channel.subscriber_count),
      sub: "Total audience",
      icon: Users,
    },
    {
      label: "Published",
      value: formatCompactCount(totals.postCount),
      sub: totals.postCount === 1 ? "1 active post" : `${totals.postCount} active posts`,
      icon: FileText,
    },
    {
      label: "Total Views",
      value: formatCompactCount(totals.views),
      sub: totals.postCount > 0 ? `${totals.avgViews} avg / post` : "No posts yet",
      icon: Eye,
    },
    {
      label: "Upvotes",
      value: formatCompactCount(totals.upvotes),
      sub: totals.views > 0 ? `${totals.upvoteRate}% of views` : "0% rate",
      icon: Heart,
    },
    {
      label: "Comments",
      value: formatCompactCount(totals.comments),
      sub: totals.restacks > 0 ? `${plural(totals.restacks, "restack")}` : "Across all posts",
      icon: MessageSquare,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Unified Hairline KPI Strip */}
      <section
        aria-label="Channel key metrics"
        className="rounded-2xl border border-[#EBEBEB] bg-white overflow-hidden grid grid-cols-2 lg:grid-cols-5"
      >
        {kpis.map(({ label, value, sub, icon: Icon }, idx) => (
          <div
            key={label}
            className={`px-4 py-4 sm:px-5 sm:py-4 flex flex-col justify-between gap-2 min-w-0 border-[#EBEBEB] ${
              idx % 2 === 1 ? "border-l lg:border-l" : idx > 0 ? "lg:border-l" : ""
            } ${idx >= 2 ? "border-t lg:border-t-0" : ""} ${
              idx === 4 ? "col-span-2 lg:col-span-1" : ""
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#777777] truncate">
                {label}
              </span>
              <Icon className="w-3.5 h-3.5 text-[#FF6719] shrink-0" />
            </div>
            <div>
              <p className="text-[26px] leading-none font-bold text-[#181818] tabular-nums tracking-tight">
                {value}
              </p>
              <p className="text-[11.5px] text-[#777777] mt-1.5 truncate">{sub}</p>
            </div>
          </div>
        ))}
      </section>

      {/* Interactive Charts Row */}
      {posts.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_280px] gap-4 items-stretch">
          {/* Bar Chart: Views / Upvotes / Comments per Post */}
          <section className="rounded-2xl border border-[#EBEBEB] bg-white p-5 flex flex-col gap-4 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[#181818]">Post Reach &amp; Engagement</h2>
                <p className="text-xs text-[#777777]">
                  Top {chartData.length} published {chartData.length === 1 ? "post" : "posts"}
                </p>
              </div>
              <div className="inline-flex items-center rounded-lg bg-[#F4F4F4] p-0.5 gap-0.5">
                {(
                  [
                    { id: "all", label: "All" },
                    { id: "views", label: "Views" },
                    { id: "upvotes", label: "Upvotes" },
                    { id: "comments", label: "Comments" },
                  ] as const
                ).map(({ id, label }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setChartMode(id)}
                    className={`!min-h-[28px] px-2.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                      chartMode === id
                        ? "bg-white text-[#181818] shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
                        : "text-[#666666] hover:text-[#181818]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="w-full h-[210px] min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chartData}
                  margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
                  barGap={6}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#F0F0F0" vertical={false} />
                  <XAxis
                    dataKey="name"
                    minTickGap={16}
                    tickFormatter={(v) => shortLabel(String(v || ""), 12)}
                    tick={{ fontSize: 11, fill: "#777777" }}
                    axisLine={{ stroke: "#EBEBEB" }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: "#777777" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: "#F7F7F7" }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const row = payload[0]?.payload;
                      return (
                        <div className="rounded-xl border border-[#EBEBEB] bg-white px-3.5 py-2.5 shadow-lg text-xs space-y-1.5 max-w-[240px]">
                          <p className="font-bold text-[#181818] leading-snug line-clamp-2">
                            {row.fullTitle}
                          </p>
                          <div className="space-y-0.5 text-[#555555] tabular-nums">
                            <p className="flex items-center justify-between gap-4">
                              <span className="inline-flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full bg-[#FF6719]" /> Views
                              </span>
                              <span className="font-semibold text-[#181818]">{row.views}</span>
                            </p>
                            <p className="flex items-center justify-between gap-4">
                              <span className="inline-flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full bg-[#181818]" /> Upvotes
                              </span>
                              <span className="font-semibold text-[#181818]">{row.upvotes}</span>
                            </p>
                            <p className="flex items-center justify-between gap-4">
                              <span className="inline-flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full bg-[#64748B]" /> Comments
                              </span>
                              <span className="font-semibold text-[#181818]">{row.comments}</span>
                            </p>
                          </div>
                        </div>
                      );
                    }}
                  />
                  {(chartMode === "all" || chartMode === "views") && (
                    <Bar
                      dataKey="views"
                      name="Views"
                      fill={CHART_COLORS.views}
                      radius={[5, 5, 0, 0]}
                      maxBarSize={42}
                    />
                  )}
                  {(chartMode === "all" || chartMode === "upvotes") && (
                    <Bar
                      dataKey="upvotes"
                      name="Upvotes"
                      fill={CHART_COLORS.upvotes}
                      radius={[5, 5, 0, 0]}
                      maxBarSize={42}
                    />
                  )}
                  {(chartMode === "all" || chartMode === "comments") && (
                    <Bar
                      dataKey="comments"
                      name="Comments"
                      fill={CHART_COLORS.comments}
                      radius={[5, 5, 0, 0]}
                      maxBarSize={42}
                    />
                  )}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Engagement Mix Donut */}
          <section className="rounded-2xl border border-[#EBEBEB] bg-white p-5 flex flex-col justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-[#181818]">Engagement Mix</h2>
              <p className="text-xs text-[#777777]">Reader actions vs total views</p>
            </div>

            {mixData.length > 0 ? (
              <div className="relative h-[148px] w-full flex items-center justify-center">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={mixData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={44}
                      outerRadius={64}
                      paddingAngle={mixData.length > 1 ? 3 : 0}
                      stroke="none"
                    >
                      {mixData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const d = payload[0];
                        return (
                          <div className="rounded-lg border border-[#EBEBEB] bg-white px-2.5 py-1.5 shadow-md text-xs font-semibold text-[#181818] tabular-nums">
                            {d.name}: {d.value}
                          </div>
                        );
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-xl font-bold text-[#181818] tabular-nums leading-none">
                    {totals.engRate}%
                  </span>
                  <span className="text-[10px] font-medium text-[#777777] mt-1">rate</span>
                </div>
              </div>
            ) : (
              <div className="h-[148px] rounded-xl bg-[#F7F7F7] flex flex-col items-center justify-center text-center px-3">
                <span className="text-lg font-bold text-[#181818] tabular-nums">0%</span>
                <span className="text-[11px] text-[#777777] mt-0.5">
                  No upvotes, comments, or restacks yet
                </span>
              </div>
            )}

            <div className="space-y-1.5 pt-2 border-t border-[#F0F0F0] text-xs">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[#555555]">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: CHART_COLORS.upvotes }} />
                  Upvotes
                </span>
                <span className="font-semibold text-[#181818] tabular-nums">{totals.upvotes}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[#555555]">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: CHART_COLORS.comments }} />
                  Comments
                </span>
                <span className="font-semibold text-[#181818] tabular-nums">{totals.comments}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[#555555]">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: CHART_COLORS.restacks }} />
                  Restacks
                </span>
                <span className="font-semibold text-[#181818] tabular-nums">{totals.restacks}</span>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* Sortable Post Performance Table */}
      <section className="rounded-2xl border border-[#EBEBEB] bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-[#EBEBEB] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#181818]">Post Performance</h2>
            <p className="text-xs text-[#777777]">
              Click any column to sort · {plural(posts.length, "published post")}
            </p>
          </div>
          {ownerPlanActive && posts.length > 0 && (
            <button
              type="button"
              onClick={onChangePinned}
              className="!min-h-[34px] px-3.5 rounded-lg border border-[#E5E5E5] bg-white hover:bg-[#F7F7F7] text-[#181818] text-xs font-semibold gap-1.5 cursor-pointer transition-colors"
            >
              <Pin className="w-3.5 h-3.5 text-[#FF6719]" /> Change Pinned
            </button>
          )}
        </div>

        {sortedPosts.length === 0 ? (
          <div className="px-5 py-12 text-center space-y-2">
            <p className="text-sm font-semibold text-[#181818]">No posts published yet</p>
            <p className="text-xs text-[#777777]">
              Once you publish inside @{channel.slug}, view and engagement analytics appear here.
            </p>
            {ownerPlanActive && (
              <div className="pt-2">
                <Link
                  href={`/community/new?channel=${encodeURIComponent(channel.slug)}`}
                  className="!min-h-[36px] px-4 rounded-lg bg-[#FF6719] hover:bg-[#E55810] text-white text-xs font-semibold"
                >
                  + Publish First Post
                </Link>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#F0F0F0] bg-[#FAFAFA] text-[11px] font-semibold uppercase tracking-wide text-[#777777]">
                  <th className="py-2.5 pl-5 pr-3">Post</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleSort("view_count")}
                      className={`!inline-flex !min-h-0 items-center gap-1 cursor-pointer hover:text-[#181818] ${
                        sortKey === "view_count" ? "text-[#181818]" : ""
                      }`}
                    >
                      Views <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleSort("upvote_count")}
                      className={`!inline-flex !min-h-0 items-center gap-1 cursor-pointer hover:text-[#181818] ${
                        sortKey === "upvote_count" ? "text-[#181818]" : ""
                      }`}
                    >
                      Upvotes <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap hidden sm:table-cell">
                    <button
                      type="button"
                      onClick={() => handleSort("comment_count")}
                      className={`!inline-flex !min-h-0 items-center gap-1 cursor-pointer hover:text-[#181818] ${
                        sortKey === "comment_count" ? "text-[#181818]" : ""
                      }`}
                    >
                      Comments <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2.5 pl-3 pr-5 text-right whitespace-nowrap hidden md:table-cell">
                    <button
                      type="button"
                      onClick={() => handleSort("engagement")}
                      className={`!inline-flex !min-h-0 items-center gap-1 cursor-pointer hover:text-[#181818] ${
                        sortKey === "engagement" ? "text-[#181818]" : ""
                      }`}
                    >
                      Eng. <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F0F0]">
                {sortedPosts.slice(0, 15).map((p, idx) => {
                  const viewCount = Number(p.view_count || 0);
                  const pct = Math.max(4, Math.round((viewCount / maxViews) * 100));
                  const eng = engagementPct(p);
                  const isPinned = channel.pinned_post_id === p.id;
                  return (
                    <tr
                      key={p.id}
                      className="hover:bg-[#FAFAFA] transition-colors group"
                    >
                      <td className="py-3.5 pl-5 pr-3 min-w-[220px]">
                        <Link
                          href={`/community/${encodeURIComponent(p.id)}`}
                          className="!flex !justify-start !items-start !min-h-0 gap-3"
                        >
                          <span className="text-xs font-bold text-[#999999] tabular-nums pt-0.5 w-4 shrink-0">
                            {idx + 1}
                          </span>
                          <div className="min-w-0 space-y-1.5 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-sm font-semibold text-[#181818] group-hover:text-[#FF6719] transition-colors line-clamp-1">
                                {p.title}
                              </span>
                              <ArrowUpRight className="w-3.5 h-3.5 text-[#999999] opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                              {isPinned && (
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-bold uppercase tracking-wide text-[#FF6719] bg-[#FFF4EE] px-1.5 py-0.5 rounded">
                                  <Pin className="w-2.5 h-2.5" /> Pinned
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#F4F4F4] text-[#666666]">
                                {getGsTagLabel(p.gs_tag)}
                              </span>
                              <div className="h-1 w-28 sm:w-36 rounded-full bg-[#F0F0F0] overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-[#FF6719]"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          </div>
                        </Link>
                      </td>
                      <td className="py-3.5 px-3 text-right text-sm font-semibold text-[#181818] tabular-nums align-middle">
                        {formatCompactCount(p.view_count)}
                      </td>
                      <td className="py-3.5 px-3 text-right text-sm font-medium text-[#555555] tabular-nums align-middle">
                        {formatCompactCount(p.upvote_count)}
                      </td>
                      <td className="py-3.5 px-3 text-right text-sm font-medium text-[#555555] tabular-nums align-middle hidden sm:table-cell">
                        {formatCompactCount(p.comment_count)}
                      </td>
                      <td className="py-3.5 pl-3 pr-5 text-right align-middle hidden md:table-cell">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#F4F4F4] text-[11px] font-bold text-[#181818] tabular-nums">
                          {eng}%
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {totals.restacks > 0 && (
          <div className="px-5 py-2.5 border-t border-[#F0F0F0] bg-[#FAFAFA] text-xs text-[#666666] flex items-center gap-1.5">
            <Repeat2 className="w-3.5 h-3.5 text-[#FF6719]" />
            <span>
              <strong className="text-[#181818] tabular-nums">
                {plural(totals.restacks, "restack")}
              </strong>{" "}
              across published posts
            </span>
          </div>
        )}
      </section>
    </div>
  );
}
