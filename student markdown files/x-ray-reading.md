# X-Ray Reading Engine — In-Depth Documentation

## 1. Overview & Mission
The **X-Ray Reading Engine** is PrepAssist's interactive mentorship scanner, designed to turn dense, complex UPSC study materials (physical textbook snapshots, PDF excerpts, and newspaper editorials) into a rich, interactive learning experience.

Instead of reading passively and highlighting entire pages in solid color, aspirants upload textbook pages or camera captures to receive an instant, AI-guided breakdown:
1. **75%+ Plain Text Readability**: Clean, high-legibility document typography without overwhelming color blocks.
2. **Key Insight Spotlights (Yellow Highlights, ~20% Budget)**: Identifies the 3 to 5 most critical sentences in the passage. Clicking any yellow sentence opens a 5-tab UPSC Mentorship Modal.
3. **Statutory & Keyword Dictionary (Blue/Cyan Highlights)**: Recognizes constitutional articles, statutory bodies, and key doctrines (<4 words), opening instant definition cards upon click.
4. **Interactive Prelims Practice**: Every highlighted sentence includes statement-based MCQs with instant visual answer feedback and comprehensive explanations.

---

## 2. Core Capabilities & Feature Matrix

| Feature | Description | Key User Action |
|---|---|---|
| **Multimodal Capture** | Upload camera snapshots (`.jpg`, `.png`), scanned pages, or PDF documents. | Drag-and-drop file target & execute button |
| **PDF Page Range Target** | Specify targeted pages (e.g. `5-7`, `10`) for multi-page PDF documents. | Page Target Modal input |
| **5-Tab UPSC Sentence X-Ray** | Deep-dive analysis across Context Depth, Static Linkages, Prelims MCQs, Current Affairs, and References. | Click any yellow highlighted sentence |
| **UPSC Entity Dictionary** | Instant pop-up definitions for statutory terms, constitutional articles, and legal doctrines. | Click any blue/cyan entity |
| **Interactive Prelims MCQs** | Multi-statement UPSC-style questions with instant right/wrong styling and explanations. | Select option A, B, C, or D in Prelims Tab |
| **Cross-Device Session Sync** | Real-time synchronization of active reading sessions between web and mobile devices. | `xray_active_session` Firestore listener |
| **Historical Synthesis Cache** | Review recent document extractions and re-launch interactive broadsheets instantly. | History grid card selection |

---

## 3. Architecture & Technical Pipeline

```mermaid
sequenceDiagram
    autonumber
    actor Aspirant as UPSC Aspirant
    participant UI as X-Ray Reader UI (Next.js)
    participant Auth as Auth & Credit Ledger
    participant BFF as API Route (/api/xray-process-file)
    participant Extractor as Cloud Run Extractor Microservice
    participant Gemini as Google Gemini 1.5/2.5 Flash
    participant Firestore as Firebase Firestore (History & Session)

    Aspirant->>UI: Uploads Textbook Snapshot / PDF
    UI->>Auth: Deduct 5 AI Credits (Atomic Transaction)
    UI->>BFF: POST Multipart Form (file + subject)
    BFF->>Extractor: Forward with 15-minute Abort Controller
    Extractor->>Gemini: Multimodal OCR & Semantic Extraction
    Gemini-->>Extractor: Markdown Text + Key Insights + Entity Dictionary
    Extractor->>Gemini: Synthesize 5-Layer Pedagogical Dimensions
    Extractor-->>BFF: Return ParsedXrayPayload JSON
    BFF-->>UI: Deliver Payload to Client
    UI->>Firestore: Write to users/{uid}/xray_history & active_session
    UI-->>Aspirant: Renders Interactive Newspaper Canvas
```

### Technical Components:
- **Student Route**: `src/app/xray-reader/[subject]/page.tsx`
- **Canvas Component**: `src/components/xray/PdfHighlightCanvas.tsx`
- **X-Ray Drawer / Modal**: `src/components/XrayDrawer.tsx`
- **MCQ Component**: `src/components/InteractiveMCQList.tsx`
- **Backend Extractor**: FastAPI on Cloud Run (`/xray/process-file`, `/xray/query`)

---

## 4. The 5-Layer Dimensional Analysis

When a student clicks any **yellow highlighted sentence**, the X-Ray Drawer opens with 5 specialized tabs:

1. **Context Depth (DEPTH)**: Explains the underlying governance mechanics, constitutional logic, and institutional reasons behind the sentence, synthesizing insights from PrepAssist **Editorial Blogs** (`blogs` collection).
2. **Subject Static (STATIC / HISTORY)**: Traces the static foundation back to standard textbooks (Laxmikanth, NCERT, Ramesh Singh), linking specific Articles, Judicial Precedents, and Parliamentary Acts.
3. **Prelims MCQs (PRELIMS)**: Tests active recall with an interactive 4-option statement question, instant green/red validation, and detailed explanations.
4. **Current Affairs (CURRENT)**: Connects the static concept to live news from the **Daily Current Affairs Database** (The Hindu, Indian Express, PIB) and analytical commentary from **Editorial Blogs**, featuring visual provenance badges in the UI.
5. **References (REFERENCES)**: Cites specific textbook chapters, government gazettes, and official reports with direct external links.

---

## 5. Highlighting Rules & Reading Standards

- **75%+ Plain Text Balance**: Guarantees that at least three-quarters of the page remains standard, readable typography to prevent visual fatigue.
- **Intelligent Semantic Yellow Highlights (~20% Budget)**: AI-evaluated selection that spotlights sentences with the highest conceptual density, statutory mechanisms, and UPSC exam relevance.
- **Blue Highlights (<4 Words, <35 Chars)**: Reserved exclusively for short entity terms (e.g., `Article 280`, `Finance Commission`, `SDRF`).
- **First Occurrence Only**: Each dictionary term is highlighted only the first time it appears in the text.
- **Macro-Context & Authoritative Static Integration**: Injects the overarching document title and passage context into every analysis while cross-linking standard reference authorities (*Laxmikanth, NCERT, Ramesh Singh, Shankar IAS, 2nd ARC, Supreme Court Precedents*).

---

## 6. Credit Economics & Usage Guidelines

- **Analysis Cost**: **5 AI Credits** per document scan or photo analysis.
- **7-Day SWR Cache**: Re-opening previously analyzed documents from your history or uploading the exact same file within 7 days is instantaneous and costs **0 credits**.
- **Supported Formats**: Standard PDFs (up to 100MB), camera photos, and screenshots (`.jpg`, `.png`, `.webp`).

---
*PrepAssist AI Documentation — X-Ray Reading Engine.*
