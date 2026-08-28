# AI Prelims Array — In-Depth Documentation

## 1. Overview & Mission
The **AI Prelims Array** is an on-demand, topic-driven UPSC Prelims MCQ generator. While standard mock tests are restricted to pre-set syllabus schedules, the AI Prelims Array gives aspirants total freedom to generate targeted, high-quality test arrays on any micro-topic, historical act, international treaty, economic concept, or current affairs event.

It allows students to test themselves immediately after completing a study session—for instance, after reading *Article 32 & Writs*, an aspirant can instantly generate 10 Advanced UPSC-level questions on that exact topic.

---

## 2. Core Capabilities & Feature Matrix

| Feature | Description | Controls & Options |
|---|---|---|
| **Topic-Driven Generation** | Enter any keyword, syllabus theme, or current event to generate a tailored test set. | Free-text topic input bar |
| **3-Tier Difficulty Scaling** | Calibrate question complexity across **Beginner**, **Medium**, and **Advanced** modes. | Segmented difficulty selector |
| **Custom Question Count** | Choose between **5**, **10**, **15**, or **20** questions per session. | Numeric question stepper |
| **Bilingual Delivery** | Full bilingual support in **English** and **Hindi** with identical semantic precision. | Language toggle button |
| **Authentic UPSC Formats** | Generates authentic question types: Multiple Statement ("1 only, 1 and 2, 2 and 3, 1, 2 and 3"), Pair Matching ("Only one pair, Only two pairs, All three pairs"), and Assertion-Reason. | UPSC prompt formulation engine |
| **Keyword Attendance Mapping** | Automatically tags questions to the candidate's syllabus profile to record attendance. | `recordUserKeywordAttendance()` |
| **Instant Interactive Review** | Immediate reveal of correct options with deep explanations analyzing each individual statement. | Real-time option verification state machine |

---

## 3. Architecture & Technical Pipeline

```mermaid
graph TD
    User([Aspirant Inputs Topic & Difficulty]) --> Client[AI Prelims Engine UI]
    Client --> CreditCheck[Credit Verification & Lock Guard]
    CreditCheck --> API[/api/ai/prelims-generate]
    API --> PromptGen[UPSC Prompt Template Synthesizer]
    PromptGen --> LLM[Google Gemini 2.0 Flash / OpenAI Model]
    LLM --> Validator[JSON Schema & Option Integrity Validator]
    Validator --> Client
    
    subgraph Test Execution & Feedback
        Client --> TestSession[Interactive MCQ Player]
        TestSession --> AnswerSelect[Option Click]
        AnswerSelect --> KeywordEngine[Extract Keywords & Update Syllabus Attendance]
        AnswerSelect --> Scorekeeper[Compute Marks: +2.0 / -0.66]
    end
    Scorekeeper --> FirestoreResults[(Firestore: quiz_results)]
```

### Technical Components:
- **Client Route**: `src/app/ai-prelims/page.tsx`
- **Quiz Helper**: `src/lib/quiz.ts` (`saveQuizResult`)
- **Keyword Sync**: `src/lib/keywords.ts` (`extractUPSCKeywords`, `recordUserKeywordAttendance`)

---

## 4. Question Framing Taxonomy

The AI Prelims Array strictly adheres to authentic UPSC Civil Services Examination question templates:

### Type 1: Multi-Statement Evaluation
> **Q**: Consider the following statements regarding the *Monetary Policy Committee (MPC)*:
> 1. It is an 8-member committee chaired by the Union Finance Minister.
> 2. The decision of the MPC is binding on the Reserve Bank of India.
> 3. It determines the Policy Repo Rate required to achieve the inflation target.
> *Which of the statements given above is/are correct?*
> - (a) 1 and 2 only
> - (b) 2 and 3 only
> - (c) 3 only
> - (d) 1, 2 and 3

### Type 2: New Pair-Matching Pattern (UPSC 2023+ Pattern)
> **Q**: Consider the following pairs of *Protected Areas* and their *River Basins*:
> 1. Kaziranga National Park — Brahmaputra
> 2. Silent Valley National Park — Kunthipuzha
> 3. Keoladeo National Park — Chambal
> *How many of the above pairs are correctly matched?*
> - (a) Only one pair
> - (b) Only two pairs
> - (c) All three pairs
> - (d) None of the pairs

---

## 5. Step-by-Step User Journey

1. **Configure the Array**:
   - Navigate to `/ai-prelims`.
   - Enter your target topic (e.g., *73rd Constitutional Amendment Act*, *Biodiversity Heritage Sites*, *Current Account Deficit*).
   - Select Difficulty: **Advanced** (recommended for Mains-stage revision).
   - Select Question Count (e.g., `10 questions`) and Medium (**English** / **Hindi**).
2. **Generate and Start**: Click **Generate Array**. The AI constructs the test set within 3–5 seconds.
3. **Attempt & Evaluate**:
   - Work through each question sequentially.
   - Choose your option to trigger immediate color-coded validation.
   - Read the statement-by-statement breakdown in the explanation card.
4. **Complete & Review Analytics**: The final screen computes total score (with standard UPSC negative marking: $+2.0$ for correct, $-0.66$ for incorrect), accuracy percentage, and links to related weak topics.

---

## 6. Actionable Preparation Strategies

> [!TIP]
> **Daily Micro-Quizzing**: After reading any static chapter (e.g., *Fundamental Rights* in Laxmikanth), generate a 5-question Advanced array to immediately identify blind spots before moving to the next chapter.

> [!IMPORTANT]
> **Mastering the Pair-Matching Pattern**: Practice Advanced difficulty mode specifically to train your memory on pair-matching questions where traditional option-elimination techniques cannot be used.
