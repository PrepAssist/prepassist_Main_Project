"use client";

import { useState, useEffect, useMemo } from "react";
import {
  Coins,
  TrendingDown,
  Activity,
  Users,
  Search,
  CheckCircle2,
  Clock,
  Copy,
  Info,
  XCircle,
  Loader2,
  ScanSearch,
  BarChart3,
  Shield,
  Zap,
  RefreshCw,
} from "lucide-react";

interface DeductionRecord {
  id: string;
  userId: string;
  email: string;
  fullName: string;
  phoneNumber: string;
  tier: "free" | "pro" | "ultimate";
  cost: number;
  featureName: string;
  category: string;
  categoryDisplayName: string;
  timestamp: number;
  formattedDate: string;
  formattedTime: string;
}

interface FeatureAnalytic {
  categoryKey: string;
  displayName: string;
  standardCost: number;
  totalCalls: number;
  totalCredits: number;
  uniqueUsersCount: number;
  tierBreakdown: { free: number; pro: number; ultimate: number };
  dominantTier: "free" | "pro" | "ultimate";
  percentageOfTotalCalls: number;
  percentageOfTotalCredits: number;
}

interface UserSummary {
  userId: string;
  email: string;
  fullName: string;
  phoneNumber: string;
  tier: "free" | "pro" | "ultimate";
  creditsRemaining: number;
  totalCreditsSpent: number;
  totalDeductionsCount: number;
  featuresUsed: Record<string, { calls: number; credits: number }>;
  lastDeductionEpoch: number;
  deductions: DeductionRecord[];
}

interface HistoryPayload {
  summary: {
    totalCreditsDeducted: number;
    totalOperations: number;
    uniqueActiveUsers: number;
    totalRegisteredUsers: number;
    mostUsedFeature: string;
    mostCostlyFeature: string;
    tierVolume: {
      free: { credits: number; ops: number };
      pro: { credits: number; ops: number };
      ultimate: { credits: number; ops: number };
    };
  };
  featureAnalytics: FeatureAnalytic[];
  records: DeductionRecord[];
  userSummaries: UserSummary[];
}

export default function AdminCreditsHistoryPage() {
  const [data, setData] = useState<HistoryPayload | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"analytics" | "stream" | "users">("analytics");

  // Filtering states
  const [tierFilter, setTierFilter] = useState<"all" | "free" | "pro" | "ultimate">("all");
  const [featureFilter, setFeatureFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Pagination for Stream
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 40;

  // Selected User Modal
  const [selectedUser, setSelectedUser] = useState<UserSummary | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const fetchData = async () => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/admin/credits-history");
      if (!res.ok) throw new Error("Failed to load credit history");
      const json = await res.json();
      if (json.success) {
        setData(json);
      }
    } catch (err) {
      console.error("Error loading credit history telemetry:", err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleCopy = (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    navigator.clipboard.writeText(id);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Helper tier badge styling (clean, borderless, background-free)
  const getTierBadge = (tier: string) => {
    const t = (tier || "free").toLowerCase();
    if (t === "ultimate") {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-black uppercase tracking-wider text-amber-500">
          <Zap className="w-3.5 h-3.5 fill-amber-500 text-amber-500" /> Ultimate
        </span>
      );
    }
    if (t === "pro") {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-black uppercase tracking-wider text-indigo-600">
          <Shield className="w-3.5 h-3.5 fill-indigo-600 text-indigo-600" /> Pro
        </span>
      );
    }
    return (
      <span className="inline-flex items-center text-[11px] font-bold uppercase tracking-wider text-slate-400">
        Free
      </span>
    );
  };

  // Filtered Deduction Stream
  const filteredRecords = useMemo(() => {
    if (!data?.records) return [];
    return data.records.filter((rec) => {
      // Tier filter
      if (tierFilter !== "all" && rec.tier !== tierFilter) return false;

      // Feature filter
      if (featureFilter !== "all" && rec.category !== featureFilter) return false;

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesEmail = (rec.email || "").toLowerCase().includes(q);
        const matchesName = (rec.fullName || "").toLowerCase().includes(q);
        const matchesUid = (rec.userId || "").toLowerCase().includes(q);
        const matchesFeature = (rec.featureName || "").toLowerCase().includes(q);
        if (!matchesEmail && !matchesName && !matchesUid && !matchesFeature) return false;
      }

      return true;
    });
  }, [data?.records, tierFilter, featureFilter, searchQuery]);

  // Paginated records
  const paginatedRecords = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredRecords.slice(start, start + itemsPerPage);
  }, [filteredRecords, currentPage]);

  // Filtered User Summaries
  const filteredUserSummaries = useMemo(() => {
    if (!data?.userSummaries) return [];
    return data.userSummaries.filter((u) => {
      if (tierFilter !== "all" && u.tier !== tierFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesEmail = (u.email || "").toLowerCase().includes(q);
        const matchesName = (u.fullName || "").toLowerCase().includes(q);
        const matchesUid = (u.userId || "").toLowerCase().includes(q);
        const matchesPhone = (u.phoneNumber || "").toLowerCase().includes(q);
        if (!matchesEmail && !matchesName && !matchesUid && !matchesPhone) return false;
      }
      return true;
    });
  }, [data?.userSummaries, tierFilter, searchQuery]);

  // Open modal for user
  const handleOpenUserModal = (userId: string) => {
    const found = data?.userSummaries.find((u) => u.userId === userId);
    if (found) {
      setSelectedUser(found);
    }
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-500 text-slate-900 pb-16">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-6 border-b border-slate-200">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-amber-50 border border-amber-200 text-amber-700 text-xs font-bold uppercase tracking-widest mb-3">
            <Coins className="w-4 h-4 text-amber-600" /> Credit Consumption Telemetry
          </div>
          <h1 className="text-3xl md:text-4xl font-black tracking-tight text-slate-900 flex items-center gap-3">
            <TrendingDown className="w-9 h-9 text-amber-500" />
            Credit Deduct History &amp; App Analytics
          </h1>
          <p className="text-slate-500 font-medium mt-2 max-w-2xl text-sm leading-relaxed">
            Monitor granular credit expenditures across all UPSC features, inspect user consumption profiles, and evaluate platform adoption analytics.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={fetchData}
            disabled={isLoading}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 font-bold text-sm hover:bg-slate-50 hover:border-slate-300 transition-all shadow-xs disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin text-amber-500" : ""}`} />
            Refresh Telemetry
          </button>
        </div>
      </div>

      {isLoading && !data ? (
        <div className="flex flex-col items-center justify-center py-32 text-slate-400">
          <Loader2 className="w-10 h-10 animate-spin text-amber-500 mb-4" />
          <p className="font-bold tracking-widest uppercase text-xs text-slate-500">Aggregating Credit Expenditure Records...</p>
        </div>
      ) : (
        <>
          {/* Top Metric Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs hover:border-amber-300 transition-all">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Total Credits Burned</span>
                <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-100 flex items-center justify-center text-amber-600">
                  <Coins className="w-5 h-5" />
                </div>
              </div>
              <h3 className="text-3xl font-black text-slate-900 tracking-tight">
                {data?.summary.totalCreditsDeducted.toLocaleString() || 0}
                <span className="text-sm font-bold text-amber-600 ml-1.5">Cr</span>
              </h3>
              <p className="text-xs text-slate-500 mt-2 font-medium">Across all student actions</p>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs hover:border-indigo-300 transition-all">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Total AI Operations</span>
                <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600">
                  <Activity className="w-5 h-5" />
                </div>
              </div>
              <h3 className="text-3xl font-black text-slate-900 tracking-tight">
                {data?.summary.totalOperations.toLocaleString() || 0}
              </h3>
              <p className="text-xs text-slate-500 mt-2 font-medium">Individual feature invocations</p>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs hover:border-sky-300 transition-all">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Most Used Feature</span>
                <div className="w-10 h-10 rounded-xl bg-sky-50 border border-sky-100 flex items-center justify-center text-sky-600">
                  <ScanSearch className="w-5 h-5" />
                </div>
              </div>
              <h3 className="text-xl font-black text-slate-900 tracking-tight truncate" title={data?.summary.mostUsedFeature}>
                {data?.summary.mostUsedFeature || "None"}
              </h3>
              <p className="text-xs text-slate-500 mt-2 font-medium">Highest student engagement</p>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs hover:border-emerald-300 transition-all">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Active Students</span>
                <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600">
                  <Users className="w-5 h-5" />
                </div>
              </div>
              <h3 className="text-3xl font-black text-slate-900 tracking-tight">
                {data?.summary.uniqueActiveUsers.toLocaleString() || 0}
                <span className="text-xs font-bold text-slate-400 ml-1">/ {data?.summary.totalRegisteredUsers || 0}</span>
              </h3>
              <p className="text-xs text-slate-500 mt-2 font-medium">Have burned AI credits</p>
            </div>
          </div>

          {/* Navigation Tab Bar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
            <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200 max-w-fit">
              <button
                onClick={() => setActiveTab("analytics")}
                className={`flex items-center gap-2 px-5 py-2.5 rounded-lg font-bold text-xs md:text-sm transition-all ${
                  activeTab === "analytics"
                    ? "bg-white text-indigo-600 shadow-xs"
                    : "text-slate-500 hover:text-slate-900"
                }`}
              >
                <BarChart3 className="w-4 h-4" /> Feature Utilization Analytics
              </button>
              <button
                onClick={() => {
                  setActiveTab("stream");
                  setCurrentPage(1);
                }}
                className={`flex items-center gap-2 px-5 py-2.5 rounded-lg font-bold text-xs md:text-sm transition-all ${
                  activeTab === "stream"
                    ? "bg-white text-indigo-600 shadow-xs"
                    : "text-slate-500 hover:text-slate-900"
                }`}
              >
                <Clock className="w-4 h-4" /> Live Deductions Stream
                <span className="px-2 py-0.5 rounded-full text-[10px] bg-slate-100 font-black">
                  {filteredRecords.length}
                </span>
              </button>
              <button
                onClick={() => setActiveTab("users")}
                className={`flex items-center gap-2 px-5 py-2.5 rounded-lg font-bold text-xs md:text-sm transition-all ${
                  activeTab === "users"
                    ? "bg-white text-indigo-600 shadow-xs"
                    : "text-slate-500 hover:text-slate-900"
                }`}
              >
                <Users className="w-4 h-4" /> User Ledgers
                <span className="px-2 py-0.5 rounded-full text-[10px] bg-slate-100 font-black">
                  {filteredUserSummaries.length}
                </span>
              </button>
            </div>

            {/* Quick Filters */}
            <div className="flex flex-wrap items-center gap-2.5">
              {/* Subscription Tier Filter Pills */}
              <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-bold">
                <button
                  onClick={() => setTierFilter("all")}
                  className={`px-3 py-1.5 rounded-lg transition-all ${
                    tierFilter === "all" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  All Tiers
                </button>
                <button
                  onClick={() => setTierFilter("free")}
                  className={`px-3 py-1.5 rounded-lg transition-all ${
                    tierFilter === "free" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Free
                </button>
                <button
                  onClick={() => setTierFilter("pro")}
                  className={`px-3 py-1.5 rounded-lg transition-all ${
                    tierFilter === "pro" ? "bg-white text-indigo-700 shadow-xs" : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Pro
                </button>
                <button
                  onClick={() => setTierFilter("ultimate")}
                  className={`px-3 py-1.5 rounded-lg transition-all ${
                    tierFilter === "ultimate" ? "bg-white text-amber-700 shadow-xs" : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Ultimate
                </button>
              </div>

              {/* Feature Dropdown (for Stream view) */}
              {activeTab === "stream" && (
                <select
                  value={featureFilter}
                  onChange={(e) => {
                    setFeatureFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="bg-white border border-slate-200 text-xs font-bold text-slate-700 rounded-xl px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="all">All Features</option>
                  <option value="xray">X-Ray Reader</option>
                  <option value="doc_extract">Document & PDF Extract</option>
                  <option value="pdf_split">AI PDF Split</option>
                  <option value="mains">Mains Evaluation</option>
                  <option value="ai_mentor">AI Mentor</option>
                  <option value="mindmap">AI Mindmap</option>
                  <option value="rag_notes">RAG Notes</option>
                  <option value="notes_merge">Pipeline Merge</option>
                  <option value="mcq_gen">Prelims MCQ</option>
                  <option value="camera_ocr">Camera OCR</option>
                  <option value="url_scrape">Web URL Scraper</option>
                </select>
              )}

              {/* Search Bar */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search student, email, UID..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="pl-8 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-800 placeholder-slate-400 w-44 sm:w-56 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
          </div>

          {/* ========================================================================= */}
          {/* TAB 1: APP FEATURE ANALYTICS & UTILIZATION MATRIX */}
          {/* ========================================================================= */}
          {activeTab === "analytics" && (
            <div className="space-y-6">
              {/* Tier Consumption Distribution Banner */}
              <div className="bg-slate-900 text-white rounded-3xl p-6 md:p-8 shadow-xl relative overflow-hidden">
                <div className="absolute top-0 right-0 w-80 h-80 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 relative z-10">
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-widest text-indigo-400 bg-indigo-950/80 px-2.5 py-1 rounded-md border border-indigo-800/60">
                      Tier Burn Distribution
                    </span>
                    <h3 className="text-2xl font-black mt-2 tracking-tight">How Subscription Tiers Consume Credits</h3>
                    <p className="text-slate-400 text-xs md:text-sm mt-1 max-w-xl">
                      Breakdown of total credit burn between Free starter accounts, UPSC Pro subscribers, and Ultimate unlimited users.
                    </p>
                  </div>

                  <div className="grid grid-cols-3 gap-3 md:gap-4 shrink-0">
                    <div className="bg-slate-800/80 border border-slate-700/60 rounded-2xl p-4 text-center">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Free Tier</p>
                      <p className="text-xl md:text-2xl font-black text-white mt-1">
                        {data?.summary.tierVolume.free.credits.toLocaleString() || 0}
                        <span className="text-xs text-slate-400 font-bold ml-1">Cr</span>
                      </p>
                      <p className="text-[10px] text-slate-400 font-medium mt-1">
                        {data?.summary.tierVolume.free.ops || 0} runs
                      </p>
                    </div>

                    <div className="bg-slate-800/80 border border-indigo-500/40 rounded-2xl p-4 text-center">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-400">Pro Tier</p>
                      <p className="text-xl md:text-2xl font-black text-indigo-300 mt-1">
                        {data?.summary.tierVolume.pro.credits.toLocaleString() || 0}
                        <span className="text-xs text-indigo-400 font-bold ml-1">Cr</span>
                      </p>
                      <p className="text-[10px] text-indigo-300/80 font-medium mt-1">
                        {data?.summary.tierVolume.pro.ops || 0} runs
                      </p>
                    </div>

                    <div className="bg-slate-800/80 border border-amber-500/40 rounded-2xl p-4 text-center">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-amber-400">Ultimate Tier</p>
                      <p className="text-xl md:text-2xl font-black text-amber-300 mt-1">
                        {data?.summary.tierVolume.ultimate.credits.toLocaleString() || 0}
                        <span className="text-xs text-amber-400 font-bold ml-1">Cr</span>
                      </p>
                      <p className="text-[10px] text-amber-300/80 font-medium mt-1">
                        {data?.summary.tierVolume.ultimate.ops || 0} runs
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Comprehensive Feature Utilization Table */}
              <div className="bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-xs">
                <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
                  <div>
                    <h3 className="text-lg font-black text-slate-900 tracking-tight flex items-center gap-2">
                      <BarChart3 className="w-5 h-5 text-indigo-600" />
                      Feature Utilization &amp; Adoption Matrix
                    </h3>
                    <p className="text-xs text-slate-500 font-medium mt-0.5">
                      Ranked breakdown of each capability in PrepAssist, showing total executions, credits deducted, and student adoption.
                    </p>
                  </div>
                  <span className="text-xs font-bold text-slate-400">
                    {data?.featureAnalytics.length || 0} Features Mapped
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-100 text-[11px] font-bold text-slate-400 uppercase tracking-widest">
                        <th className="py-4 px-6 w-16 text-center">Rank</th>
                        <th className="py-4 px-6">UPSC Feature Name</th>
                        <th className="py-4 px-6 text-center">Cost / Run</th>
                        <th className="py-4 px-6 text-right">Times Used</th>
                        <th className="py-4 px-6 text-right">Credits Burned</th>
                        <th className="py-4 px-6 text-center">Unique Students</th>
                        <th className="py-4 px-6 text-center">Dominant Tier</th>
                        <th className="py-4 px-6 w-44">App Usage Share</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm font-medium">
                      {data?.featureAnalytics.map((feat, index) => (
                        <tr key={feat.categoryKey} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-4 px-6 text-center font-mono font-black text-slate-400 text-xs">
                            #{index + 1}
                          </td>
                          <td className="py-4 px-6">
                            <div>
                              <p className="font-bold text-slate-900 text-sm leading-tight">{feat.displayName}</p>
                              <p className="text-[11px] text-slate-400 font-mono mt-0.5">{feat.categoryKey}</p>
                            </div>
                          </td>
                          <td className="py-4 px-6 text-center">
                            <span className="inline-block px-2.5 py-1 rounded-md text-xs font-black bg-slate-100 text-slate-700 border border-slate-200">
                              {feat.standardCost} Cr
                            </span>
                          </td>
                          <td className="py-4 px-6 text-right font-black text-slate-800">
                            {feat.totalCalls.toLocaleString()}
                          </td>
                          <td className="py-4 px-6 text-right">
                            <span className="font-black text-amber-600 text-sm">
                              {feat.totalCredits.toLocaleString()} Cr
                            </span>
                          </td>
                          <td className="py-4 px-6 text-center">
                            <span className="inline-flex items-center gap-1 font-bold text-slate-600 text-xs bg-slate-100 px-2.5 py-1 rounded-lg">
                              <Users className="w-3 h-3 text-slate-400" /> {feat.uniqueUsersCount}
                            </span>
                          </td>
                          <td className="py-4 px-6 text-center">
                            {getTierBadge(feat.dominantTier)}
                          </td>
                          <td className="py-4 px-6">
                            <div className="space-y-1">
                              <div className="flex justify-between text-[11px] font-bold text-slate-500">
                                <span>{feat.percentageOfTotalCalls}%</span>
                                <span>{feat.percentageOfTotalCredits}% Cr</span>
                              </div>
                              <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                                <div
                                  className="bg-indigo-600 h-full rounded-full transition-all duration-500"
                                  style={{ width: `${Math.min(100, Math.max(4, feat.percentageOfTotalCalls))}%` }}
                                />
                              </div>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 2: LIVE CREDIT DEDUCTION STREAM */}
          {/* ========================================================================= */}
          {activeTab === "stream" && (
            <div className="bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-xs">
              <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
                <div>
                  <h3 className="text-lg font-black text-slate-900 tracking-tight flex items-center gap-2">
                    <Clock className="w-5 h-5 text-amber-500" />
                    Chronological Credit Deductions Stream
                  </h3>
                  <p className="text-xs text-slate-500 font-medium mt-0.5">
                    Click any student name to inspect their full profile, lifetime expenditure, and feature usage.
                  </p>
                </div>
                <span className="text-xs font-bold text-slate-400">
                  {filteredRecords.length} Events Logged
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-100 text-[11px] font-bold text-slate-400 uppercase tracking-widest">
                      <th className="py-4 px-6">Student Identity</th>
                      <th className="py-4 px-6 text-center">Subscription Tier</th>
                      <th className="py-4 px-6">UPSC Feature Executed</th>
                      <th className="py-4 px-6 text-center">Credits Deducted</th>
                      <th className="py-4 px-6 text-right">Timestamp</th>
                      <th className="py-4 px-6 text-center w-28">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm font-medium">
                    {paginatedRecords.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-16 text-center text-slate-400">
                          <Coins className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                          <p className="font-bold text-sm">No credit deduction records match your filters.</p>
                        </td>
                      </tr>
                    ) : (
                      paginatedRecords.map((rec) => (
                        <tr
                          key={rec.id}
                          className="hover:bg-slate-50/70 transition-colors group cursor-pointer"
                          onClick={() => handleOpenUserModal(rec.userId)}
                        >
                          <td className="py-4 px-6">
                            <div>
                              <p className="font-bold text-slate-900 text-sm group-hover:text-indigo-600 transition-colors">
                                {rec.fullName}
                              </p>
                              <p className="text-xs text-slate-500 font-mono mt-0.5">{rec.email}</p>
                              <div className="flex items-center gap-1.5 mt-1 font-mono text-[10px] text-slate-400">
                                <span>UID: {rec.userId.substring(0, 10)}...</span>
                                <button
                                  onClick={(e) => handleCopy(rec.userId, e)}
                                  className="hover:text-slate-700 transition-colors"
                                  title="Copy User ID"
                                >
                                  {copiedId === rec.userId ? (
                                    <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                                  ) : (
                                    <Copy className="w-3 h-3" />
                                  )}
                                </button>
                              </div>
                            </div>
                          </td>
                          <td className="py-4 px-6 text-center">
                            {getTierBadge(rec.tier)}
                          </td>
                          <td className="py-4 px-6">
                            <div>
                              <p className="font-bold text-slate-800 text-sm leading-tight">
                                {rec.featureName}
                              </p>
                              {rec.categoryDisplayName && rec.featureName && rec.categoryDisplayName.toLowerCase() !== rec.featureName.toLowerCase() && (
                                <span className="text-[10px] text-slate-400 uppercase font-black tracking-wider">
                                  {rec.categoryDisplayName}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-4 px-6 text-center">
                            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-black bg-rose-50 text-rose-700 border border-rose-200">
                              -{rec.cost} Cr
                            </span>
                          </td>
                          <td className="py-4 px-6 text-right whitespace-nowrap">
                            <p className="text-xs font-bold text-slate-700">{rec.formattedDate}</p>
                            <p className="text-[11px] text-slate-400 font-medium">{rec.formattedTime}</p>
                          </td>
                          <td className="py-4 px-6 text-center" onClick={(e) => e.stopPropagation()}>
                            <button
                              onClick={() => handleOpenUserModal(rec.userId)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 bg-slate-100 hover:bg-indigo-50 hover:text-indigo-600 text-slate-600 rounded-lg text-xs font-bold transition-colors"
                            >
                              <Info className="w-3.5 h-3.5" /> Details
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              {filteredRecords.length > itemsPerPage && (
                <div className="p-4 border-t border-slate-100 flex items-center justify-between bg-slate-50/50">
                  <p className="text-xs text-slate-500 font-medium">
                    Showing {(currentPage - 1) * itemsPerPage + 1} to{" "}
                    {Math.min(currentPage * itemsPerPage, filteredRecords.length)} of {filteredRecords.length} records
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      disabled={currentPage === 1}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 bg-white hover:bg-slate-50 disabled:opacity-50"
                    >
                      Previous
                    </button>
                    <span className="text-xs font-bold text-slate-600 px-2">Page {currentPage}</span>
                    <button
                      onClick={() => setCurrentPage((p) => p + 1)}
                      disabled={currentPage * itemsPerPage >= filteredRecords.length}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 bg-white hover:bg-slate-50 disabled:opacity-50"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 3: USER CREDIT LEDGERS */}
          {/* ========================================================================= */}
          {activeTab === "users" && (
            <div className="bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-xs">
              <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
                <div>
                  <h3 className="text-lg font-black text-slate-900 tracking-tight flex items-center gap-2">
                    <Users className="w-5 h-5 text-indigo-600" />
                    Student Account Consumption Roll-Up
                  </h3>
                  <p className="text-xs text-slate-500 font-medium mt-0.5">
                    Aggregated credit expenditures grouped per individual student account.
                  </p>
                </div>
                <span className="text-xs font-bold text-slate-400">
                  {filteredUserSummaries.length} Students
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-100 text-[11px] font-bold text-slate-400 uppercase tracking-widest">
                      <th className="py-4 px-6">Student Details</th>
                      <th className="py-4 px-6 text-center">Subscription Tier</th>
                      <th className="py-4 px-6 text-right">Available Balance</th>
                      <th className="py-4 px-6 text-right">Lifetime Burned</th>
                      <th className="py-4 px-6 text-center">Total Invocations</th>
                      <th className="py-4 px-6 text-center w-36">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm font-medium">
                    {filteredUserSummaries.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-16 text-center text-slate-400">
                          <Users className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                          <p className="font-bold text-sm">No student accounts found.</p>
                        </td>
                      </tr>
                    ) : (
                      filteredUserSummaries.map((u) => (
                        <tr
                          key={u.userId}
                          className="hover:bg-slate-50/70 transition-colors group cursor-pointer"
                          onClick={() => setSelectedUser(u)}
                        >
                          <td className="py-4 px-6">
                            <div>
                              <p className="font-bold text-slate-900 text-sm group-hover:text-indigo-600 transition-colors">
                                {u.fullName}
                              </p>
                              <p className="text-xs text-slate-500 font-mono mt-0.5">{u.email}</p>
                              <p className="text-[11px] text-slate-400 mt-0.5">{u.phoneNumber}</p>
                            </div>
                          </td>
                          <td className="py-4 px-6 text-center">
                            {getTierBadge(u.tier)}
                          </td>
                          <td className="py-4 px-6 text-right">
                            <span className="font-bold text-emerald-600 text-sm">
                              {u.creditsRemaining} Cr
                            </span>
                          </td>
                          <td className="py-4 px-6 text-right">
                            <span className="font-black text-rose-600 text-sm">
                              {u.totalCreditsSpent} Cr
                            </span>
                          </td>
                          <td className="py-4 px-6 text-center">
                            <span className="inline-block px-2.5 py-1 rounded-md text-xs font-bold bg-slate-100 text-slate-700">
                              {u.totalDeductionsCount} runs
                            </span>
                          </td>
                          <td className="py-4 px-6 text-center" onClick={(e) => e.stopPropagation()}>
                            <button
                              onClick={() => setSelectedUser(u)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-slate-900 hover:bg-indigo-600 text-white rounded-xl text-xs font-bold transition-colors shadow-xs"
                            >
                              <Info className="w-3.5 h-3.5" /> Full Details
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* ========================================================================= */}
      {/* USER DETAIL POPUP MODAL */}
      {/* ========================================================================= */}
      {selectedUser && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => setSelectedUser(null)} />
          <div className="relative bg-white rounded-3xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="p-6 border-b border-slate-100 flex items-start justify-between bg-slate-50/70">
              <div>
                <div className="flex items-center gap-3 mb-2">
                  <h2 className="text-2xl font-black text-slate-900">{selectedUser.fullName}</h2>
                  {getTierBadge(selectedUser.tier)}
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-slate-500">
                  <span>{selectedUser.email}</span>
                  <span className="w-1 h-1 rounded-full bg-slate-300" />
                  <span>{selectedUser.phoneNumber}</span>
                  <span className="w-1 h-1 rounded-full bg-slate-300" />
                  <span className="font-mono text-slate-400">UID: {selectedUser.userId}</span>
                  <button
                    onClick={() => handleCopy(selectedUser.userId)}
                    className="p-1 hover:bg-slate-200 rounded transition-colors"
                    title="Copy User ID"
                  >
                    {copiedId === selectedUser.userId ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-slate-400" />
                    )}
                  </button>
                </div>
              </div>
              <button
                onClick={() => setSelectedUser(null)}
                className="p-2 bg-white border border-slate-200 rounded-full hover:bg-slate-50 text-slate-400 transition-colors"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            {/* Quick Wallet Health Stats */}
            <div className="grid grid-cols-3 gap-4 p-6 bg-white border-b border-slate-100">
              <div className="p-4 rounded-2xl bg-emerald-50/50 border border-emerald-100/60">
                <p className="text-[10px] font-black uppercase tracking-wider text-emerald-500 mb-1">
                  Available Credits
                </p>
                <p className="text-2xl font-black text-emerald-700">{selectedUser.creditsRemaining} Cr</p>
              </div>

              <div className="p-4 rounded-2xl bg-rose-50/50 border border-rose-100/60">
                <p className="text-[10px] font-black uppercase tracking-wider text-rose-500 mb-1">
                  Lifetime Credits Burned
                </p>
                <p className="text-2xl font-black text-rose-700">{selectedUser.totalCreditsSpent} Cr</p>
              </div>

              <div className="p-4 rounded-2xl bg-indigo-50/50 border border-indigo-100/60">
                <p className="text-[10px] font-black uppercase tracking-wider text-indigo-500 mb-1">
                  Total Operations
                </p>
                <p className="text-2xl font-black text-indigo-700">{selectedUser.totalDeductionsCount} runs</p>
              </div>
            </div>

            {/* User Feature Breakdown Chips */}
            <div className="p-6 bg-slate-50/40 border-b border-slate-100">
              <h4 className="text-xs font-black uppercase tracking-wider text-slate-400 mb-3">
                Features Used by This Student
              </h4>
              <div className="flex flex-wrap gap-2.5">
                {Object.keys(selectedUser.featuresUsed).length === 0 ? (
                  <p className="text-xs text-slate-400 font-medium">No recorded feature usage yet.</p>
                ) : (
                  Object.entries(selectedUser.featuresUsed).map(([featName, stat]) => (
                    <div
                      key={featName}
                      className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 shadow-2xs flex items-center gap-2 text-xs"
                    >
                      <span className="font-bold text-slate-800">{featName}</span>
                      <span className="bg-slate-100 px-1.5 py-0.5 rounded text-[10px] font-black text-slate-600">
                        {stat.calls}x
                      </span>
                      <span className="text-rose-600 font-black text-[11px]">-{stat.credits} Cr</span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Itemized Deduction History */}
            <div className="flex-1 overflow-y-auto p-6 bg-white">
              <h4 className="text-xs font-black uppercase tracking-wider text-slate-400 mb-3">
                Complete Itemized Deduction Log
              </h4>

              {selectedUser.deductions.length === 0 ? (
                <div className="p-8 text-center text-slate-400 border-2 border-dashed border-slate-200 rounded-2xl">
                  No credit deductions found for this student.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {selectedUser.deductions.map((d) => (
                    <div
                      key={d.id}
                      className="flex items-center justify-between p-3.5 bg-slate-50 border border-slate-150 rounded-xl hover:border-slate-300 transition-colors"
                    >
                      <div>
                        <p className="font-bold text-slate-900 text-sm">{d.featureName}</p>
                        <p className="text-[11px] text-slate-400 font-medium">
                          {d.formattedDate} at {d.formattedTime}
                        </p>
                      </div>

                      <div className="text-right">
                        <span className="px-2.5 py-1 rounded-lg text-xs font-black bg-rose-50 text-rose-700 border border-rose-200">
                          -{d.cost} Credits
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
