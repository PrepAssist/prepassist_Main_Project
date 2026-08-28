# X-Ray Reading — In-Depth Documentation

## 1. Overview & Mission
**X-Ray Reading** is a proprietary deep-document analysis engine designed to eliminate passive reading. UPSC preparation involves reading thousands of dense pages—statutory acts, NCERTs, commission reports, budget speeches, and editorial columns. Aspirants often read pages without recognizing hidden UPSC Prelims traps, constitutional underpinnings, or Mains analytical angles.

X-Ray Reading transforms any uploaded PDF or document into an interactive, sentence-by-sentence analytical sheet. Every sentence is broken down across **5 distinct UPSC dimensions**, accompanied by an instant terminology dictionary.

---

## 2. The 5-Layer Analytical Framework

When an aspirant clicks on any sentence in an extracted document, the X-Ray engine expands an analytical panel containing:

```mermaid
graph TD
    Sentence["Extracted Document Sentence"] --> L1["1. DEPTH (Conceptual Core)"]
    Sentence --> L2["2. HISTORY / STATICS (Background & Acts)"]
    Sentence --> L3["3. PRELIMS TRAPS (MCQs & Ambiguities)"]
    Sentence --> L4["4. CURRENT LINKAGE (Schemes & Judgments)"]
    Sentence --> L5["5. STANDARD REFERENCES (Textbooks & Citations)"]
```

| Layer | Focus Area | UPSC Value & Pedagogical Purpose |
|---|---|---|
| **1. DEPTH** | Conceptual breakdown & core meaning | Deconstructs complex academic or legal jargon into crisp, memorable UPSC points. |
| **2. HISTORY / STATICS** | Constitutional, statutory, & historical roots | Connects the sentence to relevant Articles (e.g., Art 21, 356), Amendments, or colonial precedents. |
| **3. PRELIMS** | Statement traps & elimination cues | Highlights keywords prone to UPSC traps (e.g., *mandatory vs. advisory*, *central vs. state list*). |
| **4. CURRENT** | Real-world dynamic linkages | Links the concept to recent Supreme Court verdicts, NITI Aayog indices, or international treaties. |
| **5. REFERENCES** | Standard textbook mapping | Cites exact chapters from *M. Laxmikanth (Polity)*, *Ramesh Singh (Economy)*, *PMF IAS (Environment)*, etc. |

---

## 3. Core Capabilities & Feature Matrix

| Feature | Description | Technical Implementation |
|---|---|---|
| **Subject-Specific Agents** | Customized X-Ray models tailored for **Polity**, **Economy**, **Geography**, **Environment**, **History**, and **Sci-Tech**. | Dynamic route `src/app/xray-reader/[subject]/page.tsx` |
| **Page-Range Parsing** | Upload multi-hundred-page books and selectively extract specific page ranges (e.g., `12-18`). | Backend PDF chunker & page range slicer |
| **Interactive Terminology Dictionary** | Clicking on any unfamiliar term (e.g., *Fiscal Drag*, *Sub Judice*, *Albedo*) displays instant definitions and exam contexts. | Word-level click handler with modal `isWordModalOpen` |
| **Client-Side Image Compression** | Compresses scanned pages before uploading to save bandwidth and prevent memory bloat. | `browser-image-compression` library |
| **Interactive MCQ Generator** | Automatically crafts statement-based Prelims MCQs directly anchored to the active page content. | `InteractiveMCQList` component |
| **Extraction History Caching** | Stores parsed sessions in Firestore and IndexedDB for immediate offline retrieval without re-deducting credits. | `cacheManager` & `xray_history` collection |

---

## 4. Architecture & Technical Pipeline

```mermaid
sequenceDiagram
    autonumber
    actor Aspirant as UPSC Aspirant
    participant Client as Next.js X-Ray Reader
    participant Comp as Image/PDF Compression
    participant Fast as FastAPI X-Ray Microservice
    participant LLM as Multi-Layer UPSC Inference Engine
    participant Store as Firestore Document Cache

    Aspirant->>Client: Uploads Textbook PDF / Enters Page Range
    Client->>Comp: Compress file locally
    Client->>Fast: POST /api/xray-query (Subject + Content)
    Fast->>Fast: Perform OCR & Sentence Segmentation
    Fast->>LLM: Run 5-Layer Dimensional Extraction
    LLM-->>Fast: Structured JSON (Sentences + 5 Layers + Terms)
    Fast-->>Client: Stream parsed document sheet
    Client->>Store: Cache parsed result for zero-cost replay
    Client-->>Aspirant: Renders interactive sentence-by-sentence UI
```

---

## 5. Step-by-Step User Journey

1. **Select Subject Agent**: Aspirant navigates to `/xray-reader/polity` (or Economy, Environment, etc.).
2. **Upload Document**: Upload a standard book chapter PDF, government gazette, or newspaper editorial image.
3. **Set Page Range**: Enter the specific pages to be parsed (e.g., `pages 45-50`) to optimize processing speed.
4. **Interactive Sentence Exploration**:
   - The document renders as a clean, readable text sheet.
   - Hovering over sentences highlights them. Clicking a sentence opens the **5-Layer X-Ray Drawer**.
   - Switch between **DEPTH**, **HISTORY**, **PRELIMS**, **CURRENT**, and **REFERENCES** tabs.
5. **Vocabulary Inspection**: Click on any technical term to open the **UPSC Terminology Popover**.
6. **Self-Assessment**: Switch to the **Prelims Quiz Tab** at the bottom of the drawer to test knowledge on the extracted chapter immediately.

---

## 6. Actionable Tips for UPSC Aspirants

> [!TIP]
> **Focus Heavily on the PRELIMS Tab for Polity & Environment**: UPSC frequently tests subtle exceptions (e.g., *"National Parks are created under the Wildlife Protection Act 1972, not Environment Protection Act 1986"*). The X-Ray PRELIMS tab explicitly flags these legal distinctions.

> [!IMPORTANT]
> **Use the CURRENT Linkage in Mains Answer Writing**: Whenever reading a static chapter, copy the citations from the CURRENT tab into your Notes Tracker to serve as dynamic examples in GS-2 and GS-3 answers.
