# Mains Evaluation — In-Depth Documentation

## 1. Overview & Mission
The **Mains Evaluation** suite is an advanced AI evaluator engineered to replicate the rigorous assessment standards of senior UPSC Civil Services examiners. Mains answer evaluation is traditionally slow and expensive, often taking days or weeks through coaching institutes.

PrepAssist AI's Mains Evaluation delivers instant, objective, and multi-dimensional evaluation within 15–30 seconds. It accepts both **typed text** and **handwritten answer sheet uploads**, grading submissions against official UPSC rubrics.

---

## 2. Dual Input Modalities

```mermaid
graph LR
    A[Aspirant Answer Submission] --> B{Choose Input Mode}
    B -->|Mode 1: Direct Text| C[Rich Text Editor / Word Limit Enforcer]
    B -->|Mode 2: Handwritten Upload| D[Camera Scan / Image Upload]
    D --> E[Vision OCR & Text Extraction Pipeline]
    C --> F[7-Dimensional Evaluation Engine]
    E --> F
    F --> G[Structured Feedback & Scorecard]
```

1. **Typed Text Mode**: Directly type or paste your written answer into the editor with real-time character and word count tracking.
2. **Handwritten Upload Mode**: Capture photos or scan copies of your physical UPSC answer booklet (standard A4 with margins). The Vision OCR pipeline automatically transcribes handwriting before running the evaluation.

---

## 3. The 7-Dimensional Assessment Matrix

Every evaluated answer is graded against the official 7-tier UPSC evaluation rubric:

| Dimension | Evaluation Criteria | Weightage |
|---|---|---|
| **1. Demand Fulfillment** | Did the aspirant address all directives (*Discuss*, *Critically Analyze*, *Elucidate*, *Evaluate*) and sub-parts? | 25% |
| **2. Structure & Flow** | Clear Introduction, logically grouped sub-headings, bulleted points, and balanced Conclusion. | 15% |
| **3. Content Depth & Facts** | Accurate conceptual explanations, statistical data, constitutional articles, and government acts. | 20% |
| **4. Multi-Dimensionality** | Coverage across Political, Economic, Social, Environmental, Ethical, and International dimensions (PESTEL). | 15% |
| **5. Value Enrichment** | Inclusion of Supreme Court case laws, 2nd ARC / Law Commission reports, NITI Aayog indices, and diagrams. | 10% |
| **6. Way Forward Quality** | Pragmatic, constitutional, and actionable solutions rather than generic platitudes. | 10% |
| **7. Language & Brevity** | Adherence to word limit (within $\pm 10\%$), clarity of expression, and avoidance of fluff. | 5% |

---

## 4. Optional RAG Grounding

Aspirants can toggle two powerful contextual grounding switches:
- **Include My Personal Notes**: Cross-references the answer against the student's own Cloud Vault notes to highlight whether they utilized their saved points.
- **Include Current Affairs DB**: Checks if the answer incorporates recent news developments, government schemes, or committee findings from the last 12 months.

---

## 5. Architecture & Technical Pipeline

```mermaid
sequenceDiagram
    autonumber
    actor Aspirant as UPSC Aspirant
    participant Client as Mains Evaluation UI
    participant Auth as Auth & Credit Ledger
    participant Vision as Gemini Vision / OCR API
    participant RAG as Pinecone Vector Store (User Notes + Current Affairs)
    participant Evaluator as Senior UPSC Examiner LLM Engine
    participant DB as Firestore History

    Aspirant->>Client: Enters Question + Word Limit + Uploads Answer Sheet
    Client->>Auth: Deduct Evaluation Credits
    alt If Handwritten Image
        Client->>Vision: Send Image for Handwritting OCR
        Vision-->>Client: Return Transcribed Text
    end
    Client->>RAG: Retrieve Relevant Context (if Toggled)
    RAG-->>Client: Return Note Passages & News Citations
    Client->>Evaluator: POST /api/evaluate (Question + Answer + Context + Rubric)
    Evaluator-->>Client: Structured JSON Evaluation Report
    Client->>DB: Save Evaluation History
    Client-->>Aspirant: Renders Animated Scorecard & Detailed Critique
```

---

## 6. Step-by-Step User Journey

1. **Setup Evaluation Session**: Navigate to `/evaluate`.
2. **Define Question & Parameters**:
   - Enter or paste the question (or arrive pre-populated from the Mains Answer Bank).
   - Select Word Limit: **150 Words (10M)**, **250 Words (15M)**, **500 Words**, or **1000 Words (Essay)**.
3. **Submit Answer**:
   - *Option A*: Type your answer in the text area.
   - *Option B*: Click **Upload Answer Sheet** and select photo/PDF scans of your handwritten copy.
4. **Initiate Evaluation**: Click **Evaluate Answer**.
5. **Review In-Depth Scorecard**:
   - **Total Score**: e.g., $6.5 / 10$ or $9.0 / 15$.
   - **Strengths**: Bulleted praise for well-structured arguments and good data points.
   - **Critical Deficiencies**: Highlighted gaps (e.g., *"Missed the environmental dimension of coastal infrastructure"*).
   - **Recommended Value Additions**: Exact committee names, articles, or case studies to add.
   - **Model Rewrite Snippet**: A topper-grade rewrite of the weakest paragraph.

---

## 7. Strategic Mains Writing Tips

> [!TIP]
> **Directive Discipline**:
> - If the directive is **"Critically Analyze"**, you must allocate at least 40% of the body space to counter-arguments, challenges, and unintended consequences.
> - If the directive is **"Elucidate"**, focus on providing clear examples and explanatory case studies.

> [!IMPORTANT]
> **Word-Limit Penalty Avoidance**: In the real UPSC exam, exceeding the word limit penalizes handwriting speed and costs time on later questions. Aim strictly for $140–160$ words for 10-markers and $230–260$ words for 15-markers.
