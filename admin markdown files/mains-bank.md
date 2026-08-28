# Mains Answer Bank CMS — Admin Documentation

## 1. Overview & Scope
The **Mains Answer Bank CMS** (`/admin/mains-bank`) is the editorial management environment for curating, structuring, and maintaining gold-standard UPSC Mains GS 1–4 and Essay model questions and model answers.

It powers both the student **Mains Answer Bank** and provides canonical reference answers against which the **Mains Evaluation Engine** evaluates student submissions.

---

## 2. Core Capabilities & Feature Matrix

| Feature | Description | Key User Action |
|---|---|---|
| **Bilingual Question Curation** | Author and maintain distinct question sets in **English** and **Hindi**. | Reactive language switcher |
| **IBC Structured Model Answers** | Enforce UPSC topper format (Introduction, Multi-dimensional Sub-headings, Way Forward, Conclusion). | Rich markdown text editor |
| **Real-Time Live Sync** | Real-time Firestore snapshot listener updates the admin list immediately upon edits or deletions. | `subscribeMainsQuestions()` listener |
| **Direct Deletion Guards** | Explicit confirmation dialogs prevent accidental deletion of live questions. | Confirmation modal before purge |
| **Topic Indexing** | Assign macro and micro-topics (e.g., *Judicial Activism*, *Monetary Policy*, *Ethics Case Studies*). | Topic metadata input field |

---

## 3. Architecture & Technical Pipeline

```mermaid
graph TD
    Admin([Content SME / Admin]) --> CMSUI[Mains Bank Admin View]
    CMSUI --> LangState{Language: English / Hindi}
    
    subgraph Authoring & Publishing
        CMSUI --> Form[Question & Model Answer Authoring Form]
        Form --> AddAPI[addMainsQuestion]
        AddAPI --> FirestoreDB[(Firestore: mains_questions)]
    end
    
    subgraph Live Subscription & Management
        FirestoreDB --> SubListener[subscribeMainsQuestions]
        SubListener --> LiveFeed[Live Questions Table]
        LiveFeed --> DeleteAction[deleteMainsQuestion]
    end
```

---

## 4. Data Models & Schemas

### TypeScript Interface: `MainsQuestion`
```typescript
export interface MainsQuestion {
  id?: string;
  topic: string;
  questionText: string;
  modelAnswer: string;           // Markdown string containing Intro, Body, Way Forward, Conclusion
  language: "English" | "Hindi";
  paper?: "GS1" | "GS2" | "GS3" | "GS4" | "Essay";
  marks?: 10 | 15 | 250;
  wordLimit?: 150 | 250 | 1000;
  createdAt?: any;
}
```

---

## 5. Admin Step-by-Step Operations

1. **Selecting Language**: Select the target medium (**English** or **Hindi**) from the top toggle. The database list refreshes reactively.
2. **Authoring Model Question**:
   - **Topic**: Enter the specific syllabus micro-topic (e.g., *Article 356 & State Autonomy*).
   - **Question Text**: Enter the UPSC-style stem with clear directives (e.g., *"Critically examine the scope of judicial review over the proclamation of President's Rule under Article 356. (15 Marks / 250 Words)"*).
   - **Model Answer**: Format with standard markdown headings:
     - `### 1. Introduction` (Constitutional article / 25 words)
     - `### 2. Judicial Evolution` (*S.R. Bommai case 1994*, *Rameshwar Prasad case 2006*)
     - `### 3. Safeguards & Federal Concerns` (Subjective satisfaction vs objective material)
     - `### 4. Way Forward & Recommendations` (*Sarkaria Commission*, *Punchhi Commission*)
     - `### 5. Conclusion` (Preserving constitutional federalism)
3. **Publishing**: Click **Publish to Bank**. The question appears instantly on the student portal.

---

## 6. Model Answer Quality Standards

> [!TIP]
> **Case Law & Committee Density**: Aim to embed at least 2 landmark Supreme Court judgments, 1 committee report, and relevant Constitutional Articles in every GS-2 model answer.

> [!IMPORTANT]
> **Directive Alignment**: Ensure that model answers directly reflect the directive in the stem (*Discuss*, *Evaluate*, *Critically Analyze*, *Elucidate*).
