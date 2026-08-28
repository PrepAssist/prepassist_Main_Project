# Progress Analytics — In-Depth Documentation

## 1. Overview & Mission
**Progress Analytics** is the centralized telemetry dashboard of PrepAssist AI. UPSC Civil Services preparation spans 12–18 months across vast, disparate subjects. Without empirical data, aspirants fall prey to cognitive biases—overestimating their confidence in familiar subjects while neglecting weaker areas.

Progress Analytics unifies test performance telemetry across all testing modules (**Test Quiz Series**, **AI Prelims Array**, and **Prelims Question Bank**) into actionable, real-time diagnostic charts and subject mastery indexes.

---

## 2. Core Capabilities & Feature Matrix

| Metric / Feature | Description | Calculation / Purpose |
|---|---|---|
| **Cumulative Accuracy** | Overall percentage of correct attempts across all tests taken on the platform. | $\frac{\text{Total Correct}}{\text{Total Attempted}} \times 100$ |
| **Multi-Source Filtering** | Filter analytics by test source: **All Sources**, **Document Quizzes**, **AI Prelims**, or **Question Bank**. | Source-based array filter in state |
| **Subject-Wise Telemetry** | Granular breakdown of attempts, correct answers, and errors per core UPSC subject. | Aggregates `subjectAnalytics` object from individual quiz results |
| **Error Diagnostic Ratio** | Tracks wrong answers to quantify negative marking exposure ($-0.66$ penalty per error in UPSC Prelims). | Total Incorrect count & error-rate trend |
| **Test Volume Tracker** | Displays total tests taken and aggregate questions solved over the preparation lifecycle. | Aggregated count cards |
| **Responsive Visual Dashboard** | Clean dark-mode dashboard with animated progress bars, badges, and card grids. | Framer Motion animations in `src/app/progress/page.tsx` |

---

## 3. Architecture & Technical Pipeline

```mermaid
graph TD
    subgraph Test Ingestion Sources
        Q1[Test Quiz Series]
        Q2[AI Prelims Array]
        Q3[Prelims Question Bank]
    end
    
    Q1 & Q2 & Q3 -->|Log Result Payload| DB[(Firestore: quiz_results)]
    
    subgraph Analytics Computation Engine
        DB -->|Query User Records| FetchProgress[fetchUserProgress uid]
        FetchProgress --> Aggregator[Cumulative Telemetry Aggregator]
        Aggregator --> FilterState{Active Filter: All / Source}
        FilterState --> SubjectAggregator[Subject Matrix Calculator]
        SubjectAggregator --> MetricsState[Computed Dashboard State]
    end
    
    MetricsState --> UI[Progress Analytics Page View]
```

### Technical Components:
- **Client Route**: `src/app/progress/page.tsx`
- **Data Fetcher**: `src/lib/quiz.ts` (`fetchUserProgress(userId)`)
- **Firestore Collection**: `quiz_results` (Queried by `userId`, sorted by completion timestamp)

---

## 4. Data Models & Aggregation Logic

### Aggregation Formula in Code:
```typescript
// Filtered Results
const filteredHistory = activeFilter === "All Sources" 
  ? history 
  : history.filter(h => h.source === activeFilter);

const totalTests = filteredHistory.length;
const totalQuestions = filteredHistory.reduce((sum, r) => sum + r.totalQuestions, 0);
const totalCorrect = filteredHistory.reduce((sum, r) => sum + r.correctAnswers, 0);
const totalWrong = filteredHistory.reduce((sum, r) => sum + r.wrongAnswers, 0);
const cumulativeAccuracy = totalQuestions > 0 
  ? Math.round((totalCorrect / totalQuestions) * 100) 
  : 0;

// Subject Breakdown Aggregation
const globalSubjects: Record<string, { attempted: number; correct: number; wrong: number }> = {};
filteredHistory.forEach(r => {
  if (r.subjectAnalytics) {
    Object.entries(r.subjectAnalytics).forEach(([sub, stats]) => {
      if (sub === "Unknown") return;
      if (!globalSubjects[sub]) globalSubjects[sub] = { attempted: 0, correct: 0, wrong: 0 };
      globalSubjects[sub].attempted += stats.attempted;
      globalSubjects[sub].correct += stats.correct;
      globalSubjects[sub].wrong += stats.wrong;
    });
  }
});
```

---

## 5. Step-by-Step User Journey

1. **Accessing the Dashboard**: Navigate to `/progress`. The system immediately retrieves all historical test sessions from Firestore.
2. **Reviewing High-Level Metrics**:
   - Check the **Cumulative Accuracy** card (Target benchmark: $\ge 75\%$ for UPSC Prelims safety).
   - Check **Total Questions Attempted** (Benchmark: 5,000+ questions before Prelims exam date).
3. **Filtering by Test Origin**:
   - Select **AI Prelims** to inspect topic-wise quiz performance.
   - Select **Question Bank** to see performance on broad multi-subject mock sessions.
4. **Inspecting Subject Accuracy Bars**:
   - Look at the **Subject Performance Grid** (Polity, Economy, Geography, Environment, History, Sci-Tech).
   - Compare the progress bar (Accuracy %) against the total attempted volume to identify false positives (e.g., $100\%$ accuracy on only 2 questions vs. $70\%$ accuracy across 300 questions).
5. **Formulating Action Items**: Aspirants note down subjects with accuracy $<60\%$ and immediately schedule targeted AI Prelims Array sessions.

---

## 6. UPSC Strategic Insights & Benchmarks

| Metric | Danger Zone | Safe Zone | Topper Benchmark | Action Required |
|---|---|---|---|---|
| **Overall Accuracy** | $< 55\%$ | $65\% - 75\%$ | $> 80\%$ | Revisit basic NCERTs and standard reference textbooks. |
| **Polity & Economy Accuracy** | $< 65\%$ | $75\% - 85\%$ | $> 90\%$ | These are core scoring subjects; errors here heavily penalize ranking. |
| **Error-to-Correct Ratio** | $> 1 : 2$ | $1 : 3$ | $< 1 : 5$ | Stop blind guessing; practice elimination rules in Sweep 2 & 3. |

> [!IMPORTANT]
> **Weekly Analytics Audit**: Conduct a 10-minute audit every Sunday evening to reallocate study hours for the upcoming week based on your lowest-scoring subject bar.
