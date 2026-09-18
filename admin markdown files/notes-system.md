# Official Notes System — Admin & Student Architecture

## 1. Overview & Scope
The **Official Notes System** empowers PrepAssist administrators to write, customize, and publish study notes using a **WordPress-style rich text editor (Quill)**. Admins can embed diagrams and maps directly anywhere in the content, optionally attach verified reference PDF documents, and present them to students as **high-yield, magazine-grade interactive study manuals**.

Students gain a distraction-free, responsive reading experience with:
- **Interactive Reading Modes**: Visual Notes (original vector diagrams/PDF), Split View Companion, and Pure Article Outline.
- **Auto-Generated Table of Contents (TOC)** with smooth heading anchor navigation (`#`).
- **Estimated Reading Time & UPSC Key Takeaways** highlighted for rapid revision.
- **Typography & Accessibility Controls**: Dynamic font resizing (`A-` / `A+`) and Fullscreen Focus Mode.
- **Verified Download**: Instant 1-click download of the verified source PDF for offline preparation.

---

## 2. Architecture & Pipeline

```mermaid
sequenceDiagram
    autonumber
    actor Admin as Administrator
    actor Student as Aspirant / Student
    participant CMS as Admin CMS (/admin/notes-system)
    participant Storage as Firebase Cloud Storage (Images & PDFs)
    participant FS as Firestore (notes_system)
    participant Hub as Student Notes Hub (/notes)
    participant Reader as Interactive Study Studio

    Note over Admin,CMS: 1. Admin Authors Study Note
    Admin->>CMS: Composes notes in WordPress-style Quill Editor
    Admin->>CMS: Inserts diagram / image at cursor position
    CMS->>Storage: Direct upload of image to notes_system_images/
    Storage-->>CMS: Returns public image URL & embeds in editor
    Admin->>CMS: Optionally attaches reference PDF document
    Admin->>CMS: Clicks "Publish Note" (Guarded: disabled while saving)
    CMS->>Storage: Uploads PDF to notes_system_pdfs/ (if attached)
    Storage-->>CMS: Returns secure download URL
    CMS->>FS: Saves note payload (title, content HTML, TOC, readTime, pdfUrl)

    Note over Student,Hub: 2. Student Reads Curated Study Note
    Student->>Hub: Navigates to /notes in Student Dashboard
    Hub->>FS: Queries notes_system where status == 'published'
    FS-->>Hub: Returns published notes catalogue
    Student->>Hub: Clicks "Read Study Note" on any card
    Hub->>Reader: Opens Interactive Study Studio
    Reader->>Student: Renders rich typography, diagrams, sticky TOC, & key takeaways
    Student->>Reader: Toggles between Visual Notes, Split View, or Article
    Student->>Storage: Optional: Downloads original PDF for offline study
```

---

## 3. Data Schema

### Firestore Collection: `notes_system`
```typescript
export interface TocItem {
  id: string;
  title: string;
  level: number;
}

export interface AdminNoteItem {
  id: string;
  title: string;
  subject: string; // e.g. Polity & Governance, History & Culture, Economy, Geography, Environment, Science, Current Affairs
  category?: string;
  badge?: string; // e.g. "UPSC Prelims 2025", "Mains High-Yield", "Must Read Core"
  description?: string; // Executive 2-sentence synopsis
  content?: string; // High-yield blog article in standard GitHub Markdown
  readTimeMinutes?: number; // Calculated reading time in minutes
  keyTakeaways?: string[]; // 3-5 bullet highlights for rapid revision
  tableOfContents?: TocItem[]; // Heading anchors for sticky sidebar navigation
  pdfUrl: string; // Secure download URL from Firebase Storage
  fileName: string;
  fileSizeBytes: number;
  storagePath?: string; // e.g. notes_system_pdfs/1726410000000_polity.pdf
  status: 'published' | 'draft';
  viewCount?: number;
  createdAt: string; // ISO 8601
  updatedAt: string; // ISO 8601
  uploadedBy?: string;
}
```

---

## 4. Key Endpoints & Routes

| Surface / Component | Route / Path | Description |
|---|---|---|
| **Admin CMS** | `/admin/notes-system` | CMS dashboard with WordPress-style rich text editor (Quill), direct image upload, optional PDF attachment, and notes management. |
| **Student Dashboard** | `/notes` | Aspirant-facing study hub featuring categorized catalogue cards, interactive Blog Article Studio, and visual PDF viewer. |
| **Student Sidebar** | `DashboardLayout.tsx` | Linked under *Core Ecosystem* as **Notes System**. |
| **Helper Module** | `@/lib/notes-system` | TypeScript models, Firestore CRUD, reading time calculators, anchor rendering, and TOC extraction utilities. |

---

## 5. Admin CMS Workflow (`/admin/notes-system`)

1. **In-Page WordPress-Style Editor Canvas (No Popup Modal)**:
   - Replaced modal popup with an in-page view toggle (`viewMode: 'list' | 'editor'`). Clicking "Create Study Note" or "Edit Note" opens the authoring studio on the same page, preventing modal scroll traps and layout crowding.
   - **Left Canvas (8 Columns)**: Primary focus area holding the large Study Note Title input and full-height WordPress-style rich editor (`ReactQuill` with custom snow theme). The editor is immediately visible and accessible at the top with zero scrolling required.
   - **Right Settings Sidebar (4 Columns, Sticky)**: All document settings and metadata are neatly clustered on the right:
     - **Immediate Publication Toggle**: Live toggle between Published and Draft state.
     - **Subject Classification & Target Exam Badge**: Standard UPSC subject & prelims/mains tag pickers.
     - **Estimated Read Time**: Auto-calculated based on words, with manual override.
     - **Executive Synopsis**: Concise overview textarea for student cards.
     - **Optional Source PDF**: Upload PDF directly to Firebase Storage or provide direct URL.
     - **High-Yield Takeaways**: Add/remove revision bullet points.
     - **Sticky Save / Publish Action**: Top action bar and sidebar action buttons.
2. **Direct Image & Diagram Embedding**:
   - Clicking the image button in the editor toolbar triggers a file selector.
   - Images are uploaded directly to Firebase Storage (`notes_system_images/`) and inserted at the exact cursor position as clean web URLs.
   - Bypasses Firestore's 1MB document size limit while providing instant preview in the document.
3. **Top Action & Navigation Bar**:
   - Includes a clean `← Back to Notes` button, active note title pill, publication status badge, `Preview` button, and `Publish Note` / `Save Changes` button.
4. **Form Controls & Submission Guard**:
   - The Publish/Save button is strictly disabled while saving or when the title is empty (`disabled={isSubmitting || !title.trim()}`).
5. **Live Student Preview**:
   - Admins can preview study notes formatted identically to the student view using the **PrepAssist Template PDF Sheet** (`PrepAssistPdfTemplateSheet`) with top logo, dual logo colors at top and bottom, watermark, and print styles.

---

## 6. Student Reading Experience (`/notes`)

1. **Official PrepAssist Template PDF Presentation (`PrepAssistPdfTemplateSheet`)**:
   - Notes are presented as official academic publication sheets rather than generic containers.
   - **Top Brand Accent Bar**: Signature Gold-Amber (`#F59E0B` to `#FF9900`) and Royal Azure Blue (`#0284C7` to `#2563EB`) multi-gradient ribbon.
   - **Official Header**: PrepAssist logo (`/1024x1024.png`), wordmark, tagline ("AI MENTOR FOR YOUR PREPARATION"), and UPSC Academic Directorate seal.
   - **Faint Watermark**: 3% opacity emblem watermark centered in the sheet.
   - **Executive Synopsis & Takeaways**: Dedicated callout boxes for syllabus linkage and high-yield points.
   - **Academic Typography**: Strict 75%+ plain text balance, deep slate/navy headings, branded blockquotes, and responsive tables.
   - **Official Footer & Bottom Brand Accent Bar**: Rights notice, document reference ID, `www.prepassist.in` link, and bookending bottom dual-color gradient ribbon.
   - **Print / Save as PDF**: 1-click export button with dedicated `@media print` CSS for paginated, unclipped PDF export directly from the browser.
2. **Dynamic Reading Controls**:
   - **Font Sizing**: Aspirants can increase or decrease article font size (`A-` / `A+`) across Small, Normal, Large, and Extra Large typography.
   - **Fullscreen Focus Mode**: Distraction-free reading canvas.
   - **Copy Link**: Fast link sharing to specific notes.
3. **Interactive Table of Contents**:
   - A sticky TOC sidebar parses all headings (`<h1>` through `<h3>` and Markdown `##` / `###`).
   - Clicking any TOC item smoothly scrolls directly to that section.
4. **Multi-Mode Reading**:
   - Switch between **Official PDF Sheet** (`blog`), **Split View** (companion side-by-side reading), and **Visual Notes & Diagrams** (`pdf`).



