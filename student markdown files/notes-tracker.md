# Notes Tracker — In-Depth Documentation

## 1. Overview & Mission
The **Notes Tracker** is the primary knowledge repository and note-management hub in the PrepAssist AI platform. Designed specifically for the multi-year, multi-subject lifecycle of UPSC Civil Services preparation, it replaces disorganized folders, physical notebooks, and generic note apps with a structured, subject-indexed, and AI-enhanced digital workspace.

It solves three critical problems for UPSC aspirants:
1. **Siloed Information**: Unifies self-typed notes, extracted PDF summaries, web clippings, and AI-synthesized answers into a single searchable interface.
2. **Subject Fragmentation**: Automatically categorizes notes under official UPSC General Studies papers (GS 1–4), Optional subjects, and Essay themes.
3. **Loss of High-Yield Data**: Provides instant pinning, keyword tagging, real-time sync with Firebase, and vector-indexing for subsequent RAG queries.

---

## 2. Core Capabilities & Feature Matrix

| Feature | Description | Key User Control |
|---|---|---|
| **Subject Categorization** | Pre-configured slots for Core GS, Optional subjects (PSIR, Sociology, PubAd, etc.), and custom user subjects. | Dropdown filters, custom subject creator |
| **Dual Creation Engine** | Create notes manually with a Rich Text / Markdown editor OR generate structured notes automatically via document upload. | "New Note" modal & "Extract from Document" button |
| **Async Document Extraction** | Upload PDFs, Word documents, or image scans; backend processes text via OCR/PyPDF and returns UPSC-formatted summaries. | Live progress bar (`ExtractionProgress`) synced via Firestore |
| **Pinning & Priority** | Mark high-yield or revision-heavy notes with a star pin to keep them at the top of the deck. | Star toggle with instant Firestore persistence |
| **Bulk Management** | Perform multi-select actions: bulk delete, bulk subject re-assignment, or mass export. | Checkbox multi-select toolbar |
| **Smart Plain-Text Previews** | Strips HTML/JSON/markdown syntax to display clean, readable 3-line card snippets on the grid. | `getPlainPreview()` parser |
| **AI Polish & Synthesize** | One-click restructuring of raw notes into UPSC-standard bullet points, headings, and keyword highlights. | AI Assist wand icon |

---

## 3. Architecture & Technical Pipeline

```mermaid
sequenceDiagram
    autonumber
    actor Aspirant as UPSC Aspirant
    participant UI as Notes Tracker UI (Next.js)
    participant Auth as Auth & Credits Engine
    participant Store as Cloud Storage / Firestore
    participant Fast as FastAPI Extractor Worker
    participant Pine as Pinecone Vector Store

    Aspirant->>UI: Uploads PDF / Paste Raw Notes
    UI->>Auth: Deduct Credit & Verify Storage Quota
    UI->>Store: Upload file to Firebase Storage
    UI->>Fast: Trigger /api/notes/extract (Async Job)
    Fast-->>Store: Update extraction_jobs (0% -> 100%)
    Store-->>UI: Real-time Snapshot fires progress bar
    Fast->>Store: Write final structured CloudNote to Firestore
    Fast->>Pine: (Optional) Embed chunks for RAG Search
    UI-->>Aspirant: Renders Note Card in Subject Deck
```

### Technical Components:
- **Frontend**: `src/app/notes-tracker/page.tsx` (React 19, Framer Motion, Tailwind CSS, Lucide icons).
- **Markdown & Content Normalizer**: `react-markdown`, `remark-gfm`, `rehype-raw`, and `@/lib/normalize-content`.
- **State & Sync**: Real-time Firestore subscription (`subscribeCloudNotes`) backed by local browser cache manager (`cacheManager`).
- **Backend Extractor**: Python FastAPI microservice (`Extractor/app/api/notes.py`) supporting PyPDF, Docx, and Tesseract OCR.

---

## 4. Data Models & Schemas

### TypeScript Interface: `CloudNote`
```typescript
export interface CloudNote {
  id: string;
  userId: string;
  title: string;
  content: string;
  subject: string;               // e.g., 'Polity', 'Modern History', 'PSIR'
  category?: string;              // 'Core' | 'Optional' | 'Other'
  tags?: string[];               // e.g., ['#GS2', '#Judiciary', '#Prelims2026']
  isPinned?: boolean;
  sourceUrl?: string;            // Origin link if saved from web/news
  fileUrl?: string;              // Attached PDF/document storage link
  fileSize?: number;
  wordCount?: number;
  createdAt: number | any;
  updatedAt: number | any;
}
```

### Firestore Schema Structure:
- **Path**: `users/{userId}/notes/{noteId}`
- **Jobs Path**: `extraction_jobs/{jobId}` (`{ status: "Processing" | "Completed", progress: 0-100 }`)

---

## 5. Step-by-Step User Journey

1. **Accessing the Workspace**: Aspirant navigates to `/notes-tracker`. The dashboard automatically loads the user's notes, sorted with pinned notes first, followed by most recently edited.
2. **Filtering by UPSC Paper**: Click on tab pills (e.g., *Polity & Governance*, *Economy*, *Environment*, *Ethics (GS-4)*) to instantly filter the card grid.
3. **Creating / Editing a Note**:
   - Click **+ Create Note**. Enter the title, select the Subject / Paper, and write content using the WYSIWYG / Markdown editor.
   - Use `#headings`, `- bullet points`, and `**bold keywords**` for standard UPSC Mains answer framing format.
4. **Automated Extraction from Study Material**:
   - Click **Upload & Extract**. Select a Coaching PDF, Government Report (e.g., NITI Aayog), or handwritten scan.
   - The system initiates an asynchronous job, showing real-time extraction percentage.
   - Once completed, the note appears with automatically generated headings, key facts, and Mains-oriented points.
5. **Fast Searching**: Use the global search bar to perform sub-string queries across titles, content bodies, and tags.

---

## 6. UPSC Pedagogical Best Practices

> [!TIP]
> **The 3-Tier Keyword Tagging Rule**: Always tag your notes with Paper (`#GS1`), Topic (`#Monsoon`), and Stage (`#PrelimsFact` vs `#MainsValueAdd`). This allows instant filtering during the 30-day pre-exam sprint.

> [!IMPORTANT]
> **Active Revision Cycle**: Utilize the Pin feature exclusively for topics you got wrong in test series or areas with high probability in the upcoming exam cycle.
