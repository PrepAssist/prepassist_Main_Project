# Test Quiz Series — In-Depth Documentation

## 1. Overview & Mission
The **Test Quiz Series** module transforms any UPSC study material (PDFs, NCERT chapters, monthly current affairs magazines, or handwritten notes) into an interactive, high-fidelity **UPSC Prelims Mock Exam** within seconds.

Traditional MCQ preparation suffers from static question banks that quickly become outdated. Test Quiz Series bridges the gap between **reading** and **testing** by generating context-rich questions directly from the student's uploaded material, enforcing active recall and testing elimination skills immediately after studying.

---

## 2. Core Capabilities & Feature Matrix

| Feature | Description | Technical Implementation |
|---|---|---|
| **Document-to-MCQ Parsing** | Upload standard PDFs, notes, or articles and automatically generate 5 to 25 authentic UPSC-style MCQs. | `extractQuizAPI` via FastAPI Extractor |
| **Bilingual Support** | Instant toggle between **English** and **Hindi** medium for both question stems, statements, and explanations. | Language parameter payload & bilingual LLM prompt templates |
| **Real-Time Interactive Exam** | Clean, distraction-free test interface with instant feedback mode or timed exam simulation. | Framer Motion state machine in `src/app/quiz/page.tsx` |
| **UPSC-Grade Explanations** | Every question includes an exhaustive explanation analyzing why the correct option is right and identifying traps in distractors. | Structured JSON schema with `explanation` field |
| **Syllabus Keyword Sync** | Extracts syllabus keywords from answered questions and logs user mastery to the overall Syllabus Tracker. | `extractUPSCKeywords()` & `syncKeywordsToFirestore()` |
| **Automated Result Analytics** | Generates detailed scorecards with accuracy %, subject breakdown, and time spent. | Saved to `quiz_results` collection in Firestore |
| **In-Flight Tip Rotator** | Displays high-yield UPSC Prelims strategy tips during file processing and transitions. | Timed cyclical array `UPSC_TIPS` |

---

## 3. Architecture & Technical Pipeline

```mermaid
graph TD
    A[Aspirant Uploads Study PDF] --> B[Client Deducts Credit & Uploads to Storage]
    B --> C[FastAPI /api/quiz/extract]
    C --> D[Text Chunker & UPSC Question Generator Model]
    D --> E[Structured JSON MCQ Response]
    E --> F[Interactive Test UI Engine]
    F --> G{Aspirant Selects Option}
    G --> H[Option Validation & Visual Feedback]
    H --> I[Extract Keywords & Update Syllabus Attendance]
    H --> J[Compute Score & Persist in Firestore: quiz_results]
```

### Key Technical Endpoints:
- **Client Route**: `src/app/quiz/page.tsx`
- **Quiz Helper**: `src/lib/quiz.ts` (`saveQuizResult`, `fetchUserProgress`)
- **Backend API**: `POST /api/quiz/extract` (Accepts multipart `file`, `language`, and `numQuestions`)

---

## 4. Data Models & Schemas

### TypeScript Interfaces: `Question` & `QuizResult`
```typescript
export interface QuizOption {
  id: string;          // e.g., 'A', 'B', 'C', 'D'
  text: string;
}

export interface Question {
  id?: string;
  subject?: string;    // e.g., 'Polity', 'Economy', 'Environment'
  questionText: string;
  options: QuizOption[];
  correctOptionId: string;
  explanation: string;
}

export interface QuizResult {
  id?: string;
  userId: string;
  title: string;
  source: string;              // 'Document Quiz' | 'AI Prelims' | 'Question Bank'
  totalQuestions: number;
  correctAnswers: number;
  wrongAnswers: number;
  accuracy: number;            // Percentage 0 - 100
  subjectAnalytics?: Record<string, { attempted: number; correct: number; wrong: number }>;
  completedAt: number;
}
```

---

## 5. Step-by-Step User Journey

1. **Initiate Quiz Session**: Aspirant visits `/quiz` and selects the preferred test medium (**English** or **Hindi**).
2. **Upload Study Resource**: Drag and drop any current affairs magazine, standard book chapter, or budget summary PDF.
3. **Interactive Testing**:
   - The test begins with Question 1. Aspirants read the stem and select option `A`, `B`, `C`, or `D`.
   - On selection, the platform immediately highlights the chosen answer (Green for Correct, Red for Incorrect) and renders the comprehensive UPSC explanation box.
4. **Keyword Attendance Trigger**: When an answer is revealed, the system scans the question text for UPSC micro-topics (e.g., *Monetary Policy Committee*, *Ramsar Sites*) and increments the user's attendance counter in Firestore.
5. **Scorecard & Analytics**: Upon reaching the final question, the engine calculates the overall score, subject-wise accuracy, and commits the result to the user's cumulative analytics dashboard.

---

## 6. UPSC Exam Strategy & Pedagogical Tips

> [!TIP]
> **The 3-Sweep Elimination Method**:
> - **Sweep 1 (Sure-Shot)**: Attempt only questions where you are 100% confident without second-guessing.
> - **Sweep 2 (50-50 Elimination)**: Eliminate 2 obviously incorrect options and take calculated risks based on conceptual logic.
> - **Sweep 3 (High-Risk)**: Re-examine remaining questions only if your total attempted count is below safe cutoff threshold (~80-85 questions).

> [!IMPORTANT]
> **Focus on the Distractors**: Do not just read the correct explanation. Always read why the other three options were framed as distractors to train your intuition against UPSC trap statements (e.g., *only*, *all*, *drastically*, *never*).
