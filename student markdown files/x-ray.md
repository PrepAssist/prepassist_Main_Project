# PrepAssist AI — X-Ray Reading Engine & Matrix Library
## End-to-End Architectural Deep Dive & Master Technical Specification

> **Document Classification:** Master System Specification, Implementation Reference & Architectural Manual  
> **Subsystems Covered:**
> - **Student Web Application:** [`Website/src/app/xray-reader/[subject]/page.tsx`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/app/xray-reader/[subject]/page.tsx), [`Website/src/components/xray/PdfHighlightCanvas.tsx`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/components/xray/PdfHighlightCanvas.tsx), [`Website/src/components/XrayDrawer.tsx`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/components/XrayDrawer.tsx), [`Website/src/components/InteractiveMCQList.tsx`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/components/InteractiveMCQList.tsx), [`Website/src/components/DashboardLayout.tsx`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/components/DashboardLayout.tsx)
> - **Administrative Matrix Commander:** [`Website/src/app/admin/xray-library/page.tsx`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/app/admin/xray-library/page.tsx), [`Website/src/app/admin/layout.tsx`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/app/admin/layout.tsx)
> - **Next.js 15 BFF API Proxy Routes:** [`Website/src/app/api/xray-process-file/route.ts`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/app/api/xray-process-file/route.ts), [`Website/src/app/api/xray-query/route.ts`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/app/api/xray-query/route.ts), [`Website/src/app/api/admin/xray-ingest/route.ts`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/app/api/admin/xray-ingest/route.ts), [`Website/src/app/api/admin/xray-pdf-parse/route.ts`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/app/api/admin/xray-pdf-parse/route.ts)
> - **FastAPI Python Extractor Microservice:** [`Extractor/app/api/xray.py`](file:///Users/xrmarketing/Desktop/prepassist/Extractor/app/api/xray.py), [`Extractor/app/workflows/xray.py`](file:///Users/xrmarketing/Desktop/prepassist/Extractor/app/workflows/xray.py), [`Extractor/app/workflows/ingest_worker.py`](file:///Users/xrmarketing/Desktop/prepassist/Extractor/app/workflows/ingest_worker.py), [`Extractor/app/services/embedding_service.py`](file:///Users/xrmarketing/Desktop/prepassist/Extractor/app/services/embedding_service.py), [`Extractor/app/services/retrieval_service.py`](file:///Users/xrmarketing/Desktop/prepassist/Extractor/app/services/retrieval_service.py), [`Extractor/app/reranker/service.py`](file:///Users/xrmarketing/Desktop/prepassist/Extractor/app/reranker/service.py)
> - **Serverless Cloud Functions Worker:** [`Website/functions/xrayAgentWorker.js`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/functions/xrayAgentWorker.js)
> - **Mobile Client Application:** [`Mobile_App/screens/xray.tsx`](file:///Users/xrmarketing/Desktop/prepassist/Mobile_App/screens/xray.tsx), [`Mobile_App/lib/xray.ts`](file:///Users/xrmarketing/Desktop/prepassist/Mobile_App/lib/xray.ts)
> - **Content Hygiene & Normalization Utility:** [`Website/src/lib/normalize-content.ts`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/lib/normalize-content.ts)
> - **Persistence & Vector Infrastructure:** Google Cloud Firestore (`xray_history`, `xray_active_session`, `admin_jobs`, `xray_cache`, `xray_jobs`), Google Cloud Storage (`admin_jobs/*.pdf`, `xray-uploads/*`), Pinecone (`reference-materials` index: default namespace & `xray_semantic_cache` namespace), PostgreSQL / pgvector (`reference_materials` table & RPC functions)  
> **Target UPSC Civil Services Examination Disciplines:** Indian Polity & Governance (GS-II), Indian Economy & Development (GS-III), History, Heritage & Culture (GS-I), Physical & Human Geography (GS-I), Environment, Ecology & Disaster Management (GS-III), Science & Technology (GS-III)  
> **Last Verified & Synchronized:** October 2026

---

## Table of Contents
1. [Executive System Overview & Pedagogical Mission](#1-executive-system-overview--pedagogical-mission)
2. [End-to-End System Topologies & Sequence Flows](#2-end-to-end-system-topologies--sequence-flows)
   - [A. High-Level Multi-Tier Architecture Diagram](#a-high-level-multi-tier-architecture-diagram)
   - [B. Student Document Processing Sequence (`/xray/process-file`)](#b-student-document-processing-sequence-xrayprocess-file)
   - [C. Real-Time On-Demand Sentence Query Sequence (`/xray/query`)](#c-real-time-on-demand-sentence-query-sequence-xrayquery)
   - [D. Cross-Device Real-Time Active Session Synchronization Flow](#d-cross-device-real-time-active-session-synchronization-flow)
   - [E. Admin Large-Scale Textbook Ingestion Pipeline](#e-admin-large-scale-textbook-ingestion-pipeline)
   - [F. Serverless Cloud Functions Storage Worker Flow](#f-serverless-cloud-functions-storage-worker-flow)
3. [The 5-Layer Dimensional Pedagogical Framework](#3-the-5-layer-dimensional-pedagogical-framework)
   - [Layer 1: Context Depth (`DEPTH` / `deep_dive`)](#layer-1-context-depth-depth--deep_dive)
   - [Layer 2: Subject Static & Constitutional Evolution (`HISTORY` / `history`)](#layer-2-subject-static--constitutional-evolution-history--history)
   - [Layer 3: Interactive Statement-Based Prelims MCQs (`PRELIMS` / `prelims_practice`)](#layer-3-interactive-statement-based-prelims-mcqs-prelims--prelims_practice)
   - [Layer 4: Real-Time Current Affairs & Editorial Linkages (`CURRENT` / `current_affairs`)](#layer-4-real-time-current-affairs--editorial-linkages-current--current_affairs)
   - [Layer 5: Authoritative Citations & References (`REFERENCES` / `references`)](#layer-5-authoritative-citations--references-references--references)
4. [Universal Highlighting Engine & Mathematical Budgets](#4-universal-highlighting-engine--mathematical-budgets)
   - [A. The 75%+ Plain Text Readability Law](#a-the-75-plain-text-readability-law)
   - [B. Yellow Highlights: High-Yield Key Insight Sentences (~20% Budget)](#b-yellow-highlights-high-yield-key-insight-sentences-20-budget)
   - [C. Blue / Cyan Highlights: UPSC Entity Dictionary Terms](#c-blue--cyan-highlights-upsc-entity-dictionary-terms)
   - [D. The Strict Highlight Hierarchy Law](#d-the-strict-highlight-hierarchy-law)
   - [E. Sentence Scoring Algorithm & Spokesperson Filtering](#e-sentence-scoring-algorithm--spokesperson-filtering)
   - [F. Global First-Occurrence Term Tokenizer & Collision Resolver](#f-global-first-occurrence-term-tokenizer--collision-resolver)
   - [G. 15-Stage OCR Sanitization & Markdown Hygiene Engine](#g-15-stage-ocr-sanitization--markdown-hygiene-engine)
5. [Frontend Client Architecture & State Logic (`Website`)](#5-frontend-client-architecture--state-logic-website)
   - [A. Dynamic Routing & Subject State Isolation (`page.tsx`)](#a-dynamic-routing--subject-state-isolation-pagetsx)
   - [B. State Hooks & In-Memory Store](#b-state-hooks--in-memory-store)
   - [C. File Upload Handler, Size Ceilings & Image Compression](#c-file-upload-handler-size-ceilings--image-compression)
   - [D. Direct Extractor Invocation & Credit Ledger Integration](#d-direct-extractor-invocation--credit-ledger-integration)
   - [E. Interactive Broadsheet Sheet Canvas (`PdfHighlightCanvas.tsx`)](#e-interactive-broadsheet-sheet-canvas-pdfhighlightcanvastsx)
   - [F. 5-Tab UPSC Sentence X-Ray Modal & On-Demand RAG Router](#f-5-tab-upsc-sentence-x-ray-modal--on-demand-rag-router)
   - [G. Interactive MCQ Component (`InteractiveMCQList.tsx` & `SingleMCQCard`)](#g-interactive-mcq-component-interactivemcqlisttsx--singlemcqcard)
   - [H. UPSC Entity Dictionary Modal](#h-upsc-entity-dictionary-modal)
   - [I. Historical Synthesis Cache Grid](#i-historical-synthesis-cache-grid)
6. [Administrative Matrix Commander (`Website/src/app/admin/xray-library`)](#6-administrative-matrix-commander-websitesrcappadminxray-library)
   - [A. Dual Node Ingestor Engine Overview](#a-dual-node-ingestor-engine-overview)
   - [B. Mode 1: Quick Paste Interface (`/api/admin/xray-ingest`)](#b-mode-1-quick-paste-interface-apiadminxray-ingest)
   - [C. Mode 2: Massive PDF Ingestion Pipeline (`/admin/xray-ingest-job`)](#c-mode-2-massive-pdf-ingestion-pipeline-adminxray-ingest-job)
   - [D. Admin Flash PDF Parser Route (`/api/admin/xray-pdf-parse`)](#d-admin-flash-pdf-parser-route-apiadminxray-pdf-parse)
7. [Next.js 15 Backend-for-Frontend (BFF) API Routes](#7-nextjs-15-backend-for-frontend-bff-api-routes)
   - [A. Document Processing Proxy Route (`/api/xray-process-file`)](#a-document-processing-proxy-route-apixray-process-file)
   - [B. Sentence Query Cache & Proxy Route (`/api/xray-query`)](#b-sentence-query-cache--proxy-route-apixray-query)
   - [C. Admin Ingestion API Route (`/api/admin/xray-ingest`)](#c-admin-ingestion-api-route-apiadminxray-ingest)
   - [D. Admin PDF Parsing Route (`/api/admin/xray-pdf-parse`)](#d-admin-pdf-parsing-route-apiadminxray-pdf-parse)
8. [Backend Extractor Microservice (`Extractor`)](#8-backend-extractor-microservice-extractor)
   - [A. Masthead, Metadata & Publication Noise Filtering](#a-masthead-metadata--publication-noise-filtering)
   - [B. Legal Citation & Decimal-Protected Sentence Tokenizer](#b-legal-citation--decimal-protected-sentence-tokenizer)
   - [C. Heading Hierarchy & Context Window Extraction](#c-heading-hierarchy--context-window-extraction)
   - [D. High-Throughput Batch Vector Embedding Engine](#d-high-throughput-batch-vector-embedding-engine)
   - [E. Parallel Async Sentence Processing & Dictionary Extraction](#e-parallel-async-sentence-processing--dictionary-extraction)
   - [F. Multi-Tier Retrieval & Synthesis Workflow (`xray.py`)](#f-multi-tier-retrieval--synthesis-workflow-xraypy)
   - [G. Subject-Specific Expert Configurations & LLM Prompts](#g-subject-specific-expert-configurations--llm-prompts)
   - [H. Resilient Schema Normalization & Zero-Failure Guarantee](#h-resilient-schema-normalization--zero-failure-guarantee)
   - [I. Admin Background Ingestion Worker (`ingest_worker.py`)](#i-admin-background-ingestion-worker-ingest_workerpy)
9. [Serverless Cloud Functions Storage Worker (`xrayAgentWorker.js`)](#9-serverless-cloud-functions-storage-worker-xrayagentworkerjs)
   - [A. Storage Finalization Trigger & Job Identification](#a-storage-finalization-trigger--job-identification)
   - [B. PDF Page Range Slicing via `pdf-lib`](#b-pdf-page-range-slicing-via-pdf-lib)
   - [C. Multi-Level Extraction Fallback Chain (pdf2json -> Gemini File API -> OpenRouter)](#c-multi-level-extraction-fallback-chain-pdf2json---gemini-file-api---openrouter)
   - [D. Pinecone RAG Context Retrieval & 5-Field Synthesis](#d-pinecone-rag-context-retrieval--5-field-synthesis)
   - [E. Cache Ingestion & Firestore Status Telemetry](#e-cache-ingestion--firestore-status-telemetry)
10. [Mobile Application Active Synchronization (`Mobile_App`)](#10-mobile-application-active-synchronization-mobile_app)
    - [A. Document Picker & Image Intake](#a-document-picker--image-intake)
    - [B. Continuous Time-Calibrated Progress Simulation](#b-continuous-time-calibrated-progress-simulation)
    - [C. Cross-Platform Active Session Synchronization](#c-cross-platform-active-session-synchronization)
    - [D. Mobile Broadsheet Markdown Canvas & Highlight Modals](#d-mobile-broadsheet-markdown-canvas--highlight-modals)
11. [Database Schemas, Vector Stores & Data Structures](#11-database-schemas-vector-stores--data-structures)
    - [A. Firestore Schemas](#a-firestore-schemas)
    - [B. Pinecone Vector Indexes & Namespaces](#b-pinecone-vector-indexes--namespaces)
    - [C. Supabase / PostgreSQL Schema & Native Vector Functions](#c-supabase--postgresql-schema--native-vector-functions)
    - [D. TypeScript Data Interfaces & Python Pydantic Schemas](#d-typescript-data-interfaces--python-pydantic-schemas)
12. [Multi-Tier Caching Matrix & Performance Budgets](#12-multi-tier-caching-matrix--performance-budgets)
13. [Credit Economics, Quotas & Error Resilience](#13-credit-economics-quotas--error-resilience)
14. [Verification, Testing Protocols & Diagnostic Scripts](#14-verification-testing-protocols--diagnostic-scripts)

---

## 1. Executive System Overview & Pedagogical Mission

The **X-Ray Reading Engine** (and its companion **X-Ray Matrix Library**) is PrepAssist's signature pedagogical breakthrough engineered specifically for aspirants preparing for the **UPSC Civil Services Examination (CSE)** (Preliminary, Main Examination, and Personality Test).

```
+───────────────────────────────────────────────────────────────────────────────────+
│                            THE FUNDAMENTAL UPSC HURDLE                            │
+───────────────────────────────────────────────────────────────────────────────────+
│ 1. Static-Dynamic Disconnect: Aspirants read standard textbooks (Laxmikanth,      │
│    Ramesh Singh, NCERT, Shankar IAS) without understanding how static doctrines   │
│    connect to contemporary Supreme Court rulings, government schemes, or PIB.     │
│ 2. Cognitive Overload in News: Reading dense editorials (The Hindu, Indian        │
│    Express) assumes prior domain knowledge of statutory acts, commissions,        │
│    and constitutional articles.                                                   │
│ 3. Passive Highlighting Syndrome: Aspirants highlight entire textbook pages in     │
│    solid neon colors without active recall, conceptual breakdown, or testing.     │
+───────────────────────────────────────────────────────────────────────────────────+
                                         │
                                         ▼
+───────────────────────────────────────────────────────────────────────────────────+
│                              THE X-RAY SOLUTION                                   │
+───────────────────────────────────────────────────────────────────────────────────+
│ • 75%+ Native Typography: Clean, distraction-free broadsheet reading experience.   │
│ • ~20% Key Insight Yellow Highlights: Spotlight core high-yield exam sentences.   │
│ • Blue / Cyan Statutory Highlights: Single-word constitutional & technical terms.  │
│ • 5-Layer UPSC Modal: Context Depth, Statics, Prelims MCQs, Current Affairs, Refs │
│ • Instant Active Recall: Interactive statement-based MCQs with live validation.   │
│ • Dual-Grounded RAG: Blends pre-indexed textbook vectors with fresh AI synthesis. │
│ • Bidirectional Sync: Web and Mobile stay perfectly aligned in real-time.         │
+───────────────────────────────────────────────────────────────────────────────────+
```

### Core Pedagogical Pillars
1. **Preserve Native Readability:** The engine strictly enforces that over 75% of extracted text remains unadorned. Over-highlighting is treated as an anti-pattern.
2. **Selective Conceptual Density:** Sentences are highlighted in amber yellow (~20% budget) based on conceptual density and exam yield.
3. **Statutory Entity Highlighting:** Critical legal, institutional, and domain vocabulary terms are highlighted in cyan blue (strictly single-word terms) with instant 1-sentence dictionary definitions.
4. **Active Recall Testing:** Every yellow sentence automatically generates an interactive UPSC statement-based Prelims MCQ with instant option validation and detailed explanations.
5. **Dual-Grounded Retrieval:** Integrates private vector textbooks in Pinecone (`reference-materials` index, 3072 dimensions) with dynamic Gemini 2.5 Flash synthesis.

---

## 2. End-to-End System Topologies & Sequence Flows

### A. High-Level Multi-Tier Architecture Diagram

```mermaid
flowchart TD
    subgraph ClientPresentation ["1. Client Presentation Layer"]
        WebReader["Next.js 15 Web Reader<br/><code>/xray-reader/[subject]</code>"]
        AdminCommander["Admin Matrix Commander<br/><code>/admin/xray-library</code>"]
        MobileApp["React Native Mobile Client<br/><code>screens/xray.tsx</code>"]
        CanvasEngine["Broadsheet Canvas<br/><code>PdfHighlightCanvas.tsx</code>"]
        XrayModal["5-Tab UPSC Modal/Drawer<br/><code>XrayDrawer.tsx</code>"]
        MCQCard["Interactive MCQ Engine<br/><code>InteractiveMCQList.tsx</code>"]
    end

    subgraph BFFRoutes ["2. Next.js 15 App Router BFF Layer"]
        BFFProcess["POST /api/xray-process-file<br/>(15-min Proxy)"]
        BFFQuery["POST /api/xray-query<br/>(2-hr In-Memory Cache)"]
        BFFAdminIngest["POST /api/admin/xray-ingest<br/>(Admin Vectorizer)"]
        BFFAdminParse["POST /api/admin/xray-pdf-parse<br/>(Admin Parse Proxy)"]
    end

    subgraph ExtractorService ["3. Python FastAPI Extractor (Cloud Run: asia-south1)"]
        FastAPIProcess["POST /xray/process-file"]
        FastAPIQuery["POST /xray/query"]
        FastAPIIngest["POST /admin/xray-ingest-job"]
        CleanTokenize["15-Stage Sanitizer & Legal Tokenizer"]
        BatchEmbed["Batch Vector Embedder (Single Call)"]
        SemanticCache["Pinecone Semantic Cache (Cosine >= 0.92)"]
        RerankFilter["Reranker (Score >= 0.70)"]
        GeminiSynth["Gemini 2.5 Flash Synthesis"]
    end

    subgraph ServerlessWorker ["4. Firebase Cloud Functions v2 Worker"]
        CFWorker["xrayAgentWorker.js<br/>(Storage onObjectFinalized)"]
        PdfLibSlicer["pdf-lib Page Range Slicer"]
        OcrChain["pdf2json -> Gemini File API -> OpenRouter"]
    end

    subgraph DataPersistence ["5. Data Persistence & Vector Stores"]
        FirestoreHistory[("Firestore: users/{uid}/xray_history")]
        FirestoreSession[("Firestore: users/{uid}/xray_active_session/{subject}")]
        FirestoreAdminJobs[("Firestore: admin_jobs/{jobId}")]
        FirestoreCache[("Firestore: xray_cache/{md5Hash}")]
        CloudStorage[("Cloud Storage: admin_jobs/*.pdf, xray-uploads/*")]
        PineconeStore[("Pinecone: reference-materials (3072-dim)")]
    end

    WebReader --> BFFProcess & BFFQuery
    AdminCommander --> BFFAdminIngest & BFFAdminParse & CloudStorage
    MobileApp --> FastAPIProcess
    BFFProcess --> FastAPIProcess
    BFFQuery --> FastAPIQuery

    FastAPIProcess --> CleanTokenize --> BatchEmbed --> SemanticCache --> RerankFilter --> GeminiSynth
    FastAPIQuery --> BatchEmbed --> SemanticCache --> RerankFilter --> GeminiSynth
    FastAPIIngest --> CleanTokenize --> BatchEmbed --> PineconeStore

    CFWorker --> PdfLibSlicer --> OcrChain --> BatchEmbed --> GeminiSynth
    CloudStorage -.->|triggers| CFWorker

    SemanticCache <--> PineconeStore
    RerankFilter <--> PineconeStore
    WebReader <--> FirestoreSession & FirestoreHistory
    MobileApp <--> FirestoreSession & FirestoreHistory
    AdminCommander <--> FirestoreAdminJobs
    CFWorker <--> FirestoreCache
```

---

### B. Student Document Processing Sequence (`/xray/process-file`)

```mermaid
sequenceDiagram
    autonumber
    actor Student as UPSC Aspirant
    participant UI as Web Reader (/xray-reader/[subject])
    participant Credit as Credits Ledger (deductCredit)
    participant ClientCache as Client SWR (CacheManager)
    participant Extractor as Extractor Microservice (/xray/process-file)
    participant DiskCache as Server SHA-256 Disk Cache
    participant Embedder as Embedding Service (embed_batch_xray)
    participant Pinecone as Pinecone Vector Index
    participant LLM as Google Gemini 2.5 Flash
    participant Firestore as Firestore (xray_history & session)

    Student->>UI: Selects/Drops PDF (<=100MB) or Image (.jpg, .png)
    alt PDF file
        UI->>UI: Displays Page Range Target Modal ("5-7", "10", or blank)
    else Image file
        UI->>UI: Compresses image via browser-image-compression (maxSizeMB: 1, 1920px)
    end
    Student->>UI: Clicks "Execute Analysis"
    
    UI->>ClientCache: Check file key xray_file_web_analysis_{userId}_{name}_{size}_{subject}
    alt Client SWR Hit (with valid blue highlights)
        ClientCache-->>UI: Return cached ParsedXrayPayload (0 Credits consumed)
        UI-->>Student: Instant render broadsheet canvas
    else Fresh Analysis Required
        UI->>Credit: Atomic Firestore Transaction: deductCredit(userId, 5, ...)
        alt Insufficient Balance
            Credit-->>UI: Throw INSUFFICIENT_CREDITS
            UI-->>Student: Display Billing / Recharge Alert
        else Balance Deducted
            UI->>Extractor: POST Multipart Form (file, subject, force_refresh="true")
            Extractor->>Extractor: Compute SHA-256 Hash of File Binary
            
            alt Server Disk Cache Hit & Valid
                DiskCache-->>Extractor: Read cached JSON payload
            else Fresh Extraction Required
                Extractor->>Extractor: Run extraction (PyMuPDF / PaddleOCR / Mammoth)
                Extractor->>Extractor: Strip newspaper mastheads, date lines & metadata
                Extractor->>Extractor: Tokenize into clean sentences with legal protection
                Extractor->>Extractor: Calculate 20% Yellow Budget & Single-Word Blue Budget
                
                par Batch Embedding & Retrieval
                    Extractor->>Embedder: Batch embed all yellow queries in 1 call (3072 dims)
                    loop For each Yellow Query
                        Extractor->>Pinecone: Query top 10 vectors (subject filter)
                        Extractor->>Extractor: Rerank & apply strict score >= 0.70 threshold
                    end
                and Dictionary Extraction
                    Extractor->>LLM: Generate document title & single-word vocabulary
                end
                
                loop For Each Yellow Sentence (Semaphore = 5)
                    Extractor->>LLM: Synthesize 5-Layer Breakdown (Gemini 2.5 Flash)
                end
                
                Extractor->>DiskCache: Atomically write xray_{hash}_{subject}.json (via tmp + os.replace)
            end
            
            Extractor-->>UI: Return ParsedXrayPayload JSON
            UI->>ClientCache: Write payload to local SWR cache (7-day TTL)
            UI->>Firestore: Append to users/{uid}/xray_history
            UI->>Firestore: Set users/{uid}/xray_active_session/{subject}
            UI-->>Student: Render Broadsheet Canvas with animated scroll to sheet
        end
    end
```

---

### C. Real-Time On-Demand Sentence Query Sequence (`/xray/query`)

```mermaid
sequenceDiagram
    autonumber
    actor Student as UPSC Aspirant
    participant Canvas as Broadsheet Canvas (PdfHighlightCanvas)
    participant Page as Web Page State Controller
    participant BFF as Next.js Route (/api/xray-query)
    participant KVCache as In-Memory BFF Cache (2hr TTL)
    participant Extractor as Extractor (/xray/query)
    participant ExtractorKV as Extractor Memory Cache (24hr TTL)
    participant SemCache as Pinecone Semantic Cache (0.92 Cosine)
    participant Pinecone as Pinecone Vector Store
    participant LLM as Google Gemini 2.5 Flash
    participant Firestore as Firestore (xray_active_session)

    Student->>Canvas: Clicks yellow insight or custom sentence
    Canvas->>Page: Trigger onSentenceClick(sentObj)
    Page->>Page: Open UPSC Sentence Modal (activeSubTab = "DEPTH")
    Page->>Firestore: Update activeSentence in active session
    
    alt Payload already pre-computed in batch
        Page-->>Student: Instant zero-latency render of 5-tab analysis
    else Missing Payload (On-Demand Query Trigger)
        Page->>Page: Set isSentenceLoading = true
        Page->>Page: Extract sliding context window (7 sentences) + section heading
        Page->>BFF: POST { sentence, subject, local_context, section_heading }
        
        BFF->>KVCache: Check SHA-256 normalized hash key
        alt BFF In-Memory Cache Hit
            KVCache-->>BFF: Return cached payload (X-Cache: HIT)
        else BFF Cache Miss
            BFF->>Extractor: Forward POST /xray/query (45s timeout)
            
            Extractor->>ExtractorKV: Check exact in-memory sentence key
            alt Extractor KV Hit
                ExtractorKV-->>Extractor: Return cached payload (0ms)
            else Extractor KV Miss
                Extractor->>Extractor: Compute 3072-dim contextualized embedding
                Extractor->>SemCache: Query Pinecone semantic cache namespace
                alt Semantic Cache Hit (Similarity >= 0.92)
                    SemCache-->>Extractor: Return matching result (0ms LLM overhead)
                    Extractor->>ExtractorKV: Cache result for exact repeat clicks
                else Semantic Cache Miss
                    Extractor->>Pinecone: Query top 10 vectors from reference-materials
                    Extractor->>Extractor: Rerank & apply score >= 0.70 threshold
                    Extractor->>LLM: Synthesize 5 fields with subject specialist prompt
                    Extractor->>ExtractorKV: Store result in exact KV cache
                    Extractor->>SemCache: Store result in Pinecone semantic cache (7-day TTL)
                end
            end
            
            Extractor-->>BFF: Return 5-dimensional breakdown payload
            BFF->>KVCache: Store in BFF cache (evict oldest 20% if >2500 entries)
        end
        
        BFF-->>Page: Return JSON payload
        Page->>Page: Update sentence in state & set isSentenceLoading = false
        Page->>Firestore: Write updated activeSentence to active session
        Page-->>Student: Display complete 5-layer analysis with interactive MCQ
    end
```

---

### D. Cross-Device Real-Time Active Session Synchronization Flow

```mermaid
sequenceDiagram
    autonumber
    actor WebStudent as Student on Laptop (Web)
    actor MobileStudent as Student on Phone (Mobile)
    participant FS as Firestore: users/{uid}/xray_active_session/{subject}

    WebStudent->>FS: Analyzes document -> writes payload & documentTitle (updatedBy: "web")
    FS-->>MobileStudent: onSnapshot listener triggers
    MobileStudent->>MobileStudent: Automatically loads broadsheet canvas matching web session
    
    MobileStudent->>FS: Taps blue statutory word (e.g., "Article 280") -> writes activeWord
    FS-->>WebStudent: onSnapshot listener triggers
    WebStudent->>WebStudent: Automatically pops open UPSC Dictionary Modal for "Article 280"
    
    WebStudent->>FS: Clicks yellow insight sentence -> writes activeSentence & activeSubTab: "PRELIMS"
    FS-->>MobileStudent: onSnapshot listener triggers
    MobileStudent->>MobileStudent: Switches mobile modal to Prelims Tab with identical MCQ
    
    WebStudent->>FS: Clicks "Reset" -> writes payload: null
    FS-->>MobileStudent: onSnapshot listener triggers
    MobileStudent->>MobileStudent: Resets document canvas and clears modals
```

---

### E. Admin Large-Scale Textbook Ingestion Pipeline

```mermaid
sequenceDiagram
    autonumber
    actor Admin as Platform Admin / SME
    participant AdminUI as Library Commander (/admin/xray-library)
    participant Storage as Firebase Storage (admin_jobs/{jobId}.pdf)
    participant FS as Firestore (admin_jobs/{jobId})
    participant Extractor as Extractor (/admin/xray-ingest-job)
    participant Embedder as Embedding Service (embed_xray)
    participant Pinecone as Pinecone Vector Index (reference-materials)

    Admin->>AdminUI: Selects Subject (e.g., Polity) & Drops PDF Textbook (<=100MB)
    AdminUI->>AdminUI: Validates file size (throws alert if >100MB)
    AdminUI->>AdminUI: Generates random jobId UUID
    AdminUI->>Storage: uploadBytesResumable to admin_jobs/{jobId}.pdf (0% -> 20%)
    Storage-->>AdminUI: Upload complete
    
    AdminUI->>FS: Create tracker document { jobId, status: 'uploading', progress: 20, subject }
    AdminUI->>AdminUI: Start 3-second polling interval on admin_jobs/{jobId}
    AdminUI->>Extractor: POST /admin/xray-ingest-job { jobId, subject }
    
    Extractor->>Storage: Stream & download PDF binary to temp directory
    Extractor->>FS: Update status: 'extracting', progress: 20
    Extractor->>Extractor: Extract text via PyMuPDF (fallback to Gemini Vision)
    
    Extractor->>FS: Update status: 'chunking', progress: 40
    Extractor->>Extractor: Chunk text into 800-character semantic blocks (chunk_text)
    
    Extractor->>FS: Update status: 'embedding', progress: 50
    loop For each chunk (Batches of 100)
        Extractor->>Embedder: Generate 3072-dimensional vector embedding
        Extractor->>Pinecone: Upsert batch of 100 vectors with subject metadata
        Extractor->>FS: Update progress (50% -> 90%)
    end
    
    Extractor->>FS: Update status: 'completed', progress: 100
    Extractor->>Extractor: Clean up local temp file
    
    AdminUI->>AdminUI: Detects status === 'completed', clears poll interval
    AdminUI-->>Admin: Display "Automated Core Verification Complete! 100% Sequence Vectorized."
```

---

### F. Serverless Cloud Functions Storage Worker Flow

```mermaid
sequenceDiagram
    autonumber
    actor System as Cloud Storage Ingestion
    participant Worker as Cloud Function (xrayAgentWorker.js)
    participant Cache as Firestore (xray_cache)
    participant OCR as OCR Chain (pdf2json -> Gemini File API -> OpenRouter)
    participant Pinecone as Pinecone (reference-materials)
    participant LLM as Google Gemini 2.5 Flash
    participant Jobs as Firestore (xray_jobs)

    System->>Worker: onObjectFinalized event (path: xray-uploads/{uid}/{subject}/{jobId}.ext)
    Worker->>Worker: Parse custom metadata for pages parameter ("4-10", "5", etc.)
    Worker->>Worker: Download binary to os.tmpdir()
    
    alt PDF file & page filter present
        Worker->>Worker: Slice PDF using pdf-lib (slicePdf)
    end
    
    Worker->>Worker: Compute MD5 hash of buffer (key: {hash}_pages_{pages})
    Worker->>Cache: Check existing cache doc
    alt Cache Hit
        Cache-->>Worker: Return pre-computed results
        Worker->>Jobs: Set status: "COMPLETE", results: payload
        Worker->>System: Delete uploaded storage file
    else Cache Miss
        Worker->>OCR: Attempt 1: pdf2json text extraction
        alt pdf2json text < 100 chars
            Worker->>OCR: Attempt 2: Gemini File API upload & Gemini 2.5 Flash transcribe
            alt Gemini failed or < 50 chars
                Worker->>OCR: Attempt 3: OpenRouter gpt-4o-mini vision fallback
            end
        end
        
        Worker->>Worker: Embed first 500 chars (3072 dims via gemini-embedding-2)
        Worker->>Pinecone: Query top 3 matches for RAG context
        Worker->>LLM: Generate structured JSON schema (dictionary + sentences with 5 fields)
        alt Gemini synthesis failed
            Worker->>OCR: Fallback synthesis via OpenRouter gpt-4o-mini
        end
        
        Worker->>Cache: Save payload to xray_cache doc
        Worker->>Jobs: Set status: "COMPLETE", results: payload
        Worker->>System: Delete uploaded storage file
    end
```

---

## 3. The 5-Layer Dimensional Pedagogical Framework

When a student clicks any **yellow highlighted key insight sentence**, the X-Ray Drawer / Modal opens, presenting an exhaustive 5-dimensional breakdown tailored to the active UPSC paper:

| Layer / Tab | Technical Field Key | Pedagogical Mission & Academic Structure | Exemplary Breakdown (Polity / Heatwave Article) |
|---|---|---|---|
| **1. Context Depth** | `deep_dive` / `context_depth` | Explains the underlying governance mechanics, constitutional logic, statutory mandates, and institutional reasons behind the sentence. Synthesizes insights from verified syllabus notes and PrepAssist **Editorial Blogs** (`blogs` collection). | Explains Section 48 of the Disaster Management Act 2005, horizontal vs. vertical fiscal devolution, and why heatwaves require State Disaster Mitigation Fund (SDMF) allocations rather than State Disaster Response Fund (SDRF) relief funds. |
| **2. Subject Static Foundations** | `history` | Traces the static foundation back to standard textbooks (*Laxmikanth, NCERT, Ramesh Singh, G.C. Leong, Shankar IAS, Agrahari*), linking specific Constitutional Articles, Judicial Precedents, and Parliamentary Enactments. | Links to Article 280 (Finance Commission), 15th FC recommendations on disaster risk management formulas, and Sarkaria Commission guidelines on disaster grants-in-aid. |
| **3. Interactive Prelims MCQs** | `prelims_practice` | Tests active recall with an interactive 4-option statement question, instant green/red validation, and detailed explanations. | Statement 1: "SDRF is constituted under Section 48(1)(a) of DM Act." Statement 2: "Central share for general states is 90%." Which is/are correct? (Live option buttons with instant feedback). |
| **4. Real-Time Current Affairs** | `current_affairs` | Connects the static concept to live news from the **Daily Current Affairs Database** (The Hindu, Indian Express, PIB) and analytical commentary from **Editorial Blogs**, featuring visual provenance badges in the UI. | Links to recent IMD heatwave declarations, NDMA national heat action plans, and Ministry of Home Affairs circulars on state calamity notifications. |
| **5. Authoritative References** | `references` | Cites specific standard textbook chapters, government gazettes, and official reports with direct external citation links. | 1. *Indian Polity* by M. Laxmikanth (Chapter: Finance Commission)<br/>2. *NDMA National Guidelines on Heatwave Management (2024)* |

---

## 4. Universal Highlighting Engine & Mathematical Budgets

### A. The 75%+ Plain Text Readability Law
To prevent cognitive fatigue and maintain the visual elegance of reading a physical broadsheet textbook, the engine strictly enforces that **at least 75% of the extracted text remains unadorned plain text**. Over-highlighting is treated as a major anti-pattern.

### B. Yellow Highlights: High-Yield Key Insight Sentences (~20% Budget)
Yellow highlights identify sentences with the highest conceptual density and exam utility:

```python
# Extractor/app/api/xray.py (Lines 354-363)
if total_substantive >= 5:
    # 20% of content, minimum 5, maximum 25
    yellow_budget = min(max(5, int(total_substantive * 0.20)), min(25, total_substantive))
    blue_budget = min(max(5, int(yellow_budget * 0.80)), yellow_budget)
elif total_substantive > 1:
    yellow_budget = total_substantive
    blue_budget = min(yellow_budget, max(1, total_substantive))
else:
    yellow_budget = total_substantive
    blue_budget = 1
```

- **Distribution Algorithm:** Calculated using a uniform step `step = total_substantive / yellow_budget`, ensuring key insights are evenly spaced across the beginning, middle, and end of the document.
- **Collision Backfilling:** If index rounding causes duplicate indices, the algorithm scans substantive sentences sequentially to ensure exactly `yellow_budget` distinct sentences are highlighted.

### C. Blue / Cyan Highlights: UPSC Entity Dictionary Terms
Blue highlights identify critical statutory terms, constitutional provisions, legal doctrines, and technical jargon:
- **Strict Single-Word Rule:** Only single-word terms (e.g., `moratorium`, `sovereignty`, `disinvestment`, `prerogative`, `contempt`) are extracted to avoid awkward line-wrapping phrases.
- **Budget Rule:** `blue_budget` is strictly less than or equal to `yellow_budget` (`blue_budget <= yellow_budget`), with a minimum of 5 (when content >= 5) and maximum of 20.

### D. The Strict Highlight Hierarchy Law
To preserve aesthetic hierarchy:
$$\text{Yellow Highlights Count} \ge \text{Blue Highlights Count}$$
The number of blue highlights can never exceed the number of yellow highlights across any document.

### E. Sentence Scoring Algorithm & Spokesperson Filtering
Located in [`PdfHighlightCanvas.tsx`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/components/xray/PdfHighlightCanvas.tsx):

```typescript
function scoreSentenceForUPSCInsight(s: string): number {
  const clean = s.trim();
  if (clean.length < 30 || clean.length > 350) return -100;
  if (/^#{1,6}\s+/.test(clean)) return -100;
  if (clean === clean.toUpperCase() && clean.length < 120) return -100;
  if (!/[.!?]["'”’\)]*$/.test(clean)) return -50;

  // Heavily penalize spokesperson / manager quotes
  if (/,\s*(?:GM|MD|Director|CEO|COO|Chairman|Spokesperson|Spokesman|Correspondent|Reporter|Secretary|Minister|Officer)\b/i.test(clean)) return -80;
  if (/\b(?:said|stated|told|claimed)\s+(?:Mr\.|Ms\.|the|officials|reporters|[A-Z][a-z]+)/i.test(clean)) return -60;

  let score = 0;
  const indicators = [
    /\b(?:positioning|inbound|footfalls|growth|segments?|initiatives?|tourism|industry|foreign|clients?|properties|occupancy|domestic|international|economy|policy|statutory|ecosystem|biodiversity|reforms?|investment|expenditure|revenue|deficit|constitutional|governance|mandate|framework|infrastructure|allocation|mechanism|commission|resolution|guidelines|provisions?)\b/gi,
    /\b(?:\d+%(?:\s+growth|\s+average|\s+occupancy|\s+devolution)?|crore|billion|million)\b/gi
  ];

  indicators.forEach(rx => {
    const matches = clean.match(rx);
    if (matches) score += matches.length * 15;
  });

  if (clean.length >= 60 && clean.length <= 220) score += 20;
  return score;
}
```

- **Spokesperson Detection (`isSpokesPerson`):** Discards corporate attributions (e.g. `", MD at Broadridge"` or `"said Mr. Sharma"`), prioritizing policy and institutional statements.

### F. Global First-Occurrence Term Tokenizer & Collision Resolver
To prevent visual clutter, terms are highlighted **only once across the entire document**:

```typescript
// 1. Inject Yellow Marks into Body Paragraphs first
activeYellows.forEach((yh) => {
  const regex = makeFlexibleSentenceRegex(yh);
  if (regex.test(processedBlock)) {
    processedBlock = processedBlock.replace(regex, `<mark class="yellow-insight" data-sentence="${encodeURIComponent(yh)}">$1</mark>`);
  }
});

// 2. Inject Blue Marks strictly outside yellow marks
const parts = block.split(/(<mark class="yellow-insight" data-sentence="[^"]*">[\s\S]*?<\/mark>)/);
const finalParts = parts.map(part => {
  if (part.startsWith("<mark")) return part; // protected yellow block
  return part.replace(blueRegex, (match) => {
    if (seenBlue.size >= maxBlueAllowed) return match;
    const lower = match.toLowerCase();
    if (STOP_WORDS.has(lower) || seenBlue.has(lower)) return match;
    seenBlue.add(lower);
    return `<mark class="blue-term" data-term="${encodeURIComponent(match)}">${match}</mark>`;
  });
});
```

- **Heading & Byline Protection:** Headings (`#`, `##`), table rows (`|`), all-caps headlines, news wire stamps (`PTI`, `Express News Service`), and author byline blocks are completely protected from receiving yellow or blue marks.

### G. 15-Stage OCR Sanitization & Markdown Hygiene Engine
Located in [`Website/src/lib/normalize-content.ts`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/lib/normalize-content.ts) under `sanitizeXrayMarkdown(content)`:

1. **Unescape JSON Sequences:** Converts literal `\n`, `\t`, `\r` escapes from double-serialized JSON.
2. **HTML Tag Conversion:** Converts `<li>`, `<b>`, `<ul>`, `<div>` tags into Markdown equivalents.
3. **Single-Letter Artifact Removal:** Strips isolated single letters (e.g., lone `"n"` or `"p"` margin notes).
4. **Page Number Stripping:** Removes standalone page numbers (e.g., `"33"`, `"p. 42"`).
5. **Empty Heading Cleanup:** Eradicates solitary `#` or `##` markers on blank lines.
6. **OCR Hyphenation Concatenation:** Merges hyphenated line breaks (`offi-\ncer` $\rightarrow$ `officer`).
7. **Vision Preamble Removal:** Strips conversational hallucination preambles (e.g., *"Here's the text from the image transcribed into Markdown:"*).
8. **Module Banner Cleanup:** Strips redundant duplicate `# CHAPTER` or `# MODULE` banners.
9. **Code Block Neutralization:** Strips leading 4+ spaces so paragraphs do not render as dark monospace code blocks.
10. **Hallucinated Tag Removal:** Removes rogue AI `<mark>` tags and headline markers like `--#`.
11. **Glued Heading Separation:** Fixes `word### HEADING` $\rightarrow$ `word\n\n### HEADING\n\n`.
12. **Micro-Heading Demotion:** Demotes `## 1.1 Title` $\rightarrow$ `### 1.1 Title` and `####` $\rightarrow$ `###`.
13. **Broken List Item Merging:** Converts `1.\nText` $\rightarrow$ `1. Text`.
14. **OCR Word Stuttering Removal:** Removes stuttered repetitions (e.g., `the the` $\rightarrow$ `the`).
15. **Paragraph Continuity Normalization:** Merges soft line breaks within paragraphs into single spaces while preserving lists, blockquotes, tables, headers, and code fences.

---

## 5. Frontend Client Architecture & State Logic (`Website`)

### A. Dynamic Routing & Subject State Isolation (`page.tsx`)
- **Route:** `/xray-reader/[subject]` (where `[subject]` $\in$ `polity`, `history`, `economy`, `geography`, `environment`, `science`).
- **Subject State Isolation Hook:**
```typescript
useEffect(() => {
  setParsedData(null);
  setSelectedFile(null);
  setFilePreview(null);
  setShowSuccess(false);
  setPageRangeInput("");
  setActiveSentence(null);
  setIsSentenceModalOpen(false);
  setActiveWord(null);
  setIsWordModalOpen(false);
  setIsSentenceLoading(false);
}, [subject]);
```
Whenever the student navigates between subject agents, all active states are cleared immediately to prevent stale overlays.

### B. State Hooks & In-Memory Store
| State Variable | Type | Purpose |
|---|---|---|
| `selectedFile` | `File \| null` | Active PDF or image file selected in the dropzone |
| `filePreview` | `string \| null` | Data URL preview for image uploads |
| `isUploading` | `boolean` | Uploading and matrix extraction progress state |
| `parsedData` | `ParsedXrayPayload \| null` | Full extracted document payload returned from Extractor |
| `isDrawerOpen` | `boolean` | Controls historical verification drawer |
| `history` | `any[]` | Array of historical documents loaded from Firestore |
| `showSuccess` | `boolean` | Banner display controller upon extraction completion |
| `isPageModalOpen` | `boolean` | Controls PDF page range specification modal |
| `pageRangeInput` | `string` | User input page range string (e.g., `"5-7"`, `"10"`) |
| `activeSentence` | `any \| null` | Currently opened yellow insight sentence object |
| `isSentenceModalOpen` | `boolean` | Controls 5-tab UPSC Sentence X-Ray Modal |
| `activeSubTab` | `"DEPTH" \| "HISTORY" \| "PRELIMS" \| "CURRENT" \| "REFERENCES"` | Current active tab in sentence modal |
| `isSentenceLoading` | `boolean` | Loading spinner for on-demand `/api/xray-query` retrieval |
| `activeWord` | `{ word: string; meaning: string } \| null` | Currently opened statutory term in dictionary modal |
| `isWordModalOpen` | `boolean` | Controls UPSC Entity Dictionary Modal |
| `sheetRef` | `RefObject<HTMLDivElement>` | DOM ref for auto-scrolling to extracted broadsheet canvas |

### C. File Upload Handler, Size Ceilings & Image Compression
1. **100MB PDF Limit:** Throws an architectural alert if `file.size > 100 * 1024 * 1024` to prevent HTTP 413 Gateway Crashes.
2. **Client-Side Image Compression:** Image uploads (`image/*`) are compressed using `browser-image-compression`:
   ```typescript
   const options = { maxSizeMB: 1, maxWidthOrHeight: 1920, useWebWorker: true };
   file = await imageCompression(file, options) as File;
   ```
3. **FileReader Preview:** Generates base64 data URL for instant image display in the preview card.

### D. Direct Extractor Invocation & Credit Ledger Integration
- **Credit Cost:** **5 AI Credits** deducted atomically via `deductCredit(userId, 5, "X-Ray Reading Analysis (...)")`.
- **SWR Cache Check:** Reads `xray_file_web_analysis_{userId}_{name}_{size}_{subject}`. If valid with `blue_highlights`, loads with **0 credits consumed**.
- **Direct Python Endpoint:** Uses `${getExtractorApiUrl()}/xray/process-file` with multipart form data and authorization token.

### E. Interactive Broadsheet Sheet Canvas (`PdfHighlightCanvas.tsx`)
Renders extracted text as a newspaper broadsheet canvas using `react-markdown` with `rehype-raw`:
- **Yellow Insights:** Rendered as `<span class="bg-amber-200/80 cursor-pointer hover:bg-amber-300">`. Clicking triggers `onSentenceClick(sObj)`.
- **Blue Statutory Terms:** Rendered as `<span class="bg-sky-200 text-sky-950 border-b border-sky-400 hover:bg-sky-300 font-semibold cursor-pointer">`. Clicking triggers `onWordClick({ word, meaning })`.
- **External Links:** Rendered with `ExternalLink` icon and open in new tabs (`target="_blank" rel="noopener noreferrer"`).

### F. 5-Tab UPSC Sentence X-Ray Modal & On-Demand RAG Router
- **Active Sub-Tabs:** `DEPTH`, `HISTORY`, `PRELIMS`, `CURRENT`, `REFERENCES`.
- **Dynamic Subject Tab Labels:**
  - Polity: *Polity Static* (`BookOpen` icon)
  - Economy: *Economy Static* (`TrendingUp` icon)
  - Geography: *Geography Static* (`Globe` icon)
  - Environment: *Environment Static* (`Leaf` icon)
  - Science: *Science Static* (`Cpu` icon)
  - Default: *History* (`History` icon)
- **On-Demand RAG Query Trigger:** If a clicked sentence was not pre-computed in batch (`!p.deep_dive && !p.context_depth`), it extracts a 7-sentence sliding context window + section heading and posts to `/api/xray-query`.
- **Real-Time Active Session Sync:** State changes update `users/{uid}/xray_active_session/{subject}` with `updatedBy: "web"`.

### G. Interactive MCQ Component (`InteractiveMCQList.tsx` & `SingleMCQCard`)
- **Structured JSON Parsing:** Handles arrays of `{ question, options, answer, explanation }` or objects with `.questions`.
- **Fallback Regex Parser:** Splits raw AI text into questions by `Q1.`, `1.`, `(a)`, `Answer:`, `Explanation:`.
- **SingleMCQCard Features:**
  - Clickable question header with `ChevronDown` expand/collapse toggle.
  - Interactive option buttons sorted alphabetically (A, B, C, D).
  - Normal style: slate border. Selected style: indigo ring. Correct style: emerald green ring. Incorrect style: rose red ring.
  - "Reveal Correct Answer & Explanation" button.
  - Detailed UPSC explanation card.

### H. UPSC Entity Dictionary Modal
Pops up when clicking any cyan blue term:
- Term title in bold text.
- 1-sentence UPSC definition in the context of the active subject.
- Close button and backdrop dismiss.

### I. Historical Synthesis Cache Grid
Displays up to 4 recent document models from `users/{uid}/xray_history`:
- Filters out errors and fallbacks.
- Badges: Creation date, Library Match vs Deep AI Synthesis, Key Insights count badge, Dictionary Terms count badge.
- Clicking any card re-launches the full interactive broadsheet canvas with zero latency.

---

## 6. Administrative Matrix Commander (`Website/src/app/admin/xray-library`)

### A. Dual Node Ingestor Engine Overview
The Admin Library Commander allows platform admins and subject matter experts to vectorize standard textbooks directly into the Pinecone `reference-materials` index:

```
+─────────────────────────────────────────────────────────────────────────────────+
│                        ADMIN MATRIX COMMANDER INTERFACE                         │
+─────────────────────────────────────────────────────────────────────────────────+
│  Subject Selector: [ Polity Hub | History Hub | Economy Hub | Geography Hub ]   │
+─────────────────────────────────────────────────────────────────────────────────+
│  MODE 1: Massive PDF Uploader          │  MODE 2: Quick Paste Interface         │
│  - Drop complete chapters (<= 100MB)   │  - Direct raw text / note paste        │
│  - Cloud Storage: admin_jobs/{jobId}   │  - Direct /api/admin/xray-ingest route │
│  - 5-stage progress telemetry (0-100%) │  - Instant 3072-dim vector generation │
│  - Ingests into Pinecone subject array │  - Writes to reference-materials index │
+─────────────────────────────────────────────────────────────────────────────────+
```

### B. Mode 1: Quick Paste Interface (`/api/admin/xray-ingest`)
- Requires Firebase Admin ID Token (`role === "admin"`).
- Minimum text length: 20 characters.
- Vector generation: `generateUPSCIdentity(text)` using `gemini-embedding-2` (3072 dimensions).
- Upserts directly into Pinecone index `reference-materials` with metadata `{ content, subject, timestamp, type: 'reference_material' }`.

### C. Mode 2: Massive PDF Ingestion Pipeline (`/admin/xray-ingest-job`)
- Uploads PDF to Firebase Storage `admin_jobs/{jobId}.pdf` (0% - 20% upload progress).
- Creates Firestore tracker document `admin_jobs/{jobId}`.
- Initiates 3-second polling interval on `admin_jobs/{jobId}`.
- Triggers Python backend worker via `POST /admin/xray-ingest-job`.
- **Telemetry Stages:**
  - `uploading` (20%): File upload complete.
  - `extracting` (20%): Native PyMuPDF structural layout extraction (Gemini Vision fallback).
  - `chunking` (40%): Fractures text into 800-character semantic blocks via `chunk_text`.
  - `embedding` (50%): Vectorization with `gemini-embedding-2` (3072 dims).
  - `pinecone_upsert` (50% - 90%): Ingestion into Pinecone in batches of 100 vectors.
  - `completed` (100%): Final verification.

### D. Admin Flash PDF Parser Route (`/api/admin/xray-pdf-parse`)
- Admin proxy to Extractor `/admin/xray-pdf-parse`.
- Uses PyMuPDF fast text extraction with Gemini Vision OCR fallback for scanned/rasterized documents.

---

## 7. Next.js 15 Backend-for-Frontend (BFF) API Routes

### A. Document Processing Proxy Route (`/api/xray-process-file`)
Located in [`Website/src/app/api/xray-process-file/route.ts`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/app/api/xray-process-file/route.ts):
- `export const maxDuration = 900;` (15-minute execution limit).
- `AbortController` with 900,000ms timeout.
- Forwards multipart form data to `${getExtractorApiUrl()}/xray/process-file`.

### B. Sentence Query Cache & Proxy Route (`/api/xray-query`)
Located in [`Website/src/app/api/xray-query/route.ts`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/app/api/xray-query/route.ts):
- In-memory Key-Value Cache: `xrayKVCache = new Map<string, XRayKVCacheEntry>()`.
- TTL: 2 hours (`CACHE_TTL_MS = 2 * 60 * 60 * 1000`).
- Maximum capacity: 2500 entries (`MAX_CACHE_ENTRIES = 2500`). When exceeded, evicts the oldest 20% entries.
- SHA-256 Cache Key Calculation:
  ```typescript
  function computeXRayKVKey(sentence: string, subject?: string | null, sectionHeading?: string | null, localContext?: string | null): string {
    const cleanSentence = String(sentence || '').trim().toLowerCase();
    const cleanSubject = String(subject || 'general').trim().toLowerCase();
    const cleanHeading = String(sectionHeading || '').trim().toLowerCase();
    const cleanContext = String(localContext || '').substring(0, 120).trim().toLowerCase();
    const norm = `${cleanSubject}:${cleanHeading}:${cleanContext}:${cleanSentence}`;
    return crypto.createHash('sha256').update(norm).digest('hex');
  }
  ```
- Response headers: `X-Cache: HIT / MISS`, `X-Cache-TTL`.
- Proxy timeout: `AbortController` with 45-second timeout.

### C. Admin Ingestion API Route (`/api/admin/xray-ingest`)
Located in [`Website/src/app/api/admin/xray-ingest/route.ts`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/app/api/admin/xray-ingest/route.ts):
- Authenticates caller via `adminAuth.verifyIdToken(token)`.
- Enforces role verification (`role === "admin"`).
- Minimum character validation (20+ chars).
- Generates 3072-dim vector via `generateUPSCIdentity(text)`.
- Upserts to Pinecone index `reference-materials`.

### D. Admin PDF Parsing Route (`/api/admin/xray-pdf-parse`)
Located in [`Website/src/app/api/admin/xray-pdf-parse/route.ts`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/src/app/api/admin/xray-pdf-parse/route.ts):
- `export const maxDuration = 60;`.
- Forwards uploaded PDF file to Extractor `/admin/xray-pdf-parse`.

---

## 8. Backend Extractor Microservice (`Extractor`)

### A. Masthead, Metadata & Publication Noise Filtering
Located in [`Extractor/app/api/xray.py`](file:///Users/xrmarketing/Desktop/prepassist/Extractor/app/api/xray.py):
- `is_metadata_or_masthead(text)` detects and strips:
  - Page numbers (`Page 1 of 24`, `P11`, `1 of 12`, `02`).
  - Standalone publication date stamps (`Saturday, September 28, 2026`).
  - Copyright notices (`Printed and published by`, `All rights reserved`, `epaper.`).
  - Major newspaper headers (*Hindustan Times, Times of India, The Hindu, Indian Express, Livemint, Dainik Bhaskar, etc.*).
  - Volume/Issue tokens (`VOL. CLXXXVI`, `RNI No. 504/57`, `Regd. No. DL-33004`).
  - Financial market ticker bars (`SENSEX: 36,594 NIFTY: 10,768 BRENT: $41.89`).
- `strip_masthead_lines(text)` strips noise line-by-line.
- `deduplicate_paragraphs(text)` eliminates OCR repetition loops using normalized alphanumeric 80-character keys.

### B. Legal Citation & Decimal-Protected Sentence Tokenizer
Located in `split_into_clean_sentences(text)`:
1. Strips image markdown tags (`![caption](url)`).
2. Fixes glued headers (`word### HEADING` $\rightarrow$ `word\n\n### HEADING\n\n`).
3. Fixes OCR hyphenated breaks (`offi-\ncer` $\rightarrow$ `officer`).
4. Protects uppercase initials: `\b([A-Z])\.` $\rightarrow$ `\1___DOT___`.
5. Protects UPSC and legal abbreviations: `Dr.`, `Mr.`, `Govt.`, `Art.`, `Sec.`, `vs.`, `e.g.`, `i.e.`, `Vol.`, `pp.`, `para.`, `cl.`.
6. Protects decimals and percentages: `(\d+)\.(\d+)` $\rightarrow$ `\1___DECIMAL___\2` (e.g. `41.5%`, `3.14`, `2.5 lakh`).
7. Splits on terminal punctuation (`.`, `!`, `?`) followed by space or on paragraph boundaries (`\n\n+`).
8. Restores protected tokens and discards fragments shorter than 15 characters.

### C. Heading Hierarchy & Context Window Extraction
- `find_nearest_heading(sentences, idx)`: Scans backwards up to 3 sentences to locate chapter/section headers.
- Context window construction: Takes 3 sentences before + 4 sentences after (7 sentences) to provide local in-document context.

### D. High-Throughput Batch Vector Embedding Engine
Instead of executing $N$ individual network requests for $N$ yellow insight sentences, `Extractor/app/api/xray.py` embeds **all yellow sentences in a single batch call**:

```python
batch_vectors = await asyncio.to_thread(embedding_service.embed_batch_xray, embedding_queries)
```

- **Performance Gain:** Cuts embedding latency from ~4,500ms down to ~350ms.
- **Model:** `models/gemini-embedding-2` configured with `output_dimensionality: 3072`.
- **Fallback:** OpenRouter `text-embedding-3-large` (3072 dims).

### E. Parallel Async Sentence Processing & Dictionary Extraction
- Sentences processed concurrently using `asyncio.Semaphore(5)`.
- Concurrent task execution: Runs sentence RAG synthesis and `extract_dictionary()` simultaneously via `asyncio.gather`.
- **Dictionary Extraction Prompt:** Forces Gemini Flash to extract document title and single-word vocabulary with 1-sentence UPSC definitions.

### F. Multi-Tier Retrieval & Synthesis Workflow (`xray.py`)
Located in [`Extractor/app/workflows/xray.py`](file:///Users/xrmarketing/Desktop/prepassist/Extractor/app/workflows/xray.py):

```
┌─────────────────────────────────────────────────────────────┐
│  Tier 0: Exact In-Memory KV Cache Check (0ms latency)       │
└──────────────────────────────┬──────────────────────────────┘
                               │ Miss
┌──────────────────────────────▼──────────────────────────────┐
│  Tier 1: 3072-Dim Contextualized Vector Representation      │
└──────────────────────────────┬──────────────────────────────┘
                               │
┌──────────────────────────────▼──────────────────────────────┐
│  Tier 1.5: Pinecone Semantic Cache (Cosine >= 0.92)         │
│  Namespace: 'xray_semantic_cache' (0ms LLM overhead)        │
└──────────────────────────────┬──────────────────────────────┘
                               │ Miss
┌──────────────────────────────▼──────────────────────────────┐
│  Tier 2: Pinecone Vector Search (Top-10 Matches)            │
│  Index: 'reference-materials', Namespace: ''                │
└──────────────────────────────┬──────────────────────────────┘
                               │
┌──────────────────────────────▼──────────────────────────────┐
│  Tier 3: Reranker Filter (Score >= 0.70 Threshold)          │
└──────────────────────────────┬──────────────────────────────┘
                               │
┌──────────────────────────────▼──────────────────────────────┐
│  Tier 4: Dual-Context Builder (Local Window + Notes)        │
└──────────────────────────────┬──────────────────────────────┘
                               │
┌──────────────────────────────▼──────────────────────────────┐
│  Tier 5: Subject Specialist Prompt Configuration            │
└──────────────────────────────┬──────────────────────────────┘
                               │
┌──────────────────────────────▼──────────────────────────────┐
│  Tier 6: Gemini 2.5 Flash Synthesis (temperature: 0.1)      │
└──────────────────────────────┬──────────────────────────────┘
                               │
┌──────────────────────────────▼──────────────────────────────┐
│  Tier 7: JSON Normalization & MCQ Schema Validation         │
└──────────────────────────────┬──────────────────────────────┘
                               │
┌──────────────────────────────▼──────────────────────────────┐
│  Tier 8: Dual Cache Writeback (Exact KV + Semantic Cache)   │
└─────────────────────────────────────────────────────────────┘
```

### G. Subject-Specific Expert Configurations & LLM Prompts
Each UPSC discipline utilizes specialized syllabus lenses:

| Subject | Expert Role | Primary Syllabus Focus Lens | Standard Reference Authorities |
|---|---|---|---|
| **Polity** | Strict UPSC Polity & Constitutional Law Professor (GS-II) | Constitutional Articles, Statutory Acts (DM Act, RTI, RPA), Separation of Powers, Judicial Review | *Indian Polity* by M. Laxmikanth, D.D. Basu, 2nd ARC Reports |
| **Economy** | Strict UPSC Indian Economy Professor (GS-III) | Macroeconomics, Fiscal/Monetary Policies, Inflation Targeting, RBI Regulations, Budgetary Devolution | *Indian Economy* by Ramesh Singh / Sanjiv Verma, Economic Survey |
| **History** | Strict UPSC Heritage & History Professor (GS-I) | Historical Chronology, Colonial Acts (1858, 1909, 1919, 1935), Freedom Movement, Cultural Precedents | *India's Struggle for Independence* by Bipan Chandra, Spectrum |
| **Geography** | Strict UPSC Physical & Human Geography Professor (GS-I) | Spatial Mechanisms, Geomorphology, Climatology, Drainage Basins, IMD Phenomena | *Certificate Physical and Human Geography* by G.C. Leong, NCERT XI |
| **Environment** | Strict UPSC Ecology & Biodiversity Professor (GS-III) | Ecosystem Services, WPA 1972, EPA 1986, Ramsar/Tiger Reserves, IUCN Status, UNFCCC COP | *Environment* by Shankar IAS / PMF IAS, MoEFCC Reports |
| **Science** | Strict UPSC Science & Technology Professor (GS-III) | Space Missions (ISRO), Defense (DRDO), Biotech/CRISPR, AI & Quantum Missions | *Science and Technology* by Ravi P. Agrahari, NCERT IX-XII |

### H. Resilient Schema Normalization & Zero-Failure Guarantee
- **JSON Repair:** Parses output with `json_repair.loads()` to withstand malformed JSON.
- **Strict MCQ Normalization (`_normalize_mcq`):** Ensures options have keys `a`, `b`, `c`, `d`, correct answer is validated, and explanation is present.
- **Contextual Fallbacks:** If the LLM generates empty fields or trigger words like `"synthesis failed"`, high-yield subject-specific contextual fallbacks are automatically injected.

### I. Admin Background Ingestion Worker (`ingest_worker.py`)
- Runs `process_xray_ingest_job(job_id, subject)` in background.
- Streams PDF from Firebase Storage `admin_jobs/{job_id}.pdf`.
- Extracts text with PyMuPDF layout parser (Gemini Vision fallback).
- Fractures text into 800-character blocks via `chunk_text`.
- Embeds using 3072-dim `embedding_service.embed_xray`.
- Upserts to Pinecone in batches of 100 vectors.
- Updates Firestore progress telemetry.

---

## 9. Serverless Cloud Functions Storage Worker (`xrayAgentWorker.js`)

Located in [`Website/functions/xrayAgentWorker.js`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/functions/xrayAgentWorker.js):

### A. Storage Finalization Trigger & Job Identification
- Trigger: `onObjectFinalized` in region `asia-south1` (memory: 2GiB, timeout: 300s).
- Listens to paths matching: `xray-uploads/{userId}/{subject}/{fileFullName}`.
- Extracts `jobId = fileFullName.split(".")[0]`.

### B. PDF Page Range Slicing via `pdf-lib`
- Reads custom GCS metadata `metadata.pages` (e.g. `"4-10"`, `"5"`, `"3,5,7"`).
- `parsePagesFilter(filterStr)` parses page numbers into a set.
- `slicePdf(pdfBuffer, targetPages)` creates a new PDF document with only requested pages via `pdf-lib`.

### C. Multi-Level Extraction Fallback Chain
1. **Attempt 1 (pdf2json):** Fast native extraction.
2. **Attempt 2 (Gemini File API):** Uploads to Google AI File Manager, waits for `ACTIVE` state, transcribes with Gemini 2.5 Flash, deletes remote file.
3. **Attempt 3 (OpenRouter Vision):** Falls back to `openai/gpt-4o-mini` with base64 image data.

### D. Pinecone RAG Context Retrieval & 5-Field Synthesis
- Embeds first 500 characters using `generateUPSCIdentity`.
- Queries Pinecone index `reference-materials` (top 3 matches).
- Synthesizes 5 fields with Gemini 2.5 Flash using strict JSON schema:
  - `dictionary`: array of `{ word, meaning }`
  - `sentences`: array of `{ text, context_depth, history, prelims_practice, current_affairs, references }`

### E. Cache Ingestion & Firestore Status Telemetry
- Computes MD5 hash of buffer.
- Saves result to Firestore `xray_cache/{cacheDocId}`.
- Updates job document in Firestore `xray_jobs/{jobId}` with `status: "COMPLETE"` and results.
- Deletes uploaded file from Storage bucket.

---

## 10. Mobile Application Active Synchronization (`Mobile_App`)

Located in [`Mobile_App/screens/xray.tsx`](file:///Users/xrmarketing/Desktop/prepassist/Mobile_App/screens/xray.tsx):

### A. Document Picker & Image Intake
- Uses `react-native-document-picker` for PDFs.
- Uses `react-native-image-picker` for camera snapshots and gallery photos.
- Accepts shared documents via deep linking (`route.params.sharedFile`).

### B. Continuous Time-Calibrated Progress Simulation
- Employs `usePipelineProgress` custom hook for progressive elapsed-time telemetry during extraction.

### C. Cross-Platform Active Session Synchronization
- Listens to `users/{uid}/xray_active_session/{subject}` in real-time.
- Ignores remote updates while a local upload is actively running (`isUploadingRef.current`).
- Bidirectionally synchronizes active payload, `activeSentence`, `activeSubTab`, and `activeWord` between mobile phones and web browsers.

### D. Mobile Broadsheet Markdown Canvas & Highlight Modals
- High-readability typography powered by `react-native-markdown-display`.
- Custom interactive Prelims MCQ cards via `InteractiveMCQCard`.
- Full-screen modal sheets for 5-layer sentence breakdown and UPSC dictionary definitions.

---

## 11. Database Schemas, Vector Stores & Data Structures

### A. Firestore Schemas

#### 1. Collection: `users/{userId}/xray_history/{docId}`
```typescript
interface XrayHistoryDocument {
  id: string;
  subject: "Polity" | "Economy" | "History" | "Geography" | "Environment" | "Science";
  sentenceExtracted: string;          // Document Title or Primary Topic
  payload: ParsedXrayPayload;         // Complete extracted JSON payload
  matchFound: boolean;                // Whether Pinecone vector matches met >= 0.70 score
  createdAt: FieldValue;              // serverTimestamp()
}
```

#### 2. Collection: `users/{userId}/xray_active_session/{subject}`
```typescript
interface XrayActiveSessionDocument {
  subject: string;                    // "Polity"
  documentTitle: string;              // "National Disaster Mitigation Framework"
  payload: ParsedXrayPayload | null;  // Active document payload (or null when reset)
  activeSentence?: XraySentence | null;
  activeSubTab?: "DEPTH" | "HISTORY" | "PRELIMS" | "CURRENT" | "REFERENCES";
  activeWord?: { word: string; meaning: string } | null;
  updatedAt: FieldValue;              // serverTimestamp()
  updatedBy: "web" | "ios" | "android";
}
```

#### 3. Collection: `admin_jobs/{jobId}`
```typescript
interface AdminJobDocument {
  jobId: string;
  status: "uploading" | "extracting" | "chunking" | "embedding" | "pinecone_upsert" | "completed" | "error";
  progress: number;                   // 0 to 100
  subject: string;
  timestamp: string;                  // ISO 8601
  error?: string;
}
```

#### 4. Collection: `xray_cache/{cacheDocId}`
```typescript
interface XrayCacheDocument {
  payload: any;
  cachedAt: FieldValue;
}
```

#### 5. Collection: `xray_jobs/{jobId}`
```typescript
interface XrayJobDocument {
  status: "COMPLETE" | "ERROR";
  results: any;
}
```

---

### B. Pinecone Vector Indexes & Namespaces

| Index Name | Dimension | Metric | Namespace | Purpose |
|---|---|---|---|---|
| `reference-materials` | 3072 | Cosine | `""` (Default) | Admin-uploaded standard textbook chunks & reference materials |
| `reference-materials` | 3072 | Cosine | `xray_semantic_cache` | Semantic KV cache for instant re-queries across documents |

- **Record Metadata Schema (`reference-materials` default namespace):**
  - `content`: string (800-char textbook passage)
  - `subject`: string (`"polity"`, `"economy"`, etc.)
  - `timestamp`: string (ISO 8601)
  - `type`: `"reference_material"`
  - `source_job`: string (job UUID)

- **Record Metadata Schema (`xray_semantic_cache` namespace):**
  - `type`: `"xray_semantic_cache"`
  - `subject`: string
  - `deep_dive`: string (truncated to 900 chars)
  - `current_affairs`: string (truncated to 900 chars)
  - `history`: string (truncated to 900 chars)
  - `references`: string (truncated to 500 chars)
  - `prelims_practice`: string (truncated to 1000 chars)
  - `match`: string (`"True"` / `"False"`)
  - `similarity`: string (float score)
  - `expires_at`: string (Unix timestamp: 7-day TTL)

---

### C. Supabase / PostgreSQL Schema & Native Vector Functions

Located in [`native_xray.sql`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/native_xray.sql) and [`update_subject_xray.sql`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/update_subject_xray.sql):

```sql
-- Enable vector extension
CREATE EXTENSION IF NOT EXISTS vector;

-- Core reference materials table
CREATE TABLE IF NOT EXISTS reference_materials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sentence_text TEXT NOT NULL,
  deep_dive TEXT NOT NULL,
  current_affairs TEXT DEFAULT 'No current affairs context mapped for this exact sentence.',
  prelims_practice TEXT DEFAULT 'No specific prelims static question generated for this string.',
  embedding VECTOR(768) NOT NULL,
  subject TEXT DEFAULT 'Polity',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- HNSW Cosine Index for high-speed vector retrieval
CREATE INDEX ON reference_materials USING hnsw (embedding vector_cosine_ops);

-- Subject-Aware Vector Search RPC
CREATE OR REPLACE FUNCTION match_xray_subject_references (
  query_embedding VECTOR(768),
  match_threshold FLOAT,
  match_count INT,
  p_subject TEXT
)
RETURNS TABLE (
  id UUID,
  sentence_text TEXT,
  deep_dive TEXT,
  current_affairs TEXT,
  prelims_practice TEXT,
  similarity FLOAT
)
LANGUAGE sql STABLE
AS $$
  SELECT
    reference_materials.id,
    reference_materials.sentence_text,
    reference_materials.deep_dive,
    reference_materials.current_affairs,
    reference_materials.prelims_practice,
    1 - (reference_materials.embedding <=> query_embedding) AS similarity
  FROM reference_materials
  WHERE 
    (1 - (reference_materials.embedding <=> query_embedding) > match_threshold)
    AND (reference_materials.subject = p_subject)
  ORDER BY similarity DESC
  LIMIT match_count;
$$;
```

---

### D. TypeScript Data Interfaces & Python Pydantic Schemas

```typescript
// Parsed X-Ray Document Payload
export interface ParsedXrayPayload {
  document_title: string;
  extracted_text: string;
  sentences: XraySentence[];
  yellow_highlights: string[];
  blue_highlights: string[];
  dictionary: XrayDictionaryItem[];
}

export interface XraySentence {
  text: string;
  is_key_insight: boolean;
  type: "yellow" | "none";
  section_heading?: string | null;
  payload?: XraySentencePayload;
}

export interface XraySentencePayload {
  match: boolean;
  similarity: number;
  deep_dive: string;
  current_affairs: string;
  history: string;
  references: string;
  prelims_practice: string; // JSON string of Array<MCQItem>
  kv_cache_hit?: boolean;
  semantic_cache_hit?: boolean;
}

export interface XrayDictionaryItem {
  word: string;
  meaning: string;
}

export interface MCQItem {
  question: string;
  options: {
    a: string;
    b: string;
    c: string;
    d: string;
  };
  answer: "a" | "b" | "c" | "d";
  explanation: string;
}
```

```python
# Extractor Pydantic Schemas
from pydantic import BaseModel
from typing import Optional

class XRayQueryRequest(BaseModel):
    sentence: str
    subject: Optional[str] = None
    local_context: Optional[str] = None
    section_heading: Optional[str] = None

class XRayIngestJobRequest(BaseModel):
    jobId: str
    subject: str
```

---

## 12. Multi-Tier Caching Matrix & Performance Budgets

The system implements 6 specialized caching layers to achieve millisecond response times and eliminate redundant LLM inference costs:

| Cache Tier | Storage Layer | Cache Key Pattern | TTL | Latency | Invalidation / Eviction Policy |
|---|---|---|---|---|---|
| **Tier 1: Client SWR** | Browser `CacheManager` / LocalStorage | `xray_file_web_analysis_{uid}_{name}_{size}_{subject}` | 7 Days | ~2ms | Invalidated if `blue_highlights` array is empty or stale. |
| **Tier 2: BFF In-Memory KV** | Next.js Process RAM (`Map`) | SHA-256 of `norm = {subject}:{heading}:{context}:{sentence}` | 2 Hours | ~0.5ms | Capped at 2500 entries; evicts oldest 20% on overflow. |
| **Tier 3: Server Disk Cache** | Extractor Disk (`cache_storage/`) | `xray_{sha256_file_hash}_{subject}.json` | Permanent | ~10ms | Atomic `.tmp` swap (`os.replace`). Invalidated if payload has `"synthesis failed"`. |
| **Tier 4: Extractor Memory KV** | FastAPI Process RAM (`dict`) | SHA-256 of `norm = {subject}:{heading}:{context}:{sentence}` | 24 Hours | ~0.1ms | Capped at 2000 entries; evicts oldest 20% on overflow. |
| **Tier 5: Pinecone Semantic Cache** | Pinecone (`xray_semantic_cache` ns) | SHA-256 hash of first 32 float values of 3072-dim vector | 7 Days | ~40ms | Cosine similarity threshold $\ge 0.92$. Expired entries rejected. |
| **Tier 6: Worker MD5 Cache** | Firestore (`xray_cache`) | `{md5_buffer_hash}_pages_{pagesFilter}` | Permanent | ~35ms | Overwritten on force re-process. |

### Latency Benchmarks
- **Exact Cache Hit (BFF / Extractor):** ~0.5ms – 2ms (0 tokens consumed).
- **Semantic Cache Hit (Pinecone):** ~35ms – 50ms (0 LLM tokens consumed).
- **Batch Vector Embedding (All Yellow Queries):** ~350ms (Single API call vs ~4,500ms for $N$ calls).
- **Full Document Ingestion & 5-Layer Synthesis:** ~8s – 14s for multi-page documents.

---

## 13. Credit Economics, Quotas & Error Resilience

### Credit Pricing & Economics
- **Document Analysis / Photo Scan:** **5 AI Credits** per execution.
- **Deduction Mechanism:** Atomic Firestore transaction (`deductCredit(userId, 5, ...)`).
- **History & SWR Cache Reloads:** **0 AI Credits** (Always free).

### Architectural Error Handling Matrix
| Error Condition | Root Cause | System Resilience & Mitigation |
|---|---|---|
| **File > 100MB** | Oversized PDF | Client-side validation halts execution immediately with an architectural alert. |
| **INSUFFICIENT_CREDITS** | Low user credit balance | Atomic credit transaction fails gracefully; UI opens Billing & Recharge panel. |
| **Gateway Timeout (504)** | Massive PDF processing latency | BFF proxy configured with `maxDuration = 900` and `AbortController(900000ms)`. |
| **Malformed LLM JSON** | Minor model formatting glitch | Resilient normalization with `json_repair.loads()` and key fallbacks. |
| **Rogue OCR Artifacts** | Scanned PDF distortion | 15-stage sanitization strips isolated letters, dates, and newspaper headers. |
| **Empty Synthesis Output** | Content filter or token limit | Zero-failure fallback generates contextual UPSC deep dive, history, and MCQ. |

---

## 14. Verification, Testing Protocols & Diagnostic Scripts

### Key Test Suites & Scripts
1. **End-to-End Extraction Test:** [`Extractor/test_end_to_end_xray.py`](file:///Users/xrmarketing/Desktop/prepassist/Extractor/test_end_to_end_xray.py)
   - Tests single-sentence real-time query (`test_single_sentence`).
   - Tests digital PDF processing in memory (`test_pdf_processing`).
   - Tests concurrent multi-student load across 4 simultaneous threads (`test_concurrent_multi_student_load`).
2. **Dimension & Namespace Verification:** [`Extractor/test_xray_rag_dimensions.py`](file:///Users/xrmarketing/Desktop/prepassist/Extractor/test_xray_rag_dimensions.py)
   - Asserts RAG queries strictly enforce 768 dimensions.
   - Asserts X-Ray textbook queries strictly enforce 3072 dimensions.
   - Verifies subject metadata filtering (`{"subject": "polity"}`).
3. **Database Seeding Protocol:** [`Website/scripts/seed-xray.ts`](file:///Users/xrmarketing/Desktop/PrepAssist-dashboard/Website/scripts/seed-xray.ts)
   - Seeds 10 core constitutional propositions into `reference_materials` with 3072-dim embeddings.
   - Executes hybrid verification test via `match_xray_references` RPC.

---
*PrepAssist AI Documentation — Master Technical Specification for the X-Ray Reading Engine & Matrix Library.*
