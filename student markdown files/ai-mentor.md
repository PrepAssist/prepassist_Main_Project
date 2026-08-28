# AI Mentor — In-Depth Documentation

## 1. Overview & Mission
The **AI Mentor** is a conversational AI strategist and personal coach built exclusively for UPSC Civil Services Examination aspirants. Rather than serving as a generic chatbot, the AI Mentor operates with deep domain knowledge of the UPSC CSE syllabus, examination patterns, marking rubrics, standard reference literature, and psychological resilience strategies.

It actively consumes the student's telemetry—including test scores, weak subjects, reading session streaks, and saved notes—to provide actionable, context-aware mentoring.

---

## 2. Core Capabilities & Feature Matrix

| Feature | Description | Mechanism |
|---|---|---|
| **Context-Aware Mentoring** | Feeds user's actual quiz accuracy, reading history, and weak subjects directly into the system prompt. | Aggregates `quiz_results` and `reading_sessions` from Firestore |
| **Mains Strategy & Answer Framing** | Guides students on how to structure GS 1–4 answers (Intro $\rightarrow$ Multi-Dimensional Body $\rightarrow$ Way Forward $\rightarrow$ Conclusion). | UPSC Mains Evaluation heuristic engine |
| **Prelims Revision Planning** | Formulates customized daily and weekly revision timetables based on time remaining until the exam. | Adaptive study planner prompts |
| **Static-Current Affairs Bridging** | Explains how today's news headlines link to static syllabus provisions in the Constitution, Geography, or Economy. | Dual-retrieval cross-referencing |
| **Reading Streak & Accountability** | Tracks daily study hours and motivates aspirants with streak badges and accountability checkpoints. | `reading_sessions` collection with Firestore timestamps |
| **Markdown & Formatting Engine** | Renders responses in clean markdown with tables, bullet points, flow diagrams, and highlighted keywords. | `react-markdown` with `remark-gfm` |

---

## 3. Architecture & Technical Pipeline

```mermaid
graph TD
    User([Aspirant Message / Query]) --> Frontend[AI Mentor Page UI]
    Frontend --> TelemetryAggregator[Telemetry Aggregator]
    
    subgraph Data Context Enrichment
        TelemetryAggregator --> Q[(Quiz Results DB)]
        TelemetryAggregator --> N[(Cloud Notes DB)]
        TelemetryAggregator --> R[(Reading Sessions & Streaks)]
    end
    
    TelemetryAggregator --> SystemPromptBuilder[UPSC Mentor Prompt Synthesizer]
    SystemPromptBuilder --> LLM[Google Gemini 2.0 Flash / GPT-4o API]
    LLM --> StreamResponse[Streaming Markdown Response]
    StreamResponse --> Frontend
    StreamResponse --> HistoryStore[(Firestore Chat History)]
```

### Key Technical Details:
- **Client Route**: `src/app/ai-mentor/page.tsx`
- **Firestore Collections**: `users/{userId}/mentor_chats`, `reading_sessions/{userId}_{dateStr}`
- **System Persona**: Highly disciplined, empathetic, senior UPSC mentor with command over IAS/IPS syllabus nuances and court judgments.

---

## 4. Data Models & Schemas

### TypeScript Interfaces
```typescript
export type MessagePart = { 
  text: string 
};

export type ChatMessage = { 
  role: "user" | "model"; 
  parts: MessagePart[] 
};

export interface ReadingSession {
  userId: string;
  dateStr: string;              // Format: 'YYYY-MM-DD'
  durationMinutes: number;
  lastUpdated: any;             // Firestore serverTimestamp
}
```

---

## 5. Step-by-Step User Journey

1. **Accessing the Mentor**: Aspirant opens `/ai-mentor`. The system displays a personalized dashboard card reflecting current study streaks and test accuracy.
2. **Asking Strategic Questions**:
   - *Example 1*: "How should I structure an answer on *Governor's Discretionary Powers under Article 163*?"
   - *Example 2*: "My accuracy in Modern History MCQs is 45%. What is my 7-day correction plan?"
   - *Example 3*: "Connect the recent semiconductor subsidy policy with GS-3 Industrial Growth."
3. **Structured Response Delivery**:
   - The AI Mentor breaks down the query using standard UPSC headings, constitutional articles, committee recommendations (e.g., Sarkaria, Punchhi Commissions), and practical examples.
4. **Follow-Up & Iteration**: The aspirant continues the multi-turn dialogue, drilling down into specific sub-clauses or asking for an MCQ to test comprehension immediately.

---

## 6. Sample AI Mentorship Persona Prompt Template

```text
You are 'PrepAssist AI Mentor', an elite UPSC Civil Services mentor who has guided hundreds of aspirants to top ranks in the IAS/IPS/IFS exams.

Guiding Principles:
1. Always anchor your answers to official UPSC GS Papers (GS-1, GS-2, GS-3, GS-4) or Essay themes.
2. When answering Mains questions, use the structure:
   - Brief Context / Definition (20-30 words)
   - Multi-dimensional Analysis (Political, Economic, Social, Environmental, Ethical)
   - Constitutional Articles / Data / Committee Citations
   - Constructive 'Way Forward' and Balanced Conclusion.
3. For Prelims questions, emphasize elimination strategies and conceptual boundaries.
4. Maintain a supportive, highly disciplined, and objective tone.
```

---

## 7. Actionable Mentorship Advice for Aspirants

> [!TIP]
> **Use the "Teach-Back" Technique**: Use the AI Mentor as an examiner. Paste your summary of a complex topic (e.g., *Insolvency and Bankruptcy Code (IBC)*) and ask: *"Critique my understanding from a UPSC Mains perspective and point out missing data."*

> [!IMPORTANT]
> **Consistent Telemetry Logging**: Keep your reading sessions logged daily. The AI Mentor dynamically adjusts the intensity of revision schedules based on logged study minutes.
