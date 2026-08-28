"use client";

import { useState, useEffect, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Hash,
  Search,
  Sparkles,
  Zap,
  BarChart3,
  X,
  Filter,
  Loader2,
  CheckCircle2,
  AlertCircle,
  TrendingUp,
  BookOpen,
  Target,
  Play,
  PieChart,
  Activity,
  Award,
  Flame,
  Compass,
  ArrowRight,
  ShieldCheck,
  Clock,
  Layers,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  PenTool,
  FileText,
  Check,
  Hourglass,
  HelpCircle,
} from "lucide-react";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import {
  fetchAllUpscKeywords,
  fetchUserKeywordAttendanceMap,
  subscribeUserKeywordAttendance,
  fetchAssociatedQuestionsForKeyword,
  AssociatedQuestionItem,
  UserKeywordAttendance,
} from "@/lib/keywords";
import { generateUPSCQuestionForTopic } from "@/lib/mains-questions";

interface KeywordGroup {
  id: string;
  name: string;
  items: KeywordItem[];
  totalSolved: number;
  totalAvailable: number;
  isAttempted: boolean;
  paper: string;
}

interface KeywordItem {
  id: string;
  name: string;
  topic?: string;
  paper?: "GS1" | "GS2" | "GS3" | "GS4" | "General";
  category?: string;
  totalOccurrences: number; // total available questions (e.g. 40)
  totalPrelimsCount: number; // total in Prelims Bank
  totalMainsCount: number; // total in Mains Bank
  totalQuizSeriesCount?: number;
  isHighYield?: boolean;
  groupTag?: string;
  rawItems?: KeywordItem[];
}

const CATEGORIES = [
  "All",
  "History",
  "Polity",
  "Economy",
  "Environment",
  "Art & Culture",
  "Geography",
  "Ethics",
] as const;
const PAPERS = ["All", "GS1", "GS2", "GS3", "GS4"] as const;

export default function SyllabusPage() {
  const [allKeywords, setAllKeywords] = useState<KeywordItem[]>([]);
  const [userAttendance, setUserAttendance] = useState<
    Record<string, UserKeywordAttendance>
  >({});
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [selectedPaper, setSelectedPaper] = useState<string>("All");
  const [filterCoverage, setFilterCoverage] = useState<
    "all" | "covered" | "pending" | "unattempted"
  >("all");
  const [selectedKeyword, setSelectedKeyword] = useState<KeywordItem | null>(
    null,
  );
  const [associatedQuestions, setAssociatedQuestions] = useState<AssociatedQuestionItem[]>([]);
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [questionFilter, setQuestionFilter] = useState<"all" | "prelims" | "quiz" | "mains">("all");
  const [isLoading, setIsLoading] = useState(true);
  const [visibleCount, setVisibleCount] = useState(24);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(
    {},
  );

  // Fetch associated questions when keyword is selected
  useEffect(() => {
    if (!selectedKeyword) {
      setAssociatedQuestions([]);
      return;
    }
    let isMounted = true;
    setLoadingQuestions(true);
    setQuestionFilter("all");
    fetchAssociatedQuestionsForKeyword(selectedKeyword.name, selectedKeyword.topic || selectedKeyword.name)
      .then((items) => {
        if (isMounted) {
          setAssociatedQuestions(items);
          setLoadingQuestions(false);
        }
      })
      .catch((err) => {
        console.error("Error loading associated questions:", err);
        if (isMounted) setLoadingQuestions(false);
      });
    return () => {
      isMounted = false;
    };
  }, [selectedKeyword]);

  const filteredQuestionsList = useMemo(() => {
    if (questionFilter === "prelims") {
      return associatedQuestions.filter((q) => q.source === "prelims_bank");
    }
    if (questionFilter === "quiz") {
      return associatedQuestions.filter((q) => q.source === "quiz_series");
    }
    if (questionFilter === "mains") {
      return associatedQuestions.filter((q) => q.source === "mains_bank");
    }
    return associatedQuestions;
  }, [associatedQuestions, questionFilter]);

  const toggleGroup = (groupId: string) => {
    setExpandedGroups((prev) => ({
      ...prev,
      [groupId]: !prev[groupId],
    }));
  };

  // Reset pagination when filters or search change
  useEffect(() => {
    setVisibleCount(24);
  }, [searchQuery, selectedCategory, selectedPaper, filterCoverage]);

  // Load dynamic keywords and user attendance
  // Load dynamic syllabus keywords from Firestore
  const loadKeywords = async () => {
    try {
      setIsLoading(true);
      const firestoreKws = await fetchAllUpscKeywords();

      if (firestoreKws && firestoreKws.length > 0) {
        const mapped: KeywordItem[] = firestoreKws.map((k) => {
          const occ = (k.totalPrelimsCount || 0) + (k.totalMainsCount || 0) + ((k as any).totalQuizSeriesCount || 0) || k.totalOccurrences || 1;
          return {
            id: k.id,
            name: k.keyword,
            topic: (k as any).topic || k.keyword || "General Topic",
            paper: (k.paper as any) || "General",
            category: k.category || "General",
            totalOccurrences: occ,
            totalPrelimsCount: k.totalPrelimsCount || 0,
            totalMainsCount: k.totalMainsCount || 0,
            totalQuizSeriesCount: (k as any).totalQuizSeriesCount || 0,
            groupTag: (k as any).groupTag || undefined,
            isHighYield: k.isHighYield,
          };
        });
        setAllKeywords(mapped);
        if (!selectedKeyword && mapped.length > 0) {
          setSelectedKeyword(mapped[0]);
        }
      } else {
        setAllKeywords([]);
      }
    } catch (e) {
      console.error("Keywords load error:", e);
      setAllKeywords([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadKeywords();
  }, []);

  // Real-time live synchronization for user keyword attendance
  useEffect(() => {
    let unsubscribe: () => void = () => {};
    getCurrentUser()
      .then((user) => {
        if (user) {
          unsubscribe = subscribeUserKeywordAttendance(user.uid, (attendanceMap) => {
            setUserAttendance(attendanceMap);
          });
        }
      })
      .catch(console.error);

    return () => {
      unsubscribe();
    };
  }, []);

  // Filter keywords
  const filteredKeywords = useMemo(() => {
    return allKeywords.filter((k) => {
      const stats = userAttendance[k.id] || {
        prelimsAttended: 0,
        quizSeriesAttended: 0,
      };
      const totalSolved =
        (stats.prelimsUnlimitedAttended || stats.prelimsAttended || 0) +
        (stats.aiPrelimsAttended || 0) +
        (stats.quizSeriesAttended || 0) +
        (stats.mainsAttended || 0);
      const avail = k.totalOccurrences || 1;
      const pct = avail > 0 ? (totalSolved / avail) * 100 : 0;

      if (filterCoverage === "covered" && pct < 90) return false;
      if (filterCoverage === "pending" && (totalSolved === 0 || pct >= 90)) return false;
      if (filterCoverage === "unattempted" && totalSolved > 0) return false;

      const matchesCategory =
        selectedCategory === "All" || k.category === selectedCategory;
      const matchesPaper = selectedPaper === "All" || k.paper === selectedPaper;
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        k.name.toLowerCase().includes(q) ||
        (k.topic && k.topic.toLowerCase().includes(q)) ||
        k.id.includes(q.replace(/\s+/g, "-"));
      return matchesCategory && matchesPaper && matchesSearch;
    });
  }, [
    allKeywords,
    selectedCategory,
    selectedPaper,
    filterCoverage,
    searchQuery,
    userAttendance,
  ]);

  const groupedKeywords = useMemo(() => {
    // 1. Group raw keywords by Subtopic first
    const topicGroups: Record<string, KeywordItem> = {};
    
    filteredKeywords.forEach((item: KeywordItem) => {
      let topicName = item.topic || item.name;

      if (!topicGroups[topicName]) {
        topicGroups[topicName] = {
           id: "topic-" + topicName.toLowerCase().replace(/[^a-z0-9]/g, "-"),
           name: topicName,
           paper: item.paper,
           category: item.category,
           totalOccurrences: 0,
           totalPrelimsCount: 0,
           totalMainsCount: 0,
           totalQuizSeriesCount: 0,
           groupTag: item.groupTag || "#General",
           rawItems: []
        };
      }
      
      topicGroups[topicName].totalOccurrences += (item.totalOccurrences || 0);
      topicGroups[topicName].totalPrelimsCount += (item.totalPrelimsCount || 0);
      topicGroups[topicName].totalMainsCount += (item.totalMainsCount || 0);
      topicGroups[topicName].totalQuizSeriesCount = (topicGroups[topicName].totalQuizSeriesCount || 0) + (item.totalQuizSeriesCount || 0);
      topicGroups[topicName].rawItems!.push(item);
    });

    // 2. Group these Subtopics into Accordions by groupTag
    const baseGroups: Record<string, KeywordItem[]> = {};

    Object.values(topicGroups).forEach((topicItem: KeywordItem) => {
      let rawTag = topicItem.groupTag || "#General";
      if (rawTag.startsWith('#')) rawTag = rawTag.substring(1);
      
      // Format CamelCase with spaces (e.g. "LegislatureGovernanceAndLocalGov" -> "Legislature Governance And Local Gov")
      let formattedName = rawTag.replace(/([a-z])([A-Z])/g, '$1 $2');
      let groupName = '#' + formattedName.trim();

      if (!baseGroups[groupName]) {
        baseGroups[groupName] = [];
      }
      baseGroups[groupName].push(topicItem);
    });

    // 3. Map directly into clean Accordion groups (all < 400 questions)
    const finalGroups: KeywordGroup[] = [];

    Object.keys(baseGroups).forEach(groupName => {
      const items = baseGroups[groupName];
      let totalSolved = 0;
      let totalAvailable = 0;
      let isAttempted = false;

      items.forEach(topicItem => {
        let topicSolved = 0;
        topicItem.rawItems!.forEach(rawItem => {
          const stats = userAttendance[rawItem.id] || { prelimsAttended: 0, quizSeriesAttended: 0 };
          topicSolved += (stats.prelimsUnlimitedAttended || stats.prelimsAttended || 0) + (stats.aiPrelimsAttended || 0) + (stats.quizSeriesAttended || 0) + (stats.mainsAttended || 0);
        });
        const available = Math.max(topicSolved, topicItem.totalOccurrences || 1);
        totalSolved += topicSolved;
        totalAvailable += available;
        if (topicSolved > 0) isAttempted = true;
      });

      finalGroups.push({
        id: groupName,
        name: groupName,
        items,
        totalSolved,
        totalAvailable,
        isAttempted,
        paper: items[0]?.paper || "General",
      });
    });

    return finalGroups.sort((a, b) => b.totalAvailable - a.totalAvailable);
  }, [filteredKeywords, userAttendance]);

  // Attendance summary metrics (Covered >=90%, Pending >0 and <90%, Not Attempted == 0)
  const metrics = useMemo(() => {
    let covered = 0;
    let pending = 0;
    let notAttempted = 0;
    let totalQuestionsSolved = 0;
    let totalAvailableInBank = 0;

    allKeywords.forEach((k) => {
      const avail = k.totalOccurrences || 1;
      totalAvailableInBank += avail;
      const stats = userAttendance[k.id];
      const total = stats
        ? (stats.prelimsUnlimitedAttended || stats.prelimsAttended || 0) +
          (stats.aiPrelimsAttended || 0) +
          (stats.quizSeriesAttended || 0) +
          (stats.mainsAttended || 0)
        : 0;

      totalQuestionsSolved += total;
      const pct = (total / avail) * 100;
      if (pct >= 90) {
        covered++;
      } else if (total > 0) {
        pending++;
      } else {
        notAttempted++;
      }
    });

    const coveragePct =
      allKeywords.length > 0
        ? Math.round((covered / allKeywords.length) * 100)
        : 0;

    return {
      total: allKeywords.length,
      covered,
      pending,
      notAttempted,
      attempted: covered,
      unattempted: notAttempted,
      totalQuestionsSolved,
      totalAvailableInBank,
      coveragePct,
    };
  }, [allKeywords, userAttendance]);

  const getPaperColorClasses = (paper?: string) => {
    switch (paper) {
      case "GS1":
        return {
          glow: "group-hover:border-rose-500/30",
          badge: "bg-rose-500/10 text-rose-600 border-rose-500/20",
          border: "border-rose-500/30",
          dot: "bg-rose-500",
        };
      case "GS2":
        return {
          glow: "group-hover:border-indigo-500/30",
          badge: "bg-indigo-500/10 text-indigo-600 border-indigo-500/20",
          border: "border-indigo-500/30",
          dot: "bg-indigo-500",
        };
      case "GS3":
        return {
          glow: "group-hover:border-amber-500/30",
          badge: "bg-amber-500/10 text-amber-600 border-amber-500/20",
          border: "border-amber-500/30",
          dot: "bg-amber-500",
        };
      case "GS4":
        return {
          glow: "group-hover:border-purple-500/30",
          badge: "bg-purple-500/10 text-purple-600 border-purple-500/20",
          border: "border-purple-500/30",
          dot: "bg-purple-500",
        };
      default:
        return {
          glow: "group-hover:border-cyan-500/30",
          badge: "bg-cyan-500/10 text-cyan-600 border-cyan-500/20",
          border: "border-cyan-500/30",
          dot: "bg-cyan-500",
        };
    }
  };

  const getRatioBadgeClasses = (solved: number, total: number) => {
    const pct = total > 0 ? (solved / total) * 100 : 0;
    if (pct >= 90) {
      return "bg-emerald-500/10 text-emerald-600 border-emerald-500/20";
    }
    if (solved > 0) {
      return "bg-red-500/10 text-red-600 border-red-500/25";
    }
    return "bg-slate-100 text-slate-500 border-slate-300";
  };



    let prelimsUnlimitedCount = 0;
  let aiPrelimsCount = 0;
  let quizSeriesCount = 0;
  let mainsCount = 0;

  if (selectedKeyword) {
    if (selectedKeyword.rawItems && selectedKeyword.rawItems.length > 0) {
      selectedKeyword.rawItems.forEach(rawItem => {
        const st = userAttendance[rawItem.id] || {};
        prelimsUnlimitedCount += (st.prelimsUnlimitedAttended ?? st.prelimsAttended ?? 0);
        aiPrelimsCount += (st.aiPrelimsAttended ?? 0);
        quizSeriesCount += (st.quizSeriesAttended ?? 0);
        mainsCount += (st.mainsAttended ?? 0);
      });
    } else {
      const st = userAttendance[selectedKeyword.id] || {};
      prelimsUnlimitedCount = (st.prelimsUnlimitedAttended ?? st.prelimsAttended ?? 0);
      aiPrelimsCount = (st.aiPrelimsAttended ?? 0);
      quizSeriesCount = (st.quizSeriesAttended ?? 0);
      mainsCount = (st.mainsAttended ?? 0);
    }
  }

  const totalSolvedForSelected =
    prelimsUnlimitedCount + aiPrelimsCount + quizSeriesCount + mainsCount;
  const totalAvailableForSelected = selectedKeyword
    ? Math.max(
        totalSolvedForSelected,
        selectedKeyword.totalOccurrences ||
          (selectedKeyword.totalPrelimsCount || 0) +
            (selectedKeyword.totalMainsCount || 0) ||
          1,
      )
    : 1;
  const pendingForSelected = Math.max(
    0,
    totalAvailableForSelected - totalSolvedForSelected,
  );
  const completionPercentage = Math.min(
    100,
    Math.round((totalSolvedForSelected / totalAvailableForSelected) * 100),
  );
  const isSelectedAttempted = totalSolvedForSelected > 0;

  // Max count for chart scaling
  const maxCount = Math.max(
    prelimsUnlimitedCount,
    aiPrelimsCount,
    quizSeriesCount,
    mainsCount,
    1,
  );

  // Percentages for distribution
  const unlPct =
    totalSolvedForSelected > 0
      ? Math.round((prelimsUnlimitedCount / totalSolvedForSelected) * 100)
      : 0;
  const aiPct =
    totalSolvedForSelected > 0
      ? Math.round((aiPrelimsCount / totalSolvedForSelected) * 100)
      : 0;
  const quizPct =
    totalSolvedForSelected > 0
      ? Math.round((quizSeriesCount / totalSolvedForSelected) * 100)
      : 0;
  const mainsPct =
    totalSolvedForSelected > 0
      ? Math.round((mainsCount / totalSolvedForSelected) * 100)
      : 0;

  // Mastery tier and score
  const getMasteryDetails = (solved: number, total: number) => {
    const pct = total > 0 ? Math.round((solved / total) * 100) : 0;
    if (pct >= 80 || solved >= 15)
      return {
        tier: "Tier IV",
        title: "Mastery: Exam-Ready",
        score: Math.max(pct, 85),
        color: "from-purple-500 to-indigo-500",
        text: "text-purple-400",
        bg: "bg-purple-500/10 border-purple-500/30",
      };
    if (pct >= 50 || solved >= 8)
      return {
        tier: "Tier III",
        title: "Proficient Coverage",
        score: Math.max(pct, 60),
        color: "from-emerald-500 to-teal-500",
        text: "text-emerald-400",
        bg: "bg-emerald-500/10 border-emerald-500/30",
      };
    if (pct >= 20 || solved >= 3)
      return {
        tier: "Tier II",
        title: "Practitioner",
        score: Math.max(pct, 35),
        color: "from-amber-500 to-yellow-500",
        text: "text-amber-400",
        bg: "bg-amber-500/10 border-amber-500/30",
      };
    if (solved > 0)
      return {
        tier: "Tier I",
        title: "Initiated",
        score: Math.max(pct, 15),
        color: "from-blue-500 to-cyan-500",
        text: "text-blue-400",
        bg: "bg-blue-500/10 border-blue-500/30",
      };
    return {
      tier: "Unranked",
      title: "Not Covered",
      score: 0,
      color: "from-rose-500 to-red-500",
      text: "text-rose-400",
      bg: "bg-rose-500/10 border-rose-500/30",
    };
  };

  const mastery = getMasteryDetails(
    totalSolvedForSelected,
    totalAvailableForSelected,
  );

  return (
    <div className="min-h-screen bg-[#fff9f2] text-[#333333] p-4 sm:p-6 md:p-10 relative z-10 selection:bg-[#f97316]/10 font-sans">
      {/* Premium Neon Ambient Lighting Effects */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0"></div>

      <div className="max-w-7xl mx-auto space-y-6 sm:space-y-10 relative z-10">
        {/* Top Header & Syllabus Mastery Banner */}
        <header className="relative p-3 sm:p-6 md:p-8">
          <div className="flex flex-col 2xl:flex-row 2xl:items-center justify-between gap-6 relative z-10">
            {/* Title & Tagline */}
            <div className="space-y-3 max-w-2xl">


              <h1 className="text-2xl xs:text-3xl sm:text-4xl md:text-5xl font-serif font-black tracking-tight text-[#333333] flex items-center gap-2 xs:gap-3.5">
                <span className="p-3 rounded-2xl bg-gradient-to-br from-indigo-600/20 to-purple-600/20 border border-indigo-500/20 text-indigo-400 shadow-[0_0_30px_rgba(99,102,241,0.2)] shrink-0">
                  <Layers className="w-5 h-5 sm:w-7 sm:h-7" />
                </span>
                <span className="text-[#2a2a2a]">Syllabus Matrix</span>
              </h1>

              <p className="text-[#8b5a2b] text-xs sm:text-sm md:text-base leading-relaxed">
                An interactive diagnostic tool mapping syllabus concepts to
                database counts. Track your progress with live ratios (e.g.{" "}
                <span className="text-emerald-500 font-serif font-bold">
                  5 / 40 MCQs completed
                </span>
                ,{" "}
                <span className="text-amber-600 font-serif font-bold">
                  35 pending
                </span>
                ).
              </p>
            </div>

            {/* Premium Stat Cards - Fully Responsive 5-Card Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-2.5 sm:gap-3 w-full 2xl:w-auto shrink-0">
              {/* Total Topics */}
              <div className="bg-[#fdfbf7] border border-[#e5e0d8] hover:border-[#d5d0c8] rounded-2xl p-3 sm:p-4 text-center transition-all shadow-sm flex flex-col justify-center">
                <div className="text-xl sm:text-2xl xl:text-3xl font-serif font-black text-[#333333] font-mono truncate">
                  {metrics.total}
                </div>
                <div className="text-[9px] font-serif font-black uppercase tracking-widest text-[#8b5a2b] mt-1 truncate">
                  Total Topics
                </div>
              </div>

              {/* Covered (>=90%) */}
              <div className="bg-[#f2f8f5] border border-emerald-500/20 hover:border-emerald-500/30 rounded-2xl p-3 sm:p-4 text-center transition-all shadow-sm flex flex-col justify-center">
                <div className="text-xl sm:text-2xl xl:text-3xl font-serif font-black text-emerald-600 font-mono truncate">
                  {metrics.covered}
                </div>
                <div className="text-[9px] font-serif font-black uppercase tracking-widest text-emerald-700 mt-1 flex items-center justify-center gap-1.5 truncate">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />{" "}
                  Covered
                </div>
              </div>

              {/* Pending (>0 and <90%) */}
              <div className="bg-[#fdf2f2] border border-red-500/20 hover:border-red-500/30 rounded-2xl p-3 sm:p-4 text-center transition-all shadow-sm flex flex-col justify-center">
                <div className="text-xl sm:text-2xl xl:text-3xl font-serif font-black text-red-600 font-mono truncate">
                  {metrics.pending}
                </div>
                <div className="text-[9px] font-serif font-black uppercase tracking-widest text-red-700 mt-1 flex items-center justify-center gap-1.5 truncate">
                  <span className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" />{" "}
                  Pending
                </div>
              </div>

              {/* Not Attempted (==0) */}
              <div className="bg-[#f8fafc] border border-slate-300 hover:border-slate-400 rounded-2xl p-3 sm:p-4 text-center transition-all shadow-sm flex flex-col justify-center">
                <div className="text-xl sm:text-2xl xl:text-3xl font-serif font-black text-slate-600 font-mono truncate">
                  {metrics.notAttempted}
                </div>
                <div className="text-[9px] font-serif font-black uppercase tracking-widest text-slate-500 mt-1 flex items-center justify-center gap-1.5 truncate">
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" />{" "}
                  Not Attempted
                </div>
              </div>

              {/* Topic-Wise Questions */}
              <div className="bg-[#fdfbf7] border border-[#e5e0d8] hover:border-[#d5d0c8] rounded-2xl p-3 sm:p-4 text-center transition-all shadow-sm flex flex-col justify-center col-span-2 sm:col-span-1">
                <div className="text-lg sm:text-xl xl:text-2xl font-serif font-black text-[#8b5a2b] font-mono truncate">
                  {metrics.totalQuestionsSolved} / {metrics.totalAvailableInBank}
                </div>
                <div className="text-[9px] font-serif font-black uppercase tracking-widest text-[#8b5a2b] mt-1 flex items-center justify-center gap-1.5 truncate">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-600 shrink-0" />{" "}
                  Topic-Wise Questions
                </div>
              </div>
            </div>
          </div>
        </header>

        {/* Filter & Search Matrix Command Center */}
        <div className="p-4 sm:p-6 space-y-4">
          {/* Top Row: Search Input + Segmented Status Switcher */}
          <div className="flex flex-col md:flex-row items-stretch md:items-center gap-4">
            {/* Search Bar */}
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-[#8b5a2b]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter syllabus tags (e.g. basic structure, inflation, etc.)..."
                className="w-full pl-11 pr-10 py-3 bg-[#fdfbf7] border border-[#e5e0d8] rounded-2xl text-[#333333] placeholder-slate-500 font-medium text-xs sm:text-sm focus:outline-none focus:border-orange-500 focus:ring-4 focus:ring-orange-500/10 transition-all shadow-inner"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery("")}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-[#8b5a2b] hover:text-[#333333] transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
          {/* Dropdown Filters (Status, Paper, Category) */}
          <div className="flex flex-col sm:flex-row items-center gap-3 w-full border-t border-[#e5e0d8] pt-4">
            {/* Status Dropdown */}
            <div className="relative w-full sm:w-48">
              <select
                value={filterCoverage}
                onChange={(e) =>
                  setFilterCoverage(
                    e.target.value as "all" | "covered" | "pending" | "unattempted",
                  )
                }
                className="w-full px-4 py-2.5 rounded-xl bg-[#fdfbf7] border border-[#e5e0d8] text-xs font-serif font-bold text-[#333333] focus:outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10 shadow-sm appearance-none cursor-pointer pr-10"
              >
                <option value="all">Status: All ({metrics.total})</option>
                <option value="covered">
                  Status: Covered ({metrics.covered})
                </option>
                <option value="pending">
                  Status: Pending ({metrics.pending})
                </option>
                <option value="unattempted">
                  Status: Not Attempted ({metrics.notAttempted})
                </option>
              </select>
              <div className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none">
                <ChevronDown className="w-4 h-4 text-[#8b5a2b]" />
              </div>
            </div>

            {/* GS Paper Dropdown */}
            <div className="relative w-full sm:w-48">
              <select
                value={selectedPaper}
                onChange={(e) => setSelectedPaper(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl bg-[#fdfbf7] border border-[#e5e0d8] text-xs font-serif font-bold text-[#333333] focus:outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10 shadow-sm appearance-none cursor-pointer pr-10"
              >
                {PAPERS.map((paper) => (
                  <option key={paper} value={paper}>
                    {paper === "All" ? "All Papers" : paper}
                  </option>
                ))}
              </select>
              <div className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none">
                <ChevronDown className="w-4 h-4 text-[#8b5a2b]" />
              </div>
            </div>

            {/* Subject Category Dropdown */}
            <div className="relative w-full sm:w-56">
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl bg-[#fdfbf7] border border-[#e5e0d8] text-xs font-serif font-bold text-[#333333] focus:outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10 shadow-sm appearance-none cursor-pointer pr-10"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat === "All" ? "All Subjects" : cat}
                  </option>
                ))}
              </select>
              <div className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none">
                <ChevronDown className="w-4 h-4 text-[#8b5a2b]" />
              </div>
            </div>

            {/* Active Filter Clear Reset */}
            {(selectedCategory !== "All" ||
              selectedPaper !== "All" ||
              filterCoverage !== "all" ||
              searchQuery) && (
              <button
                onClick={() => {
                  setSelectedCategory("All");
                  setSelectedPaper("All");
                  setFilterCoverage("all");
                  setSearchQuery("");
                }}
                className="ml-auto text-xs text-amber-400 hover:text-amber-600 font-serif font-bold shrink-0 underline underline-offset-2 pl-3"
              >
                Clear Filters
              </button>
            )}
          </div>
        </div>

        {/* Main 2-Column Split Matrix View */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
          {/* Left Column: Interactive Keyword Cloud with Attempted/Available Ratio */}
          <div className="lg:col-span-7 space-y-4 order-2 lg:order-1">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-xs font-serif font-black uppercase tracking-widest text-[#8b5a2b] flex items-center gap-2">
                <Compass className="w-4 h-4 text-indigo-400 animate-spin-slow" />{" "}
                Syllabus Concepts ({filteredKeywords.length})
              </h2>
              <span className="text-[11px] text-[#8b5a2b] font-mono">
                Attempted / Database Total
              </span>
            </div>

            {isLoading ? (
              <div className="py-32 flex flex-col items-center justify-center gap-4 text-indigo-400">
                <Loader2 className="w-12 h-12 animate-spin" />
                <p className="text-sm font-serif font-bold tracking-widest uppercase text-[#8b5a2b]">
                  Mapping Matrix...
                </p>
              </div>
            ) : filteredKeywords.length === 0 ? (
              <div className="p-16 text-center space-y-4">
                <div className="w-16 h-16 rounded-2xl bg-indigo-500/5 border border-indigo-500/10 text-indigo-400 flex items-center justify-center mx-auto shadow-inner">
                  <Hash className="w-8 h-8" />
                </div>
                <h3 className="text-lg font-serif font-bold text-[#333333]">
                  No Concepts Found
                </h3>
                <p className="text-[#8b5a2b] text-xs sm:text-sm max-w-sm mx-auto">
                  Try clearing your search or filters to locate other syllabus
                  items.
                </p>
              </div>
            ) : (
              /* Structured 2-Column Grid with color indicators */
              <div className="grid grid-cols-1 gap-3">
                {groupedKeywords.slice(0, visibleCount).map((group) => {
                  return (
                    <div key={group.id} className="flex flex-col gap-1.5">
                      <button
                        onClick={() => toggleGroup(group.id)}
                        className="p-3.5 rounded-2xl text-left transition-all duration-200 border flex flex-col justify-between gap-3 relative group overflow-hidden bg-[#fdfbf7] hover:bg-[#f3efe9] border-[#e5e0d8] hover:border-[#e5e0d8] hover:shadow-sm"
                      >
                        <div className="flex items-center justify-between gap-2.5 w-full">
                          <div className="flex items-center gap-2 min-w-0">
                            {expandedGroups[group.id] ? (
                              <ChevronUp className="w-4 h-4 text-[#8b5a2b] shrink-0" />
                            ) : (
                              <ChevronDown className="w-4 h-4 text-[#8b5a2b] shrink-0" />
                            )}
                            <h4 className="text-sm font-serif font-black text-[#2a2a2a] truncate">
                              {group.name}
                            </h4>
                          </div>
                          <span
                            className={`px-2.5 py-0.5 rounded-lg text-xs font-serif font-black border font-mono shrink-0 ${getRatioBadgeClasses(
                              group.totalSolved,
                              group.totalAvailable,
                            )}`}
                          >
                            {group.totalSolved}/{group.totalAvailable}
                          </span>
                        </div>
                      </button>

                      <AnimatePresence>
                        {expandedGroups[group.id] && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: "auto" }}
                            exit={{ opacity: 0, height: 0 }}
                            className="flex flex-col gap-1.5 pl-4 border-l-2 border-[#e5e0d8] ml-2 mt-1 mb-2 overflow-hidden"
                          >
                            {group.items.map((item) => {
                              let totalSolved = 0;
                              if (item.rawItems) {
                                item.rawItems.forEach(rawItem => {
                                  const stats = userAttendance[rawItem.id] || {};
                                  totalSolved += (stats.prelimsUnlimitedAttended || stats.prelimsAttended || 0) + (stats.aiPrelimsAttended || 0) + (stats.quizSeriesAttended || 0) + (stats.mainsAttended || 0);
                                });
                              } else {
                                const stats = userAttendance[item.id] || {};
                                totalSolved = (stats.prelimsUnlimitedAttended || stats.prelimsAttended || 0) + (stats.aiPrelimsAttended || 0) + (stats.quizSeriesAttended || 0) + (stats.mainsAttended || 0);
                              }
                              
                              const totalAvailable = Math.max(totalSolved, item.totalOccurrences || 1);
                              const isAttempted = totalSolved > 0;
                              const isSelected = selectedKeyword?.id === item.id;
                              const colors = getPaperColorClasses(item.paper);

                              return (
                                <button
                                  key={item.id}
                                  onClick={() => {
                                    setSelectedKeyword(item);
                                    if (
                                      typeof window !== "undefined" &&
                                      window.innerWidth < 1024
                                    ) {
                                      window.scrollTo({
                                        top: 0,
                                        behavior: "smooth",
                                      });
                                    }
                                  }}
                                  className={`p-3 rounded-xl text-left transition-all duration-200 border flex flex-col justify-between gap-2 relative group overflow-hidden ${
                                    isSelected
                                      ? `bg-[#fdfbf7] ${colors.glow} border-indigo-500 shadow-[0_0_20px_rgba(99,102,241,0.15)] ring-1 ring-white/10 scale-[1.01]`
                                      : `bg-[#fdfbf7] hover:bg-[#f3efe9] border-[#e5e0d8] hover:border-[#e5e0d8]`
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2.5 w-full">
                                    <div className="flex items-center gap-2 min-w-0">
                                      <h4 className="text-xs font-serif font-bold text-[#2a2a2a] truncate">
                                        {item.name}
                                      </h4>
                                    </div>
                                    <span
                                      className={`px-2 py-0.5 rounded-md text-[10px] font-serif font-black border font-mono shrink-0 ${getRatioBadgeClasses(
                                        totalSolved,
                                        totalAvailable,
                                      )}`}
                                    >
                                      {totalSolved}/{totalAvailable}
                                    </span>
                                  </div>
                                </button>
                              );
                            })}
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                })}
              </div>
            )}

            {filteredKeywords.length > visibleCount && (
              <div className="pt-6 text-center">
                <button
                  onClick={() => setVisibleCount((prev) => prev + 24)}
                  className="px-6 py-3 rounded-2xl bg-[#fdf4ed] border border-[#e5e0d8] hover:border-[#e5e0d8] text-xs font-serif font-black uppercase tracking-widest text-[#8b5a2b] hover:text-[#333333] transition-all shadow-sm"
                >
                  Load More Topics (+24)
                </button>
              </div>
            )}
          </div>

          {/* Right Column: Premium Graphical Panel */}
          <div className="lg:col-span-5 lg:sticky lg:top-24 space-y-6 order-1 lg:order-2">
            {selectedKeyword ? (
              <motion.div
                key={selectedKeyword.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2 }}
                className="p-4 xs:p-6 md:p-8 space-y-5 sm:space-y-6 relative overflow-hidden"
              >
                {/* SVG Radial Highlights */}
                <div
                  className={`absolute top-0 right-0 w-64 h-64 rounded-full blur-3xl pointer-events-none ${
                    isSelectedAttempted ? "bg-emerald-500/5" : "bg-indigo-500/5"
                  }`}
                />

                {/* Panel Header */}
                <div className="space-y-3 relative z-10">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`px-2.5 py-1 rounded-xl text-[10px] font-serif font-black uppercase tracking-wider border shadow-inner ${getPaperColorClasses(selectedKeyword.paper).badge}`}
                    >
                      {selectedKeyword.paper || "GS"} •{" "}
                      {selectedKeyword.category || "UPSC Core"}
                    </span>

                    <span
                      className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-serif font-black uppercase border shadow-sm ${
                        completionPercentage >= 90
                          ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/20"
                          : totalSolvedForSelected > 0
                          ? "bg-red-500/10 text-red-600 border-red-500/25"
                          : "bg-slate-100 text-slate-500 border-slate-300"
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          completionPercentage >= 90
                            ? "bg-emerald-500 animate-pulse"
                            : totalSolvedForSelected > 0
                            ? "bg-red-500"
                            : "bg-slate-400"
                        }`}
                      />
                      {completionPercentage >= 90
                        ? "Topic Covered"
                        : totalSolvedForSelected > 0
                        ? "Pending Practice"
                        : "Not Attempted"}
                    </span>

                  </div>

                  <h3 className="text-lg xs:text-xl sm:text-2xl font-serif font-black text-[#333333] leading-tight text-[#2a2a2a]">
                    {selectedKeyword.name}
                  </h3>
                </div>

                {/* HERO SUMMARY & ATTEMPTED VS PENDING METRIC */}
                <div className="bg-[#fdfbf7] border border-[#e5e0d8] rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-center sm:justify-between gap-4 shadow-inner relative z-10">
                  {/* Circular Mastery Meter with Custom Inner Gradients */}
                  <div className="relative flex items-center justify-center shrink-0 w-16 h-16 xs:w-20 xs:h-20 sm:w-22 sm:h-22">
                    <svg
                      className="w-full h-full transform -rotate-90"
                      viewBox="0 0 88 88"
                    >
                      <defs>
                        <linearGradient
                          id="emeraldGradient"
                          x1="0%"
                          y1="0%"
                          x2="100%"
                          y2="100%"
                        >
                          <stop offset="0%" stopColor="#10b981" />
                          <stop offset="100%" stopColor="#06b6d4" />
                        </linearGradient>
                        <linearGradient
                          id="indigoGradient"
                          x1="0%"
                          y1="0%"
                          x2="100%"
                          y2="100%"
                        >
                          <stop offset="0%" stopColor="#6366f1" />
                          <stop offset="100%" stopColor="#8b5cf6" />
                        </linearGradient>
                      </defs>
                      <circle
                        cx="44"
                        cy="44"
                        r="36"
                        stroke="#1e293b"
                        strokeWidth="7"
                        className="fill-transparent"
                      />
                      <circle
                        cx="44"
                        cy="44"
                        r="36"
                        stroke={`url(${isSelectedAttempted ? "#emeraldGradient" : "#indigoGradient"})`}
                        strokeWidth="7"
                        strokeDasharray={2 * Math.PI * 36}
                        strokeDashoffset={
                          2 * Math.PI * 36 -
                          (completionPercentage / 100) * (2 * Math.PI * 36)
                        }
                        strokeLinecap="round"
                        className="fill-transparent transition-all duration-700 ease-out"
                      />
                    </svg>
                    <div className="absolute flex flex-col items-center justify-center text-center">
                      <span className="text-sm xs:text-base sm:text-xl font-serif font-black text-[#333333] leading-none font-mono">
                        {completionPercentage}%
                      </span>
                      <span className="text-[7px] xs:text-[8px] font-serif font-black text-[#8b5a2b] uppercase tracking-widest mt-0.5 sm:mt-1">
                        {isSelectedAttempted ? "Coverage" : "Ready"}
                      </span>
                    </div>
                  </div>

                  {/* Solved / Total / Pending Breakdown */}
                  <div className="space-y-1.5 text-center sm:text-right">
                    <div className="text-2xl sm:text-3xl font-serif font-black text-[#333333] leading-none font-mono">
                      <span
                        className={
                          isSelectedAttempted
                            ? "text-emerald-400"
                            : "text-indigo-600"
                        }
                      >
                        {totalSolvedForSelected}
                      </span>
                      <span className="text-[#8b5a2b] text-sm sm:text-lg font-serif font-bold">
                        {" "}
                        / {totalAvailableForSelected}
                      </span>
                    </div>
                    <div className="text-[9px] font-serif font-black uppercase tracking-widest text-[#8b5a2b]">
                      Syllabus Drill Count
                    </div>
                    <div className="pt-1.5 flex items-center justify-center sm:justify-end gap-1.5 flex-wrap">
                      <span className="px-2.5 py-0.5 rounded-lg bg-amber-500/10 text-amber-600 border border-amber-500/20 text-[9px] font-serif font-black tracking-wide">
                        {pendingForSelected} Pending Questions
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-lg text-[9px] font-serif font-black tracking-wide border ${isSelectedAttempted ? mastery.bg : "bg-indigo-500/10 border-indigo-500/20"} ${isSelectedAttempted ? mastery.text : "text-indigo-600"}`}
                      >
                        {isSelectedAttempted ? mastery.tier : "Ready"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* GRAPHICAL REPRESENTATION: ATTEMPTED VS UNATTEMPTED */}
                <div className="space-y-4 relative z-10">
                  {isSelectedAttempted ? (
                    /* ATTEMPTED STATE: 4-MODE COMPARATIVE PILLARS WITH GLOW EFFECT */
                    <div className="bg-[#fdfbf7] border border-[#e5e0d8] rounded-2xl p-5 space-y-4 shadow-sm">
                      <div className="flex items-center justify-between text-[10px] font-serif font-black uppercase tracking-widest text-[#8b5a2b]">
                        <span className="flex items-center gap-1.5">
                          <BarChart3 className="w-4 h-4 text-emerald-400" />{" "}
                          Practice Distribution
                        </span>
                        <span className="text-emerald-400 font-serif font-black font-mono">
                          {totalSolvedForSelected} Total Solved
                        </span>
                      </div>

                      {/* 4 Vertical Chart Columns with premium styling */}
                      <div className="grid grid-cols-4 gap-3 h-28 items-end pt-2 border-b border-[#e5e0d8] pb-3">
                        {/* Col 1: Prelims Bank */}
                        <div className="flex flex-col items-center h-full justify-end gap-1.5 group">
                          <span className="text-xs font-serif font-black text-indigo-600 font-mono">
                            {prelimsUnlimitedCount}
                          </span>
                          <div
                            className="w-full bg-gradient-to-t from-indigo-700 via-indigo-500 to-indigo-400 rounded-t-xl transition-all duration-500 shadow-[0_0_10px_rgba(99,102,241,0.3)] border-t border-indigo-300/30"
                            style={{
                              height: `${Math.max((prelimsUnlimitedCount / maxCount) * 100, 10)}%`,
                            }}
                          />
                          <span className="text-[9px] font-serif font-bold text-[#8b5a2b]">
                            Bank
                          </span>
                        </div>

                        {/* Col 2: AI Prelims */}
                        <div className="flex flex-col items-center h-full justify-end gap-1.5 group">
                          <span className="text-xs font-serif font-black text-amber-600 font-mono">
                            {aiPrelimsCount}
                          </span>
                          <div
                            className="w-full bg-gradient-to-t from-amber-700 via-amber-500 to-amber-400 rounded-t-xl transition-all duration-500 shadow-[0_0_10px_rgba(245,158,11,0.3)] border-t border-amber-300/30"
                            style={{
                              height: `${Math.max((aiPrelimsCount / maxCount) * 100, 10)}%`,
                            }}
                          />
                          <span className="text-[9px] font-serif font-bold text-[#8b5a2b]">
                            AI Drill
                          </span>
                        </div>

                        {/* Col 3: Quiz Series */}
                        <div className="flex flex-col items-center h-full justify-end gap-1.5 group">
                          <span className="text-xs font-serif font-black text-emerald-600 font-mono">
                            {quizSeriesCount}
                          </span>
                          <div
                            className="w-full bg-gradient-to-t from-emerald-700 via-emerald-500 to-emerald-400 rounded-t-xl transition-all duration-500 shadow-[0_0_10px_rgba(16,185,129,0.3)] border-t border-emerald-300/30"
                            style={{
                              height: `${Math.max((quizSeriesCount / maxCount) * 100, 10)}%`,
                            }}
                          />
                          <span className="text-[9px] font-serif font-bold text-[#8b5a2b]">
                            Quiz
                          </span>
                        </div>

                        {/* Col 4: Mains Evaluation */}
                        <div className="flex flex-col items-center h-full justify-end gap-1.5 group">
                          <span className="text-xs font-serif font-black text-cyan-300 font-mono">
                            {mainsCount}
                          </span>
                          <div
                            className="w-full bg-gradient-to-t from-cyan-700 via-cyan-500 to-cyan-400 rounded-t-xl transition-all duration-500 shadow-[0_0_10px_rgba(6,182,212,0.3)] border-t border-cyan-300/30"
                            style={{
                              height: `${Math.max((mainsCount / maxCount) * 100, 10)}%`,
                            }}
                          />
                          <span className="text-[9px] font-serif font-bold text-[#8b5a2b]">
                            Mains
                          </span>
                        </div>
                      </div>

                      {/* Multi-Track Distribution Meter */}
                      <div className="space-y-1.5 pt-1">
                        <div className="flex items-center justify-between text-[9px] font-serif font-black uppercase tracking-wider text-[#8b5a2b]">
                          <span>Solved Ratios</span>
                          <span className="text-[#8b5a2b] font-mono">
                            {unlPct}% / {aiPct}% / {quizPct}% / {mainsPct}%
                          </span>
                        </div>
                        <div className="w-full h-2.5 bg-[#fdfbf7] rounded-full overflow-hidden flex p-0.5 border border-[#e5e0d8] shadow-inner">
                          <div
                            style={{ width: `${unlPct}%` }}
                            className="bg-indigo-500 rounded-l-full transition-all duration-500"
                          />
                          <div
                            style={{ width: `${aiPct}%` }}
                            className="bg-amber-500 transition-all duration-500"
                          />
                          <div
                            style={{ width: `${quizPct}%` }}
                            className="bg-emerald-500 transition-all duration-500"
                          />
                          <div
                            style={{ width: `${mainsPct}%` }}
                            className="bg-cyan-500 rounded-r-full transition-all duration-500"
                          />
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* UNATTEMPTED STATE: 4 INVENTORY TILES */
                    <div className="bg-[#fdfbf7] border border-[#e5e0d8] rounded-2xl p-5 space-y-4 shadow-sm">
                      <div className="flex items-center justify-between text-[10px] font-serif font-black uppercase tracking-widest text-[#8b5a2b]">
                        <span className="flex items-center gap-1.5">
                          <Layers className="w-4 h-4 text-indigo-400" />{" "}
                          Database Breakdown
                        </span>
                        <span className="text-amber-400 font-serif font-black font-mono">
                          {totalAvailableForSelected} Available
                        </span>
                      </div>

                      {/* 4 Inventory Pillar Cards */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                        <div className="p-3 rounded-xl bg-indigo-950/15 border border-indigo-500/10 text-center shadow-inner">
                          <span className="text-lg font-serif font-black text-indigo-600 font-mono">
                            {selectedKeyword.totalPrelimsCount}
                          </span>
                          <p className="text-[8px] font-serif font-black text-[#8b5a2b] uppercase tracking-widest mt-1">
                            Prelims
                          </p>
                        </div>

                        <div className="p-3 rounded-xl bg-amber-950/15 border border-amber-500/10 text-center shadow-inner">
                          <span className="text-lg font-serif font-black text-amber-600 font-mono">
                            Active
                          </span>
                          <p className="text-[8px] font-serif font-black text-[#8b5a2b] uppercase tracking-widest mt-1">
                            AI Drill
                          </p>
                        </div>

                        <div className="p-3 rounded-xl bg-emerald-950/15 border border-emerald-500/10 text-center shadow-inner">
                          <span className="text-lg font-serif font-black text-emerald-600 font-mono">
                            Daily
                          </span>
                          <p className="text-[8px] font-serif font-black text-[#8b5a2b] uppercase tracking-widest mt-1">
                            Quiz
                          </p>
                        </div>

                        <div className="p-3 rounded-xl bg-cyan-950/15 border border-cyan-500/10 text-center shadow-inner">
                          <span className="text-lg font-serif font-black text-cyan-300 font-mono">
                            {selectedKeyword.totalMainsCount}
                          </span>
                          <p className="text-[8px] font-serif font-black text-[#8b5a2b] uppercase tracking-widest mt-1">
                            Mains
                          </p>
                        </div>
                      </div>

                      {/* Target Goal Banner */}
                      <div className="p-3 rounded-xl bg-indigo-500/5 border border-indigo-500/15 flex items-center justify-between text-xs">
                        <span className="text-[#8b5a2b] text-[11px] flex items-center gap-2">
                          <Target className="w-4 h-4 text-indigo-400 shrink-0 animate-pulse" />
                          <span>
                            Complete <strong>3 drills</strong> to trigger{" "}
                            <strong>Tier II Rank</strong>
                          </span>
                        </span>
                        <span className="text-indigo-400 font-serif font-black text-[10px] tracking-wider uppercase font-mono">
                          Target: 85%
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Dual Action CTAs: Practice Remaining in AI Prelims or Write Mains */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                    <Link
                      href={`/ai-prelims?topic=${encodeURIComponent(selectedKeyword.name)}`}
                      className="flex items-center justify-center gap-2 py-3.5 px-3 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-serif font-black text-xs uppercase tracking-widest shadow-[0_0_20px_rgba(245,158,11,0.15)] hover:shadow-[0_0_25px_rgba(245,158,11,0.3)] transition-all text-center hover:scale-[1.02]"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      AI Prelims Drill
                    </Link>

                    <Link
                      href={`/evaluate?question=${encodeURIComponent(generateUPSCQuestionForTopic(selectedKeyword.name, selectedKeyword.paper))}&topic=${encodeURIComponent(selectedKeyword.name)}&paper=${encodeURIComponent(selectedKeyword.paper || '')}`}
                      className="flex items-center justify-center gap-2 py-3.5 px-3 rounded-2xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-serif font-black text-xs uppercase tracking-widest shadow-[0_0_20px_rgba(6,182,212,0.15)] hover:shadow-[0_0_25px_rgba(6,182,212,0.3)] transition-all text-center hover:scale-[1.02]"
                    >
                      <PenTool className="w-3.5 h-3.5" />
                      Mains Portal
                    </Link>
                  </div>
                </div>
              </motion.div>
            ) : (
              <div className=" p-16 text-center text-[#8b5a2b] text-sm font-serif font-bold  shadow-inner flex flex-col items-center justify-center gap-3">
                <HelpCircle className="w-10 h-10 text-slate-600 animate-bounce" />
                <span>Select a topic to launch mastery analysis</span>
              </div>
            )}

            {/* WIDGET 1: RAPID PRACTICE LAUNCHERS */}
            {selectedKeyword && (
              <div className="p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-serif font-black uppercase tracking-widest text-[#8b5a2b] flex items-center gap-2">
                    <Zap className="w-4 h-4 text-amber-400" /> Speed Practise
                    Matrix
                  </h4>
                  <span className="text-[9px] text-amber-400 font-serif font-black uppercase tracking-widest">
                    1-Click Drill
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Link
                    href={`/ai-prelims?topic=${encodeURIComponent(selectedKeyword.name)}&count=5`}
                    className="p-3.5 rounded-2xl bg-[#f9f7f4] border border-[#e5e0d8] hover:border-amber-500/20 hover:bg-[#fdf4ed] transition-all group"
                  >
                    <div className="flex items-center justify-between text-xs font-serif font-black text-[#2a2a2a] mb-1">
                      <span className="flex items-center gap-1.5">
                        <Flame className="w-3.5 h-3.5 text-[#f97316]" /> 5-MCQ
                        Sprint
                      </span>
                      <ChevronRight className="w-3.5 h-3.5 text-[#8b5a2b] group-hover:text-amber-400 group-hover:translate-x-0.5 transition-all" />
                    </div>
                    <p className="text-[10px] text-[#8b5a2b] font-medium">
                      7-Min quick evaluation
                    </p>
                  </Link>

                  <Link
                    href={`/ai-prelims?topic=${encodeURIComponent(selectedKeyword.name)}&count=10`}
                    className="p-3.5 rounded-2xl bg-[#f9f7f4] border border-[#e5e0d8] hover:border-orange-500/20 hover:bg-[#fdf4ed] transition-all group"
                  >
                    <div className="flex items-center justify-between text-xs font-serif font-black text-[#2a2a2a] mb-1">
                      <span className="flex items-center gap-1.5">
                        <Target className="w-3.5 h-3.5 text-indigo-400" />{" "}
                        10-MCQ Exam
                      </span>
                      <ChevronRight className="w-3.5 h-3.5 text-[#8b5a2b] group-hover:text-indigo-400 group-hover:translate-x-0.5 transition-all" />
                    </div>
                    <p className="text-[10px] text-[#8b5a2b] font-medium">
                      Comprehensive concept drill
                    </p>
                  </Link>
                </div>
              </div>
            )}

            {/* WIDGET 1.5: ASSOCIATED QUESTIONS INVENTORY & 1-CLICK SOLVER */}
            {selectedKeyword && (
              <div className="p-5 space-y-3.5 border-t border-[#e5e0d8] bg-[#f9f7f4]/50">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-serif font-black uppercase tracking-widest text-[#8b5a2b] flex items-center gap-2">
                    <HelpCircle className="w-4 h-4 text-[#f97316]" /> Associated Questions
                  </h4>
                  <span className="text-[10px] text-[#f97316] font-mono font-bold px-2 py-0.5 rounded-md bg-[#f97316]/10 border border-[#f97316]/20">
                    {associatedQuestions.length} Available
                  </span>
                </div>

                {/* Filter Tabs */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                  {(["all", "prelims", "quiz", "mains"] as const).map((tab) => {
                    const active = questionFilter === tab;
                    const count =
                      tab === "all"
                        ? associatedQuestions.length
                        : tab === "prelims"
                        ? associatedQuestions.filter((q) => q.source === "prelims_bank").length
                        : tab === "quiz"
                        ? associatedQuestions.filter((q) => q.source === "quiz_series").length
                        : associatedQuestions.filter((q) => q.source === "mains_bank").length;

                    const label =
                      tab === "all"
                        ? `All (${count})`
                        : tab === "prelims"
                        ? `Prelims Bank (${count})`
                        : tab === "quiz"
                        ? `Quiz Series (${count})`
                        : `Mains (${count})`;

                    return (
                      <button
                        key={tab}
                        onClick={() => setQuestionFilter(tab)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all whitespace-nowrap ${
                          active
                            ? "bg-[#f97316] text-white font-bold shadow-sm"
                            : "bg-white/80 border border-[#e5e0d8] text-[#8b5a2b] hover:bg-[#fff9f2]"
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>

                {/* Question List */}
                {loadingQuestions ? (
                  <div className="py-6 flex flex-col items-center justify-center gap-2 text-[#8b5a2b]">
                    <Loader2 className="w-5 h-5 animate-spin text-[#f97316]" />
                    <span className="text-xs font-medium">Loading syllabus questions...</span>
                  </div>
                ) : filteredQuestionsList.length === 0 ? (
                  <div className="p-4 rounded-xl border border-dashed border-[#e5e0d8] bg-white/40 text-center text-xs text-[#8b5a2b]">
                    No questions found in this filter tab. Tap 'AI Prelims Drill' above to generate custom MCQs!
                  </div>
                ) : (
                  <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                    {filteredQuestionsList.map((q, idx) => {
                      const isPrelims = q.source === "prelims_bank";
                      const isQuiz = q.source === "quiz_series";
                      const isMains = q.source === "mains_bank";

                      const href = isPrelims
                        ? `/question-bank?qid=${q.id}`
                        : isQuiz
                        ? `/quiz?qid=${q.id}`
                        : `/evaluate?question=${encodeURIComponent(q.questionText)}`;

                      const badgeClasses = isPrelims
                        ? "bg-indigo-500/10 text-indigo-600 border-indigo-500/20"
                        : isQuiz
                        ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/20"
                        : "bg-cyan-500/10 text-cyan-600 border-cyan-500/20";

                      return (
                        <Link
                          key={q.id || `q-${idx}`}
                          href={href}
                          className="block p-3 rounded-xl bg-white border border-[#e5e0d8] hover:border-[#f97316]/40 hover:bg-[#fffbf7] transition-all group shadow-sm"
                        >
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <span
                              className={`text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border ${badgeClasses}`}
                            >
                              {q.sourceLabel}
                            </span>
                            <span className="text-[10px] font-bold text-[#f97316] flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
                              {isMains ? "Write Answer" : "Solve MCQ"}
                              <ChevronRight className="w-3 h-3" />
                            </span>
                          </div>
                          <p className="text-xs text-[#2a2a2a] line-clamp-2 leading-relaxed font-serif">
                            {q.questionText}
                          </p>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            )}



            {/* WIDGET 3: MACRO GS PAPERS COVERAGE METRICS - FIXED BUGS AND DESIGN */}
            <div className="p-5 space-y-4.5">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-serif font-black uppercase tracking-widest text-[#8b5a2b] flex items-center gap-2">
                    <Activity className="w-4 h-4 text-emerald-400" /> GS Paper
                    Coverage Matrix
                  </h4>
                  <p className="text-[10px] text-[#8b5a2b] font-medium mt-0.5">
                    Completed syllabus tags per GS paper
                  </p>
                </div>
                <span className="text-[10px] font-serif font-black text-emerald-400 font-mono px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/20 shrink-0 shadow-inner">
                  {metrics.attempted} / {metrics.total} Topics (
                  {metrics.coveragePct}%)
                </span>
              </div>

              <div className="space-y-3 pt-1">
                {[
                  {
                    paper: "GS1",
                    title: "History, Art & Geography",
                    color: "from-rose-500 to-red-500",
                    text: "text-rose-400",
                  },
                  {
                    paper: "GS2",
                    title: "Polity, Governance & IR",
                    color: "from-amber-500 to-orange-500",
                    text: "text-amber-400",
                  },
                  {
                    paper: "GS3",
                    title: "Economy, Environment & Science",
                    color: "from-emerald-500 to-teal-500",
                    text: "text-emerald-400",
                  },
                  {
                    paper: "GS4",
                    title: "Ethics, Integrity & Aptitude",
                    color: "from-purple-500 to-indigo-500",
                    text: "text-purple-400",
                  },
                ].map((p) => {
                  const paperKws = allKeywords.filter(
                    (k) => k.paper === p.paper,
                  );
                  let paperAttempted = 0;
                  paperKws.forEach((k) => {
                    const stats = userAttendance[k.id];
                    const solved = stats
                      ? (stats.prelimsUnlimitedAttended ||
                          stats.prelimsAttended ||
                          0) +
                        (stats.aiPrelimsAttended || 0) +
                        (stats.quizSeriesAttended || 0) +
                        (stats.mainsAttended || 0)
                      : 0;
                    if (solved > 0) paperAttempted++;
                  });
                  const paperPct =
                    paperKws.length > 0
                      ? Math.round((paperAttempted / paperKws.length) * 100)
                      : 0;

                  return (
                    <div
                      key={p.paper}
                      className="p-3 rounded-xl bg-[#fdfbf7] border border-[#e5e0d8] space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs font-serif font-bold">
                        <div className="flex items-center gap-2">
                          <span
                            className={`font-serif font-black uppercase tracking-widest ${p.text}`}
                          >
                            {p.paper}
                          </span>
                          <span className="text-[10px] sm:text-[11px] text-[#8b5a2b] font-normal truncate">
                            {p.title}
                          </span>
                        </div>
                        <span className="text-[10px] sm:text-[11px] text-[#333333] font-serif font-black font-mono shrink-0">
                          {paperKws.length > 0
                            ? `${paperAttempted}/${paperKws.length} Topics`
                            : "0 Topics"}
                        </span>
                      </div>
                      <div className="relative w-full h-2 bg-[#fdf4ed] rounded-full overflow-hidden border border-[#e5e0d8]">
                        <div
                          className={`absolute top-0 left-0 h-full bg-gradient-to-r ${p.color} rounded-full transition-all duration-700`}
                          style={{
                            width: `${Math.max(paperPct, paperAttempted > 0 ? 5 : 0)}%`,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
