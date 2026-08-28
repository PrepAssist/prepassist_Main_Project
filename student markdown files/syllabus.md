# Syllabus & Keywords — In-Depth Documentation

## 1. Overview & Mission
The **Syllabus & Keywords** module is an interactive syllabus navigator and micro-keyword mastery grid. The official UPSC Civil Services Examination syllabus is deliberately concise, containing broad phrases like *"Indian Culture"*, *"Governance"*, or *"Security Challenges"*. Top rankers decode these broad phrases into hundreds of micro-keywords to ensure complete topic coverage.

The Syllabus module maps the entire UPSC CSE syllabus into an exhaustive taxonomy of **500+ micro-topics** across **GS Papers 1, 2, 3, and 4**, tracking the aspirant's practice attendance and topic mastery in real time.

---

## 2. Core Capabilities & Feature Matrix

| Feature | Description | Key User Action |
|---|---|---|
| **Paper-Wise Decomposition** | Complete syllabus hierarchy split across **GS-1**, **GS-2**, **GS-3**, and **GS-4 (Ethics)**. | Tab navigation (GS1 / GS2 / GS3 / GS4 / All) |
| **Micro-Keyword Taxonomy** | Deconstructs macro-syllabus headings into granular terms (e.g., *Temple Architecture*, *Panchsheel*, *Fiscal Drag*, *Zero Budget Natural Farming*). | Searchable, expandable keyword cards |
| **Live Attendance Telemetry** | Tracks how many MCQs and test questions the candidate has attempted for each micro-topic. | Progress indicators and attempt badges |
| **Coverage Percentage Rings** | Visual completion meters displaying what percentage of syllabus keywords have been actively tested. | Paper summary progress cards |
| **Instant Test Launcher** | Launch a targeted 10-question AI Prelims Array directly from any syllabus micro-keyword with one click. | **Practice This Keyword** play button |
| **Search & Filtering** | Instant keyword filtering to locate where specific terms fall across GS papers. | Global keyword search bar |

---

## 3. Architecture & Technical Pipeline

```mermaid
graph TD
    User([UPSC Aspirant]) --> UI[Syllabus Explorer UI]
    UI --> PaperFilter{Select Paper: GS1 / GS2 / GS3 / GS4}
    
    subgraph Data Synchronization
        UI --> KeyFetcher[fetchAllUpscKeywords]
        UI --> AttFetcher[fetchUserKeywordAttendanceMap userId]
        KeyFetcher --> StaticKeywords[(Firestore / Static DB: upsc_keywords)]
        AttFetcher --> UserAttendance[(Firestore: user_keyword_attendance)]
    end
    
    KeyFetcher & AttFetcher --> MergeEngine[Merge Taxonomy & User Progress]
    MergeEngine --> RenderGrid[Render Keyword Groups & Progress Rings]
    
    subgraph Targeted Action
        RenderGrid -->|Click Keyword Play Button| ArrayLauncher[Navigate to /ai-prelims?topic=Keyword]
        ArrayLauncher --> AIArray[Launch Targeted Practice Set]
    end
```

### Technical Components:
- **Client Route**: `src/app/syllabus/page.tsx`
- **Keyword Library**: `src/lib/keywords.ts` (`fetchAllUpscKeywords`, `fetchUserKeywordAttendanceMap`, `recordUserKeywordAttendance`)
- **Integration**: Feeds into and receives telemetry from **Test Quiz Series**, **AI Prelims Array**, and **Question Bank**.

---

## 4. Data Models & Schemas

### TypeScript Interfaces
```typescript
export interface KeywordItem {
  id: string;
  name: string;                  // e.g., 'Judicial Review'
  topic?: string;                // e.g., 'Indian Constitution & Judiciary'
  paper?: "GS1" | "GS2" | "GS3" | "GS4" | "General";
  totalQuestionsAvailable?: number;
}

export interface KeywordGroup {
  id: string;
  name: string;                  // e.g., 'GS-2: Governance & Polity'
  paper: string;
  items: KeywordItem[];
  totalSolved: number;
  totalAvailable: number;
  isAttempted: boolean;
}

export interface UserKeywordAttendance {
  userId: string;
  keywordId: string;
  keywordName: string;
  paper: string;
  attemptsCount: number;
  lastAttemptedAt: number;
}
```

---

## 5. Paper-by-Paper Syllabus Breakdown

```mermaid
graph LR
    subgraph GS Papers Coverage
        GS1["GS-1: Heritage, History, Geography, Society"]
        GS2["GS-2: Governance, Constitution, Polity, Social Justice, IR"]
        GS3["GS-3: Economy, Agriculture, Sci-Tech, Environment, Security"]
        GS4["GS-4: Ethics, Integrity, Aptitude, Case Studies"]
    end
    
    GS1 --> K1["Ancient, Medieval, Modern History, Art & Culture, Physical & Human Geography, Indian Society"]
    GS2 --> K2["Preamble, Fundamental Rights, Parliament, Federalism, Statutory Bodies, Schemes, Bilateral Relations"]
    GS3 --> K3["Inclusive Growth, Budgeting, Cropping Patterns, AI/Biotech, Biodiversity, Climate, Disaster Mgmt, Border Security"]
    GS4 --> K4["Ethics in Human Interface, Attitude, Emotional Intelligence, Probity in Governance, Ethical Dilemmas"]
```

---

## 6. Step-by-Step User Journey

1. **Explore the Syllabus Grid**: Navigate to `/syllabus`. The top dashboard displays your overall coverage percentage across all 4 GS Papers.
2. **Filter by Paper**: Click **GS-2** to isolate Polity, Governance, Social Justice, and International Relations topics.
3. **Inspect Micro-Keywords**: Expand a topic group (e.g., *Statutory, Regulatory & Quasi-Judicial Bodies*) to see all specific micro-topics (*Election Commission*, *CAG*, *UPSC*, *NHRC*, *NCLT*).
4. **Identify Blind Spots**: Keywords with $0$ attempts appear in gray/unattempted badges, immediately signaling syllabus gaps.
5. **Launch Direct Practice**:
   - Click the **Play / Practice** icon next to any unattempted keyword.
   - The platform opens `/ai-prelims`, pre-configuring an exam array on that exact keyword.

---

## 7. Actionable UPSC Syllabus Rules

> [!TIP]
> **The 100% Coverage Rule**: UPSC questions frequently test peripheral syllabus keywords that coaching test series ignore (e.g., *Salient features of Representation of People's Act*, *Role of civil services in a democracy*). Ensure every keyword in this grid has at least $\ge 3$ recorded attempts.

> [!IMPORTANT]
> **Ethics (GS-4) Terminology Mastery**: Use the GS-4 keyword list to memorize definitions and real-world examples for terms like *Empathy*, *Probity*, *Conflict of Interest*, and *Moral Attitude*.
