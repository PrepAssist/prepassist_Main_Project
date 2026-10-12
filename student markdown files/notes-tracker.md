# Notes Tracker — Microscopic End-to-End System Specification, Architecture, Code Mechanics & Edge Cases

> **Document Classification:** Master Engineering Specification & Line-by-Line Technical Blueprint  
> **Subsystems Covered:**
> - **Student Web Application:** [`Website/src/app/notes-tracker/page.tsx`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/app/notes-tracker/page.tsx), [`Website/src/components/notes/PrepAssistPdfTemplateSheet.tsx`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/components/notes/PrepAssistPdfTemplateSheet.tsx)
> - **Client Core & Storage Utilities:** [`Website/src/lib/cloud_notes.ts`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/lib/cloud_notes.ts), [`Website/src/lib/keywords.ts`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/lib/keywords.ts), [`Website/src/lib/normalize-content.ts`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/lib/normalize-content.ts), [`Website/src/lib/cacheManager.ts`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/lib/cacheManager.ts), [`Website/src/lib/credits.ts`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/lib/credits.ts)
> - **Next.js 15 BFF API Proxy Routes:**
>   - [`Website/src/app/api/notes/merge-updates/route.ts`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/app/api/notes/merge-updates/route.ts)
>   - [`Website/src/app/api/notes/generate/route.ts`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/app/api/notes/generate/route.ts)
>   - [`Website/src/app/api/notes/vectorize/route.ts`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/app/api/notes/vectorize/route.ts)
>   - [`Website/src/app/api/notes/extract-pdf/route.ts`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/app/api/notes/extract-pdf/route.ts)
>   - [`Website/src/app/api/notes/extract-pdf-split/route.ts`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/app/api/notes/extract-pdf-split/route.ts)
>   - [`Website/src/app/api/notes/extract-ocr/route.ts`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/app/api/notes/extract-ocr/route.ts)
>   - [`Website/src/app/api/notes/extract-url/route.ts`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/app/api/notes/extract-url/route.ts)
>   - [`Website/src/app/api/notes/seed/route.ts`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/app/api/notes/seed/route.ts)
>   - [`Website/src/app/api/admin/rag-sync/route.ts`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/app/api/admin/rag-sync/route.ts)
> - **FastAPI Python Extractor Microservice:**
>   - [`Extractor/app/api/notes.py`](file:///Users/xrmarketing/Desktop/prepassist/Extractor/app/api/notes.py)
>   - [`Extractor/app/retrieval/langchain_notes.py`](file:///Users/xrmarketing/Desktop/prepassist/Extractor/app/retrieval/langchain_notes.py)
>   - [`Extractor/app/api/admin.py`](file:///Users/xrmarketing/Desktop/prepassist/Extractor/app/api/admin.py)
>   - [`Extractor/app/workflows/notes.py`](file:///Users/xrmarketing/Desktop/prepassist/Extractor/app/workflows/notes.py)
> - **React Native Mobile Client:**
>   - [`Mobile_App/screens/notes.tsx`](file:///Users/xrmarketing/Desktop/prepassist/Mobile_App/screens/notes.tsx)
>   - [`Mobile_App/hooks/useNotesSync.ts`](file:///Users/xrmarketing/Desktop/prepassist/Mobile_App/hooks/useNotesSync.ts)
>   - [`Mobile_App/lib/cloud_notes.ts`](file:///Users/xrmarketing/Desktop/prepassist/Mobile_App/lib/cloud_notes.ts)
> - **Data & Vector Infrastructure:** Google Cloud Firestore (`cloud_notes`, `extraction_jobs`, `rag_logs`, `current_affairs`, `users`), Google Cloud Storage (`cloud_vault/{userId}/`, `uploads/pdfs/`), Pinecone Vector Database (`cloud-vault` & `current-affairs` indexes, 3072 dimensions)  
> **Status:** Ground Truth Specification — **MANDATORY REFERENCE BEFORE ANY WEBSITE OR BACKEND MODIFICATION**  
> **Last Synchronized:** October 2026

---

## Table of Contents

1. [Executive Pedagogical Overview & The Living Knowledge Graph](#1-executive-pedagogical-overview--the-living-knowledge-graph)
2. [End-to-End System Topologies & Sequence Flows](#2-end-to-end-system-topologies--sequence-flows)
   - [A. High-Level Multi-Tier System Topology](#a-high-level-multi-tier-system-topology)
   - [B. Multi-Modal Document Ingestion Sequence](#b-multi-modal-document-ingestion-sequence)
   - [C. AI Multi-Subject PDF Split Pipeline Sequence](#c-ai-multi-subject-pdf-split-pipeline-sequence)
   - [D. Admin RAG Sync & Dual-Index Matching Flow](#d-admin-rag-sync--dual-index-matching-flow)
   - [E. Real-Time Discovery, Blockchain Modal & 0.5-Credit AI Merge Sequence](#e-real-time-discovery-blockchain-modal--05-credit-ai-merge-sequence)
   - [F. Cross-Platform Mobile & Web Active Synchronization Flow](#f-cross-platform-mobile--web-active-synchronization-flow)
3. [The Fundamental Architectural Invariants](#3-the-fundamental-architectural-invariants)
   - [A. The Staged vs. Non-Staged Note Invariant (`isStaged`)](#a-the-staged-vs-non-staged-note-invariant-isstaged)
   - [B. The Merged Note Permanent Invariant (`isMerged` & `mergedSources`)](#b-the-merged-note-permanent-invariant-ismerged--mergedsources)
   - [C. The Ignored Updates & Cutoff Timestamp Law](#c-the-ignored-updates--cutoff-timestamp-law)
   - [D. The 1MB Firestore Guard & 900KB Content Truncation Bound](#d-the-1mb-firestore-guard--900kb-content-truncation-bound)
4. [Frontend Client Architecture & React 19 State Engine (`Website`)](#4-frontend-client-architecture--react-19-state-engine-website)
   - [A. File Location & Complete State Variables Hook Map](#a-file-location--complete-state-variables-hook-map)
   - [B. Access Tier Gatekeeping & Locked Vault UI State](#b-access-tier-gatekeeping--locked-vault-ui-state)
   - [C. Real-time Firestore Subscription & SWR Hydration](#c-real-time-firestore-subscription--swr-hydration)
   - [D. Dual-View Architecture (Grid View vs. Subject Detail View)](#d-dual-view-architecture-grid-view-vs-subject-detail-view)
   - [E. Plaintext Preview Sanitizer (`getPlainPreview`)](#e-plaintext-preview-sanitizer-getplainpreview)
   - [F. Card UI, Dynamic Badges & First-Class Components](#f-card-ui-dynamic-badges--first-class-components)
   - [G. Floating Multi-Select Bulk Action Bar](#g-floating-multi-select-bulk-action-bar)
   - [H. Title Derivation Engine & Formatting Utilities](#h-title-derivation-engine--formatting-utilities)
   - [I. Full-Screen Slide-Over Note Drawer (`viewingNote`)](#i-full-screen-slide-over-note-drawer-viewingnote)
   - [J. Optional Subject Configuration & Custom Core Subject Adder](#j-optional-subject-configuration--custom-core-subject-adder)
5. [The 6 Ingestion Modes (Code-Level Technical Mechanics)](#5-the-6-ingestion-modes-code-level-technical-mechanics)
   - [Mode 1: Manual Rich Text / Markdown Entry (0 Credits)](#mode-1-manual-rich-text--markdown-entry-0-credits)
   - [Mode 2: Single Document Extraction (PDF / DOCX, 3 Credits)](#mode-2-single-document-extraction-pdf--docx-3-credits)
   - [Mode 3: AI Multi-Subject PDF Split Engine (1 Credit / MB)](#mode-3-ai-multi-subject-pdf-split-engine-1-credit--mb)
   - [Mode 4: Vision Camera OCR (Handwritten Notes, 2 Credits)](#mode-4-vision-camera-ocr-handwritten-notes-2-credits)
   - [Mode 5: Web URL Scraper & DOM Normalizer (1 Credit)](#mode-5-web-url-scraper--dom-normalizer-1-credit)
   - [Mode 6: LangChain AI RAG Topic Notes Generator (2 Credits)](#mode-6-langchain-ai-rag-topic-notes-generator-2-credits)
6. [Real-Time Updates Discovery, Matching & Contextual Scoring](#6-real-time-updates-discovery-matching--contextual-scoring)
   - [A. Client-Side Contextual Scoring Algorithm (`calculateContextualScore`)](#a-client-side-contextual-scoring-algorithm-calculatecontextualscore)
   - [B. Tag Normalization, Generic Filters & Stop-Words Removal](#b-tag-normalization-generic-filters--stop-words-removal)
   - [C. Extractor Fast Check Updates (`run_check_topic_updates`)](#c-extractor-fast-check-updates-run_check_topic_updates)
   - [D. Identification of Identical Content Loops](#d-identification-of-identical-content-loops)
7. [The Admin RAG Sync Pipeline: Complete Multi-Index Vector Matching](#7-the-admin-rag-sync-pipeline-complete-multi-index-vector-matching)
   - [A. Trigger Mechanics, Session Tracking & `rag_logs`](#a-trigger-mechanics-session-tracking--rag_logs)
   - [B. Master Note Filtering & Eligibility Matrix](#b-master-note-filtering--eligibility-matrix)
   - [C. 3072-Dimensional Vector Generation & On-the-Fly Fallback](#c-3072-dimensional-vector-generation--on-the-fly-fallback)
   - [D. Pinging Cloud Vault: Strict User Isolation & Staged Filtering](#d-pinging-cloud-vault-strict-user-isolation--staged-filtering)
   - [E. Adaptive Threshold Relaxation (0.30 -> 0.20) for Minimum 3 Raw Notes](#e-adaptive-threshold-relaxation-030---020-for-minimum-3-raw-notes)
   - [F. Base Document Grouping & Contiguous Chunk Stitching](#f-base-document-grouping--contiguous-chunk-stitching)
   - [G. Re-Ranking Boost (+0.01 Per Contiguous Chunk)](#g-re-ranking-boost-001-per-contiguous-chunk)
   - [H. Pinging Global Current Affairs (`current-affairs`)](#h-pinging-global-current-affairs-current-affairs)
   - [I. AI Relevance Verification via OpenRouter (75% Threshold)](#i-ai-relevance-verification-via-openrouter-75-threshold)
   - [J. Strict Priority Invariant & Budget Caps (Max 5 Raw + Max 5 News)](#j-strict-priority-invariant--budget-caps-max-5-raw--max-5-news)
   - [K. Atomic Firestore Batch Commit (`sync_payload`)](#k-atomic-firestore-batch-commit-sync_payload)
8. [The Blockchain Updates Timeline Modal & 0.5-Credit AI Merge Synthesis](#8-the-blockchain-updates-timeline-modal--05-credit-ai-merge-synthesis)
   - [A. Timeline Rail, Node Geometry & Header Information](#a-timeline-rail-node-geometry--header-information)
   - [B. Visual Provenance Badges: RAW NOTES vs. GLOBAL NEWS](#b-visual-provenance-badges-raw-notes-vs-global-news)
   - [C. On-Demand Full Content Hydration (`getDoc`)](#c-on-demand-full-content-hydration-getdoc)
   - [D. Single Update Dismissal `(X)` & "Ignore All" Actions](#d-single-update-dismissal-x--ignore-all-actions)
   - [E. 0.5-Credit Deduction Ledger Execution](#e-05-credit-deduction-ledger-execution)
   - [F. LangChain AI Merge Synthesis Architecture (`langchain_notes_merge_pipeline`)](#f-langchain-ai-merge-synthesis-architecture-langchain_notes_merge_pipeline)
   - [G. Adaptive Synthesis: Standard Interweave vs. Large Document Matrix](#g-adaptive-synthesis-standard-interweave-vs-large-document-matrix)
   - [H. Celebratory Merge Success Modal](#h-celebratory-merge-success-modal)
   - [I. Permanent Provenance Accordion (`mergedSources`)](#i-permanent-provenance-accordion-mergedsources)
9. [Next.js 15 Backend-for-Frontend (BFF) API Proxy Routes](#9-nextjs-15-backend-for-frontend-bff-api-proxy-routes)
   - [A. `/api/notes/merge-updates`](#a-apinotesmerge-updates)
   - [B. `/api/notes/generate`](#b-apinotesgenerate)
   - [C. `/api/notes/vectorize`](#c-apinotesvectorize)
   - [D. `/api/notes/extract-pdf`](#d-apinotesextract-pdf)
   - [E. `/api/notes/extract-pdf-split`](#e-apinotesextract-pdf-split)
   - [F. `/api/notes/extract-ocr`](#f-apinotesextract-ocr)
   - [G. `/api/notes/extract-url`](#g-apinotesextract-url)
   - [H. `/api/admin/rag-sync`](#h-apiadminrag-sync)
10. [Backend Extractor Microservice Architecture (`Extractor`)](#10-backend-extractor-microservice-architecture-extractor)
    - [A. API Endpoints in `Extractor/app/api/notes.py`](#a-api-endpoints-in-extractorappapinotespy)
    - [B. Storage Transaction Gateways (`enforce_and_reserve_storage`)](#b-storage-transaction-gateways-enforce_and_reserve_storage)
    - [C. In-Process User-Isolated KV Cache (`NotesGenKVCache`)](#c-in-process-user-isolated-kv-cache-notesgenkvcache)
    - [D. LangChain RAG Topic Notes Generator Pipeline](#d-langchain-rag-topic-notes-generator-pipeline)
11. [Mobile Client Architecture & Cross-Platform Synchronization (`Mobile_App`)](#11-mobile-client-architecture--cross-platform-synchronization-mobile_app)
    - [A. `screens/notes.tsx` React Native Implementation](#a-screensnotestsx-react-native-implementation)
    - [B. `useNotesSync` Active Synchronization Hook](#b-usenotessync-active-synchronization-hook)
    - [C. Native Pickers, Camera OCR & Haptic Feedback](#c-native-pickers-camera-ocr--haptic-feedback)
12. [Database Schemas, Storage Footprints & Vector Topography](#12-database-schemas-storage-footprints--vector-topography)
    - [A. Firestore Collections](#a-firestore-collections)
    - [B. Pinecone Vector Indexes (`cloud-vault` & `current-affairs`)](#b-pinecone-vector-indexes-cloud-vault--current-affairs)
    - [C. Firebase Storage File Structure](#c-firebase-storage-file-structure)
13. [Multi-Tier Caching Matrix & Performance Latency Benchmarks](#13-multi-tier-caching-matrix--performance-latency-benchmarks)
14. [Credit Economics, Storage Quotas & Resilience Guardrails](#14-credit-economics-storage-quotas--resilience-guardrails)
15. [Comprehensive Microscopic Function, Method & Helper Catalog (All 67 Subsystem Methods)](#15-comprehensive-microscopic-function-method--helper-catalog-all-67-subsystem-methods)
    - [A. Frontend Client Methods & Helpers (`page.tsx`)](#a-frontend-client-methods--helpers-pagetsx)
    - [B. Client Storage & Sync Utilities (`cloud_notes.ts`)](#b-client-storage--sync-utilities-cloud_notests)
    - [C. Print & A4 PDF Engine (`PrepAssistPdfTemplateSheet.tsx`)](#c-print--a4-pdf-engine-prepassistpdftemplatesheettsx)
    - [D. Keywords & Syllabus Engine (`keywords.ts`)](#d-keywords--syllabus-engine-keywordsts)
    - [E. FastAPI Python Extractor Microservice (`notes.py` & `langchain_notes.py`)](#e-fastapi-python-extractor-microservice-notespy--langchain_notespy)
    - [F. Admin RAG Sync & Matching Pipeline (`admin.py`)](#f-admin-rag-sync--matching-pipeline-adminpy)
    - [G. React Native Mobile Engine & Offline Sync (`screens/notes.tsx` & `useNotesSync.ts`)](#g-react-native-mobile-engine--offline-sync-screensnotestsx--usenotessyncts)

---

## 1. Executive Pedagogical Overview & The Living Knowledge Graph

The **Notes Tracker** is PrepAssist's signature knowledge management, document extraction, vectorization, and continuous synthesis engine, engineered specifically for aspirants preparing for the **UPSC Civil Services Examination (CSE)** across the multi-year lifecycle of Preliminary, Main Examination, and Personality Test preparation.

```
+───────────────────────────────────────────────────────────────────────────────────+
│                           THE FOUNDATIONAL UPSC DILEMMA                           │
+───────────────────────────────────────────────────────────────────────────────────+
│ 1. Static Note Decay: Aspirants spend weeks writing standard textbook notes       │
│    (Laxmikanth, NCERT, Ramesh Singh). Within months, those notes become stale     │
│    as new Supreme Court judgments, statutory amendments, and PIB policies emerge.│
│ 2. Disjointed Study Vault: Aspirants upload PDFs and snapshots across disparate    │
│    cloud drives without connecting their raw files to their active revision notes.│
│ 3. Cognitive Overload: Manually checking daily newspapers against hundreds of     │
│    individual syllabus topics results in burnout and inconsistent revision.      │
+───────────────────────────────────────────────────────────────────────────────────+
                                         │
                                         ▼
+───────────────────────────────────────────────────────────────────────────────────+
│                     THE NOTES TRACKER LIVING KNOWLEDGE GRAPH                      │
+───────────────────────────────────────────────────────────────────────────────────+
│ • Multi-Modal Ingestion: Manual Markdown, PDF, DOCX, Camera OCR, Web URLs, RAG.   │
│ • Private Cloud Vault: Raw PDFs indexed into user-isolated 3072d Pinecone vectors.│
│ • Automated RAG Updates: Automatically matches notes against live Current Affairs │
│   and user's staged Vault documents via vector similarity & AI verification.      │
│ • The Blockchain Updates Timeline: Visual chronological rail displaying changes.   │
│ • 0.5-Credit AI Merge: Non-destructive LLM synthesis interweaves contemporary facts│
│   into existing notes without erasing foundational knowledge.                     │
│ • Bidirectional Mobile Sync: Instant real-time parity between Web and Mobile.     │
+───────────────────────────────────────────────────────────────────────────────────+
```

### Core Pedagogical Pillars
1. **Never Re-Write from Scratch:** Instead of rewriting entire notes when news breaks, Notes Tracker discovers relevant updates and performs non-destructive synthesis into the student's existing outline.
2. **Strict Multi-Tenancy Isolation:** A student's raw uploaded files in Cloud Vault are strictly isolated by `userId`. No student's private study documents can ever appear as updates in another student's account.
3. **Permanent Provenance Tracking:** Every merged fact preserves its source, date, publication, and excerpt in the permanent `mergedSources` metadata array, accessible via an interactive accordion.

---

## 2. End-to-End System Topologies & Sequence Flows

### A. High-Level Multi-Tier System Topology

```mermaid
flowchart TD
    subgraph ClientPresentation ["1. Client Presentation Tier"]
        WebTracker["Next.js 15 Notes Tracker<br/><code>/notes-tracker</code>"]
        MobileTracker["React Native Mobile Client<br/><code>screens/notes.tsx</code>"]
        DrawerEditor["Full Note Slide-Over<br/><code>viewingNote Drawer</code>"]
        BlockchainModal["Blockchain Updates Modal<br/><code>showBlockchainUpdates</code>"]
        BulkToolbar["Floating Multi-Select Toolbar<br/><code>selectedNotes Actions</code>"]
    end

    subgraph BFFRoutes ["2. Next.js 15 BFF API Proxy Tier"]
        BFFMerge["POST /api/notes/merge-updates<br/>(120s timeout)"]
        BFFGen["POST /api/notes/generate<br/>(2hr User KV Cache)"]
        BFFVec["POST /api/notes/vectorize<br/>(3000-char Chunking)"]
        BFFSplit["POST /api/notes/extract-pdf-split<br/>(15-min Abortable)"]
        BFFAdminRAG["POST /api/admin/rag-sync<br/>(300s Proxy & Purge)"]
    end

    subgraph ExtractorService ["3. Python FastAPI Extractor (Cloud Run: asia-south1)"]
        FastAPINotes["FastAPI Notes Router<br/><code>/notes/</code>"]
        LangChainMerge["LangChain Merge Pipeline<br/><code>langchain_notes_merge_pipeline</code>"]
        LangChainGen["LangChain Gen Pipeline<br/><code>langchain_notes_generation_pipeline</code>"]
        NotesKVCache["In-Process KV Cache<br/><code>NotesGenKVCache (24hr TTL)</code>"]
        AdminRAGWorker["Admin RAG Sync Engine<br/><code>/admin/rag-sync</code>"]
        PDFSplitter["Advanced PDF Multi-Splitter<br/><code>/api/extract/advanced/pdf-split</code>"]
    end

    subgraph VectorDB ["4. Pinecone Vector DB (3072 Dimensions)"]
        CloudVaultIndex[("Index: cloud-vault<br/>Namespace: default<br/>(User Filter: userId, isStaged)")]
        CurrentAffairsIndex[("Index: current-affairs<br/>Namespace: default<br/>(Global News Database)")]
    end

    subgraph Persistence ["5. Firebase Persistence & Storage"]
        FSCloudNotes[("Firestore: cloud_notes/{noteId}")]
        FSExtractJobs[("Firestore: extraction_jobs/{jobId}")]
        FSRAGLogs[("Firestore: rag_logs/{sessionId}")]
        FSCurrentAffairs[("Firestore: current_affairs/{docId}")]
        FSUsers[("Firestore: users/{userId}")]
        StorageVault[("Storage: cloud_vault/{userId}/*")]
    end

    WebTracker --> BFFMerge & BFFGen & BFFVec & BFFSplit & BFFAdminRAG
    MobileTracker --> FastAPINotes & LangChainMerge
    BFFMerge --> LangChainMerge
    BFFGen --> LangChainGen
    BFFSplit --> PDFSplitter
    BFFAdminRAG --> AdminRAGWorker

    LangChainGen <--> NotesKVCache
    LangChainGen <--> CloudVaultIndex
    AdminRAGWorker <--> CloudVaultIndex & CurrentAffairsIndex
    AdminRAGWorker <--> FSCloudNotes & FSRAGLogs

    WebTracker <--> FSCloudNotes & FSUsers
    MobileTracker <--> FSCloudNotes
    PDFSplitter <--> FSExtractJobs & StorageVault
```

---

### B. Multi-Modal Document Ingestion Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Aspirant as UPSC Aspirant
    participant UI as Notes Tracker UI (/notes-tracker)
    participant Credit as Credits Ledger (deductCredit)
    participant Storage as Firebase Storage (cloud_vault/)
    participant Extractor as Extractor Microservice (/api/extract/...)
    participant Jobs as Firestore (extraction_jobs/{jobId})
    participant FS as Firestore (cloud_notes/{noteId})
    participant Vec as BFF Vectorizer (/api/notes/vectorize)
    participant Pinecone as Pinecone (cloud-vault index)

    Aspirant->>UI: Selects Ingestion Mode & Submits Payload
    
    alt Mode 1: Manual Text / Markdown (0 Credits)
        UI->>FS: setDoc(cloud_notes, payload)
        UI->>Vec: POST /api/notes/vectorize { noteId }
    else Mode 2: Single Document PDF / DOCX (3 Credits)
        UI->>Credit: deductCredit(userId, 3, "CloudVault Insight Extract")
        UI->>Storage: uploadDocumentAPI(file)
        UI->>Extractor: POST /api/extract/advanced/{pdf|docx} (job_id)
        loop Real-Time Telemetry (1s interval)
            Jobs-->>UI: onSnapshot status & progress (0% -> 100%)
        end
        Jobs-->>UI: state === "Completed" (extracted_text, title)
        UI->>FS: saveCloudNote(payload)
        UI->>Vec: POST /api/notes/vectorize { noteId }
    else Mode 4: Vision Camera OCR (2 Credits)
        UI->>Credit: deductCredit(userId, 2, "Vision Camera OCR")
        UI->>Extractor: POST /api/extract/advanced/ocr (base64Image)
        Extractor-->>UI: Return extracted handwriting text
        UI->>FS: saveCloudNote(payload)
        UI->>Vec: POST /api/notes/vectorize { noteId }
    else Mode 5: Web URL Scraper (1 Credit)
        UI->>Credit: deductCredit(userId, 1, "URL Scrape")
        UI->>Extractor: POST /api/extract/url (url)
        Extractor-->>UI: Return stripped Markdown body
        UI->>FS: saveCloudNote(payload)
        UI->>Vec: POST /api/notes/vectorize { noteId }
    else Mode 6: LangChain AI RAG Generator (2 Credits)
        UI->>Credit: deductCredit(userId, 2, "LangChain RAG Topic Notes")
        UI->>Extractor: POST /api/notes/generate { topic, subject, userId }
        Extractor-->>UI: Return synthesized markdown notes
        UI->>FS: saveCloudNote(payload)
        UI->>Vec: POST /api/notes/vectorize { noteId }
    end

    Vec->>Vec: Chunk text (3000 chars, 500 overlap)
    loop For each chunk (250ms paced delay)
        Vec->>Vec: generateUPSCIdentity(chunk) -> 3072d vector
        Vec->>Pinecone: upsert({ id, values, metadata })
    end
    Vec->>FS: Update note with primary embedding & lastSyncDate
```

---

### C. AI Multi-Subject PDF Split Pipeline Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Aspirant as UPSC Aspirant
    participant UI as Notes Tracker (/notes-tracker)
    participant Credit as Credits Ledger (deductCredit)
    participant Cache as CacheManager (pdf_split_cache)
    participant Jobs as Firestore (extraction_jobs/{jobId})
    participant Extractor as Extractor (/api/extract/advanced/pdf-split)
    participant Storage as Firebase Storage (cloud_vault/{userId}/)
    participant FS as Firestore (cloud_notes/{noteId})

    Aspirant->>UI: Selects Multi-Topic PDF (e.g. 4.2 MB)
    UI->>UI: Calculates credits: Math.max(1, Math.round(mb)) -> 4 Credits
    UI->>Cache: Check splitCacheKey (userId + filename + size)
    
    alt Cache Miss
        UI->>Credit: deductCredit(userId, 4, "AI Multi-Subject PDF Split (4.2 MB)")
        UI->>UI: Generate splitJobId & subscribe to extraction_jobs/{splitJobId}
        UI->>Extractor: POST multipart/form-data (pdf, allowed_subjects)
        
        par Resilient Network Race
            Extractor-->>UI: HTTP fetch response
        and Persistent Cloud Channel
            loop Progress Telemetry
                Jobs-->>UI: onSnapshot progress & status updates
            end
            Jobs-->>UI: state === "Completed" (chunks by subject)
        end
        UI->>Cache: Store chunks in local cache (7-day TTL)
    else Cache Hit
        Cache-->>UI: Return cached chunks (0 Credits consumed)
    end

    UI->>Storage: uploadNoteStorage(pdfSplitFile) -> fileUrl
    loop For each subject chunk in chunks
        UI->>UI: deriveAiNoteTitleFromContent(chunkContent)
        UI->>FS: saveCloudNote({ title: "[Extracted] " + smartTitle, subject, content, fileUrl })
    end
    UI-->>Aspirant: Displays "Extraction Complete" success modal with subject badges
```

---

### D. Admin RAG Sync & Dual-Index Matching Flow

```mermaid
sequenceDiagram
    autonumber
    actor Admin as Automated System / Admin
    participant BFF as Next.js Proxy (/api/admin/rag-sync)
    participant Extractor as Extractor Engine (/admin/rag-sync)
    participant Log as Firestore (rag_logs/{sessionId})
    participant FS as Firestore (cloud_notes)
    participant Pinecone as Pinecone Vector Store
    participant LLM as OpenRouter / Gemini Flash

    Admin->>BFF: POST { sessionId, trigger, batchSize: 5 }
    BFF->>Extractor: Forward request (500s timeout)
    Extractor->>Log: Initialize log doc with status: "running"
    Extractor->>FS: Stream all cloud_notes
    
    Extractor->>Extractor: Filter eligible master notes:<br/>!isStaged && !disableUpdates && !hasUpdates && updatesList.length === 0
    
    loop For Each Note in Batch (asyncio.gather)
        alt Embedding missing or not 3072d
            Extractor->>Extractor: Generate 3072d embedding on-the-fly
            Extractor->>FS: Cache embedding on note doc
        end
        
        par Query Global News
            Extractor->>Pinecone: Query current-affairs index (top_k=5, score >= 0.25)
        and Query Private Cloud Vault
            Extractor->>Pinecone: Query cloud-vault (top_k=50, filter: {userId, isStaged: true})
        end
        
        Extractor->>Extractor: Relax vault threshold adaptively (0.30 -> 0.20) for min 3 raw notes
        Extractor->>Extractor: Group chunks by base document ID & stitch contiguous text
        Extractor->>Extractor: Apply +0.01 score boost per contiguous chunk
        
        alt Valid news candidates exist
            Extractor->>LLM: verify_and_snippet_matches (75% relevance threshold)
        end
        
        Extractor->>Extractor: Deduplicate against existing note body
        Extractor->>Extractor: Enforce budget caps: max 5 raw updates + max 5 news updates
    end
    
    Extractor->>FS: Atomic batch.commit() updatesList & hasUpdates: true
    Extractor->>Log: Update syncedCount, durationMs, status: "success"
    Extractor-->>BFF: Return summary JSON
    BFF->>FS: Authoritative post-sync sanitation (purge vault updates from merged notes)
```

---

### E. Real-Time Discovery, Blockchain Modal & 0.5-Credit AI Merge Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Aspirant as UPSC Aspirant
    participant Card as Note Card (Pulsating Emerald Badge)
    participant Modal as Blockchain Updates Modal
    participant Credit as Credits Ledger (deductCredit)
    participant BFF as Next.js Route (/api/notes/merge-updates)
    participant Extractor as Extractor (/api/notes/merge-updates)
    participant LLM as Gemini 2.5 Flash / GPT-4o-mini
    participant FS as Firestore (cloud_notes/{noteId})
    participant Vec as Vectorizer Background Job

    Card->>Aspirant: Displays pulsating "UPDATES" emerald badge & "See Updates" link
    Aspirant->>Modal: Clicks "See Updates" -> opens showBlockchainUpdates
    Modal-->>Aspirant: Displays chronological blockchain rail with node connectors
    
    opt Aspirant expands update
        Modal->>FS: getDoc(cloud_notes | current_affairs, updateId)
        FS-->>Modal: Hydrates full article content in real-time
    end

    opt Aspirant dismisses single update
        Aspirant->>Modal: Clicks (X) icon on update card
        Modal->>FS: updateDoc({ updatesList: newList, ignoredUpdateIds: [...old, id] })
    end

    Aspirant->>Modal: Clicks "Summarize & Merge Updates" (Action Cost: 0.5 Credits)
    Modal->>Credit: deductCredit(userId, 0.5, "Notes RAG Pipeline Merging")
    
    Modal->>BFF: POST /api/notes/merge-updates { existingContent, updates }
    BFF->>Extractor: Forward to LangChain merge pipeline
    
    alt Document <= 12,000 characters
        Extractor->>LLM: Standard interweave prompt (NOTES_MERGE_PROMPT_TEMPLATE)
    else Document > 12,000 characters
        Extractor->>LLM: Large notes synthesis prompt (injects/updates ### Contemporary Matrix)
    end
    
    LLM-->>Extractor: Synthesized raw Markdown
    Extractor-->>BFF: Return clean merged markdown
    BFF-->>Modal: Return mergedText
    
    Modal->>FS: updateDoc({ content: mergedText, hasUpdates: false, updatesList: [], mergedSources: allMergedSources, isMerged: true })
    Modal->>Vec: Asynchronously trigger background re-vectorization
    Modal-->>Aspirant: Opens celebratory Merge Success Modal with source checklist
```

---

### F. Cross-Platform Mobile & Web Active Synchronization Flow

```mermaid
sequenceDiagram
    autonumber
    actor Web as Student on Laptop (Web)
    actor Phone as Student on Phone (Mobile)
    participant FS as Firestore (cloud_notes collection)
    participant Storage as Firebase Storage

    Web->>FS: Saves study note / uploads document
    FS-->>Phone: onSnapshot listener triggers in useNotesSync
    Phone->>Phone: Re-sorts local deck, updates badge counts, refreshes SWR cache
    
    Phone->>FS: Stars note / marks favorite
    FS-->>Web: onSnapshot listener triggers in subscribeCloudNotes
    Web->>Web: Re-orders notes grid placing starred note at top
    
    Phone->>FS: Executes 0.5-credit AI merge on mobile
    FS-->>Web: onSnapshot listener triggers
    Web->>Web: Updates note card to show 0 pending updates, persists mergedSources accordion
```

---

## 3. The Fundamental Architectural Invariants

The Notes Tracker engine is governed by four immutable architectural laws that preserve data consistency, prevent cross-tenant information leaks, and protect against Firestore storage exceptions:

### A. The Staged vs. Non-Staged Note Invariant (`isStaged`)

```
+───────────────────────────────────────────────────────────────────────────────────+
│                                 THE isStaged INVARIANT                            │
+───────────────────────────────────────────────────────────────────────────────────+
│  isStaged === true   ==> Staged Vault Document (Raw Notes Vault)                   │
│                          - Represents raw unedited study material, PDFs, or scans.│
│                          - Acts exclusively as the PRIVATE RETRIEVAL POOL.        │
│                          - Filtered out from Notes Tracker main grid by default.  │
│                                                                                   │
│  isStaged === false  ==> Master Study Note (Notes Tracker Core)                    │
│                          - Represents structured, living revision notes.          │
│                          - Target for RAG updates, AI merges, and search.         │
│                          - Displays on subject grid; receives update badges.      │
+───────────────────────────────────────────────────────────────────────────────────+
```

- When querying Pinecone `cloud-vault` for candidate updates, queries strictly include the metadata filter:
  ```json
  { "userId": "<userId>", "isStaged": true }
  ```
- This guarantees that **only raw uploaded notes** serve as context updates for master study notes, preventing circular self-matching loops between tracker notes.

### B. The Merged Note Permanent Invariant (`isMerged` & `mergedSources`)

Once a master study note has undergone an **AI Merge Synthesis**:
$$\text{isMerged} = \text{true} \quad \lor \quad \text{len}(\text{mergedSources}) > 0$$

The note enters a permanent state with strict matching constraints:
1. **Never Accept Raw Vault Notes:** A merged note **must never accept any candidate update from Cloud Vault / Raw Notes** (`type === 'vault'`). Merging raw notes is a one-time foundational operation.
2. **Only Fresh Contemporary News:** A merged note accepts **only new Global Current Affairs** (`type === 'news'`) published or indexed **after** the note's `lastMergedTimestamp`.
3. **Automatic Client & Server Purging:** If a stale background worker accidentally attaches a vault update to a merged note, both `sanitizeNoteUpdates(note)` on the client and the `/api/admin/rag-sync` post-processor strip the vault item and clean the database record automatically.

### C. The Ignored Updates & Cutoff Timestamp Law

To ensure that dismissed or merged updates never reappear:
- **`ignoredUpdateIds` Array:** When an aspirant clicks **"Ignore All"** or individual dismissal **`(X)`**, the update's unique ID is appended to `ignoredUpdateIds` on the document.
- **`lastIgnoredTimestamp` & `lastMergedTimestamp`:** Any update with a publish date or creation timestamp $\le \max(\text{lastIgnoredTimestamp}, \text{lastMergedTimestamp})$ is discarded during vector matching and client-side sanitization.

### D. The 1MB Firestore Guard & 900KB Content Truncation Bound

Google Cloud Firestore imposes a strict **1 Megabyte (1,048,576 bytes) hard ceiling** per document. To guarantee that rich notes never crash the database:
1. **900KB Content Truncation:** In [`Extractor/app/api/notes.py`](file:///Users/xrmarketing/Desktop/prepassist/Extractor/app/api/notes.py) (Lines 268–275):
   ```python
   MAX_CONTENT_BYTES = 900_000
   content_bytes = final_note.get("content", "").encode("utf-8")
   if len(content_bytes) > MAX_CONTENT_BYTES:
       final_note["content"] = content_bytes[:MAX_CONTENT_BYTES].decode("utf-8", errors="ignore")
   ```
2. **50 Updates Hard Ceiling:** In [`Website/src/lib/cloud_notes.ts`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/lib/cloud_notes.ts) (Line 462):
   ```typescript
   return updates.slice(0, 50); // Hard limit to prevent 1MB Firestore document limit
   ```
3. **Payload Trimming in Pinecone Cache:** Updates stored in the semantic cache truncate text fields to 900 characters each to prevent metadata bloat.

---

## 4. Frontend Client Architecture & React 19 State Engine (`Website`)

### A. File Location & Complete State Variables Hook Map

Located in [`Website/src/app/notes-tracker/page.tsx`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/app/notes-tracker/page.tsx):

| State Variable | Type | Default Value | Functional Role & Lifecycle Description |
|---|---|---|---|
| `userId` | `string` | `""` | Active authenticated user identifier or `"local_guest_tracker"`. |
| `allNotes` | `CloudNote[]` | `[]` | Master deck of all cloud notes hydrated via SWR and real-time Firestore listeners. |
| `isLoading` | `boolean` | `true` | Full-screen initial loading state spinner controller. |
| `activeSubject` | `string \| null` | `null` | Controls view state: `null` renders the Grid View; string renders Subject Detail View. |
| `isAddModalOpen` | `boolean` | `false` | Controls the 5-mode Ingestion Core Matrix modal dialog. |
| `selectedNotes` | `string[]` | `[]` | Array of note IDs currently selected via checkboxes for bulk actions. |
| `sortOption` | `string` | `"newest"` | Active sort order: `"newest"`, `"az"`, `"sync"`, or `"starred"`. |
| `activeMode` | `NoteType` | `'text'` | Active ingestion mode: `'text'`, `'file'`, `'camera'`, `'url'`, `'langchain'`. |
| `aiTopic` | `string` | `""` | Target topic text input for LangChain RAG note generation. |
| `isEditorOpen` | `boolean` | `false` | Controls visibility of the in-page note creation editor surface. |
| `viewingNote` | `CloudNote \| null` | `null` | Controls the full-screen slide-over note inspection drawer. |
| `noteTitle` | `string` | `""` | Title string currently being edited or extracted. |
| `noteContent` | `string` | `""` | Rich text or Markdown body currently in the editor. |
| `sourceUrl` | `string` | `""` | URL input for web scraping ingestion mode. |
| `activeFile` | `File \| null` | `null` | PDF or DOCX file currently queued for single document extraction. |
| `cameraImage` | `string \| null` | `null` | Base64 data URL from camera snapshot or image picker. |
| `extractionProgress`| `number` | `0` | Percentage progress (0–100) for background extraction jobs. |
| `isProcessing` | `boolean` | `false` | Global processing state disabling action buttons during network calls. |
| `savingStatus` | `string` | `""` | Human-readable progress telemetry string shown in buttons and headers. |
| `isMerging` | `boolean` | `false` | Indicates an active AI merge synthesis execution. |
| `mergeSuccessData` | `Object \| null` | `null` | Payload for the celebratory post-merge success popup modal. |
| `noteTags` | `string` | `""` | Comma-separated hashtags input by user or auto-extracted by syllabus matcher. |
| `showBlockchainUpdates`| `CloudNote \| null` | `null` | Controls visibility of the Blockchain Updates Timeline Modal. |
| `expandedUpdates` | `Record<string, boolean>` | `{}` | Key-value dictionary tracking expanded/collapsed state for update excerpts. |
| `fetchedContents` | `Record<string, string>` | `{}` | Cache of full text articles fetched on-demand from Firestore for updates. |
| `loadingContents` | `Record<string, boolean>` | `{}` | Loading spinners for individual on-demand article fetches. |
| `searchQuery` | `string` | `""` | Search string filtering global notes across title, subject, content, and tags. |
| `optionalSubject` | `string \| null` | `null` | Active optional subject loaded from `localStorage` (`local_optional_${userId}`). |
| `isOptionalModalOpen`| `boolean` | `false` | Controls the Optional Subject selection and custom write-in modal. |
| `customOptional` | `string` | `""` | Text input for custom optional subject write-in. |
| `customCoreSubjects`| `string[]` | `[]` | User-defined custom core subject folders stored in `localStorage`. |
| `isAddCoreModalOpen`| `boolean` | `false` | Controls the Add Custom Core Subject folder modal dialog. |
| `newCoreSubject` | `string` | `""` | Text input for new custom core subject name. |
| `hasAccess` | `boolean` | `true` | Access tier clearance flag (granted if Pro, Ultimate, or has storage vault). |
| `isPdfExtractSplitModalOpen`| `boolean` | `false` | Controls the AI Multi-Subject PDF Split modal dialog. |
| `extractedSubjectsAlert`| `string[] \| null` | `null` | Array of subjects successfully extracted by the PDF split engine. |
| `pdfSplitFile` | `File \| null` | `null` | Physical PDF file attached in the AI PDF split uploader. |
| `insufficientCredits`| `boolean` | `false` | Banner controller displayed when credit deduction fails. |

---

### B. Access Tier Gatekeeping & Locked Vault UI State

1. **Authentication Observer:** `onAuthStateChanged` listens to Firebase Auth. If unauthenticated, `userId` is set to `"local_guest_tracker"` and `hasAccess` is set to `false`.
2. **Access Entitlement Check:** Real-time snapshot listener on `users/{userId}` checks:
   ```typescript
   const userTier = (profile.tier || 'free').toLowerCase();
   let granted = false;
   if (profile.hasCloudNotes || userTier === 'pro' || userTier === 'ultimate' || profile.isUnlimitedStorage) {
       granted = true;
   }
   setHasAccess(granted);
   ```
3. **Locked State UI:** When `hasAccess === false`, the page renders a dashed gradient card informing free-tier users that Cloud Vault is locked, with a direct link to purchase the ₹199 1GB Storage Vault plan.

---

### C. Real-time Firestore Subscription & SWR Hydration

- **Instant SWR Hydration:** Before Firestore connects, the client checks local storage via `cacheManager.get<CloudNote[]>('web_notes_${userId}')`. If cached notes exist, they render in ~2ms.
- **Snapshot Subscription (`subscribeCloudNotes`):**
  - Connects to Firestore `collection(db, "cloud_notes")` with query `where("userId", "==", userId)`.
  - Ignores cache-only empty states to prevent flash-of-empty-content.
  - Passes all notes through `sanitizeNoteUpdates(note)`.
  - If a note is dirty (contained outdated vault updates on a merged note), it asynchronously updates Firestore with the clean list.
  - Sorts notes descending by `createdAt`.
  - Caches the clean result into `cacheManager`.

---

### D. Dual-View Architecture (Grid View vs. Subject Detail View)

```
                    ┌──────────────────────────────┐
                    │      activeSubject === null  │
                    │        (MAIN GRID VIEW)      │
                    └──────────────┬───────────────┘
                                   │
              Click Subject Card   │   Click Back Arrow
                                   ▼
                    ┌──────────────────────────────┐
                    │      activeSubject === '...' │
                    │    (SUBJECT DETAIL VIEW)     │
                    └──────────────────────────────┘
```

#### 1. Main Grid View
- **Global Search Bar:** Real-time keyword and hashtag matching across all notes.
- **Current Affairs Upload Warning Banner:** Reminds students not to upload general daily news summaries since the platform indexes them globally.
- **Subject Folder Cards:**
  - Standard Core Subjects (7): *Geography, History, Art & Culture, Economy, Environment, Polity, Science and Technology*.
  - Custom Core Subjects: Dynamically created by user (e.g. *Internal Security*).
  - Optional Mastery Slot: A single tracked optional subject card with an "Edit / Configure" modal.
  - Card Telemetry: Total note count + orange badge displaying count of notes with pending updates.
  - Top Action: "Extract PDF" button opening the AI Multi-Subject Splitter.

#### 2. Subject Detail View
- **Header:** Back arrow button, bold subject title, bell notification icon with badge bounce animation.
- **Sorting Dropdown:** Four sort strategies:
  1. `newest`: Sorted by `createdAt` descending.
  2. `az`: Alphabetical sorting by note title.
  3. `sync`: Sorted by `lastSyncDate` descending (surfaces recently updated notes).
  4. `starred`: Starred notes pinned to the top, followed by creation date.
- **Update Alerts Control Panel:** Checkbox toggles allowing students to enable/disable notifications from specific ingestion channels.
- **Add Node Vector Trigger:** Dashed rectangular button opening the Ingestion Modal.

---

### E. Plaintext Preview Sanitizer (`getPlainPreview`)

Located in [`Website/src/app/notes-tracker/page.tsx`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/app/notes-tracker/page.tsx) (Lines 30–49):
```typescript
function getPlainPreview(content: string | undefined): string {
  if (!content || content.length < 2) return '';
  let t = content;
  t = t.replace(/-\s*\n\s*/g, '');                          // Fix hyphenated line breaks
  t = t.replace(/\\n/g, ' ').replace(/\\t/g, ' ').replace(/\\r/g, ''); // Unescape JSON escapes
  t = t.replace(/<[^>]*>?/gm, '');                          // Strip HTML tags
  t = t.replace(/[{}\[\]]/g, '');                           // Remove Python dict/JSON brackets
  t = t.replace(/'([^']{1,80})'\s*:/g, '$1:');              // Remove Python-style key quoting
  t = t.replace(/"([^"]{1,80})"\s*:/g, '$1:');
  t = t.replace(/[#*`_>~]/g, '');                           // Strip leftover markdown symbols
  t = t.replace(/\s{2,}/g, ' ');                            // Collapse whitespace
  return t.trim();
}
```
This guarantees that raw OCR strings, double-serialized JSON blobs, or complex HTML render as clean, 3-line textual previews on note cards.

---

### F. Card UI, Dynamic Badges & First-Class Components

Every card on the Notes Tracker grid displays rich visual indicators:
- **Selection Checkbox:** Top-left checkbox toggling selection for the floating bulk toolbar.
- **Status Badges:**
  - `UPDATES`: Pulsating emerald badge (`animate-pulse`) when `note.hasUpdates === true`.
  - `DISABLED`: Red badge when `note.disableUpdates === true`.
  - `NO UPDATES`: Gray subtle badge when up-to-date.
  - `Cloud Vault`: Purple badge when `note.isStaged === true`.
- **Title Row:** Gold star icon if `note.isStarred === true`, clean title with subject pill if system-generated.
- **Card Footer:** Ingestion type badge (e.g. `FILE`, `CAMERA`, `URL`, `LANGCHAIN RAG`), created date, last synced date, trash icon for single deletion, and an emerald **"See Updates"** link.

---

### G. Floating Multi-Select Bulk Action Bar

When one or more cards are selected via their checkboxes (`selectedNotes.length > 0`), a floating pill toolbar animates up from the bottom of the screen (`fixed bottom-8 left-1/2 -translate-x-1/2`):
- **Selected Counter:** Orange circular badge showing count of selected notes.
- **Bulk Delete (`handleBulkAction('delete')`):** Executes `bulkDeleteCloudNotes(userId, selectedNotes)` using an atomic Firestore `writeBatch`.
- **Bulk Disable Updates (`handleBulkAction('disable')`):** Sets `disableUpdates: true` across all selected notes via `bulkUpdateCloudNotes`.
- **Bulk Star (`handleBulkAction('star')`):** Sets `isStarred: true` across all selected notes.
- **Unselect All `(X)`:** Clears `selectedNotes` state array.

---

### H. Title Derivation Engine & Formatting Utilities

#### 1. Content-Aware AI Title Derivation (`deriveAiNoteTitleFromContent`)
Scans extracted markdown for headings:
```typescript
const headingMatches = content.match(/#{1,3}\s+([^\n#]+)/g);
```
- Strips section markers (e.g., `"Chapter 4: "`, `"Part III: "`, `"1. "`).
- If a fallback filename is known (e.g., contains `"Laxmikanth"` or `"Polity"`), it appends the subject context (e.g. `Emergency Provisions (Polity)`).
- Falls back to bold text lines (`\*\*([^*]{5,80})\*\*`).

#### 2. Raw Filename Sanitization (`cleanRawFilenameToTitle`)
Converts messy filenames (e.g. `_scanned_Laxmikanth_polity_2026_chapter_4.pdf`) into clean titles (`Chapter 4`). Strips extensions, years, prefixes like `[Extracted]`, and converts underscores/dashes to spaces with Title Capitalization.

---

### I. Full-Screen Slide-Over Note Drawer (`viewingNote`)

Clicking any note opens a sliding side-drawer from the right (`initial={{ x: "100%" }} animate={{ x: 0 }}`):
- **Header:** Full note title, subject badge, created date, "Download Native File" button (if `fileUrl` exists), "View Source URL" button (if `sourceUrl` exists), close button.
- **Body:** Rendered HTML using `normalizeToHTML(viewingNote.content)` with responsive typography styles for headers, blockquotes, lists, and bold text.
- **Permanent Merged Sources Accordion:** Rendered if `mergedSources` has items. Displays each integrated source with date, provenance badge, and expandable content toggle.
- **Synchronized Updates Section:** If the note has pending updates, displays each update card with "Read Full Content", "Ignore All", and "Summarize & Merge Updates" (0.5 credit).

---

### J. Optional Subject Configuration & Custom Core Subject Adder

1. **Optional Subject Modal:**
   - Pre-configured UPSC optionals: *Geography, History, Public Administration, Political Science & IR, Sociology, Psychology, Philosophy, Economics, Anthropology*.
   - Custom write-in text field for unlisted subjects (e.g., *Physics, Mathematics*).
   - Saved to browser local storage via `localStorage.setItem('local_optional_${userId}', subject)`.
2. **Add Custom Core Subject Modal:**
   - Allows students to create specialized syllabus folders (e.g. *Internal Security, Disaster Management, Ethics Case Studies*).
   - Saved to browser local storage via `localStorage.setItem('local_custom_core_${userId}', JSON.stringify(updated))`.
   - Custom folders feature a hover delete `(X)` button on the card.

---

## 5. The 6 Ingestion Modes (Code-Level Technical Mechanics)

### Mode 1: Manual Rich Text / Markdown Entry (0 Credits)
- **User Interface:** Clean rich-text editor surface powered by a `contentEditable` div (`RichTextEditor`).
- **Syllabus Tagging:** Automatically extracts UPSC syllabus hashtags from title and content via `extractSyllabusHashtags(title, content, subject)`.
- **Cost:** **0 AI Credits** (Always free).
- **Execution:** Calls `saveCloudNote(notePayload)` $\rightarrow$ writes to `cloud_notes` $\rightarrow$ dispatches background vectorization to `/api/notes/vectorize`.

---

### Mode 2: Single Document Extraction (PDF / DOCX, 3 Credits)
- **Supported Formats:** `.pdf`, `.docx`, `.doc`.
- **Cost:** **3 AI Credits** deducted via `deductCredit(userId, 3, "CloudVault Insight Extract")`.
- **Execution Pipeline:**
  1. Uploads file to Firebase Storage via `uploadDocumentAPI(activeFile)`.
  2. Generates unique `jobId = job_${Date.now()}_${random}`.
  3. Sends multipart form to `/api/extract/advanced/pdf` or `/api/extract/advanced/docx`.
  4. Backend dispatches job to FastAPI Extractor worker which updates Firestore `extraction_jobs/{jobId}`.
  5. Client listens to `extraction_jobs/{jobId}` via `onSnapshot` displaying a live progress bar (`ExtractionProgress`).
  6. Upon `state === "Completed"`, extracts text and uses `deriveAiNoteTitleFromContent` to generate the note title.
  7. Populates the editor for student review and final saving.

---

### Mode 3: AI Multi-Subject PDF Split Engine (1 Credit / MB)
- **Mission:** Aspirants frequently receive multi-subject compilations (e.g. a 50-page monthly current affairs magazine containing Economy, Polity, and Environment sections in a single PDF).
- **Credit Economics:**
  - Files $< 1.0\text{ MB}$: **1 Credit** flat rate.
  - Files $\ge 1.0\text{ MB}$: $\max(1, \text{round}(\text{size in MB}))$ Credits.
  - Formatted in UI: `sizeText · credits Required`.
- **File-Level Split Cache:** Cached in `CacheManager` with key:
  `pdf_split_cache_${userId}_${pdfSplitFile.name}_${pdfSplitFile.size}` (7-day TTL). If identical file is processed again, cached split chunks load with **0 credits consumed**.
- **Resilient Network Race:**
  To withstand unstable mobile networks across India, the client runs a race between direct HTTP fetch and a persistent Firestore channel on `extraction_jobs/{splitJobId}`:
  ```typescript
  const result = await Promise.race([httpPromise, firestorePromise]);
  ```
- **Automatic Multi-Note Generation:**
  Splits document by subject into distinct notes:
  - Subject `Polity` $\rightarrow$ `[Extracted] Title (Polity)`
  - Subject `Economy` $\rightarrow$ `[Extracted] Title (Economy)`
  - Uploads original PDF to Cloud Storage and attaches `fileUrl` to all child notes.
  - Saves all child notes to `cloud_notes` and vectorizes each independently.

---

### Mode 4: Vision Camera OCR (Handwritten Notes, 2 Credits)
- **Supported Intake:** Camera capture (`capture="environment"`) or photo upload.
- **Cost:** **2 AI Credits**.
- **Execution Pipeline:**
  1. Reads file as base64 data URL via `FileReader.readAsDataURL`.
  2. Creates temporary note with `isExtracting: true`.
  3. POSTs payload to `/api/notes/extract-ocr` with `{ base64Image, jobId, noteId }`.
  4. Extractor invokes Gemini 2.5 Flash Vision / PaddleOCR to transcribe handwritten notes into clean Markdown.
  5. Extracted text populates the editor surface.

---

### Mode 5: Web URL Scraper & DOM Normalizer (1 Credit)
- **Supported Intake:** Any valid HTTP/HTTPS URL (e.g. PIB press release, The Hindu editorial).
- **Cost:** **1 AI Credit**.
- **Execution Pipeline:**
  1. POSTs to `/api/notes/extract-url` with `{ url, jobId, noteId }` (5-minute execution timeout).
  2. Extractor uses BeautifulSoup / Readability to strip ads, navigation headers, footers, and cookie banners.
  3. Converts clean editorial content into structured Markdown.
  4. Sets `sourceUrl` on the note document.

---

### Mode 6: LangChain AI RAG Topic Notes Generator (2 Credits)
- **Supported Intake:** Any topic string (e.g. *"Basic Structure Doctrine"*, *"Green Hydrogen Mission"*, *"Article 370"*).
- **Cost:** **2 AI Credits**.
- **Multi-Tier Execution:**
  1. **Tier 1 (BFF In-Memory KV Cache):** Checks SHA-256 key of `userId:subject:topic` (2-hr TTL). If present, returns in ~0.5ms.
  2. **Tier 2 (Extractor LangChain Pipeline):** Calls Extractor `/api/notes/generate`. Extractor checks its own in-process 24-hr KV cache (`NotesGenKVCache`).
  3. **Tier 3 (Pinecone Vector Retrieval):** Generates 3072d vector of the topic via `generate_upsc_identity`. Queries `cloud-vault` with strict user filter (`filter: { userId: userId }`).
  4. **Tier 4 (Synthesis via Gemini Flash):** Formats retrieved passages and synthesizes complete study note covering:
     - *## Overview & Background*
     - *## Key Provisions & Core Concepts*
     - *## Landmark Judgments / Key Metrics*
     - *## Contemporary Relevance & Challenges*
     - *## Conclusion & Way Forward*
  5. Populates editor for student modifications.

---

## 6. Real-Time Updates Discovery, Matching & Contextual Scoring

### A. Client-Side Contextual Scoring Algorithm (`calculateContextualScore`)

Located in [`Website/src/lib/cloud_notes.ts`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/lib/cloud_notes.ts) (Lines 313–355):

```typescript
function calculateContextualScore(
  noteTitle: string, noteContent: string,
  candidateTitle: string, candidateContent: string,
  noteTags: string[], candidateTags: string[]
): number {
  const noteTitleWords = extractKeywords(noteTitle);
  const noteContentWords = extractKeywords(noteContent.substring(0, 2500));
  const candTitleWords = extractKeywords(candidateTitle);
  const candContentWords = extractKeywords(candidateContent.substring(0, 2500));

  // 1. Title Match Score (40% weight)
  let titleScore = 0;
  if (noteTitleWords.length > 0) {
    const shared = noteTitleWords.filter(w => candTitleWords.includes(w) || candContentWords.includes(w));
    titleScore = shared.length / noteTitleWords.length;
  }

  // 2. Content & Entity Overlap Score (35% weight)
  let contentScore = 0;
  if (noteContentWords.length > 0) {
    const shared = noteContentWords.filter(w => candTitleWords.includes(w) || candContentWords.includes(w));
    contentScore = Math.min(1.0, shared.length / Math.min(6, Math.max(2, noteContentWords.length)));
  }

  // 3. Syllabus Tag Alignment Score (25% weight)
  let tagScore = 0;
  if (noteTags.length > 0) {
    const cleanCandTags = (candidateTags || []).map(t => t.replace(/^#/, '').toLowerCase().trim());
    const matched = noteTags.filter(t => cleanCandTags.includes(t));
    tagScore = matched.length / Math.max(1, noteTags.length);
  }

  // Bonuses
  const tagBonus = tagScore >= 0.5 ? 0.20 : 0;
  const titleBonus = titleScore >= 0.5 ? 0.15 : 0;

  const rawScore = (titleScore * 0.40) + (contentScore * 0.35) + (tagScore * 0.25) + tagBonus + titleBonus;
  return Math.min(1.0, rawScore);
}
```

- **Threshold:** A minimum **55% combined contextual relevance score** (`score >= 0.55`) is strictly required for any candidate article or raw note to qualify as an authentic update.

### B. Tag Normalization, Generic Filters & Stop-Words Removal
- **Generic Tags Filter:** Excludes generic terms like `upsc`, `notes`, `study`, `general`, `currentaffairs`, `exam`, `test`, `ias`, `prep` to prevent false positive matches across unrelated topics.
- **Stop-Words Filter:** Strips 45+ common words (`the`, `this`, `that`, `government`, `policy`, `system`, `report`, etc.) while preserving 3-letter UPSC domain acronyms like `rbi`, `mpc`, `gst`, `cag`, `eci`, `pib`.

### C. Extractor Fast Check Updates (`run_check_topic_updates`)
Located in [`Extractor/app/api/notes.py`](file:///Users/xrmarketing/Desktop/prepassist/Extractor/app/api/notes.py) (Lines 124–211):
- Queries Firestore `current_affairs` and `cloud_notes` collections using `array_contains_any`.
- Enforces a minimum **50% tag match threshold** (`MATCH_THRESHOLD = 0.50`).
- Returns up to 50 update payloads.

### D. Identification of Identical Content Loops
Prevents a note from matching itself or identical copies:
```typescript
const cleanCurrent = currentContent.replace(/<[^>]*>?/gm, '').replace(/\s+/g, '').substring(0, 100);
const cleanDoc = candContent.replace(/<[^>]*>?/gm, '').replace(/\s+/g, '').substring(0, 100);
if (cleanCurrent === cleanDoc && cleanCurrent.length > 20) {
    isIdenticalContent = true; // Excluded from matching
}
```

---

## 7. The Admin RAG Sync Pipeline: Complete Multi-Index Vector Matching

Located in [`Extractor/app/api/admin.py`](file:///Users/xrmarketing/Desktop/prepassist/Extractor/app/api/admin.py) (Lines 164–734):

### A. Trigger Mechanics, Session Tracking & `rag_logs`
- **Trigger Methods:**
  - Automated cron scheduler.
  - Manual admin trigger from Admin Matrix Commander.
  - Target note trigger (`targetNoteId`).
- **Telemetry Document:** Document created in `rag_logs/{sessionId}` with fields:
  `id`, `startTime`, `trigger`, `status: "running"`, `syncedCount`, `processedCount`, `durationMs`.

### B. Master Note Filtering & Eligibility Matrix
- **Pool of Valid Raw Notes:** Collects all staged files in the user's vault (`isStaged === true`), excluding extracted documents.
- **Master Note Selection:**
  ```python
  all_master_notes = [
      d for d in raw_docs
      if not d.get("isStaged")
      and not d.get("disableUpdates")
      and not d.get("hasUpdates")
      and len(d.get("updatesList", [])) == 0
      and d.get("lastRAGSyncSessionId") != session_id
  ]
  ```

### C. 3072-Dimensional Vector Generation & On-the-Fly Fallback
- Checks if note has a pre-computed embedding of length 3072.
- If missing or invalid, generates a new 3072d vector using `EmbeddingService.embed(text, dimensionality=3072)` with Gemini Embedding 2 and caches it back to Firestore.

### D. Pinging Cloud Vault: Strict User Isolation & Staged Filtering
- Queries Pinecone index `cloud-vault` with filters:
  ```python
  filter={"userId": note_user_id, "isStaged": True}
  ```
- **Strict Invariant:** If `is_merged === True`, the engine completely skips querying Cloud Vault.

### E. Adaptive Threshold Relaxation (0.30 -> 0.20) for Minimum 3 Raw Notes
To guarantee sufficient raw note context:
- Starts with cosine similarity threshold `0.30`.
- If fewer than 3 unique candidate base documents match, iteratively steps down by `0.02` until `adaptive_threshold <= 0.20` or at least 3 candidate documents are found.

### F. Base Document Grouping & Contiguous Chunk Stitching
When a 50-page PDF is vectorized, it is split into chunks: `docId_chunk_0`, `docId_chunk_1`, etc.
- Groups all matching chunks under their common `base_id`.
- Sorts chunks by `chunk_index`.
- If `chunk_index === prev_index + 1` and section chapters match, stitches text seamlessly with 50-character overlap deduction.
- If chunks are disjoint, separates with `\n\n[...]\n\n`.

### G. Re-Ranking Boost (+0.01 Per Contiguous Chunk)
```python
max_score += (len(chunks) - 1) * 0.01
```
Multi-chunk passages receive an explicit score boost to prioritize complete, contiguous textbook chapters over isolated sentences.

### H. Pinging Global Current Affairs (`current-affairs`)
- Queries Pinecone index `current-affairs` (`top_k=5`, threshold `score >= 0.25`).
- Hydrates full article text directly from Firestore `current_affairs/{docId}`.

### I. AI Relevance Verification via OpenRouter (75% Threshold)
- Top 5 candidate news articles are sent to OpenRouter (`openai/gpt-4o-mini`) via `verify_and_snippet_matches`.
- LLM evaluates topical relevance and returns only items meeting a **75% relevance score**, along with a focused context excerpt.

### J. Strict Priority Invariant & Budget Caps (Max 5 Raw + Max 5 News)
- Maximum 5 Raw Notes updates + Maximum 5 Global News updates (Total $\le 10$ items).
- Raw notes are always prioritized at the top of the update deck.

### K. Atomic Firestore Batch Commit (`sync_payload`)
```python
sync_payload = {
    "hasUpdates": len(unique_updates) > 0,
    "updatesList": unique_updates,
    "lastSyncDate": current_timestamp,
    "lastRAGSyncDate": current_timestamp,
    "lastRAGSyncSessionId": session_id
}
batch.update(db.collection("cloud_notes").document(n_id), sync_payload)
batch.commit()
```

---

## 8. The Blockchain Updates Timeline Modal & 0.5-Credit AI Merge Synthesis

### A. Timeline Rail, Node Geometry & Header Information
Located in [`Website/src/app/notes-tracker/page.tsx`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/app/notes-tracker/page.tsx) (Lines 2251–2388):
- **Vertical Blockchain Rail:** A continuous 4px vertical border (`border-l-4 border-[#e5e0d8]`).
- **Chain Nodes:** Centered circular connectors (`w-6 h-6 rounded-full bg-[#f97316]`) positioned over the rail at `-left-[37px]`.

### B. Visual Provenance Badges: RAW NOTES vs. GLOBAL NEWS
- **RAW NOTES Badge:** Violet pill badge (`bg-violet-100 text-violet-700 border-violet-200`) indicating content derived from the student's personal Cloud Vault upload.
- **GLOBAL NEWS Badge:** Emerald pill badge (`bg-emerald-100 text-emerald-700 border-emerald-200`) indicating content matched from the daily current affairs database.

### C. On-Demand Full Content Hydration (`getDoc`)
To prevent large payloads on initial grid load, note cards store only excerpts. When a student clicks **"Read Full Content"**:
```typescript
const primaryCollection = isVault ? "cloud_notes" : "current_affairs";
const fallbackCollection = isVault ? "current_affairs" : "cloud_notes";
let docSnap = await getDoc(doc(db, primaryCollection, update.id));
if (!docSnap.exists()) docSnap = await getDoc(doc(db, fallbackCollection, update.id));
```
Fetches full article text on demand and caches it in `fetchedContents`.

### D. Single Update Dismissal `(X)` & "Ignore All" Actions
- **Single Dismissal (`executeIgnoreSingle`):** Clicking the `XCircle` icon removes the update from `updatesList` and appends its ID to `ignoredUpdateIds` in Firestore.
- **Ignore All (`executeIgnore`):** Clears `updatesList`, sets `hasUpdates: false`, appends all IDs to `ignoredUpdateIds`, and updates `lastIgnoredTimestamp: Date.now()`.

### E. 0.5-Credit Deduction Ledger Execution
- **Action Cost:** **0.5 AI Credits** deducted atomically via `deductCredit(userId, 0.5, "Notes RAG Pipeline Merging")`.
- If balance is insufficient, throws `INSUFFICIENT_CREDITS` and displays the billing modal.

### F. LangChain AI Merge Synthesis Architecture (`langchain_notes_merge_pipeline`)
Located in [`Extractor/app/retrieval/langchain_notes.py`](file:///Users/xrmarketing/Desktop/prepassist/Extractor/app/retrieval/langchain_notes.py):

### G. Adaptive Synthesis: Standard Interweave vs. Large Document Matrix
The merge engine dynamically inspects document character length:

```
                     ┌─────────────────────────────────────────┐
                     │   len(clean_content) <= 12,000 chars?   │
                     └────────────────────┬────────────────────┘
                                          │
                    ┌─────────────────────┴─────────────────────┐
                    │                                           │
                   YES                                          NO
                    │                                           │
                    ▼                                           ▼
┌──────────────────────────────────────┐    ┌──────────────────────────────────────┐
│  STANDARD INTERWEAVE PATH            │    │  LARGE DOCUMENT MATRIX PATH          │
│  - Full contextual rewrite.          │    │  - Summarizes document outline.      │
│  - Weaves facts into existing        │    │  - Synthesizes dedicated section:    │
│    subsections based on context.     │    │    "### Contemporary Matrix &        │
│  - Retains all foundational text.    │    │     Recent Developments"             │
│  - Model: Gemini 2.5 Flash           │    │  - Replaces existing matrix section  │
│    (temperature: 0.3)                │    │    or appends to document footer.    │
└──────────────────────────────────────┘    │  - Zero risk of 60s timeout!         │
                                            └──────────────────────────────────────┘
```

### H. Celebratory Merge Success Modal
Upon merge completion, a celebratory popup modal appears with a spring animation (`type: 'spring', stiffness: 300, damping: 25`):
- Displays the note title and count of integrated sources.
- Renders an ordered checklist of each merged source with title, date, and publication.
- "Done" button dismisses the modal and refreshes the canvas.

### I. Permanent Provenance Accordion (`mergedSources`)
Located in the full note drawer:
- Displays count of integrated sources (`Document Composed From · N sources`).
- Interactive accordion items for each merged source.
- Expandable cards reveal full text or excerpt, date, publication badge, and thumbnail images.

---

## 9. Next.js 15 Backend-for-Frontend (BFF) API Proxy Routes

### A. `/api/notes/merge-updates`
- `maxDuration = 120`.
- Forwards payload to Extractor `${getExtractorApiUrl()}/api/notes/merge-updates` with 50-second abort controller.
- **Fallback:** If Extractor is unreachable, executes synthesis directly via OpenRouter (`openai/gpt-4o-mini`) using `getNotesMergePrompt`.
- Sanitizes output via `cleanPythonDictOrJsonToMarkdown` and `sanitizeXrayMarkdown`.

### B. `/api/notes/generate`
- `maxDuration = 120`.
- **Subscription Tier Check:** Enforces Pro, Ultimate, Premium, or storage vault ownership. Returns HTTP 403 for free accounts.
- **BFF In-Memory Cache:** Checks SHA-256 key of `${userId}:${subject}:${topic}` (2-hour TTL, max 1000 entries with 20% LRU eviction).
- Forwards to Extractor `${getExtractorApiUrl()}/api/notes/generate`.
- **Fallback:** If Extractor is down, generates embedding via `generateUPSCIdentity`, queries Pinecone `cloud-vault` with user filter, and synthesizes via OpenRouter `openai/gpt-4o`.

### C. `/api/notes/vectorize`
- Verifies Firebase Auth token via `adminAuth.verifyIdToken`.
- **Security Check:** Verifies caller `uid` matches `note.userId`.
- Fractures content into 3000-character chunks with 500-character overlap (up to 30 chunks).
- Generates 3072d vectors via `generateUPSCIdentity(chunk)`.
- Paces embedding requests by 250ms to prevent Google AI burst rate limits.
- Upserts to Pinecone index `cloud-vault`.
- Caches embedding back to Firestore note document and logs entry to `rag_logs`.

### D. `/api/notes/extract-pdf`
- `maxDuration = 900` (15-minute execution window).
- Forwards multipart PDF binary to `${getExtractorApiUrl()}/api/extract/advanced/pdf`.

### E. `/api/notes/extract-pdf-split`
- `maxDuration = 900`.
- Forwards multipart PDF binary to `${getExtractorApiUrl()}/api/extract/advanced/pdf-split`.

### F. `/api/notes/extract-ocr`
- Forwards base64 image payload to `${getExtractorApiUrl()}/api/extract/advanced/ocr`.

### G. `/api/notes/extract-url`
- `maxDuration = 300`.
- Forwards URL to `${getExtractorApiUrl()}/api/extract/url`.

### H. `/api/admin/rag-sync`
- `maxDuration = 300`.
- Proxies to `${getExtractorApiUrl()}/admin/rag-sync` with 500-second AbortController.
- Executes server-side authoritative sanitation batch commit to purge vault updates from merged notes.

---

## 10. Backend Extractor Microservice Architecture (`Extractor`)

### A. API Endpoints in `Extractor/app/api/notes.py`
- `GET /notes/?user_id={uid}&is_staged={bool}`: Streams notes from Firestore.
- `POST /notes/`: Creates or updates note, enforces storage limits via transaction, runs `checkTopicUpdates`, truncates content to 900KB, triggers background vectorization.
- `PUT /notes/{note_id}`: Updates note document fields.
- `DELETE /notes/{note_id}`: Deletes note and decrements user storage balance.
- `POST /notes/check-updates`: Executes fast tag matching against `current_affairs` and staged notes.
- `POST /notes/merge-updates`: Executes `langchain_notes_merge_pipeline`.
- `POST /notes/generate`: Executes `langchain_notes_generation_pipeline`.
- `POST /notes/seed`: Directly injects study notes into Pinecone vault.

### B. Storage Transaction Gateways (`enforce_and_reserve_storage`)
Located in `Extractor/app/api/notes.py` (Lines 20–62):
- Evaluates user document in Firestore `users/{userId}` within a transactional context.
- Allows unlimited storage if `isUnlimitedStorage === true`.
- Text/Markdown notes $\le 2\text{ MB}$ are always permitted.
- If physical file pushes usage past `storageLimitBytes` (default 5GB), raises HTTP 403 `Storage Limit Exceeded`.

### C. In-Process User-Isolated KV Cache (`NotesGenKVCache`)
Located in `Extractor/app/retrieval/langchain_notes.py` (Lines 16–64):
- Cache Key: SHA-256 of `${userId}:${subject}:${topic}`.
- Capacity: 1000 entries.
- TTL: 24 Hours.
- Eviction: Prunes oldest 20% on overflow.
- Yields 0ms Pinecone + 0ms Gemini latency for repeated topic generations.

### D. LangChain RAG Topic Notes Generator Pipeline
- **Retriever:** `retrieval_service.search(query_vector, top_k=top_k, subject=subject, user_id=user_id)`.
- **Context Formatting:** Structures retrieved passages into labeled sources (`#### Source 1: Heading\nContent`).
- **Prompt:** `NOTES_GENERATION_PROMPT_TEMPLATE` with strict GS evaluation instructions.
- **Model:** Gemini Flash (`temperature: 0.4`).

---

## 11. Mobile Client Architecture & Cross-Platform Synchronization (`Mobile_App`)

### A. `screens/notes.tsx` React Native Implementation
- 4,286 lines of production React Native code.
- Uses `react-native-markdown-display` with custom typography styles matching the Web broadsheet layout.
- Subject tabs: Core Studies (7) + Optional Subject slot.

### B. `useNotesSync` Active Synchronization Hook
- Subscribes to Firestore `collection(db, "cloud_notes")` with user filtering.
- Implements real-time cache sync via `cacheManager`.
- Handles foreground/background app lifecycle transitions.

### C. Native Pickers, Camera OCR & Haptic Feedback
- **Document Picker:** `react-native-document-picker` for PDFs and DOCX files.
- **Camera OCR:** `react-native-image-picker` with direct device camera integration.
- **Haptic Engine:** `react-native-haptic-feedback` provides tactile responses on note selection, star toggling, and merge actions.

---

## 12. Database Schemas, Storage Footprints & Vector Topography

### A. Firestore Collections

#### 1. Collection: `cloud_notes/{noteId}`
```typescript
interface CloudNoteDocument {
  id: string;                         // Unique note ID or "local_" + timestamp
  userId: string;                     // Owner user ID (Strict isolation)
  title: string;                      // Display title
  subject: string;                    // "Polity", "Economy", "Geography", etc.
  categoryType: 'core' | 'optional' | 'other';
  type: 'text' | 'file' | 'camera' | 'url' | 'langchain';
  content: string;                    // Markdown/HTML content (Truncated to 900KB max)
  fileUrl?: string;                   // Public URL to source file in Storage
  sourceUrl?: string;                 // Source URL for scraped articles
  tags: string[];                     // Normalized lowercase hashtags (e.g. ["polity", "preamble"])
  hasUpdates: boolean;                // Evaluates true if updatesList has active items
  updatesList: UpdatePayload[];       // Array of matched updates (Capped at 50 items)
  fileSizeBytes?: number;             // Physical footprint in bytes
  createdAt: number;                  // Creation epoch in milliseconds
  disableUpdates: boolean;            // If true, skipped permanently by RAG sync
  ignoredUpdateIds: string[];         // Array of dismissed or merged update IDs
  isStarred: boolean;                 // Pinned priority flag
  lastSyncDate?: number;              // Epoch of last vector/RAG synchronization
  lastRAGSyncDate?: number;           // Epoch of last RAG matching run
  lastRAGSyncSessionId?: string;      // ID of last session that processed this note
  isStaged: boolean;                  // If true, belongs to Raw Vault; if false, Notes Tracker
  isMerged?: boolean;                 // If true, note has undergone AI Merge Synthesis
  lastMergedTimestamp?: number;       // Epoch when last AI merge occurred
  lastIgnoredTimestamp?: number;      // Epoch when updates were last ignored
  mergedSources?: MergedSource[];     // Permanent array of all sources merged into this note
  embedding?: number[];               // Cached 3072-dimensional vector embedding
  isExtracting?: boolean;             // True while background extraction job is active
  jobId?: string;                     // ID of background extraction job
}
```

#### 2. Sub-Object: `UpdatePayload`
```typescript
interface UpdatePayload {
  id: string;                         // Target document ID in current_affairs or cloud_notes
  title: string;                      // Title of matched article or raw note
  source: string;                     // Publication source (e.g. "The Hindu", "Raw Notes - Laxmikanth")
  date: string;                       // Publication date string (YYYY-MM-DD)
  excerpt: string;                    // Focused context passage (up to 500 chars)
  content?: string;                   // Full text content (hydrated on demand)
  imageUrl?: string;                  // Thumbnail or document preview image
  type: 'vault' | 'news';             // 'vault' for raw user uploads, 'news' for global news
}
```

#### 3. Sub-Object: `MergedSource`
```typescript
interface MergedSource {
  id?: string;                        // Source document ID
  title: string;                      // Article or document title
  source: string;                     // Publication source
  date: string;                       // Date integrated
  excerpt?: string;                   // Context snippet
  content?: string;                   // Full source content
  imageUrl?: string;                  // Image URL if present
  type?: string;                      // 'vault' or 'news'
}
```

#### 4. Collection: `extraction_jobs/{jobId}`
```typescript
interface ExtractionJobDocument {
  jobId: string;
  state: "Initializing" | "Extracting" | "Completed" | "Failed";
  status: string;                     // Human-readable progress description
  progress: number;                   // 0 to 100
  extracted_text?: string;            // Resulting markdown text
  extracted_title?: string;           // Derived title
  chunks?: Record<string, string>;    // Chunks grouped by subject (for PDF split)
  timestamp: string;                  // ISO 8601
  error?: string;
}
```

#### 5. Collection: `rag_logs/{sessionId}`
```typescript
interface RAGLogDocument {
  id: string;                         // Session identifier UUID or timestamp
  startTime: number;                  // Start epoch in ms
  endTime?: number;                   // Completion epoch in ms
  durationMs: number;                 // Elapsed runtime
  trigger: "manual" | "cron" | "realtime";
  status: "running" | "success" | "error";
  processedCount: number;             // Total notes inspected
  syncedCount: number;                // Total notes updated with new candidates
  purgedCount: number;                // Total stale notes deleted
  error?: string;
}
```

#### 6. Collection: `users/{userId}`
```typescript
interface UserProfileDocument {
  tier: "free" | "pro" | "ultimate";
  hasCloudNotes?: boolean;
  isUnlimitedStorage?: boolean;
  storageUsedBytes: number;           // Total bytes consumed in Storage Vault
  storageLimitBytes: number;          // Default: 5,368,709,120 bytes (5 GB)
  subjectViewedAt?: Record<string, number>;
}
```

---

### B. Pinecone Vector Indexes (`cloud-vault` & `current-affairs`)

| Index Name | Dimensions | Metric | Purpose | Primary Metadata Fields |
|---|---|---|---|---|
| `cloud-vault` | 3072 | Cosine | User-uploaded raw study notes & master notes | `userId`, `title`, `subject`, `type`, `tags`, `content`, `chunk_index`, `isStaged` |
| `current-affairs` | 3072 | Cosine | Global daily current affairs & editorial articles | `title`, `source`, `publish_date`, `content`, `tags`, `category`, `type` |

---

### C. Firebase Storage File Structure
- `cloud_vault/{userId}/{timestamp}_{random}.{ext}`: Physical PDFs, DOCX, and images uploaded by students.
- `uploads/pdfs/{documentId}.pdf`: Intermediate PDF buffers used during document extraction.

---

## 13. Multi-Tier Caching Matrix & Performance Latency Benchmarks

| Cache Tier | Storage Layer | Cache Key Pattern | TTL | Latency | Invalidation / Eviction Policy |
|---|---|---|---|---|---|
| **Tier 1: Client SWR** | Browser `CacheManager` / LocalStorage | `web_notes_${userId}` | Persistent | ~2ms | Invalidated on real-time Firestore snapshot. |
| **Tier 2: PDF Split File Cache** | Browser `CacheManager` | `pdf_split_cache_${userId}_${name}_${size}` | 7 Days | ~2ms | Overwritten if file hash or size changes. |
| **Tier 3: BFF Notes Gen KV** | Next.js Process RAM (`Map`) | SHA-256 of `${userId}:${subject}:${topic}` | 2 Hours | ~0.5ms | Capped at 1000 entries; evicts oldest 20% on overflow. |
| **Tier 4: Extractor Notes Gen KV**| FastAPI Process RAM (`dict`) | SHA-256 of `${userId}:${subject}:${topic}` | 24 Hours | ~0.1ms | Capped at 1000 entries; evicts oldest 20% on overflow. |
| **Tier 5: Note Embedding Cache** | Firestore Document (`embedding` field) | On note document directly | Permanent | ~30ms | Recomputed only when note content changes or vectorization is forced. |

### Latency Benchmarks
- **Instant SWR Notes Load:** ~2ms – 5ms.
- **BFF Notes Gen Cache Hit:** ~0.5ms (0 tokens, 0 Pinecone calls).
- **Extractor Notes Gen Cache Hit:** ~0.1ms (0 tokens, 0 Pinecone calls).
- **AI PDF Split Engine (Cached):** ~2ms.
- **AI PDF Split Engine (Fresh 5MB PDF):** ~12s – 18s.
- **AI Merge Updates Synthesis:** ~3.5s – 6s.
- **Admin RAG Batch Matching (5 Notes):** ~8s – 14s.

---

## 14. Credit Economics, Storage Quotas & Resilience Guardrails

### Credit Ledger Matrix
| Operation | AI Credit Cost | Deduction Call |
|---|---|---|
| **Manual Note Creation** | **0 Credits** (Free) | None |
| **Single Document Extraction (PDF / DOCX)** | **3 Credits** | `deductCredit(userId, 3, "CloudVault Insight Extract")` |
| **AI Multi-Subject PDF Split** | **1 Credit / MB** ($\min 1$) | `deductCredit(userId, Math.max(1, Math.round(mb)), ...)` |
| **Vision Camera OCR** | **2 Credits** | `deductCredit(userId, 2, "Vision Camera OCR")` |
| **Web URL Scraper** | **1 Credit** | `deductCredit(userId, 1, "URL Scrape")` |
| **LangChain RAG Topic Generation** | **2 Credits** | `deductCredit(userId, 2, "LangChain RAG Topic Notes")` |
| **AI Merge Updates Synthesis** | **0.5 Credits** | `deductCredit(userId, 0.5, "Notes RAG Pipeline Merging")` |

---

### Architectural Resilience & Error Recovery
| Error Condition | Root Cause | System Resilience & Mitigation |
|---|---|---|
| **INSUFFICIENT_CREDITS** | Low user credit balance | Halts execution gracefully; opens Insufficient Credits modal with recharge link. |
| **1MB Firestore Ceiling** | Huge note text or 100+ updates | Hard-caps content to 900KB; caps `updatesList` to 50 items. |
| **Network Drop During PDF Split** | Unstable mobile network | Employs `Promise.race([httpPromise, firestorePromise])` to resolve via Firestore stream. |
| **60s+ Large Note Merge Timeout** | Full regeneration of 25k+ chars | Automatically triggers `LARGE_NOTES_SYNTHESIS_PROMPT` to synthesize dedicated matrix section. |
| **Stale Updates on Merged Notes** | Background worker race | `sanitizeNoteUpdates` purges vault updates from merged notes and updates Firestore. |
| **Double Ingestion of Same Update**| Repeat clicks or syncs | `ignoredUpdateIds` and `cutoff_time` permanently exclude previously dismissed items. |

---

## 15. Comprehensive Microscopic Function, Method & Helper Catalog (All 67 Subsystem Methods)

This catalog provides an exhaustive line-by-line inventory and specification of all 67 functions, methods, algorithmic scoring passes, and triggers across the Notes Tracker codebase.

---

### A. Frontend Client Methods & Helpers (`page.tsx`)

File path: [`Website/src/app/notes-tracker/page.tsx`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/app/notes-tracker/page.tsx) (Total Lines: 2,569)

#### 1. `getPlainPreview(content: string): string` (Line 48)
- **Signature:** `(content: string) => string`
- **Purpose:** Converts complex Markdown and HTML rich-text note content into a clean, single-line preview string for note grid cards and drawer summaries.
- **Internal Transformations:**
  1. Strips HTML tags: `content.replace(/<[^>]*>?/gm, '')`
  2. Strips Markdown syntax (headers, asterisks, underscores): `replace(/[\#\*\_]/g, '')`
  3. Unescapes HTML entities: `&nbsp;` $\to$ `' '`, `&amp;` $\to$ `'&'`, `&lt;` $\to$ `'<'`, `&gt;` $\to$ `'>'`
  4. Collapses multiple whitespace characters: `replace(/\s+/g, ' ').trim()`
  5. Slices the first 160 characters: `clean.slice(0, 160)`
  6. Appends ellipsis (`...`) if the original sanitized length exceeds 160.
- **Edge Cases:** Returns an empty string `""` if `content` is null, undefined, or empty whitespace. Prevents XSS injection into card preview containers.

#### 2. `ExtractionProgress({ status, progress, fileName }: ExtractionProgressProps)` (Line 60)
- **Signature:** `React.FC<{ status: string; progress: number; fileName?: string }>`
- **Purpose:** Floating modal overlay displaying visual status and real-time percentage completion during single document extraction and AI multi-subject PDF splitting.
- **Visual Mechanics:**
  - Full-screen dark backdrop (`bg-black/60 backdrop-blur-sm`).
  - Animated spinning loader (`<Loader2 className="w-8 h-8 animate-spin text-[#ff7a00]" />`).
  - Active filename display with truncation.
  - Linear CSS progress bar dynamically sized via style property: `width: `${Math.min(100, Math.max(0, progress))}%``.
  - Status text feedback (e.g., `"Splitting across UPSC Subjects..."`, `"Ingesting Chunks..."`).

#### 3. `RichTextEditor({ value, onChange, placeholder, className }: RichTextEditorProps)` (Line 84)
- **Signature:** `React.FC<{ value: string; onChange: (v: string) => void; placeholder?: string; className?: string }>`
- **Purpose:** ContentEditable rich text component providing real-time Markdown/HTML input without external heavy editor dependencies.
- **DOM & CSS Properties:**
  - Sets `contentEditable={true}`.
  - Injects initial HTML via `dangerouslySetInnerHTML={{ __html: value || "" }}`.
  - Binds input trigger `onInput={(e) => onChange(e.currentTarget.innerHTML)}`.
  - Enforces minimum height `minHeight: '10rem'`.
  - Employs Tailwind pseudo-class: `empty:before:content-[attr(data-placeholder)] empty:before:text-gray-400`.

#### 4. `parseBoldText(text: string): ReactNode[]` (Line 103)
- **Signature:** `(text: string) => React.ReactNode[]`
- **Purpose:** Parses Markdown bold text syntax (`**bold text**`) within updates and renders semantic `<strong>` elements with custom styling.
- **Regex Logic:**
  - Splits input string on delimiters: `text.split(/(\*\*.*?\*\*)/g)`.
  - For substrings starting and ending with `**`: renders `<strong key={i} className="font-bold text-[#2a2a2a]">{p.slice(2, -2)}</strong>`.
  - For non-bold text: renders standard `<span key={i}>{p}</span>`.

#### 5. `formatCleanSource(source?: string): string` (Line 112)
- **Signature:** `(source?: string) => string`
- **Purpose:** Cleans and strips internal RAG system metadata from candidate source attribution tags before displaying them in UI modals.
- **Sanitization Passes:**
  1. Strips similarity score suffixes: `source.replace(/\s*\(\d+% MATCH\)/i, '')`
  2. Strips provenance tags: `replace(/\[Global News\]\s*/i, '')`
  3. Strips vault markers: `replace(/GLOBAL CLOUD VAULT/i, '')`
  4. Strips knowledge base markers: `replace(/\[Knowledge Base\]\s*/i, '')`
  5. Strips personal note markers: `replace(/\[My Raw Notes\]\s*/i, '')`
  6. Strips sync pipeline identifiers: `replace(/current_affairs_sync/i, '')`
  7. Trims whitespace. Returns clean publication name (e.g., `"The Hindu"`, `"PIB Delhi"`).

#### 6. `formatUpdateTitle(title: string, source?: string): string` (Line 123)
- **Signature:** `(title: string, source?: string) => string`
- **Purpose:** Adds definitive category labels to update titles based on provenance type.
- **Logic:**
  - Strips existing vault tags: `title.replace(/\[Global Vault\]\s*/i, '').replace(/\[Personal Vault\]\s*/i, '').trim()`.
  - Cleans source string via `formatCleanSource(source)`.
  - Evaluates `isRawNote`: returns true if `source` includes `"raw notes"` or `"vault"`, or if `title` includes `"[personal vault]"` or `"vault"`.
  - If raw note: returns ``CLOUD VAULT - ${cleanTitle}``.
  - If global news: returns ``GLOBAL NEWS - ${cleanTitle} (${cleanSource})`` if source exists, else ``GLOBAL NEWS - ${cleanTitle}``.

#### 7. `cleanRawFilenameToTitle(filename: string): string` (Line 139)
- **Signature:** `(filename: string) => string`
- **Purpose:** Converts messy uploaded document filenames into polished UPSC study note titles.
- **Transformation Pipeline:**
  1. Strips file extensions: `filename.replace(/\.[^/.]+$/, "")`
  2. Strips upload prefixes: `replace(/^\[(Extracted|Vault Data)\]\s*/i, "")`
  3. Converts dashes/underscores to spaces: `replace(/[-_]+/g, " ")`
  4. Removes brackets: `replace(/[\(\)\[\]\{\}]/g, " ")`
  5. Removes publication years: `replace(/\b(19|20)\d{2}\b/g, "")`
  6. Removes noise keywords: `replace(/\b(book|notes|pdf|document|scanned|converted|download|untitled)\b/gi, "")`
  7. Corrects author spellings: `replace(/\bLakshmikant\b/gi, "Laxmikanth")`, `replace(/\bPolit\b/gi, "Polity")`
  8. Applies title capitalization: `t.replace(/\w\S*/g, (txt) => txt.charAt(0).toUpperCase() + txt.substring(1).toLowerCase())`.
  - Fallback: `"Study Note"`.

#### 8. `deriveAiNoteTitleFromContent(content: string, fallbackFilename?: string): string` (Line 153)
- **Signature:** `(content: string, fallbackFilename?: string) => string`
- **Purpose:** Extracts the most prominent structural concept from raw document content to name the note automatically.
- **Evaluation Priority:**
  1. Scans for top-level Markdown headers: `content.match(/#{1,3}\s+([^\n#]+)/g)`.
  2. Strips leading list/chapter numbers (`"1. "`, `"A. "`, `"Chapter 4: "`, `"Part IV: "`).
  3. Strips formatting characters (`*`, `_`, `` ` ``).
  4. Verifies length is between 5 and 90 characters.
  5. Filename contextual enrichment: If fallback filename mentions `"lakshmikant"` or `"polit"` and title doesn't, appends `(Polity)`. Same for Economy, History, and Geography.
  6. Secondary fallback: Scans for first bold text line matching `/\*\*([^*]{5,80})\*\*/g`.
  7. Tertiary fallback: Calls `cleanRawFilenameToTitle(fallbackFilename)`.

#### 9. `formatNoteTitle(title: string): string` (Line 198)
- **Signature:** `(title: string) => string`
- **Purpose:** Post-processes saved note titles to eliminate system markers and ensure clean presentation.
- **Logic:**
  - Strips `[Extracted] ` and `[Vault Data] ` prefixes.
  - If title contains underscores, brackets, or hyphens, extracts subject parts (`parts = cleanTitle.split(" - ")`), cleans base title, and appends `(${cleanSub})` if not already present.

#### 10. `formatUpdateText(text: string): React.ReactNode[]` (Line 236)
- **Signature:** `(text: string) => React.ReactNode[] | null`
- **Purpose:** Renders update body text with hierarchical headings, bullet lists, and styled text.
- **Parsing Rules:**
  - Strips HTML tags: `text.replace(/<[^>]*>?/gm, '')`.
  - Splits text by line (`\n`).
  - Lines starting with `### `: Renders bold header `<strong className="block text-base font-black text-[#2a2a2a] mt-4 mb-1.5">`.
  - Lines starting with `## `: Renders bold header `<strong className="block text-lg font-black text-[#2a2a2a] mt-5 mb-2">`.
  - Lines starting with `# `: Renders bold header `<strong className="block text-xl font-black text-[#2a2a2a] mt-6 mb-2.5">`.
  - Lines starting with `- ` or `* `: Renders orange bullet item (`<span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#f97316] shrink-0" />`) with `parseBoldText`.
  - Lines starting with numbered pattern `^(\d+)\.\s+(.*)$`: Renders orange number `<span className="font-bold text-[#f97316] shrink-0">{num}.</span>`.
  - Lines containing `**`: Evaluates `parseBoldText(line)`.
  - Default lines: Renders text wrapped in `<span className="block min-h-[1.5rem] my-0.5 text-[#4a4a4a]">`.

#### 11. `getNotesForSubject(subjectName: string): CloudNote[]` (Line 493)
- **Signature:** `(subjectName: string) => CloudNote[]`
- **Purpose:** Filters the user's complete note collection for notes belonging to a specific UPSC subject tab.
- **Logic:** Case-insensitive comparison: `n.subject?.toLowerCase() === subjectName.toLowerCase()`.

#### 12. `handleSortNotes(notes: CloudNote[]): CloudNote[]` (Line 508)
- **Signature:** `(notes: CloudNote[]) => CloudNote[]`
- **Purpose:** Sorts note collections based on user selection in the UI.
- **Modes:**
  - `'newest'`: `b.createdAt - a.createdAt`
  - `'oldest'`: `a.createdAt - b.createdAt`
  - `'title'`: `a.title.localeCompare(b.title)`

#### 13. `handleFileUpload(e: React.ChangeEvent<HTMLInputElement>)` (Line 534)
- **Signature:** `(e: React.ChangeEvent<HTMLInputElement>) => Promise<void>`
- **Purpose:** Handles single document file input from the browser.
- **Validations:** Enforces a 50MB file size ceiling (`50 * 1024 * 1024` bytes). Verifies extension is `.pdf`, `.docx`, or `.doc`. Dispatches `extractDocument(file)`.

#### 14. `handleCameraUpload(e: React.ChangeEvent<HTMLInputElement>)` (Line 567)
- **Signature:** `(e: React.ChangeEvent<HTMLInputElement>) => Promise<void>`
- **Purpose:** Captures camera snapshots or uploaded images for handwritten note OCR.
- **Execution Flow:**
  1. Validates MIME type: `image/jpeg`, `image/png`, `image/webp`.
  2. Converts file to Base64 data URL via `FileReader`.
  3. Deducts 2 credits: `deductCredit(userId, 2, "Vision Camera OCR")`.
  4. Calls `/api/notes/extract-ocr`.
  5. Populates note title, content, and syllabus tags.

#### 15. `executeExtractionCall(file: File)` (Line 601)
- **Signature:** `(file: File) => Promise<void>`
- **Purpose:** Manages the single PDF extraction lifecycle with progress tracking.
- **Execution Flow:**
  1. Deducts 3 credits: `deductCredit(userId, 3, "CloudVault Insight Extract")`.
  2. Uploads physical file to Firebase Storage via `uploadNoteStorage`.
  3. Sends POST request with `FormData` to `/api/notes/extract-pdf`.
  4. Subscribes to `extraction_jobs/{jobId}` Firestore stream to update the progress bar.
  5. Populates editor state with extracted markdown on completion.

#### 16. `toggleNoteSelection(noteId: string)` (Line 639)
- **Signature:** `(noteId: string) => void`
- **Purpose:** Adds or removes a note ID from the multi-select set (`selectedNoteIds`).
- **Trigger:** Checkbox click on note grid cards. Renders floating bulk action bar when selection count $> 0$.

#### 17. `handleBulkAction(action: 'delete' | 'archive' | 'subject', targetSubject?: string)` (Line 652)
- **Signature:** `(action: 'delete' | 'archive' | 'subject', targetSubject?: string) => Promise<void>`
- **Purpose:** Executes batch operations across all selected notes.
- **Actions:**
  - `'delete'`: Calls `bulkDeleteCloudNotes(userId, Array.from(selectedNoteIds))`.
  - `'subject'`: Calls `bulkUpdateCloudNotes(userId, Array.from(selectedNoteIds), { subject: targetSubject })`.
  - Resets `selectedNoteIds` to an empty set upon completion.

#### 18. `executeMerge(note: CloudNote)` (Line 712)
- **Signature:** `(note: CloudNote) => Promise<void>`
- **Purpose:** Coordinates the 0.5-credit AI merge synthesis of pending updates into an existing note.
- **Execution Steps:**
  1. Deducts 0.5 credits: `deductCredit(userId, 0.5, "Notes RAG Pipeline Merging")`.
  2. Dispatches POST request to `/api/notes/merge-updates` with `existing_content`, `updates`, and `noteId`.
  3. Updates note document in Firestore:
     - Sets new synthesized `content`.
     - Appends updates to `mergedSources`.
     - Sets `isMerged: true`.
     - Clears `hasUpdates: false` and `updatesList: []`.
  4. Displays the Celebratory Merge Success modal.

#### 19. `handleToggleExpand(update: UpdatePayload, uniqueKey: string)` (Line 696)
- **Signature:** `(update: UpdatePayload, uniqueKey: string) => Promise<void>`
- **Purpose:** Controls accordion expansion and lazy-loads full content in the Blockchain Updates Timeline modal.
- **Data Hydration Logic:**
  - If content is not yet hydrated and document ID exists:
  - Determines collection: Checks if `update.type === 'vault'`, or if source/title indicates raw notes or vault data.
  - Sets primary collection to `cloud_notes` if vault data, else `current_affairs`.
  - Fetches document via `getDoc(doc(db, primaryCollection, update.id))`.
  - If missing in primary collection, queries fallback collection.
  - Caches fetched content in `fetchedContents[uniqueKey]`.

#### 20. `executeIgnore(note: CloudNote)` (Line 738)
- **Signature:** `(note: CloudNote) => Promise<void>`
- **Purpose:** Dismisses all pending updates for a note simultaneously ("Ignore All" action).
- **Updates Applied to Firestore:**
  - Appends all IDs from `updatesList` to `ignoredUpdateIds`.
  - Sets `hasUpdates: false` and `updatesList: []`.
  - Sets `lastIgnoredTimestamp: Date.now()`.
  - Sets `lastSyncDate: Date.now()`.

#### 21. `executeIgnoreSingle(noteItem: CloudNote, updateToIgnore: any, index: number)` (Line 768)
- **Signature:** `(noteItem: CloudNote, updateToIgnore: any, index: number) => Promise<void>`
- **Purpose:** Dismisses an individual update item `(X)` from the timeline modal.
- **State Updates:**
  - Filters out item at `index` from `updatesList`.
  - Adds `updateToIgnore.id` to `ignoredUpdateIds`.
  - Updates Firestore document. If remaining updates count equals 0, closes the timeline modal.

#### 22. `extractPDFContent(file: File)` (Line 809)
- **Signature:** `(file: File) => Promise<void>`
- **Purpose:** Dispatches single PDF parsing job to `/api/notes/extract-pdf`. Handles error dialogs and modal transitions.

#### 23. `extractDOCXContent(file: File)` (Line 845)
- **Signature:** `(file: File) => Promise<void>`
- **Purpose:** Client-side Word document parser using dynamic `mammoth.js` import.
- **Logic:** Reads file as `ArrayBuffer`, converts DOCX elements to clean HTML and Markdown, extracts headers to derive note title, and populates editor state instantly.

#### 24. `extractDocument(file: File)` (Line 878)
- **Signature:** `(file: File) => Promise<void>`
- **Purpose:** Central document ingestion router. Inspects MIME type and file extension, routing PDFs to `extractPDFContent` and Word documents to `extractDOCXContent`.

#### 25. `formatPdfSplitCredits(fileSizeBytes: number)` (Line 981)
- **Signature:** `(fileSizeBytes: number) => { sizeText: string; credits: number; badgeText: string; buttonText: string }`
- **Purpose:** Calculates required AI credits for multi-subject PDF splitting based on file size.
- **Formula:**
  - $mb = \text{fileSizeBytes} / (1024 \times 1024)$
  - If $mb \ge 1.0$: $\text{credits} = \max(1, \text{round}(mb))$, $\text{sizeText} = `${mb.toFixed(1)} MB``
  - Else: $\text{credits} = 1$, $\text{sizeText} = `${Math.round(fileSizeBytes / 1024)} KB``

#### 26. `executePdfMultiExtract(file: File)` (Line 1005)
- **Signature:** `(file: File) => Promise<void>`
- **Purpose:** Orchestrates AI Multi-Subject PDF Split extraction.
- **Execution Pipeline:**
  1. Checks Tier 2 browser cache: `pdf_split_cache_${userId}_${file.name}_${file.size}`.
  2. If uncached, deducts credits based on `formatPdfSplitCredits`.
  3. Generates unique Firestore tracking job ID: `split_${Date.now()}_${random}`.
  4. Subscribes to `extraction_jobs/{splitJobId}` via Firestore `onSnapshot`.
  5. Sends multipart form payload to `/api/notes/extract-pdf-split`.
  6. Opens Split Review Modal showing discrete notes grouped by UPSC subject.

#### 27. `saveToTracker(mode: NoteType)` (Line 1135)
- **Signature:** `(mode: NoteType) => Promise<void>`
- **Purpose:** Persists newly created or modified notes to Firestore with complete metadata.
- **Guards & Steps:**
  1. Validates that `title` and `content` are non-empty.
  2. Enforces 900KB content ceiling (`new Blob([content]).size <= 900000`).
  3. Computes syllabus hashtags via `extractSyllabusHashtags(title, content, subject)`.
  4. Saves note to Firestore via `saveCloudNote`.
  5. Dispatches background vectorization request to `/api/notes/vectorize`.
  6. Resets modal states and clears editor inputs.

---

### B. Client Storage & Sync Utilities (`cloud_notes.ts`)

File path: [`Website/src/lib/cloud_notes.ts`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/lib/cloud_notes.ts) (Total Lines: 506)

#### 28. `uploadNoteStorage(file: File, userId: string): Promise<string>` (Line 56)
- **Signature:** `(file: File, userId: string) => Promise<string>`
- **Purpose:** Uploads raw document attachments to Firebase Storage under `cloud_vault/{userId}/{timestamp}_{safeName}`.
- **Returns:** Publicly accessible storage download URL.

#### 29. `saveCloudNote(note: CloudNote): Promise<string>` (Line 70)
- **Signature:** `(note: CloudNote) => Promise<string>`
- **Purpose:** Atomic creation or update of note documents in the `cloud_notes` Firestore collection.
- **Guards:** Executes user storage quota check against `storageLimitBytes` (5GB default) before writing. Enforces 900KB content truncation bound.

#### 30. `formatBytes(bytes: number, decimals = 2): string` (Line 150)
- **Signature:** `(bytes: number, decimals?: number) => string`
- **Purpose:** Converts raw integer byte counts into formatted human-readable units (`Bytes`, `KB`, `MB`, `GB`, `TB`).

#### 31. `sanitizeNoteUpdates(note: CloudNote): { sanitized: CloudNote; dirty: boolean }` (Line 165)
- **Signature:** `(note: CloudNote) => { sanitized: CloudNote; dirty: boolean }`
- **Purpose:** Enforces data invariants across updates lists.
- **Invariants Enforced:**
  - If a note is marked `isMerged: true`, all candidate updates originating from the Cloud Vault (`type === 'vault'` or matching raw note markers) are permanently purged from `updatesList`.
  - Filters out any update whose ID matches an entry in `ignoredUpdateIds`.
  - If updates remain, sets `hasUpdates: true`; otherwise sets `hasUpdates: false`.

#### 32. `fetchCloudNotes(userId: string): Promise<CloudNote[]>` (Line 221)
- **Signature:** `(userId: string) => Promise<CloudNote[]>`
- **Purpose:** Queries Firestore for all notes where `userId == currentUserId`, ordered by `createdAt` descending.

#### 33. `subscribeCloudNotes(userId: string, callback: (notes: CloudNote[]) => void): () => void` (Line 255)
- **Signature:** `(userId: string, callback: (notes: CloudNote[]) => void) => () => void`
- **Purpose:** Real-time Firestore snapshot listener on the user's note collection.
- **Auto-Maintenance:** Automatically passes every incoming note through `sanitizeNoteUpdates`. If `dirty === true`, issues an immediate background `updateDoc` to clean the database record.

#### 34. `extractKeywords(text: string): string[]` (Line 301)
- **Signature:** `(text: string) => string[]`
- **Purpose:** Extracts significant conceptual tokens from titles and text passages.
- **Rules:** Converts text to lowercase, replaces non-alphanumeric characters with spaces, filters out 60+ UPSC stop-words (`STOP_WORDS`), and retains tokens with length $\ge 3$ (preserving acronyms like `rbi`, `mpc`, `gst`, `cag`, `eci`, `pib`).

#### 35. `calculateContextualScore(noteTitle, noteContent, candTitle, candContent, noteTags, candTags): number` (Line 313)
- **Signature:** `(noteTitle: string, noteContent: string, candTitle: string, candContent: string, noteTags: string[], candTags: string[]) => number`
- **Purpose:** Computes a composite contextual relevance score between a student note and a candidate update.
- **Weighting Formula:**
  $$\text{Score} = (\text{TitleScore} \times 0.40) + (\text{ContentScore} \times 0.35) + (\text{TagScore} \times 0.25) + \text{TagBonus} + \text{TitleBonus}$$
  - $\text{TagBonus} = 0.20$ if $\text{TagScore} \ge 0.50$, else $0$.
  - $\text{TitleBonus} = 0.15$ if $\text{TitleScore} \ge 0.50$, else $0$.
  - Threshold: Candidate must reach a minimum score of $\ge 0.55$ (55%) to qualify.

#### 36. `checkTopicUpdates(tags, currentNoteId, currentContent, currentTitle, subject, ignoredIds): Promise<UpdatePayload[]>` (Line 357)
- **Signature:** `(tags: string[], currentNoteId?: string, currentContent?: string, currentTitle?: string, subject?: string, ignoredIds?: string[]) => Promise<UpdatePayload[]>`
- **Purpose:** Client-side discovery engine scanning recent documents in `current_affairs` and `cloud_notes` using `calculateContextualScore`. Returns up to 5 highest-scoring relevant updates.

#### 37. `deleteCloudNote(note: CloudNote): Promise<void>` (Line 468)
- **Signature:** `(note: CloudNote) => Promise<void>`
- **Purpose:** Permanently deletes a note document from Firestore, removes associated physical files from Firebase Storage, and decrements `storageUsedBytes` in the user's profile.

#### 38. `bulkUpdateCloudNotes(userId: string, noteIds: string[], updatePayload: Partial<CloudNote>): Promise<void>` (Line 479)
- **Signature:** `(userId: string, noteIds: string[], updatePayload: Partial<CloudNote>) => Promise<void>`
- **Purpose:** Executes atomic batch updates across multiple notes (e.g., bulk subject reassignments).

#### 39. `bulkDeleteCloudNotes(userId: string, noteIds: string[]): Promise<void>` (Line 493)
- **Signature:** `(userId: string, noteIds: string[]) => Promise<void>`
- **Purpose:** Atomically deletes multiple notes via Firestore `writeBatch` and reconciles user storage metrics.

---

### C. Print & A4 PDF Engine (`PrepAssistPdfTemplateSheet.tsx`)

File path: [`Website/src/components/notes/PrepAssistPdfTemplateSheet.tsx`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/components/notes/PrepAssistPdfTemplateSheet.tsx) (Total Lines: 964)

#### 40. `rasterizePageToDataUrl(pageEl: HTMLElement): Promise<string>` (Line 23)
- **Signature:** `(pageEl: HTMLElement) => Promise<string>`
- **Purpose:** Rasterizes on-screen A4 sheet DOM nodes into high-DPI JPEG data URLs without canvas tainting.
- **Techniques:**
  1. Detects external `<img>` elements and fetches Base64 equivalents via `/api/proxy-image?format=base64`.
  2. Invokes `html-to-image` `toJpeg` with `quality: 0.95`, `pixelRatio: 2`, `backgroundColor: '#ffffff'`.
  3. Restores original live DOM image sources in a `finally` block.

#### 41. `downloadNoteAsPdf(note: AdminNoteItem): Promise<void>` (Line 92)
- **Signature:** `(note: AdminNoteItem) => Promise<void>`
- **Purpose:** Generates and downloads a print-quality A4 PDF file directly in the browser using `jsPDF`.
- **Features:**
  - Instantiates `jsPDF` with portrait A4 dimensions ($210\text{mm} \times 297\text{mm}$).
  - Injects rasterized sheet images.
  - Queries all `<a href>` anchor elements on each page, calculates relative coordinates in millimeters, and registers clickable hyperlinks via `pdf.link(relLeft, relTop, relWidth, relHeight, { url })`.

#### 42. `prepareAnnotatedHtml(rawHtml: string): { atoms: AtomItem[]; annotatedHtml: string }` (Line 266)
- **Signature:** `(rawHtml: string) => { atoms: AtomItem[]; annotatedHtml: string }`
- **Purpose:** Prepares structured HTML for page budget calculations.
- **Logic:** Breaks HTML into atomic measurable items (`AtomItem`), splitting paragraphs into individual sentences and block elements (headings, tables, figures) with assigned height estimations (`estHeight`).

#### 43. `reconstructPageHtml(atoms: AtomItem[]): string` (Line 369) & `staticInitialPaginate(...)` (Line 402)
- **Signature:** `(atoms: AtomItem[]) => string`
- **Purpose:** Reconstructs atomic units into semantic HTML pages that fit within vertical A4 page budgets (`SAFE_BUDGET = 740px`), preventing orphaned headers by pushing trailing headings to the next page.

---

### D. Keywords & Syllabus Engine (`keywords.ts`)

File path: [`Website/src/lib/keywords.ts`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/lib/keywords.ts) (Lines 8895–8960)

#### 44. `extractSyllabusHashtags(title: string, content = "", subject?: string): string[]` (Line 8897)
- **Signature:** `(title: string, content?: string, subject?: string) => string[]`
- **Purpose:** Maps note content to official UPSC Syllabus concepts using a multi-tier scoring algorithm.
- **Scoring Pipeline:**
  1. **Subject Category Pre-Filter:** Restricts concept evaluation to categories mapped to the current subject via `getTargetCategories(subject)`.
  2. **Direct Title Match:** If `cleanTitle` includes full concept keyword $\to$ **Score: +10**.
  3. **Title Bigram Match:** If consecutive word pairs from keyword appear in title $\to$ **Score: +9**.
  4. **Title Partial Word Match:** If $\ge 2$ keywords appear in title $\to$ **Score: +7**.
  5. **Direct Content Match:** If first 3,500 characters of content contain full keyword $\to$ **Score: +5**.
  6. **Content Bigram Match:** If consecutive word pairs appear in content $\to$ **Score: +5**.
  7. **Content Density Match:** If $\ge 2$ words appear and match ratio $\ge 40\%$ $\to$ **Score: +3**.
  8. **Alias Matching:** Evaluates concept aliases: Direct title (+8), Title bigram (+7), Direct content (+4), Content bigram (+3).
  - Returns top 4–6 formatted hashtag strings (e.g., `#MonetaryPolicyCommittee`, `#FundamentalRights`).

---

### E. FastAPI Python Extractor Microservice (`notes.py` & `langchain_notes.py`)

File paths: [`Extractor/app/api/notes.py`](file:///Users/xrmarketing/Desktop/prepassist/Extractor/app/api/notes.py) & [`Extractor/app/retrieval/langchain_notes.py`](file:///Users/xrmarketing/Desktop/prepassist/Extractor/app/retrieval/langchain_notes.py)

#### 45. `enforce_and_reserve_storage(transaction, user_ref, file_size: int)` (`notes.py` Line 21)
- **Signature:** `(transaction: Transaction, user_ref: DocumentReference, file_size: int) -> None`
- **Purpose:** Firestore transaction gatekeeper. Validates that `storageUsedBytes + file_size <= storageLimitBytes` (5GB default). Raises HTTP 403 `STORAGE_QUOTA_EXCEEDED` if storage is exhausted.

#### 46. `decrement_storage(transaction, user_ref, file_size: int)` (`notes.py` Line 50)
- **Signature:** `(transaction: Transaction, user_ref: DocumentReference, file_size: int) -> None`
- **Purpose:** Atomically decrements `storageUsedBytes` when attachments or notes are removed.

#### 47. `verify_db_initialized()` (`notes.py` Line 64)
- **Signature:** `() -> None`
- **Purpose:** Microservice health check verifying that Firestore and Pinecone database clients are connected.

#### 48. `run_check_topic_updates(tags, currentNoteId, currentContent, ignoredUpdateIds)` (`notes.py` Line 124)
- **Signature:** `(tags: List[str], currentNoteId: str = None, currentContent: str = None, ignoredUpdateIds: List[str] = None) -> List[dict]`
- **Purpose:** Fast update discovery against Firestore collections. Filters candidates requiring $\ge 50\%$ tag overlap and excludes dismissed items in `ignoredUpdateIds`.

#### 49. `get_notes(user_id: str, is_staged: Optional[bool])` (`notes.py` Line 214)
- **Endpoint:** `GET /api/notes/`
- **Purpose:** Retrieves a user's study notes, with optional filtering by `isStaged`.

#### 50. `save_note(note: CloudNoteBase, background_tasks: BackgroundTasks)` (`notes.py` Line 235)
- **Endpoint:** `POST /api/notes/`
- **Purpose:** Persists note documents and reserves storage quota atomically. Dispatches background vectorization tasks.

#### 51. `update_note(note_id: str, note_update: dict)` (`notes.py` Line 301)
- **Endpoint:** `PUT /api/notes/{note_id}`
- **Purpose:** Updates existing note document fields and triggers re-vectorization if content changed.

#### 52. `delete_note(note_id: str)` (`notes.py` Line 315)
- **Endpoint:** `DELETE /api/notes/{note_id}`
- **Purpose:** Removes note documents, deletes associated Pinecone vectors, and frees storage quota.

#### 53. `check_updates(req: CheckUpdatesRequest)` (`notes.py` Line 340)
- **Endpoint:** `POST /api/notes/check-updates`
- **Purpose:** FastAPI route handling fast updates discovery requests.

#### 54. `merge_updates(req: MergeUpdatesRequest)` (`notes.py` Line 366)
- **Endpoint:** `POST /api/notes/merge-updates`
- **Purpose:** Executes LangChain merge synthesis across pending updates and returns updated markdown.

#### 55. `generate_notes(req: GenerateNotesRequest)` (`notes.py` Line 392)
- **Endpoint:** `POST /api/notes/generate`
- **Purpose:** Synthesizes structured UPSC topic notes using RAG context retrieval.

#### 56. `seed_notes(req: SeedNotesRequest)` (`notes.py` Line 416)
- **Endpoint:** `POST /api/notes/seed`
- **Purpose:** Seeds sample study notes for new user accounts across core subjects.

#### 57. `NotesGenerationCache.__init__ / _make_key / get / set` (`langchain_notes.py` Line 27)
- **Class:** In-memory LRU KV cache.
- **Key Pattern:** SHA-256 of `${userId}:${subject}:${topic}`.
- **Limits:** 1,000 maximum entries, 24-hour TTL (`86400s`). Evicts oldest 20% on overflow.

#### 58. `_html_to_clean_markdown(text: str) -> str` (`langchain_notes.py` Line 127)
- **Signature:** `(text: str) -> str`
- **Purpose:** Converts messy HTML note content into clean, semantic Markdown before LLM ingestion.

#### 59. `NotesUpdateMergePipeline.execute(existing_content, updates)` (`langchain_notes.py` Line 149)
- **Signature:** `async def execute(existing_content: str, updates: List[Dict[str, Any]]) -> str`
- **Purpose:** Executes the LangChain AI synthesis pipeline, merging new facts into existing note sections while preserving the original structure.

#### 60. `LangChainNotesGenerator.execute(topic, subject, user_id, top_k)` (`langchain_notes.py` Line 228)
- **Signature:** `async def execute(topic: str, subject?: str, user_id?: str, top_k = 5) -> Dict[str, Any]`
- **Purpose:** Queries Pinecone for context passages filtered by `userId`, formats retrieved documents, and invokes the LLM with UPSC prompt templates to produce complete notes.

---

### F. Admin RAG Sync & Matching Pipeline (`admin.py`)

File path: [`Extractor/app/api/admin.py`](file:///Users/xrmarketing/Desktop/prepassist/Extractor/app/api/admin.py)

#### 61. `extract_keywords(text: str, count = 8) -> List[str]` (Line 41)
- **Signature:** `(text: str, count: int = 8) -> List[str]`
- **Purpose:** Fast TF-IDF keyword extraction identifying top conceptual terms from note text.

#### 62. `generate_dynamic_hashtags(title, content, existing_tags) -> List[str]` (Line 55)
- **Signature:** `(title: string, content: string, existing_tags?: List[str]) -> List[str]`
- **Purpose:** Synthesizes new syllabus tags for notes during background batch processing.

#### 63. `verify_and_snippet_matches(note_title, note_content, potential_matches)` (Line 69)
- **Signature:** `async def verify_and_snippet_matches(note_title: str, note_content: str, potential_matches: List[Dict[str, Any]]) -> List[Dict[str, Any]]`
- **Purpose:** Secondary AI validation pass via OpenRouter. Evaluates candidate vector matches against note content; only candidates scoring $\ge 75\%$ relevance are retained.

#### 64. `rag_sync_endpoint(req: RagSyncRequest)` (Line 165)
- **Endpoint:** `POST /api/admin/rag-sync`
- **Purpose:** Master batch pipeline synchronizing all user notes with newly indexed current affairs and vault data.

#### 65. `stream_docs_safe(ref)` (Line 193)
- **Signature:** `def stream_docs_safe(ref: Query)`
- **Purpose:** Memory-safe chunked generator for streaming large Firestore collections during sync jobs without memory exhaustion.

---

### G. React Native Mobile Engine & Offline Sync (`screens/notes.tsx` & `useNotesSync.ts`)

File paths: [`Mobile_App/screens/notes.tsx`](file:///Users/xrmarketing/Desktop/prepassist/Mobile_App/screens/notes.tsx) & [`Mobile_App/hooks/useNotesSync.ts`](file:///Users/xrmarketing/Desktop/prepassist/Mobile_App/hooks/useNotesSync.ts)

#### 66. `cloudToLocal(n: FirestoreCloudNote): TrackerNote` (`useNotesSync.ts` Line 22)
- **Signature:** `(n: FirestoreCloudNote) => TrackerNote`
- **Purpose:** Normalizes remote Firestore documents into local React Native state objects, mapping fields like `fileUrl` $\to$ `imageUri` and initializing update lists.

#### 67. `useNotesSync()` Hook Suite (`useNotesSync.ts` Lines 43–231)
- **Exported Methods:**
  - `fetchCloudNotes()`: Retrieves and sorts user notes from Firestore.
  - `createCloudNote(note)`: Creates a new note with `isStaged: false` to ensure discoverability by the RAG sync engine.
  - `updateCloudNote(id, patch)`: Recursive undefined-scrubbing patch updater that prevents Firestore crashes caused by `undefined` fields.
  - `deleteCloudNote(id)`: Removes note documents.
  - `fetchNoteUpdates()`: Aggregates pending updates across all notes.
  - `ignoreNoteUpdate(updateId, noteId)`: Appends `updateId` to `ignoredUpdateIds` via `arrayUnion`.

---

*PrepAssist AI Documentation — Master Engineering Specification for the Notes Tracker Living Knowledge Graph.*
