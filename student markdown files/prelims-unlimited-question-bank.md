# Prelims Unlimited Question Bank — In-Depth Documentation

## 1. Overview & Mission
The **Prelims Unlimited Question Bank** is an enterprise-grade repository containing thousands of UPSC Civil Services Preliminary examination questions. Covering standard static textbooks (NCERTs, Laxmikanth, Spectrum, Shankar IAS/PMF) and dynamic current affairs from the past 3 years, it serves as the ultimate daily practice ground for IAS aspirants.

It offers infinite, non-repeating practice with server-side cursor pagination, bilingual toggles, daily attempt tracking, and automatic syllabus attendance logging.

---

## 2. Core Capabilities & Feature Matrix

| Feature | Description | Technical Implementation |
|---|---|---|
| **High-Volume Repository** | Thousands of meticulously vetted UPSC Prelims MCQs spanning all GS-1 subjects. | Firestore collection `question_bank` |
| **Server-Side Pagination** | Infinite pagination using Firestore cursors (`startAfter`) and dynamic server counts. | `getCountFromServer()` & cursor-based batching |
| **Bilingual Toggle** | Seamless switching between **English** and **Hindi** medium questions. | Reactive query filtering on `language` index |
| **Session Persistence** | Tracks attempted questions and answers across browser restarts so users never lose place. | LocalStorage state + Firestore user profiles |
| **Syllabus Keyword Sync** | Extracts core UPSC concepts from attempted questions and records them on the student's mastery heatmap. | `recordUserKeywordAttendance()` & `syncKeywordsToFirestore()` |
| **Daily Date-Wise History** | Review questions attempted on any specific past date with exact option states preserved. | Query filter on attempt timestamp metadata |
| **Tier-Based Access Controls** | Seamless gating between Free daily quotas and Unlimited Pro access. | Tier validation via `fetchUserProfile()` |

---

## 3. Architecture & Technical Pipeline

```mermaid
graph TD
    User([UPSC Aspirant]) --> UI[Question Bank Interface]
    UI --> LangState{Language: English / Hindi}
    LangState --> QueryEngine[Firestore Cursor Query: question_bank]
    QueryEngine --> BatchLoader[Batch Loader: 10 Questions / Page]
    BatchLoader --> UI
    
    subgraph Solving Loop
        UI --> SelectOption[Option Clicked: A / B / C / D]
        SelectOption --> Validator[Check Correct Answer & Render Explanation]
        Validator --> LocalRecord[Update solvedTimestamps in State]
        Validator --> KeywordAttendance[Extract Syllabus Keywords -> Update User Heatmap]
        Validator --> ProgressLogger[Log Score in User Progress Ledger]
    end
    
    subgraph History & Review
        UI --> DateSelector[Date-Wise History Filter]
        DateSelector --> LoadHistorical[Fetch questions solved on Selected Date]
    end
```

### Technical Components:
- **Client Route**: `src/app/question-bank/page.tsx`
- **Data Layer**: `src/lib/questions.ts` (`fetchQuestions`)
- **Formatting Helper**: `src/lib/formatUPSC.ts` (`formatUPSC` parser for bolding terms and rendering clean lists)
- **Keyword Sync**: `src/lib/keywords.ts`

---

## 4. Data Models & Schemas

### TypeScript Interface: `Question`
```typescript
export interface Question {
  id: string;
  subject: string;               // e.g., 'Polity', 'History', 'Geography'
  topic: string;                 // e.g., 'Preamble', 'Indus Valley', 'Monsoon'
  language: "English" | "Hindi";
  questionText: string;
  options: {
    id: string;                  // 'A', 'B', 'C', 'D'
    text: string;
  }[];
  correctOptionId: string;
  explanation: string;
  difficulty?: "Easy" | "Medium" | "Hard";
  source?: string;               // e.g., 'UPSC PYQ 2022' or 'PrepAssist Bank'
  createdAt?: number;
}
```

---

## 5. Step-by-Step User Journey

1. **Accessing the Question Bank**: Navigate to `/question-bank`. The engine automatically loads the active batch of questions.
2. **Choosing Language Medium**: Toggle between **English** and **Hindi** at the top right. The cursor resets cleanly to load the corresponding database segment.
3. **Attempting Questions**:
   - Read the question and choose an option.
   - The selected option is locked, and the correct option is revealed with high-contrast color indicators.
   - Read the detailed explanation analyzing each statement.
4. **Tracking Daily Progress**:
   - The top banner shows your daily solved count and remaining quota.
   - Solved questions are marked with timestamp metadata to prevent duplicate repeats.
5. **Reviewing Past Sessions**: Click the **History** tab to select any past calendar date and review all questions attempted on that day.

---

## 6. High-Yield Practice Strategies

> [!TIP]
> **The 50-Questions-a-Day Rule**: Maintain a non-negotiable habit of solving 50 MCQs daily from the Question Bank across mixed subjects. Solving 50 questions daily equals $18,000+$ questions over a 12-month prep cycle.

> [!IMPORTANT]
> **Active Error Book**: When you get a question wrong in the Question Bank, click the **Save to Notes** icon to create an instant micro-note in your Notes Tracker for weekend revision.
