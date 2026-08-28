# Mains Answer Bank — In-Depth Documentation

## 1. Overview & Mission
The **Mains Answer Bank** is a comprehensive, curated repository of high-probability UPSC Civil Services Main Examination questions covering **General Studies Papers 1, 2, 3, 4** and **Essay themes**.

Securing a top rank in the Civil Services Examination hinges on scoring high in the 1750-mark Written Mains stage. The Mains Answer Bank provides aspirants with gold-standard, topper-caliber model answers demonstrating optimal answer structures, keyword integration, committee references, constitutional articles, and balanced conclusions.

---

## 2. Core Capabilities & Feature Matrix

| Feature | Description | Key User Action |
|---|---|---|
| **Bilingual Model Answers** | Full model answers and structural breakdowns available in both **English** and **Hindi**. | One-click language toggle (resets pagination cleanly) |
| **Structured Answer Deconstruction** | Model answers are broken down into standard UPSC segments: Context/Intro, Multi-Dimensional Body, Case Studies, Way Forward, and Conclusion. | Expandable accordion interface per question |
| **Direct Evaluation Handoff** | One-click transition from studying a model question to submitting an answer for AI evaluation. | **Practice in Evaluation** button with routed `mains_id` |
| **Dynamic Multi-Page Navigation** | Paginated navigation with bounds checking and smooth scroll restoration. | Bottom pagination bar |
| **Micro-Topic Search & Filters** | Search by syllabus keywords (e.g., *Disaster Management*, *Panchayati Raj*, *Ethics in Governance*). | Search input bar |
| **Paper & Marks Calibration** | Questions labeled with official marks and word limits (**10 Marks / 150 Words** and **15 Marks / 250 Words**). | Distinct metadata badges |

---

## 3. Architecture & Technical Pipeline

```mermaid
graph TD
    Aspirant([UPSC Aspirant]) --> UI[Mains Bank Interface]
    UI --> LangState{Language: English / Hindi}
    LangState --> Fetcher[fetchMainsQuestions language]
    Fetcher --> DB[(Firestore: mains_questions)]
    DB --> Paginator[Pagination & Accordion State Manager]
    Paginator --> UI
    
    subgraph Direct Evaluation Workflow
        UI -->|Click 'Practice Question'| RouteHandler[Navigate to /evaluate?mains_id=XYZ]
        RouteHandler --> EvalPage[Mains Evaluation Suite]
        EvalPage --> PrePopulate[Auto-populates Question Text & Word Limit]
    end
```

### Technical Components:
- **Client Route**: `src/app/mains-bank/page.tsx`
- **Data Layer**: `src/lib/mains-questions.ts` (`fetchMainsQuestions`, `fetchMainsQuestionById`)
- **Evaluation Route Linkage**: Seamless query parameter handoff (`/evaluate?mains_id=${question.id}`)

---

## 4. Data Models & Schemas

### TypeScript Interface: `MainsQuestion`
```typescript
export interface MainsQuestion {
  id: string;
  paper: "GS1" | "GS2" | "GS3" | "GS4" | "Essay";
  topic: string;
  questionText: string;
  marks: 10 | 15 | 250;
  wordLimit: 150 | 250 | 1000 | 1200;
  language: "English" | "Hindi";
  modelAnswer: {
    introduction: string;          // 20-30 words setting definition/context
    dimensions: {                  // Sub-headings with bullet points
      title: string;
      points: string[];
    }[];
    caseStudiesOrExamples?: string[];
    constitutionalArticles?: string[];
    committeeReports?: string[];  // e.g., '2nd ARC', 'Kasturirangan Committee'
    wayForward: string[];
    conclusion: string;
  };
  yearOrSource?: string;          // e.g., 'UPSC CSE 2024 GS-2' or 'PrepAssist Model 2026'
}
```

---

## 5. Standard Answer Structuring Blueprint

Every model answer in the Mains Answer Bank follows the **IBC Framework (Introduction - Body - Conclusion)**:

```mermaid
graph TD
    Intro["1. INTRODUCTION (20-30 Words)<br/>• Definition of core term OR<br/>• Recent Context / Data Point OR<br/>• Constitutional Article"]
    
    Body["2. MULTI-DIMENSIONAL BODY (70% of Word Count)<br/>• Dimension 1: Political / Legal (Acts, Supreme Court Judgments)<br/>• Dimension 2: Economic / Financial (GDP, Inflation, Fiscal Impact)<br/>• Dimension 3: Social / Cultural (Gender, Vulnerable Sections)<br/>• Dimension 4: Environmental / Ecological (Climate, SDGs)<br/>• Supporting Diagram / Flowchart / Map Point"]
    
    WayForward["3. WAY FORWARD (2-3 Actionable Points)<br/>• Committee Recommendations (e.g. 2nd ARC, NITI Aayog Strategy @75)"]
    
    Conclusion["4. BALANCED CONCLUSION (20-30 Words)<br/>• Forward-looking statement aligned with Constitutional Vision (Preamble, DPSP, SDG Goals)"]
    
    Intro --> Body --> WayForward --> Conclusion
```

---

## 6. Step-by-Step User Journey

1. **Browse Questions**: Navigate to `/mains-bank`. Toggle between **English** and **Hindi** to view questions in your medium.
2. **Inspect Model Structure**:
   - Click on any question card to expand its accordion drawer.
   - Study the structured breakdown: note how the introduction is kept concise and how sub-headings directly address every part of the question.
3. **Analyze Enrichments**: Note the cited Supreme Court case laws (e.g., *Puttaswamy case*, *Navtej Singh Johar*), committee names, and data points.
4. **Transition to Practice**:
   - Click **Write Answer / Evaluate**.
   - The platform opens `/evaluate`, automatically pre-filling the selected question text and locking in the corresponding word limit (150W or 250W).

---

## 7. Strategic Mains Writing Tips

> [!TIP]
> **The Rule of Direct Sub-Headings**: If a question has two directives (e.g., *"Critically analyze the role of Governor... Also suggest reforms"*), your body **must** contain two clear sub-headings matching those exact phrases.

> [!IMPORTANT]
> **Enrichment Densification**: Aim for at least **2 constitutional articles/data points** and **1 committee recommendation** in every 10-marker answer, and **3–4** in every 15-marker answer.
