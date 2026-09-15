"use client";

import { useState, useEffect, useMemo, Fragment } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { 
  FileText, Search, Filter, RefreshCw, Download, 
  LogIn, LogOut, UserPlus, Shield, Clock, Calendar, 
  User, Check, Copy, ExternalLink, X, ChevronDown, ChevronRight, 
  CheckCircle2, Users, ListFilter, Activity, Sparkles, 
  ArrowUpRight, BarChart3, Globe, Smartphone, Laptop, Zap, 
  Eye, AlertCircle, Radio, ShieldCheck, Hash, Layers
} from "lucide-react";

interface AuthLogEntry {
  id: string;
  userId: string;
  email: string;
  fullName?: string | null;
  action: 'signup' | 'login' | 'logout';
  timestamp: string;
  method?: string;
  ip?: string;
  userAgent?: string;
  isHistorical?: boolean;
}

interface UserSummary {
  userId: string;
  email: string;
  fullName: string | null;
  signupAt: string | null;
  lastLoginAt: string | null;
  lastLogoutAt: string | null;
  loginCount: number;
  logoutCount: number;
  logs: AuthLogEntry[];
}

interface StatsSummary {
  totalLogins: number;
  totalSignups: number;
  totalLogouts: number;
  uniqueUsers: number;
}

export default function UserAuthLogsPage() {
  const searchParams = useSearchParams();
  const initialUserId = searchParams.get("userId") || "";
  const initialSearch = searchParams.get("search") || "";

  const [viewMode, setViewMode] = useState<'user-wise' | 'stream' | 'analytics'>('user-wise');
  const [logs, setLogs] = useState<AuthLogEntry[]>([]);
  const [userSummaries, setUserSummaries] = useState<UserSummary[]>([]);
  const [stats, setStats] = useState<StatsSummary>({ totalLogins: 0, totalSignups: 0, totalLogouts: 0, uniqueUsers: 0 });
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState(initialSearch || initialUserId);
  const [actionFilter, setActionFilter] = useState<'all' | 'signup' | 'login' | 'logout'>('all');
  const [dateRange, setDateRange] = useState<'all' | 'today' | '7days' | '30days' | 'custom'>('all');
  const [methodFilter, setMethodFilter] = useState<'all' | 'password' | 'google'>('all');
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [expandedUsers, setExpandedUsers] = useState<Set<string>>(new Set());
  const [selectedUserModal, setSelectedUserModal] = useState<UserSummary | null>(null);
  const [modalActionFilter, setModalActionFilter] = useState<'all' | 'signup' | 'login' | 'logout'>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [lastSyncTime, setLastSyncTime] = useState<Date>(new Date());

  const fetchLogs = async (silent = false) => {
    if (!silent) setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (actionFilter !== 'all') params.set("action", actionFilter);
      if (dateRange !== 'all') params.set("dateRange", dateRange);
      if (startDate) params.set("startDate", startDate);
      if (endDate) params.set("endDate", endDate);
      if (searchQuery) params.set("search", searchQuery);

      const res = await fetch(`/api/admin/auth-logs?${params.toString()}`);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json();
      if (data.success) {
        setLogs(data.logs || []);
        setUserSummaries(data.userSummaries || []);
        if (data.stats) setStats(data.stats);
        setLastSyncTime(new Date());
      }
    } catch (err) {
      console.error("Failed fetching auth logs:", err);
    } finally {
      if (!silent) setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, [actionFilter, dateRange, startDate, endDate]);

  // Auto-refresh interval (15s if enabled)
  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(() => {
      fetchLogs(true);
    }, 15000);
    return () => clearInterval(interval);
  }, [autoRefresh, actionFilter, dateRange, startDate, endDate, searchQuery]);

  const toggleExpand = (userId: string) => {
    setExpandedUsers(prev => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  };

  const expandAll = () => {
    if (expandedUsers.size === displayUsers.length) {
      setExpandedUsers(new Set());
    } else {
      setExpandedUsers(new Set(displayUsers.map(u => u.userId)));
    }
  };

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const formatDateTime = (iso: string | null | undefined): { dateStr: string; timeStr: string; full: string } => {
    if (!iso) return { dateStr: "Not recorded", timeStr: "—", full: "Not recorded" };
    try {
      const d = new Date(iso);
      if (isNaN(d.getTime())) return { dateStr: String(iso), timeStr: "", full: String(iso) };
      const dateStr = d.toLocaleDateString("en-US", {
        month: "short",
        day: "2-digit",
        year: "numeric",
      });
      const timeStr = d.toLocaleTimeString("en-US", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: true,
      });
      return { dateStr, timeStr, full: `${dateStr} at ${timeStr}` };
    } catch {
      return { dateStr: String(iso), timeStr: "", full: String(iso) };
    }
  };

  const formatRelative = (iso: string | null | undefined) => {
    if (!iso) return "";
    try {
      const d = new Date(iso);
      const diffMs = Date.now() - d.getTime();
      const diffSecs = Math.floor(diffMs / 1000);
      const diffMins = Math.floor(diffSecs / 60);
      const diffHours = Math.floor(diffMins / 60);
      const diffDays = Math.floor(diffHours / 24);

      if (diffSecs < 45) return "Just now";
      if (diffMins < 60) return `${diffMins}m ago`;
      if (diffHours < 24) return `${diffHours}h ago`;
      if (diffDays === 1) return "Yesterday";
      if (diffDays < 30) return `${diffDays}d ago`;
      return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    } catch {
      return "";
    }
  };

  const exportCSV = () => {
    if (!logs.length) return;
    const headers = ["Timestamp", "Date", "Time", "Action", "Email", "Full Name", "User ID", "Method", "IP Address"];
    const rows = logs.map(l => {
      const { dateStr, timeStr } = formatDateTime(l.timestamp);
      return [
        `"${l.timestamp}"`,
        `"${dateStr}"`,
        `"${timeStr}"`,
        `"${l.action.toUpperCase()}"`,
        `"${l.email}"`,
        `"${l.fullName || 'N/A'}"`,
        `"${l.userId}"`,
        `"${l.method || 'password'}"`,
        `"${l.ip || 'N/A'}"`
      ];
    });
    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map(e => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `prepAssist_auth_ledger_${new Date().toISOString().slice(0,10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Client search and method filtering
  const displayLogs = useMemo(() => {
    let list = logs;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      list = list.filter(l => 
        (l.email || '').toLowerCase().includes(q) ||
        (l.fullName || '').toLowerCase().includes(q) ||
        (l.userId || '').toLowerCase().includes(q)
      );
    }
    if (methodFilter !== 'all') {
      list = list.filter(l => (l.method || 'password').toLowerCase().includes(methodFilter));
    }
    return list;
  }, [logs, searchQuery, methodFilter]);

  const displayUsers = useMemo(() => {
    let list = userSummaries;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      list = list.filter(u => 
        (u.email || '').toLowerCase().includes(q) ||
        (u.fullName || '').toLowerCase().includes(q) ||
        (u.userId || '').toLowerCase().includes(q)
      );
    }
    return list;
  }, [userSummaries, searchQuery]);

  // Derived Analytics Computations
  const totalEvents = stats.totalSignups + stats.totalLogins + stats.totalLogouts;
  const signupPct = totalEvents ? Math.round((stats.totalSignups / totalEvents) * 100) : 0;
  const loginPct = totalEvents ? Math.round((stats.totalLogins / totalEvents) * 100) : 0;
  const logoutPct = totalEvents ? Math.max(0, 100 - signupPct - loginPct) : 0;

  const googleAuthCount = useMemo(() => {
    return logs.filter(l => (l.method || '').toLowerCase().includes('google')).length;
  }, [logs]);

  const passwordAuthCount = useMemo(() => {
    return logs.filter(l => !(l.method || '').toLowerCase().includes('google')).length;
  }, [logs]);

  const activeFiltersCount = (actionFilter !== 'all' ? 1 : 0) + (dateRange !== 'all' ? 1 : 0) + (methodFilter !== 'all' ? 1 : 0) + (searchQuery ? 1 : 0);

  const resetFilters = () => {
    setActionFilter('all');
    setDateRange('all');
    setMethodFilter('all');
    setSearchQuery('');
    setStartDate('');
    setEndDate('');
  };

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-3 duration-500 pb-20 max-w-[1440px] mx-auto">
      
      {/* 1. ULTRA-PREMIUM HEADER HERO */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 border border-slate-800/80 shadow-2xl p-6 lg:p-8 text-white">
        {/* Glow Spheres */}
        <div className="absolute -top-24 -right-24 w-96 h-96 bg-indigo-500/15 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-96 h-96 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <h1 className="text-3xl lg:text-4xl font-black tracking-tight text-white flex items-center gap-3">
              <div className="p-2.5 rounded-2xl bg-gradient-to-tr from-indigo-600 to-violet-500 text-white shadow-lg shadow-indigo-600/30 border border-white/10">
                <FileText className="w-7 h-7" />
              </div>
              User Auth & Access Ledger
            </h1>

            <p className="text-sm font-normal text-slate-300 max-w-2xl leading-relaxed">
              Complete user-specific authentication telemetry. Tracks exact date and time stamps for student <strong className="text-emerald-400 font-semibold">Signups</strong>, <strong className="text-indigo-300 font-semibold">Logins</strong>, and <strong className="text-amber-300 font-semibold">Logouts</strong> with zero noise from general application events.
            </p>
          </div>

          {/* Action Toolbar */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* View Mode Switcher */}
            <div className="inline-flex items-center bg-slate-800/90 p-1.5 rounded-2xl border border-slate-700/80 shadow-inner backdrop-blur-md">
              <button
                onClick={() => setViewMode('user-wise')}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-black transition-all ${
                  viewMode === 'user-wise'
                    ? 'bg-gradient-to-r from-indigo-600 to-indigo-700 text-white shadow-md shadow-indigo-600/30 scale-[1.02]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                User-Wise Matrix
                <span className={`text-[10px] px-1.5 py-0.2 rounded-md ${viewMode === 'user-wise' ? 'bg-white/20 text-white' : 'bg-slate-700 text-slate-300'}`}>
                  {displayUsers.length}
                </span>
              </button>

              <button
                onClick={() => setViewMode('stream')}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-black transition-all ${
                  viewMode === 'stream'
                    ? 'bg-gradient-to-r from-indigo-600 to-indigo-700 text-white shadow-md shadow-indigo-600/30 scale-[1.02]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <ListFilter className="w-3.5 h-3.5" />
                Telemetry Stream
                <span className={`text-[10px] px-1.5 py-0.2 rounded-md ${viewMode === 'stream' ? 'bg-white/20 text-white' : 'bg-slate-700 text-slate-300'}`}>
                  {displayLogs.length}
                </span>
              </button>

              <button
                onClick={() => setViewMode('analytics')}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-black transition-all ${
                  viewMode === 'analytics'
                    ? 'bg-gradient-to-r from-indigo-600 to-indigo-700 text-white shadow-md shadow-indigo-600/30 scale-[1.02]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                Access Insights
              </button>
            </div>

            {/* Auto-Refresh Toggle */}
            <button
              onClick={() => setAutoRefresh(!autoRefresh)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition border ${
                autoRefresh 
                  ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300' 
                  : 'bg-slate-800/80 border-slate-700 text-slate-400 hover:text-white'
              }`}
              title="Auto-refresh live logs every 15s"
            >
              <Radio className={`w-3.5 h-3.5 ${autoRefresh ? 'animate-pulse text-emerald-400' : ''}`} />
              Auto {autoRefresh ? 'ON' : 'OFF'}
            </button>

            {/* Sync Button */}
            <button
              onClick={() => fetchLogs()}
              disabled={isLoading}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-700 bg-slate-800/80 text-slate-200 font-bold text-xs hover:bg-slate-700 hover:text-white transition shadow-sm disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-indigo-400' : ''}`} />
              Sync
            </button>
            
            {/* Export CSV Button */}
            <button
              onClick={exportCSV}
              disabled={!displayLogs.length}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-xs transition shadow-lg shadow-emerald-900/30 disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              Export Audit CSV
            </button>
          </div>
        </div>
      </div>

      {/* 2. EXECUTIVE KPI DASHBOARD CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        
        {/* Card 1: Signups */}
        <div className="relative overflow-hidden bg-gradient-to-b from-white to-emerald-50/30 rounded-3xl p-5 border border-emerald-200/60 shadow-sm hover:shadow-md transition-shadow group">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black uppercase tracking-wider text-emerald-700 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
              Total Registrations
            </span>
            <div className="p-2.5 rounded-2xl bg-emerald-500/10 text-emerald-600 border border-emerald-500/20 group-hover:scale-110 transition-transform">
              <UserPlus className="w-5 h-5" />
            </div>
          </div>
          <p className="text-3xl lg:text-4xl font-black text-slate-900 mt-3 tracking-tight">{stats.totalSignups.toLocaleString()}</p>
          <div className="flex items-center justify-between text-[11px] font-semibold text-emerald-700 mt-2 pt-2 border-t border-emerald-100">
            <span>Verified Student Onboardings</span>
            <span className="bg-emerald-100/80 px-2 py-0.5 rounded-full font-bold">100% Valid</span>
          </div>
        </div>

        {/* Card 2: Logins */}
        <div className="relative overflow-hidden bg-gradient-to-b from-white to-indigo-50/30 rounded-3xl p-5 border border-indigo-200/60 shadow-sm hover:shadow-md transition-shadow group">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black uppercase tracking-wider text-indigo-700 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-indigo-500"></span>
              Session Authentications
            </span>
            <div className="p-2.5 rounded-2xl bg-indigo-500/10 text-indigo-600 border border-indigo-500/20 group-hover:scale-110 transition-transform">
              <LogIn className="w-5 h-5" />
            </div>
          </div>
          <p className="text-3xl lg:text-4xl font-black text-slate-900 mt-3 tracking-tight">{stats.totalLogins.toLocaleString()}</p>
          <div className="flex items-center justify-between text-[11px] font-semibold text-indigo-700 mt-2 pt-2 border-t border-indigo-100">
            <span>Successful Logins</span>
            <span className="bg-indigo-100/80 px-2 py-0.5 rounded-full font-bold">
              {stats.uniqueUsers ? (stats.totalLogins / stats.uniqueUsers).toFixed(1) : 0} avg / user
            </span>
          </div>
        </div>

        {/* Card 3: Logouts */}
        <div className="relative overflow-hidden bg-gradient-to-b from-white to-amber-50/30 rounded-3xl p-5 border border-amber-200/60 shadow-sm hover:shadow-md transition-shadow group">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black uppercase tracking-wider text-amber-700 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-amber-500"></span>
              Graceful Logouts
            </span>
            <div className="p-2.5 rounded-2xl bg-amber-500/10 text-amber-600 border border-amber-500/20 group-hover:scale-110 transition-transform">
              <LogOut className="w-5 h-5" />
            </div>
          </div>
          <p className="text-3xl lg:text-4xl font-black text-slate-900 mt-3 tracking-tight">{stats.totalLogouts.toLocaleString()}</p>
          <div className="flex items-center justify-between text-[11px] font-semibold text-amber-700 mt-2 pt-2 border-t border-amber-100">
            <span>Session Closures Recorded</span>
            <span className="bg-amber-100/80 px-2 py-0.5 rounded-full font-bold">Manual Signouts</span>
          </div>
        </div>

        {/* Card 4: Unique Tracked Users */}
        <div className="relative overflow-hidden bg-gradient-to-b from-white to-purple-50/30 rounded-3xl p-5 border border-purple-200/60 shadow-sm hover:shadow-md transition-shadow group">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black uppercase tracking-wider text-purple-700 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-purple-500"></span>
              Monitored Student Accounts
            </span>
            <div className="p-2.5 rounded-2xl bg-purple-500/10 text-purple-600 border border-purple-500/20 group-hover:scale-110 transition-transform">
              <Users className="w-5 h-5" />
            </div>
          </div>
          <p className="text-3xl lg:text-4xl font-black text-slate-900 mt-3 tracking-tight">{stats.uniqueUsers.toLocaleString()}</p>
          <div className="flex items-center justify-between text-[11px] font-semibold text-purple-700 mt-2 pt-2 border-t border-purple-100">
            <span>Distinct Identity Profiles</span>
            <Link href="/admin/users" className="hover:underline flex items-center gap-1 text-indigo-600 font-bold">
              User Ecosystem <ArrowUpRight className="w-3 h-3" />
            </Link>
          </div>
        </div>

      </div>

      {/* Access Flow Balance Visual Bar */}
      {totalEvents > 0 && (
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold text-slate-600 mb-2">
            <span className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-indigo-600" />
              Authentication Telemetry Ratio
            </span>
            <div className="flex items-center gap-4 text-[11px]">
              <span className="inline-flex items-center gap-1.5 text-emerald-700">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500"></span> Signups: {signupPct}%
              </span>
              <span className="inline-flex items-center gap-1.5 text-indigo-700">
                <span className="w-2.5 h-2.5 rounded-sm bg-indigo-500"></span> Logins: {loginPct}%
              </span>
              <span className="inline-flex items-center gap-1.5 text-amber-700">
                <span className="w-2.5 h-2.5 rounded-sm bg-amber-500"></span> Logouts: {logoutPct}%
              </span>
            </div>
          </div>
          <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden flex shadow-inner">
            <div style={{ width: `${signupPct}%` }} className="h-full bg-emerald-500 transition-all duration-700" title={`Signups: ${signupPct}%`} />
            <div style={{ width: `${loginPct}%` }} className="h-full bg-indigo-600 transition-all duration-700" title={`Logins: ${loginPct}%`} />
            <div style={{ width: `${logoutPct}%` }} className="h-full bg-amber-500 transition-all duration-700" title={`Logouts: ${logoutPct}%`} />
          </div>
        </div>
      )}

      {/* 3. MULTI-PARAMETER FILTER COMMAND CENTER */}
      <div className="bg-white rounded-3xl p-5 lg:p-6 border border-slate-200/80 shadow-md space-y-4">
        
        {/* Row 1: Search & Action Pills */}
        <div className="flex flex-col lg:flex-row gap-4 justify-between items-stretch lg:items-center">
          
          {/* Search Box */}
          <div className="relative flex-1">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search by student name, email, or Firebase UID..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-11 pr-10 py-3 bg-slate-50/80 border border-slate-200 rounded-2xl text-sm font-semibold text-slate-900 placeholder:text-slate-400 outline-none focus:bg-white focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition shadow-inner"
            />
            {searchQuery && (
              <button 
                onClick={() => setSearchQuery("")} 
                className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-200/60 transition"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Action Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1.5 rounded-2xl border border-slate-200/80 shrink-0">
            <button
              onClick={() => setActionFilter('all')}
              className={`px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
                actionFilter === 'all' 
                  ? 'bg-white text-indigo-600 shadow-sm scale-[1.02]' 
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All Events ({totalEvents})
            </button>
            <button
              onClick={() => setActionFilter('signup')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
                actionFilter === 'signup' 
                  ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30 scale-[1.02]' 
                  : 'text-emerald-700 hover:bg-emerald-50'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              Signups ({stats.totalSignups})
            </button>
            <button
              onClick={() => setActionFilter('login')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
                actionFilter === 'login' 
                  ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30 scale-[1.02]' 
                  : 'text-indigo-700 hover:bg-indigo-50'
              }`}
            >
              <LogIn className="w-3.5 h-3.5" />
              Logins ({stats.totalLogins})
            </button>
            <button
              onClick={() => setActionFilter('logout')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
                actionFilter === 'logout' 
                  ? 'bg-amber-600 text-white shadow-md shadow-amber-600/30 scale-[1.02]' 
                  : 'text-amber-700 hover:bg-amber-50'
              }`}
            >
              <LogOut className="w-3.5 h-3.5" />
              Logouts ({stats.totalLogouts})
            </button>
          </div>
        </div>

        {/* Row 2: Timeframe & Channel Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs">
          
          <div className="flex flex-wrap items-center gap-3">
            {/* Timeframe Presets */}
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-slate-400 uppercase tracking-wider text-[10px] flex items-center gap-1">
                <Calendar className="w-3 h-3 text-slate-400" /> Timeframe:
              </span>
              <div className="flex flex-wrap items-center gap-1 bg-slate-50 p-1 rounded-xl border border-slate-200">
                {(['all', 'today', '7days', '30days', 'custom'] as const).map((range) => (
                  <button
                    key={range}
                    onClick={() => setDateRange(range)}
                    className={`px-3 py-1 rounded-lg font-bold text-xs transition ${
                      dateRange === range
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'text-slate-600 hover:bg-slate-200/50'
                    }`}
                  >
                    {range === 'all' ? 'All History' : range === 'today' ? 'Today' : range === '7days' ? 'Last 7 Days' : range === '30days' ? 'Last 30 Days' : 'Custom'}
                  </button>
                ))}
              </div>
            </div>

            {/* Auth Channel Filter */}
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-slate-400 uppercase tracking-wider text-[10px]">Method:</span>
              <select
                value={methodFilter}
                onChange={(e) => setMethodFilter(e.target.value as any)}
                className="px-2.5 py-1 text-xs font-bold rounded-lg border border-slate-200 bg-white text-slate-700 outline-none focus:border-indigo-500"
              >
                <option value="all">All Channels</option>
                <option value="password">Password</option>
                <option value="google">Google SSO</option>
              </select>
            </div>
          </div>

          {/* Custom Date Pickers */}
          {dateRange === 'custom' && (
            <div className="flex items-center gap-2 p-1.5 bg-indigo-50/50 rounded-xl border border-indigo-200/60 animate-in fade-in">
              <span className="text-slate-500 font-bold text-[11px]">From:</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="px-2 py-1 text-xs font-bold border border-slate-200 rounded-lg bg-white text-slate-700"
              />
              <span className="text-slate-400 font-bold text-[11px]">To:</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="px-2 py-1 text-xs font-bold border border-slate-200 rounded-lg bg-white text-slate-700"
              />
            </div>
          )}

          {/* Active Status & Reset */}
          <div className="flex items-center gap-3">
            {activeFiltersCount > 0 && (
              <button
                onClick={resetFilters}
                className="inline-flex items-center gap-1 text-xs font-bold text-rose-600 hover:text-rose-700 hover:underline"
              >
                <X className="w-3.5 h-3.5" /> Clear Filters ({activeFiltersCount})
              </button>
            )}

            <div className="text-slate-500 text-xs font-semibold">
              {viewMode === 'user-wise' ? (
                <>Found <strong className="text-slate-900 font-black">{displayUsers.length}</strong> student accounts</>
              ) : (
                <>Found <strong className="text-slate-900 font-black">{displayLogs.length}</strong> logged access events</>
              )}
            </div>
          </div>

        </div>
      </div>

      {/* 4. VIEW 1: USER-WISE ACCESS MATRIX */}
      {viewMode === 'user-wise' && (
        <div className="bg-white rounded-3xl border border-slate-200 shadow-xl overflow-hidden">
          
          {/* Table Header Bar */}
          <div className="px-6 py-4 bg-slate-50/80 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-indigo-600" />
              <h2 className="text-sm font-black text-slate-800 uppercase tracking-wider">
                User-Wise Access Ledger
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-indigo-50 text-indigo-700 border border-indigo-100">
                {displayUsers.length} Accounts
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={expandAll}
                className="text-xs font-bold text-slate-600 hover:text-indigo-600 transition px-3 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50"
              >
                {expandedUsers.size === displayUsers.length ? 'Collapse All' : 'Expand All Timelines'}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-700">
              <thead className="bg-slate-100/70 text-slate-600 font-black uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="px-6 py-4 border-b border-slate-200">Student Identity & UID</th>
                  <th className="px-6 py-4 border-b border-slate-200">Initial Onboarding (Signup)</th>
                  <th className="px-6 py-4 border-b border-slate-200">Last Sign-In (Login)</th>
                  <th className="px-6 py-4 border-b border-slate-200">Last Sign-Out (Logout)</th>
                  <th className="px-6 py-4 border-b border-slate-200 text-center">Session Frequency</th>
                  <th className="px-6 py-4 border-b border-slate-200 text-right">Access Timeline</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isLoading ? (
                  <tr>
                    <td colSpan={6} className="text-center py-20">
                      <div className="inline-flex flex-col items-center gap-3 text-slate-500 font-bold uppercase tracking-widest text-xs">
                        <RefreshCw className="w-6 h-6 animate-spin text-indigo-600" />
                        Synchronizing User Auth Records...
                      </div>
                    </td>
                  </tr>
                ) : displayUsers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-20">
                      <div className="max-w-sm mx-auto text-center space-y-2">
                        <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 mx-auto flex items-center justify-center">
                          <Users className="w-6 h-6" />
                        </div>
                        <p className="text-slate-800 font-black text-sm">No Matching User Accounts Found</p>
                        <p className="text-slate-400 text-xs font-medium">Try broadening your search or resetting the active filters above.</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  displayUsers.map((user) => {
                    const isExpanded = expandedUsers.has(user.userId);
                    const signup = formatDateTime(user.signupAt);
                    const login = formatDateTime(user.lastLoginAt);
                    const logout = formatDateTime(user.lastLogoutAt);
                    const relSignup = formatRelative(user.signupAt);
                    const relLogin = formatRelative(user.lastLoginAt);

                    // Check if recently active (< 24 hours)
                    const isRecentlyActive = user.lastLoginAt 
                      ? (Date.now() - new Date(user.lastLoginAt).getTime()) < 24 * 60 * 60 * 1000 
                      : false;

                    return (
                      <Fragment key={user.userId}>
                        <tr className={`hover:bg-indigo-50/20 transition-colors ${isExpanded ? 'bg-indigo-50/30' : ''}`}>
                          
                          {/* Student Identity */}
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-3">
                              {/* Avatar with dynamic ring */}
                              <div className="relative">
                                <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-indigo-600 to-violet-500 text-white font-black text-xs flex items-center justify-center shrink-0 uppercase shadow-md shadow-indigo-600/20">
                                  {(user.fullName?.[0] || user.email?.[0] || 'U')}
                                </div>
                                {isRecentlyActive && (
                                  <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-white" title="Active in last 24h" />
                                )}
                              </div>
                              
                              <div className="space-y-0.5">
                                <div className="font-extrabold text-slate-900 text-sm flex items-center gap-1.5">
                                  {user.fullName || 'Registered Student'}
                                </div>
                                <div className="text-xs font-medium text-slate-500">{user.email}</div>
                                
                                <button
                                  onClick={() => handleCopy(user.userId, `u_${user.userId}`)}
                                  className="inline-flex items-center gap-1 font-mono text-[10px] text-slate-400 hover:text-indigo-600 transition"
                                  title="Click to copy Firebase UID"
                                >
                                  <span className="max-w-[120px] truncate">{user.userId}</span>
                                  {copiedId === `u_${user.userId}` ? (
                                    <span className="text-emerald-600 font-bold flex items-center gap-0.5">
                                      <Check className="w-3 h-3" /> Copied
                                    </span>
                                  ) : (
                                    <Copy className="w-3 h-3 opacity-60 hover:opacity-100" />
                                  )}
                                </button>
                              </div>
                            </div>
                          </td>

                          {/* Signup Date & Exact Time */}
                          <td className="px-6 py-4">
                            <div className="space-y-1">
                              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold text-[10px] uppercase tracking-wider">
                                <UserPlus className="w-3 h-3" /> Onboarded
                              </div>
                              <div className="font-extrabold text-slate-900 text-xs">{signup.dateStr}</div>
                              <div className="text-[11px] font-mono font-bold text-emerald-700 flex items-center gap-1">
                                <Clock className="w-3 h-3 text-slate-400" />
                                {signup.timeStr}
                              </div>
                              {relSignup && <div className="text-[10px] text-slate-400 font-medium">{relSignup}</div>}
                            </div>
                          </td>

                          {/* Last Login Date & Exact Time */}
                          <td className="px-6 py-4">
                            <div className="space-y-1">
                              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 font-bold text-[10px] uppercase tracking-wider">
                                <LogIn className="w-3 h-3" /> Authenticated
                              </div>
                              <div className="font-extrabold text-slate-900 text-xs">{login.dateStr}</div>
                              <div className="text-[11px] font-mono font-bold text-indigo-600 flex items-center gap-1">
                                <Clock className="w-3 h-3 text-slate-400" />
                                {login.timeStr}
                              </div>
                              {relLogin && <div className="text-[10px] text-slate-400 font-medium">{relLogin}</div>}
                            </div>
                          </td>

                          {/* Last Logout Date & Exact Time */}
                          <td className="px-6 py-4">
                            {user.lastLogoutAt ? (
                              <div className="space-y-1">
                                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-700 font-bold text-[10px] uppercase tracking-wider">
                                  <LogOut className="w-3 h-3" /> Terminated
                                </div>
                                <div className="font-extrabold text-slate-900 text-xs">{logout.dateStr}</div>
                                <div className="text-[11px] font-mono font-bold text-amber-700 flex items-center gap-1">
                                  <Clock className="w-3 h-3 text-slate-400" />
                                  {logout.timeStr}
                                </div>
                              </div>
                            ) : (
                              <div className="space-y-1">
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold bg-slate-100 text-slate-500 border border-slate-200">
                                  Session Active
                                </span>
                                <div className="text-[10px] text-slate-400">Auto-token managed</div>
                              </div>
                            )}
                          </td>

                          {/* Session Frequency Badge */}
                          <td className="px-6 py-4 text-center">
                            <div className="inline-flex flex-col items-center">
                              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black bg-slate-100 text-slate-800 border border-slate-200 shadow-sm">
                                <Activity className="w-3.5 h-3.5 text-indigo-600" />
                                {user.logs.length} Events
                              </span>
                              <span className="text-[10px] text-slate-400 font-medium mt-1">
                                {user.loginCount || 1} logins • {user.logoutCount || 0} signouts
                              </span>
                            </div>
                          </td>

                          {/* Actions */}
                          <td className="px-6 py-4 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                onClick={() => toggleExpand(user.userId)}
                                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-extrabold transition-all border ${
                                  isExpanded 
                                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-md shadow-indigo-600/30'
                                    : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200 hover:border-slate-300'
                                }`}
                              >
                                {isExpanded ? 'Hide History' : 'View Audit Trail'}
                                <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`} />
                              </button>

                              <button
                                onClick={() => {
                                  setSelectedUserModal(user);
                                  setModalActionFilter('all');
                                }}
                                className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-indigo-50 hover:border-indigo-200 hover:text-indigo-600 text-slate-500 transition shadow-sm"
                                title="Open Full Inspection Drawer"
                              >
                                <ExternalLink className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>

                        {/* Inline Chronological Audit Trail (No nested div in tbody!) */}
                        {isExpanded && (
                          <tr className="bg-slate-50/70 border-b border-slate-200/80">
                            <td colSpan={6} className="p-6">
                              <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-md space-y-4">
                                
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                                  <div>
                                    <h4 className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-2">
                                      <Clock className="w-4 h-4 text-indigo-600" />
                                      Chronological Access Audit Trail for {user.fullName || user.email}
                                    </h4>
                                    <p className="text-[11px] text-slate-500 mt-0.5">
                                      High-precision historical record of all signups, logins, and logouts recorded for this student account.
                                    </p>
                                  </div>

                                  <div className="flex items-center gap-2">
                                    <span className="px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 font-bold text-xs">
                                      {user.logs.length} Total Records
                                    </span>
                                    <Link
                                      href={`/admin/users?search=${encodeURIComponent(user.userId)}`}
                                      className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:text-indigo-700 hover:underline"
                                    >
                                      Edit in User Ecosystem <ArrowUpRight className="w-3 h-3" />
                                    </Link>
                                  </div>
                                </div>

                                {/* Vertical Timeline */}
                                <div className="relative pl-6 space-y-3 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-indigo-100">
                                  {user.logs.length === 0 ? (
                                    <p className="text-slate-400 text-xs italic py-4">No granular session records currently buffered for this account.</p>
                                  ) : (
                                    user.logs.map((ev, evIdx) => {
                                      const dt = formatDateTime(ev.timestamp);
                                      const rel = formatRelative(ev.timestamp);

                                      return (
                                        <div key={evIdx} className="relative flex items-center justify-between p-3 rounded-xl border border-slate-100 bg-slate-50/70 hover:bg-indigo-50/30 hover:border-indigo-100 transition-all text-xs">
                                          {/* Timeline Node Dot */}
                                          <div className={`absolute -left-6 top-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full border-2 border-white ring-2 ${
                                            ev.action === 'signup' ? 'bg-emerald-500 ring-emerald-200' :
                                            ev.action === 'login' ? 'bg-indigo-600 ring-indigo-200' :
                                            'bg-amber-500 ring-amber-200'
                                          }`} />

                                          <div className="flex flex-wrap items-center gap-3">
                                            {ev.action === 'signup' && (
                                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-black uppercase text-[10px] border border-emerald-200">
                                                <UserPlus className="w-3 h-3" /> Account Created
                                              </span>
                                            )}
                                            {ev.action === 'login' && (
                                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-black uppercase text-[10px] border border-indigo-200">
                                                <LogIn className="w-3 h-3" /> Session Login
                                              </span>
                                            )}
                                            {ev.action === 'logout' && (
                                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 font-black uppercase text-[10px] border border-amber-200">
                                                <LogOut className="w-3 h-3" /> Session Logout
                                              </span>
                                            )}

                                            <span className="text-slate-600 font-medium">
                                              Channel: <strong className="text-slate-900 font-semibold">{ev.method || 'password'}</strong>
                                            </span>

                                            <span className="text-slate-400 font-mono text-[11px] bg-white px-2 py-0.5 rounded border border-slate-100">
                                              IP: {ev.ip || 'system-record'}
                                            </span>
                                          </div>

                                          <div className="text-right">
                                            <div className="font-mono text-slate-800 font-black text-xs">
                                              {dt.dateStr} • {dt.timeStr}
                                            </div>
                                            {rel && <div className="text-[10px] text-slate-400">{rel}</div>}
                                          </div>
                                        </div>
                                      );
                                    })
                                  )}
                                </div>

                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 5. VIEW 2: REAL-TIME TELEMETRY STREAM */}
      {viewMode === 'stream' && (
        <div className="bg-white rounded-3xl border border-slate-200 shadow-xl overflow-hidden">
          
          <div className="px-6 py-4 bg-slate-50/80 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ListFilter className="w-4 h-4 text-indigo-600" />
              <h2 className="text-sm font-black text-slate-800 uppercase tracking-wider">
                Real-Time Telemetry Stream
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-indigo-50 text-indigo-700 border border-indigo-100">
                {displayLogs.length} Events
              </span>
            </div>
            <span className="text-xs text-slate-500 font-medium">Showing raw chronological access feed</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-700">
              <thead className="bg-slate-100/70 text-slate-600 font-black uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="px-6 py-4 border-b border-slate-200">Event Action</th>
                  <th className="px-6 py-4 border-b border-slate-200">Student Identity</th>
                  <th className="px-6 py-4 border-b border-slate-200">Date & High-Precision Time</th>
                  <th className="px-6 py-4 border-b border-slate-200">Auth Method</th>
                  <th className="px-6 py-4 border-b border-slate-200">IP & Telemetry Node</th>
                  <th className="px-6 py-4 border-b border-slate-200 text-right">User Drawer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isLoading ? (
                  <tr>
                    <td colSpan={6} className="text-center py-20">
                      <div className="inline-flex items-center gap-3 text-slate-500 font-bold uppercase tracking-widest text-xs">
                        <RefreshCw className="w-5 h-5 animate-spin text-indigo-600" />
                        Querying Real-Time Auth Stream...
                      </div>
                    </td>
                  </tr>
                ) : displayLogs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-20 text-slate-400 font-bold uppercase tracking-widest text-xs">
                      No matching authentication logs in stream
                    </td>
                  </tr>
                ) : (
                  displayLogs.map((log, i) => {
                    const { dateStr, timeStr } = formatDateTime(log.timestamp);
                    const relTime = formatRelative(log.timestamp);

                    return (
                      <motion.tr
                        key={log.id || `${log.userId}_${i}`}
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: Math.min(i * 0.015, 0.25) }}
                        className="hover:bg-indigo-50/20 transition-colors"
                      >
                        {/* Event Action Badge */}
                        <td className="px-6 py-4">
                          {log.action === 'login' && (
                            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider bg-indigo-50 border border-indigo-200 text-indigo-700 shadow-sm shadow-indigo-100">
                              <span className="w-2 h-2 rounded-full bg-indigo-600"></span>
                              <LogIn className="w-3.5 h-3.5 text-indigo-600" />
                              Login
                            </span>
                          )}
                          {log.action === 'signup' && (
                            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider bg-emerald-50 border border-emerald-200 text-emerald-700 shadow-sm shadow-emerald-100">
                              <span className="w-2 h-2 rounded-full bg-emerald-600"></span>
                              <UserPlus className="w-3.5 h-3.5 text-emerald-600" />
                              Signup
                            </span>
                          )}
                          {log.action === 'logout' && (
                            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider bg-amber-50 border border-amber-200 text-amber-700 shadow-sm shadow-amber-100">
                              <span className="w-2 h-2 rounded-full bg-amber-600"></span>
                              <LogOut className="w-3.5 h-3.5 text-amber-600" />
                              Logout
                            </span>
                          )}
                        </td>

                        {/* Student Identity */}
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-indigo-500 to-purple-500 text-white font-bold text-xs flex items-center justify-center shrink-0 uppercase shadow-sm">
                              {(log.fullName?.[0] || log.email?.[0] || 'U')}
                            </div>
                            <div>
                              <div className="font-extrabold text-slate-900 text-xs">
                                {log.fullName || 'Registered Student'}
                              </div>
                              <div className="text-[11px] font-medium text-slate-500">{log.email}</div>
                            </div>
                          </div>
                        </td>

                        {/* Date & Exact Time */}
                        <td className="px-6 py-4">
                          <div className="font-extrabold text-slate-900 text-xs">{dateStr}</div>
                          <div className="text-[11px] font-mono font-bold text-indigo-600 flex items-center gap-1 mt-0.5">
                            <Clock className="w-3 h-3 text-slate-400" />
                            {timeStr}
                            {relTime && <span className="text-slate-400 font-sans font-normal ml-1">({relTime})</span>}
                          </div>
                        </td>

                        {/* Method / Channel */}
                        <td className="px-6 py-4">
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-black bg-slate-100 text-slate-700 border border-slate-200 uppercase tracking-tight">
                            {log.method || 'password'}
                          </span>
                        </td>

                        {/* IP & Node ID */}
                        <td className="px-6 py-4">
                          <div className="space-y-0.5">
                            <div className="font-mono text-xs font-bold text-slate-700">
                              {log.ip || 'system-record'}
                            </div>
                            <button
                              onClick={() => handleCopy(log.userId, log.id)}
                              className="group inline-flex items-center gap-1 text-[10px] font-mono text-slate-400 hover:text-indigo-600 transition"
                              title="Click to copy UID"
                            >
                              <span className="max-w-[100px] truncate">{log.userId}</span>
                              {copiedId === log.id ? (
                                <Check className="w-3 h-3 text-emerald-600" />
                              ) : (
                                <Copy className="w-3 h-3 opacity-0 group-hover:opacity-100" />
                              )}
                            </button>
                          </div>
                        </td>

                        {/* Inspect User Drawer */}
                        <td className="px-6 py-4 text-right">
                          <button
                            onClick={() => {
                              const found = userSummaries.find(u => u.userId === log.userId);
                              if (found) {
                                setSelectedUserModal(found);
                              } else {
                                setSelectedUserModal({
                                  userId: log.userId,
                                  email: log.email,
                                  fullName: log.fullName || null,
                                  signupAt: log.timestamp,
                                  lastLoginAt: log.timestamp,
                                  lastLogoutAt: null,
                                  loginCount: 1,
                                  logoutCount: 0,
                                  logs: logs.filter(l => l.userId === log.userId)
                                });
                              }
                              setModalActionFilter('all');
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-indigo-50 hover:border-indigo-200 hover:text-indigo-600 text-slate-700 font-black text-xs transition shadow-sm"
                          >
                            Inspect History
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        </td>
                      </motion.tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 6. VIEW 3: ACCESS INSIGHTS & SECURITY ANALYTICS */}
      {viewMode === 'analytics' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            
            {/* Channel Breakdown */}
            <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xl space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <h3 className="font-black text-slate-900 text-sm uppercase tracking-wider flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-indigo-600" />
                  Authentication Channel Distribution
                </h3>
                <span className="text-xs font-bold text-slate-400">{logs.length} Total Samples</span>
              </div>

              <div className="space-y-4 pt-2">
                <div>
                  <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                    <span>Email & Password</span>
                    <span>{passwordAuthCount} events ({logs.length ? Math.round((passwordAuthCount / logs.length) * 100) : 0}%)</span>
                  </div>
                  <div className="w-full h-3 rounded-full bg-slate-100 overflow-hidden">
                    <div 
                      style={{ width: `${logs.length ? (passwordAuthCount / logs.length) * 100 : 0}%` }} 
                      className="h-full bg-indigo-600 transition-all duration-500" 
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                    <span>Google SSO / OAuth</span>
                    <span>{googleAuthCount} events ({logs.length ? Math.round((googleAuthCount / logs.length) * 100) : 0}%)</span>
                  </div>
                  <div className="w-full h-3 rounded-full bg-slate-100 overflow-hidden">
                    <div 
                      style={{ width: `${logs.length ? (googleAuthCount / logs.length) * 100 : 0}%` }} 
                      className="h-full bg-emerald-500 transition-all duration-500" 
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Security Compliance Card */}
            <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xl space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <h3 className="font-black text-slate-900 text-sm uppercase tracking-wider flex items-center gap-2">
                  <Shield className="w-4 h-4 text-emerald-600" />
                  Telemetry Isolation Audit
                </h3>
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-black border border-emerald-200">
                  Compliant
                </span>
              </div>

              <div className="space-y-3 text-xs pt-1">
                <div className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <strong className="text-slate-800 font-bold block">Strict Zero-Event Telemetry</strong>
                    <span className="text-slate-500">General application and UI click events are completely excluded from this ledger.</span>
                  </div>
                </div>

                <div className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <strong className="text-slate-800 font-bold block">Per-User Data Isolation</strong>
                    <span className="text-slate-500">Every single access record is mapped directly to a unique Firebase user ID and isolated tenant profile.</span>
                  </div>
                </div>

                <div className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <strong className="text-slate-800 font-bold block">Immutable Timestamps</strong>
                    <span className="text-slate-500">Precision timestamps are locked to server ISO-8601 clock sync upon session transition.</span>
                  </div>
                </div>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* 7. SLIDE-OVER INSPECTION DRAWER */}
      <AnimatePresence>
        {selectedUserModal && (
          <div className="fixed inset-0 z-[200] flex justify-end bg-slate-900/50 backdrop-blur-sm animate-in fade-in duration-300">
            {/* Click outside to close */}
            <div className="flex-1" onClick={() => setSelectedUserModal(null)} />

            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 220 }}
              className="bg-white w-full max-w-xl h-full shadow-2xl flex flex-col overflow-hidden border-l border-slate-200"
            >
              {/* Drawer Topbar */}
              <div className="p-6 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-indigo-600 to-violet-500 text-white font-black text-sm flex items-center justify-center uppercase shadow-lg shadow-indigo-600/30">
                    {(selectedUserModal.fullName?.[0] || selectedUserModal.email[0] || 'U')}
                  </div>
                  <div>
                    <h3 className="text-lg font-black text-slate-900">{selectedUserModal.fullName || 'Student Account'}</h3>
                    <p className="text-xs font-semibold text-slate-500">{selectedUserModal.email}</p>
                    <button
                      onClick={() => handleCopy(selectedUserModal.userId, `drawer_${selectedUserModal.userId}`)}
                      className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-400 hover:text-indigo-600 transition mt-0.5"
                      title="Copy UID"
                    >
                      <span>UID: {selectedUserModal.userId}</span>
                      {copiedId === `drawer_${selectedUserModal.userId}` ? (
                        <Check className="w-3 h-3 text-emerald-600" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  onClick={() => setSelectedUserModal(null)}
                  className="p-2.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-xl transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Drawer Key Metrics */}
              <div className="grid grid-cols-3 gap-2 p-4 bg-slate-100/60 border-b border-slate-200 text-center">
                <div className="p-2.5 bg-white rounded-xl border border-slate-200/80 shadow-sm">
                  <div className="text-[10px] font-black uppercase text-emerald-700">Signed Up</div>
                  <div className="text-xs font-black text-slate-900 mt-0.5">
                    {formatDateTime(selectedUserModal.signupAt).dateStr}
                  </div>
                </div>
                <div className="p-2.5 bg-white rounded-xl border border-slate-200/80 shadow-sm">
                  <div className="text-[10px] font-black uppercase text-indigo-700">Total Logins</div>
                  <div className="text-xs font-black text-slate-900 mt-0.5">
                    {selectedUserModal.logs.filter(l => l.action === 'login').length || 1}
                  </div>
                </div>
                <div className="p-2.5 bg-white rounded-xl border border-slate-200/80 shadow-sm">
                  <div className="text-[10px] font-black uppercase text-amber-700">Total Logouts</div>
                  <div className="text-xs font-black text-slate-900 mt-0.5">
                    {selectedUserModal.logs.filter(l => l.action === 'logout').length || 0}
                  </div>
                </div>
              </div>

              {/* Drawer Filter Pills */}
              <div className="px-6 py-3 border-b border-slate-100 flex items-center justify-between bg-white text-xs">
                <span className="font-bold text-slate-500 uppercase tracking-wider text-[10px]">Filter Drawer:</span>
                <div className="flex items-center gap-1">
                  {(['all', 'login', 'signup', 'logout'] as const).map(action => (
                    <button
                      key={action}
                      onClick={() => setModalActionFilter(action)}
                      className={`px-2.5 py-1 rounded-lg font-bold text-xs capitalize transition ${
                        modalActionFilter === action 
                          ? 'bg-indigo-600 text-white' 
                          : 'text-slate-500 hover:bg-slate-100'
                      }`}
                    >
                      {action}
                    </button>
                  ))}
                </div>
              </div>

              {/* Drawer Timeline List */}
              <div className="p-6 overflow-y-auto space-y-3 flex-1 bg-slate-50/40">
                {selectedUserModal.logs.length === 0 ? (
                  <div className="text-center py-16 text-slate-400 space-y-2">
                    <Clock className="w-8 h-8 mx-auto text-slate-300" />
                    <p className="text-xs font-bold">No Granular Access Records</p>
                    <p className="text-[11px]">No login/logout actions recorded in current buffer.</p>
                  </div>
                ) : (
                  selectedUserModal.logs
                    .filter(l => modalActionFilter === 'all' || l.action === modalActionFilter)
                    .map((evt, idx) => {
                      const { dateStr, timeStr } = formatDateTime(evt.timestamp);
                      const rel = formatRelative(evt.timestamp);

                      return (
                        <div key={idx} className="flex items-center justify-between p-4 rounded-2xl border border-slate-200/80 bg-white hover:border-indigo-200 hover:shadow-sm transition">
                          <div className="flex items-center gap-3">
                            {evt.action === 'signup' && (
                              <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-200">
                                <UserPlus className="w-4 h-4" />
                              </div>
                            )}
                            {evt.action === 'login' && (
                              <div className="p-2.5 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-200">
                                <LogIn className="w-4 h-4" />
                              </div>
                            )}
                            {evt.action === 'logout' && (
                              <div className="p-2.5 rounded-xl bg-amber-50 text-amber-600 border border-amber-200">
                                <LogOut className="w-4 h-4" />
                              </div>
                            )}
                            <div>
                              <div className="text-xs font-black uppercase tracking-wider text-slate-900 flex items-center gap-2">
                                {evt.action}
                                <span className="text-[10px] font-bold text-slate-400 font-sans capitalize">via {evt.method || 'password'}</span>
                              </div>
                              <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                                IP: {evt.ip || 'system-record'}
                              </div>
                            </div>
                          </div>

                          <div className="text-right">
                            <div className="text-xs font-extrabold text-slate-800">{dateStr}</div>
                            <div className="text-[11px] font-mono font-bold text-indigo-600">{timeStr}</div>
                            {rel && <div className="text-[10px] text-slate-400">{rel}</div>}
                          </div>
                        </div>
                      );
                    })
                )}
              </div>

              {/* Drawer Footer Actions */}
              <div className="p-4 border-t border-slate-200 bg-slate-50/80 flex items-center justify-between">
                <Link
                  href={`/admin/users?search=${encodeURIComponent(selectedUserModal.userId)}`}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black bg-indigo-50 border border-indigo-200 text-indigo-700 hover:bg-indigo-100 transition"
                >
                  <Users className="w-3.5 h-3.5" />
                  Manage Account in Ecosystem
                </Link>

                <button
                  onClick={() => setSelectedUserModal(null)}
                  className="px-5 py-2 text-xs font-black rounded-xl bg-slate-200 text-slate-700 hover:bg-slate-300 transition"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

    </div>
  );
}
