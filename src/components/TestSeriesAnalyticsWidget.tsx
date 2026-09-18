"use client";

import { useState, useMemo, useEffect } from "react";
import { 
  ChevronUp, 
  ChevronRight, 
  Filter, 
  ArrowRight,
  Sparkles,
  TrendingUp,
  SlidersHorizontal,
  Crosshair
} from "lucide-react";
import Link from "next/link";
import { fetchUserProgress, fetchUserTestSeries, QuizResult, TestSeriesItem } from "@/lib/quiz";

export type TimeFilter = "all" | "30d" | "7d";
export type XAxisDimension = "subject" | "time";
export type YAxisDimension = "accuracy" | "time";

interface TestSeriesAnalyticsWidgetProps {
  userId?: string | null;
}

interface TestDataPoint {
  xLabel: string;
  yValue: number;       // 0 - 100 percentage
  attempted: number;
  correct: number;
  dateStr: string;
  title: string;
  subject: string;
}

interface TestLineSeries {
  id: string;
  title: string;
  dateStr: string;
  color: string;
  points: TestDataPoint[];
  pathD: string;
  areaD: string;
  avgAccuracy: number;
}

// Curated authentic UPSC test data for rich baseline & fallback exploration
const DEMO_TESTS: {
  title: string;
  dateStr: string;
  daysAgo: number;
  color: string;
  scores: Record<string, { attempted: number; correct: number }>;
}[] = [
  {
    title: "Vision IAS Mock 1",
    dateStr: "15 Sep",
    daysAgo: 2,
    color: "#f97316", // Orange
    scores: {
      "Polity": { attempted: 25, correct: 21 },
      "Economy": { attempted: 20, correct: 16 },
      "History": { attempted: 25, correct: 17 },
      "Geography": { attempted: 15, correct: 13 },
      "Environment": { attempted: 15, correct: 11 },
    }
  },
  {
    title: "ForumIAS Test 2",
    dateStr: "13 Sep",
    daysAgo: 4,
    color: "#6366f1", // Indigo
    scores: {
      "Polity": { attempted: 20, correct: 16 },
      "Economy": { attempted: 25, correct: 21 },
      "History": { attempted: 20, correct: 14 },
      "Geography": { attempted: 20, correct: 15 },
      "Environment": { attempted: 15, correct: 10 },
    }
  },
  {
    title: "Vajiram & Ravi 4",
    dateStr: "11 Sep",
    daysAgo: 6,
    color: "#10b981", // Emerald
    scores: {
      "Polity": { attempted: 30, correct: 25 },
      "Economy": { attempted: 20, correct: 14 },
      "History": { attempted: 20, correct: 11 },
      "Geography": { attempted: 15, correct: 12 },
      "Environment": { attempted: 15, correct: 13 },
    }
  },
  {
    title: "InsightsIAS Mock",
    dateStr: "05 Sep",
    daysAgo: 12,
    color: "#8b5cf6", // Purple
    scores: {
      "Polity": { attempted: 20, correct: 14 },
      "Economy": { attempted: 25, correct: 19 },
      "History": { attempted: 25, correct: 18 },
      "Geography": { attempted: 15, correct: 12 },
      "Environment": { attempted: 15, correct: 11 },
    }
  }
];

export default function TestSeriesAnalyticsWidget({ userId }: TestSeriesAnalyticsWidgetProps) {
  // Navigation & Dimension Configuration
  const [xAxisDim, setXAxisDim] = useState<XAxisDimension>("subject"); // "subject" (default) | "time"
  const [yAxisDim, setYAxisDim] = useState<YAxisDimension>("accuracy"); // "accuracy" | "time"
  const [timeFilter, setTimeFilter] = useState<TimeFilter>("all");

  // Selected / Active line from the legend
  const [activeLineTitle, setActiveLineTitle] = useState<string | null>(null);

  // OLAP Drill State
  const [drilledSubject, setDrilledSubject] = useState<string | null>(null);
  const [drilledTitle, setDrilledTitle] = useState<string | null>(null);
  const [drilledTime, setDrilledTime] = useState<string | null>(null);

  // Drill-Cross State: Isolate or cross-compare a specific subject
  const [crossSubject, setCrossSubject] = useState<string>("all");

  // Data Loading & Mode Toggle
  const [quizResults, setQuizResults] = useState<QuizResult[]>([]);
  const [testSeriesList, setTestSeriesList] = useState<TestSeriesItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [dataSourceMode, setDataSourceMode] = useState<"user" | "demo">("user");

  // Interactive Hover State on the Line Graph
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [hoveredPoint, setHoveredPoint] = useState<TestDataPoint | null>(null);

  useEffect(() => {
    let isMounted = true;
    const loadData = async () => {
      setIsLoading(true);
      try {
        if (userId) {
          const [results, series] = await Promise.all([
            fetchUserProgress(userId),
            fetchUserTestSeries(userId)
          ]);
          if (isMounted) {
            setQuizResults(results);
            setTestSeriesList(series);
            if (results.length === 0) setDataSourceMode("demo");
          }
        } else {
          if (isMounted) setDataSourceMode("demo");
        }
      } catch (err) {
        console.error("Error loading test series analytics:", err);
        if (isMounted) setDataSourceMode("demo");
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };
    loadData();
    return () => { isMounted = false; };
  }, [userId]);

  const isUsingDemo = dataSourceMode === "demo" || (quizResults.length === 0 && !isLoading);

  // Available Line Palette Colors
  const LINE_COLORS = ["#f97316", "#6366f1", "#10b981", "#8b5cf6", "#ec4899", "#06b6d4"];

  // Normalize Parsed Telemetry Tests
  const testsData = useMemo(() => {
    const now = Date.now();
    const cutoffDays = timeFilter === "7d" ? 7 : timeFilter === "30d" ? 30 : 99999;
    const cutoffMs = now - cutoffDays * 86400000;

    interface ParsedTest {
      id: string;
      title: string;
      dateStr: string;
      timestampMs: number;
      color: string;
      scores: Record<string, { attempted: number; correct: number }>;
    }

    const list: ParsedTest[] = [];

    if (isUsingDemo) {
      DEMO_TESTS.forEach((test, idx) => {
        const testTimestamp = now - test.daysAgo * 86400000;
        if (testTimestamp >= cutoffMs) {
          list.push({
            id: `demo-${idx}`,
            title: test.title,
            dateStr: test.dateStr,
            timestampMs: testTimestamp,
            color: test.color,
            scores: test.scores
          });
        }
      });
    } else {
      quizResults.forEach((qr, idx) => {
        const qrDate = qr.timestamp?.seconds ? new Date(qr.timestamp.seconds * 1000) : new Date();
        const timestampMs = qrDate.getTime();
        if (timestampMs >= cutoffMs) {
          const parts = qrDate.toISOString().split("T")[0].split("-");
          const dateStr = parts.length === 3 ? `${parts[2]}/${parts[1]}` : "Recent";
          const matchingSeries = testSeriesList.find(s => 
            s.id === qr.testSeriesId ||
            (qr.topic && (s.title?.toLowerCase().includes(qr.topic.toLowerCase()) || s.fileName?.toLowerCase().includes(qr.topic.toLowerCase())))
          );

          let title = "";
          if (matchingSeries?.title) {
            title = matchingSeries.title.replace(/\s+/g, " ").trim();
          } else if (qr.topic) {
            const cleaned = qr.topic.replace(/[-_]/g, " ").replace(/\s+/g, " ").trim();
            title = cleaned.length <= 4 ? cleaned.toUpperCase() : (cleaned.charAt(0).toUpperCase() + cleaned.slice(1));
          } else if (qr.source && qr.source !== "topic" && qr.source !== "pdf") {
            title = qr.source;
          } else {
            title = `Test Series #${idx + 1}`;
          }

          const scores: Record<string, { attempted: number; correct: number }> = {};

          if (qr.subjectAnalytics && Object.keys(qr.subjectAnalytics).length > 0) {
            Object.entries(qr.subjectAnalytics).forEach(([sub, stats]) => {
              scores[sub] = {
                attempted: Number(stats.attempted) || 0,
                correct: Number(stats.correct) || 0
              };
            });
          } else if (Array.isArray(qr.questions) && qr.questions.length > 0) {
            const userAnswers = qr.answers || [];
            qr.questions.forEach((q: any, qIdx: number) => {
              let s = q.subject || q.subtopic || title || "General Studies";
              if (s === "General" || s === "Generated") {
                s = title || "General Studies";
              }
              if (s.length <= 4) s = s.toUpperCase();
              else s = s.charAt(0).toUpperCase() + s.slice(1);

              if (!scores[s]) scores[s] = { attempted: 0, correct: 0 };
              scores[s].attempted++;
              const isCorrect = userAnswers[qIdx] === q.correctIndex || (userAnswers[qIdx] !== undefined && userAnswers[qIdx] === q.correctAnswer);
              if (isCorrect) scores[s].correct++;
            });
          } else if (matchingSeries?.questions && matchingSeries.questions.length > 0) {
            const subCounts: Record<string, number> = {};
            matchingSeries.questions.forEach((q: any) => {
              const s = q.subject || "General Studies";
              subCounts[s] = (subCounts[s] || 0) + 1;
            });
            const totalQ = matchingSeries.questions.length;
            const userCorrect = Number(qr.correctAnswers) || 0;
            const ratio = totalQ > 0 ? userCorrect / totalQ : 0;
            Object.entries(subCounts).forEach(([sub, count]) => {
              scores[sub] = {
                attempted: count,
                correct: Math.round(count * ratio)
              };
            });
          } else {
            scores["General Studies"] = {
              attempted: Number(qr.totalQuestions) || 100,
              correct: Number(qr.correctAnswers) || 0
            };
          }

          list.push({
            id: qr.id || `row-${idx}`,
            title,
            dateStr,
            timestampMs,
            color: LINE_COLORS[idx % LINE_COLORS.length],
            scores
          });
        }
      });
    }

    return list;
  }, [isUsingDemo, quizResults, testSeriesList, timeFilter]);

  // Distinct Subjects on X-Axis
  const allSubjects = useMemo(() => {
    const set = new Set<string>();
    testsData.forEach(t => Object.keys(t.scores).forEach(s => set.add(s)));
    if (set.size < 3) {
      ["Polity", "Economy", "History", "Geography", "Environment"].forEach(s => set.add(s));
    }
    return Array.from(set);
  }, [testsData]);

  // Sort tests chronologically for accurate timeline progression
  const sortedTests = useMemo(() => {
    return [...testsData].sort((a, b) => a.timestampMs - b.timestampMs);
  }, [testsData]);

  // Distinct Dates for Timeline mode in chronological order
  const allDates = useMemo(() => {
    const dates: string[] = [];
    sortedTests.forEach(t => {
      if (!dates.includes(t.dateStr)) dates.push(t.dateStr);
    });
    return dates;
  }, [sortedTests]);

  // Active X-Axis categories based on selected dimension & drill state
  const xCategories = useMemo(() => {
    if (xAxisDim === "time") {
      return allDates;
    }
    if (drilledSubject) return [drilledSubject];
    if (crossSubject !== "all") return [crossSubject];
    return allSubjects;
  }, [xAxisDim, allDates, drilledSubject, crossSubject, allSubjects]);

  // Filtered Tests based on active title or drill state
  const activeTests = useMemo(() => {
    let list = testsData;
    if (activeLineTitle && xAxisDim === "subject") {
      list = list.filter(t => t.title === activeLineTitle);
    }
    if (drilledTitle) {
      list = list.filter(t => t.title === drilledTitle);
    }
    if (drilledTime) {
      list = list.filter(t => t.dateStr === drilledTime);
    }
    return list;
  }, [testsData, activeLineTitle, xAxisDim, drilledTitle, drilledTime]);

  // SVG Coordinate Constants
  const SVG_W = 640;
  const SVG_H = 220;
  const PAD_LEFT = 48;
  const PAD_RIGHT = 30;
  const PAD_TOP = 25;
  const PAD_BOTTOM = 38;

  const plotW = SVG_W - PAD_LEFT - PAD_RIGHT;
  const plotH = SVG_H - PAD_TOP - PAD_BOTTOM;

  // X Coordinate positions for categories
  const xPositions = useMemo(() => {
    return xCategories.map((cat, idx) => {
      const step = xCategories.length > 1 ? plotW / (xCategories.length - 1) : plotW / 2;
      return {
        label: cat,
        x: xCategories.length > 1 ? PAD_LEFT + idx * step : PAD_LEFT + plotW / 2,
        index: idx
      };
    });
  }, [xCategories, plotW]);

  // Generate Drawn Line Series Data
  const drawnLines = useMemo<TestLineSeries[]>(() => {
    if (xAxisDim === "subject") {
      // Dimension 1: Each line is a test paper across subjects
      return activeTests.map((test) => {
        const pts: TestDataPoint[] = [];

        xPositions.forEach((xp) => {
          const sc = test.scores[xp.label];
          const attempted = sc ? sc.attempted : 0;
          const correct = sc ? sc.correct : 0;
          const acc = attempted > 0 ? Math.round((correct / attempted) * 100) : 0;
          const yVal = yAxisDim === "time"
            ? Math.min(100, Math.round((attempted * 1.2 / 120) * 100))
            : acc;

          pts.push({
            xLabel: xp.label,
            yValue: yVal,
            attempted,
            correct,
            dateStr: test.dateStr,
            title: test.title,
            subject: xp.label
          });
        });

        let pathD = "";
        let areaD = "";

        if (pts.length > 0) {
          const coords = pts.map((pt, i) => {
            const x = xPositions[i].x;
            const y = PAD_TOP + (1 - pt.yValue / 100) * plotH;
            return { x, y };
          });

          pathD = `M ${coords[0].x} ${coords[0].y}`;
          for (let i = 1; i < coords.length; i++) {
            const prev = coords[i - 1];
            const curr = coords[i];
            const midX = (prev.x + curr.x) / 2;
            pathD += ` C ${midX} ${prev.y}, ${midX} ${curr.y}, ${curr.x} ${curr.y}`;
          }

          const baselineY = PAD_TOP + plotH;
          areaD = `${pathD} L ${coords[coords.length - 1].x} ${baselineY} L ${coords[0].x} ${baselineY} Z`;
        }

        const totalAcc = pts.reduce((sum, p) => sum + p.yValue, 0);
        const avgAccuracy = pts.length > 0 ? Math.round(totalAcc / pts.length) : 0;

        return {
          id: test.id,
          title: test.title,
          dateStr: test.dateStr,
          color: test.color,
          points: pts,
          pathD,
          areaD,
          avgAccuracy
        };
      });
    } else {
      // Dimension 2: Timeline mode — lines represent subjects trending across test dates
      const subjectsToPlot = activeLineTitle 
        ? allSubjects.filter(s => s === activeLineTitle)
        : crossSubject !== "all"
        ? allSubjects.filter(s => s === crossSubject)
        : allSubjects;

      return subjectsToPlot.map((sub, sIdx) => {
        const pts: TestDataPoint[] = [];
        const color = LINE_COLORS[sIdx % LINE_COLORS.length];

        sortedTests.forEach((test) => {
          const sc = test.scores[sub];
          const attempted = sc ? sc.attempted : 0;
          const correct = sc ? sc.correct : 0;
          const acc = attempted > 0 ? Math.round((correct / attempted) * 100) : 0;
          const yVal = yAxisDim === "time"
            ? Math.min(100, Math.round((attempted * 1.2 / 120) * 100))
            : acc;

          pts.push({
            xLabel: test.dateStr,
            yValue: yVal,
            attempted,
            correct,
            dateStr: test.dateStr,
            title: test.title,
            subject: sub
          });
        });

        let pathD = "";
        let areaD = "";

        if (pts.length > 0) {
          const coords = pts.map((pt, i) => {
            const x = xPositions[i] ? xPositions[i].x : PAD_LEFT + (plotW / (pts.length - 1 || 1)) * i;
            const y = PAD_TOP + (1 - pt.yValue / 100) * plotH;
            return { x, y };
          });

          pathD = `M ${coords[0].x} ${coords[0].y}`;
          for (let i = 1; i < coords.length; i++) {
            const prev = coords[i - 1];
            const curr = coords[i];
            const midX = (prev.x + curr.x) / 2;
            pathD += ` C ${midX} ${prev.y}, ${midX} ${curr.y}, ${curr.x} ${curr.y}`;
          }

          const baselineY = PAD_TOP + plotH;
          areaD = `${pathD} L ${coords[coords.length - 1].x} ${baselineY} L ${coords[0].x} ${baselineY} Z`;
        }

        const totalAcc = pts.reduce((sum, p) => sum + p.yValue, 0);
        const avgAccuracy = pts.length > 0 ? Math.round(totalAcc / pts.length) : 0;

        return {
          id: `sub-${sub}`,
          title: sub,
          dateStr: "Timeline",
          color,
          points: pts,
          pathD,
          areaD,
          avgAccuracy
        };
      });
    }
  }, [xAxisDim, activeTests, xPositions, yAxisDim, plotH, activeLineTitle, allSubjects, crossSubject, sortedTests, LINE_COLORS, PAD_LEFT, plotW]);

  // Drill Handlers
  const handleDrillSubject = (sub: string) => {
    setDrilledSubject(prev => prev === sub ? null : sub);
  };

  const handleDrillTitle = (title: string) => {
    setDrilledTitle(prev => prev === title ? null : title);
  };

  const handleDrillTime = (dateStr: string) => {
    setDrilledTime(prev => prev === dateStr ? null : dateStr);
  };

  const handleDrillPoint = (pt: TestDataPoint) => {
    if (drilledSubject && drilledTitle) {
      setDrilledSubject(null);
      setDrilledTitle(null);
    } else {
      setDrilledSubject(pt.subject);
      setDrilledTitle(pt.title);
    }
  };

  const handleDrillUp = () => {
    if (drilledTime) setDrilledTime(null);
    else if (drilledTitle && drilledSubject) setDrilledTitle(null);
    else {
      setDrilledTitle(null);
      setDrilledSubject(null);
      setActiveLineTitle(null);
    }
  };

  const isDrilled = !!(drilledSubject || drilledTitle || drilledTime || activeLineTitle);

  return (
    <div className="bg-[#fdfbf7] border border-[#d1c8b8] rounded-[2rem] p-6 shadow-sm relative overflow-hidden flex flex-col justify-between h-full transition-all">
      {/* Background Ambience */}
      <div className="absolute top-0 right-0 w-48 h-48 bg-[#f97316]/5 rounded-full blur-3xl pointer-events-none" />

      <div>
        {/* Top Header & Navigation Bar */}
        <div className="flex items-center justify-between gap-3 mb-3 flex-wrap">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#f3efe9] border border-[#d1c8b8] flex items-center justify-center text-[#f97316] shadow-sm">
              <TrendingUp className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-[#8b5a2b]">
                <span>UPSC Exam Analytics</span>
                {/* Data Source Mode Toggle */}
                <button
                  onClick={() => setDataSourceMode(prev => prev === "user" ? "demo" : "user")}
                  className={`px-1.5 py-0.5 rounded font-bold text-[9px] transition-all flex items-center gap-1 border ${isUsingDemo ? "bg-[#f97316]/10 text-[#f97316] border-[#f97316]/30 hover:bg-[#f97316]/20" : "bg-emerald-500/10 text-emerald-600 border-emerald-500/30 hover:bg-emerald-500/20"}`}
                  title="Toggle live attempts vs sample UPSC matrix"
                >
                  <Sparkles className="w-2.5 h-2.5" />
                  {isUsingDemo ? "Sample UPSC Matrix" : "My Attempts"}
                </button>
              </div>
              <h3 className="text-base font-black text-[#2a2a2a] font-serif tracking-tight flex items-center gap-1.5">
                Test Series Line Graph
              </h3>
            </div>
          </div>

          {/* Controls: Drill Up, X-Axis Switcher, Y-Axis Dropdown, Time Window */}
          <div className="flex items-center gap-2 flex-wrap">
            {/* Context-aware Drill-Up Button */}
            {isDrilled && (
              <button
                onClick={handleDrillUp}
                className="px-2.5 py-1 bg-white border border-[#f97316]/40 hover:border-[#f97316] text-[#f97316] text-xs font-black rounded-lg transition-all flex items-center gap-1 shadow-sm hover:shadow active:scale-95 text-[11px]"
                title="Drill up to previous view"
              >
                <ChevronUp className="w-3.5 h-3.5" />
                {drilledTime ? "Drill Up (Time)" : "Drill Up"}
              </button>
            )}

            {/* X-Axis Dimension Selector (Subject vs Timeline) */}
            <div className="flex items-center bg-white p-0.5 rounded-lg border border-[#d1c8b8] shadow-xs">
              <span className="text-[9px] font-black uppercase tracking-wider text-[#8b5a2b] px-1.5">X-Axis:</span>
              <button
                onClick={() => { setXAxisDim("subject"); setActiveLineTitle(null); }}
                className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all ${xAxisDim === "subject" ? "bg-[#f97316] text-white font-black" : "text-[#666666] hover:text-[#2a2a2a]"}`}
              >
                Subject
              </button>
              <button
                onClick={() => { setXAxisDim("time"); setActiveLineTitle(null); }}
                className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all ${xAxisDim === "time" ? "bg-[#f97316] text-white font-black" : "text-[#666666] hover:text-[#2a2a2a]"}`}
              >
                Time
              </button>
            </div>

            {/* Y-Axis Dropdown: Accuracy % vs Time */}
            <div className="relative">
              <select
                value={yAxisDim}
                onChange={(e) => setYAxisDim(e.target.value as YAxisDimension)}
                className="text-xs font-bold bg-white border border-[#d1c8b8] text-[#2a2a2a] rounded-lg px-2.5 py-1 pr-6 focus:outline-none focus:border-[#f97316] cursor-pointer shadow-sm appearance-none"
                title="Select Y-Axis Dimension"
              >
                <option value="accuracy">Y: Title Accuracy %</option>
                <option value="time">Y: Time Window</option>
              </select>
              <SlidersHorizontal className="w-3 h-3 text-[#8b5a2b] absolute right-1.5 top-2 pointer-events-none opacity-60" />
            </div>

            {/* Time Filter Window Pills */}
            <div className="flex items-center bg-white p-0.5 rounded-lg border border-[#d1c8b8] shadow-xs">
              {(["all", "30d", "7d"] as const).map((filter) => (
                <button
                  key={filter}
                  onClick={() => setTimeFilter(filter)}
                  className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all ${timeFilter === filter ? "bg-[#2a2a2a] text-white font-black" : "text-[#666666] hover:text-[#2a2a2a]"}`}
                >
                  {filter === "all" ? "All" : filter.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Drawn Line Legend / Filter Strip */}
        <div className="flex items-center gap-2 mb-2.5 overflow-x-auto pb-1 text-xs custom-scrollbar">
          <span className="text-[10px] font-black uppercase tracking-wider text-[#8b5a2b] shrink-0">
            Drawn Lines:
          </span>
          {xAxisDim === "subject" ? (
            <>
              <button
                onClick={() => setActiveLineTitle(null)}
                className={`px-2.5 py-1 rounded-md text-[10px] font-bold shrink-0 transition-all border ${activeLineTitle === null ? "bg-[#2a2a2a] text-white border-[#2a2a2a]" : "bg-white text-[#2a2a2a] border-[#d1c8b8] hover:border-slate-400"}`}
              >
                All Papers ({testsData.length})
              </button>
              {testsData.map((test) => {
                const isActive = activeLineTitle === test.title;
                return (
                  <button
                    key={test.id}
                    onClick={() => setActiveLineTitle(isActive ? null : test.title)}
                    className={`px-2.5 py-1 rounded-md text-[10px] shrink-0 transition-all border flex items-center gap-1.5 ${
                      isActive 
                        ? "bg-white border-2 text-[#2a2a2a] shadow-xs font-black" 
                        : "bg-white border-[#d1c8b8] text-[#555555] hover:border-slate-400 font-bold"
                    }`}
                    style={{ borderColor: isActive ? test.color : undefined }}
                  >
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: test.color }} />
                    <span className="truncate max-w-[140px] text-[#2a2a2a]">{test.title}</span>
                  </button>
                );
              })}
            </>
          ) : (
            <>
              <button
                onClick={() => setActiveLineTitle(null)}
                className={`px-2.5 py-1 rounded-md text-[10px] font-bold shrink-0 transition-all border ${activeLineTitle === null ? "bg-[#2a2a2a] text-white border-[#2a2a2a]" : "bg-white text-[#2a2a2a] border-[#d1c8b8] hover:border-slate-400"}`}
              >
                All Subjects ({allSubjects.length})
              </button>
              {allSubjects.map((sub, sIdx) => {
                const isActive = activeLineTitle === sub;
                const color = LINE_COLORS[sIdx % LINE_COLORS.length];
                return (
                  <button
                    key={sub}
                    onClick={() => setActiveLineTitle(isActive ? null : sub)}
                    className={`px-2.5 py-1 rounded-md text-[10px] shrink-0 transition-all border flex items-center gap-1.5 ${
                      isActive 
                        ? "bg-white border-2 text-[#2a2a2a] shadow-xs font-black" 
                        : "bg-white border-[#d1c8b8] text-[#555555] hover:border-slate-400 font-bold"
                    }`}
                    style={{ borderColor: isActive ? color : undefined }}
                  >
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: color }} />
                    <span className="truncate max-w-[140px] text-[#2a2a2a]">{sub}</span>
                  </button>
                );
              })}
            </>
          )}
        </div>

        {/* Drill-Cross Subject Selector Pills */}
        {!drilledSubject && xAxisDim === "subject" && (
          <div className="flex items-center gap-1.5 mb-2.5 overflow-x-auto pb-1 text-[10px] custom-scrollbar">
            <span className="font-black uppercase tracking-wider text-[#8b5a2b] shrink-0 flex items-center gap-1">
              <Filter className="w-2.5 h-2.5" /> Drill Cross:
            </span>
            <button
              onClick={() => setCrossSubject("all")}
              className={`px-2.5 py-0.5 rounded-full font-bold shrink-0 transition-all border ${crossSubject === "all" ? "bg-[#2a2a2a] text-white border-[#2a2a2a]" : "bg-white text-[#666666] border-[#d1c8b8] hover:border-slate-400"}`}
            >
              All Subjects
            </button>
            {allSubjects.map((sub) => (
              <button
                key={sub}
                onClick={() => setCrossSubject(crossSubject === sub ? "all" : sub)}
                className={`px-2.5 py-0.5 rounded-full font-bold shrink-0 transition-all border ${crossSubject === sub ? "bg-[#f97316] text-white border-[#f97316]" : "bg-white text-[#666666] border-[#d1c8b8] hover:border-slate-400"}`}
              >
                {sub}
              </button>
            ))}
          </div>
        )}

        {/* TRUE DRAWN LINE GRAPH (SVG COORDINATE CANVAS) */}
        <div className="bg-white rounded-2xl border border-[#d1c8b8]/80 p-3 shadow-inner relative overflow-hidden">
          {testsData.length === 0 && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-white/95 backdrop-blur-xs text-center p-4">
              <TrendingUp className="w-8 h-8 text-slate-300 mb-2" />
              <p className="text-xs font-bold text-slate-700">No Mock Attempts Recorded in this Period</p>
              <p className="text-[11px] text-slate-400 mt-0.5">Switch to &quot;Sample UPSC Matrix&quot; or complete a test paper to view curves.</p>
            </div>
          )}
          <svg
            viewBox={`0 0 ${SVG_W} ${SVG_H}`}
            className="w-full h-[200px] select-none overflow-visible"
            onMouseLeave={() => { setHoveredIndex(null); setHoveredPoint(null); }}
          >
            <defs>
              {/* Gradients for Drawn Line Area Fills */}
              {drawnLines.map((line) => (
                <linearGradient
                  key={`grad-${line.id}`}
                  id={`area-grad-${line.id}`}
                  x1="0%"
                  y1="0%"
                  x2="0%"
                  y2="100%"
                >
                  <stop offset="0%" stopColor={line.color} stopOpacity="0.25" />
                  <stop offset="100%" stopColor={line.color} stopOpacity="0.0" />
                </linearGradient>
              ))}
            </defs>

            {/* 1. HORIZONTAL GRID LINES & Y-AXIS TICKS */}
            {[100, 75, 50, 25, 0].map((tickVal) => {
              const y = PAD_TOP + (1 - tickVal / 100) * plotH;
              return (
                <g key={`y-grid-${tickVal}`}>
                  <line
                    x1={PAD_LEFT}
                    y1={y}
                    x2={SVG_W - PAD_RIGHT}
                    y2={y}
                    stroke="#f0ece5"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                  />
                  <text
                    x={PAD_LEFT - 6}
                    y={y + 3.5}
                    textAnchor="end"
                    fontSize="9"
                    fontWeight="bold"
                    fill="#8b5a2b"
                  >
                    {yAxisDim === "time" ? `${Math.round(tickVal * 1.2)}m` : `${tickVal}%`}
                  </text>
                </g>
              );
            })}

            {/* 2. VERTICAL GRID LINES & X-AXIS TICKS */}
            {xPositions.map((xp, idx) => (
              <g key={`x-grid-${idx}`}>
                <line
                  x1={xp.x}
                  y1={PAD_TOP}
                  x2={xp.x}
                  y2={SVG_H - PAD_BOTTOM}
                  stroke="#f0ece5"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
                {/* X-Axis Tick Label */}
                <text
                  x={xp.x}
                  y={SVG_H - PAD_BOTTOM + 16}
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="bold"
                  fill={hoveredIndex === idx ? "#f97316" : "#555555"}
                  className="cursor-pointer transition-colors hover:fill-[#f97316]"
                  onClick={() => {
                    if (xAxisDim === "subject") handleDrillSubject(xp.label);
                    else handleDrillTime(xp.label);
                  }}
                >
                  {xp.label}
                </text>
              </g>
            ))}

            {/* 3. SOLID X AND Y AXIS BASELINES */}
            {/* Y-Axis Baseline */}
            <line
              x1={PAD_LEFT}
              y1={PAD_TOP - 6}
              x2={PAD_LEFT}
              y2={SVG_H - PAD_BOTTOM}
              stroke="#8b5a2b"
              strokeWidth="1.5"
            />
            {/* X-Axis Baseline */}
            <line
              x1={PAD_LEFT}
              y1={SVG_H - PAD_BOTTOM}
              x2={SVG_W - PAD_RIGHT + 6}
              y2={SVG_H - PAD_BOTTOM}
              stroke="#8b5a2b"
              strokeWidth="1.5"
            />

            {/* 4. DRAWN AREA FILLS UNDER LINES */}
            {drawnLines.map((line) => (
              <path
                key={`area-${line.id}`}
                d={line.areaD}
                fill={`url(#area-grad-${line.id})`}
                opacity={activeLineTitle && activeLineTitle !== line.title ? 0.05 : 0.8}
                className="transition-opacity duration-300 pointer-events-none"
              />
            ))}

            {/* 5. THE DRAWN LINES (CURVES) */}
            {drawnLines.map((line) => (
              <path
                key={`line-${line.id}`}
                d={line.pathD}
                fill="none"
                stroke={line.color}
                strokeWidth={activeLineTitle === line.title ? "3.5" : "2.5"}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeOpacity={activeLineTitle && activeLineTitle !== line.title ? 0.25 : 0.95}
                className="transition-all duration-300"
              />
            ))}

            {/* 6. DRAWN VERTEX DATA POINT NODES */}
            {drawnLines.map((line) => {
              const isDimmed = activeLineTitle && activeLineTitle !== line.title;
              return line.points.map((pt, i) => {
                const x = xPositions[i].x;
                const y = PAD_TOP + (1 - pt.yValue / 100) * plotH;
                const isHovered = hoveredPoint?.title === pt.title && hoveredPoint?.xLabel === pt.xLabel;

                return (
                  <g
                    key={`node-${line.id}-${i}`}
                    className="cursor-pointer"
                    onMouseEnter={() => {
                      setHoveredIndex(i);
                      setHoveredPoint(pt);
                    }}
                    onClick={() => handleDrillPoint(pt)}
                  >
                    {/* Hover Pulse Ring */}
                    {isHovered && (
                      <circle
                        cx={x}
                        cy={y}
                        r="14"
                        fill={line.color}
                        opacity="0.25"
                        className="animate-ping"
                      />
                    )}

                    {/* Main Circular Dot */}
                    <circle
                      cx={x}
                      cy={y}
                      r={isHovered ? 7 : 4.5}
                      fill="#ffffff"
                      stroke={line.color}
                      strokeWidth={isHovered ? "3.5" : "2.5"}
                      opacity={isDimmed ? 0.3 : 1}
                      className="transition-all duration-200"
                    />

                    {/* Accurate percentage or time badge over active node */}
                    {isHovered && (
                      <text
                        x={x}
                        y={y - 10}
                        textAnchor="middle"
                        fontSize="9"
                        fontWeight="900"
                        fill="#2a2a2a"
                        className="select-none pointer-events-none drop-shadow-sm"
                      >
                        {yAxisDim === "time" ? `${Math.round(pt.yValue * 1.2)}m` : `${pt.yValue}%`}
                      </text>
                    )}
                  </g>
                );
              });
            })}

            {/* 7. INTERACTIVE TRACKING GUIDE LINE */}
            {hoveredIndex !== null && (
              <line
                x1={xPositions[hoveredIndex].x}
                y1={PAD_TOP}
                x2={xPositions[hoveredIndex].x}
                y2={SVG_H - PAD_BOTTOM}
                stroke="#f97316"
                strokeWidth="1.5"
                strokeDasharray="4 2"
                opacity="0.8"
                pointerEvents="none"
              />
            )}
          </svg>
        </div>

        {/* Dynamic Detail Card / Coordinate Inspector */}
        <div className="mt-3 min-h-[36px] bg-white border border-[#d1c8b8]/80 rounded-xl px-3.5 py-1.5 flex items-center justify-between text-xs shadow-xs">
          {hoveredPoint ? (
            <div className="flex items-center justify-between w-full gap-2 flex-wrap">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-black text-[#2a2a2a] flex items-center gap-1">
                  <Crosshair className="w-3.5 h-3.5 text-[#f97316]" />
                  [{hoveredPoint.subject}] × [{hoveredPoint.title}]
                </span>
                <span className="text-[11px] font-bold text-slate-400">•</span>
                {yAxisDim === "time" ? (
                  <span className="text-[11px] font-bold text-[#8b5a2b]">
                    {hoveredPoint.attempted} Questions • {Math.round(hoveredPoint.yValue * 1.2)}m Time Window ({hoveredPoint.correct} Correct)
                  </span>
                ) : (
                  <span className="text-[11px] font-bold text-[#8b5a2b]">
                    {hoveredPoint.correct}/{hoveredPoint.attempted} Correct ({hoveredPoint.yValue}% Accuracy)
                  </span>
                )}
                <span className="text-[10px] text-slate-400 font-medium">• {hoveredPoint.dateStr}</span>
              </div>
              <span className="text-[10px] font-black text-[#f97316] flex items-center gap-0.5 shrink-0 bg-[#f97316]/10 px-2 py-0.5 rounded-full">
                Click to Drill Down <ChevronRight className="w-3 h-3" />
              </span>
            </div>
          ) : (
            <div className="flex items-center justify-between w-full text-slate-400 text-[11px]">
              <span>Hover points on the drawn lines to inspect • Click point or subject to drill down</span>
              {isDrilled ? (
                <span className="text-[#f97316] font-bold cursor-pointer hover:underline" onClick={handleDrillUp}>
                  Use &quot;Drill Up&quot; to reset
                </span>
              ) : (
                <span className="text-[#8b5a2b] font-medium">X: {xAxisDim === "subject" ? "Subjects" : "Timeline"} • Y: {yAxisDim === "time" ? "Time Window" : "Accuracy %"}</span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Card Footer */}
      <div className="mt-3 pt-3 border-t border-[#e5e0d8] flex items-center justify-between text-xs">
        <span className="text-[11px] font-medium text-[#666666]">
          {isUsingDemo ? "Drawn Line Graph: UPSC Multi-Series Trend" : `${testsData.length} Real Mock Papers Plotted`}
        </span>
        <Link
          href="/quiz"
          className="text-[11px] font-black text-[#f97316] hover:text-[#ea580c] flex items-center gap-1 group transition-colors"
        >
          Take Test Series <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
        </Link>
      </div>
    </div>
  );
}
