# X-Ray Matrix Library (Admin Commander) — Architectural & Operational Manual

## 1. Overview & Operational Role
The **X-Ray Matrix Library** is PrepAssist's administrative content ingestion and semantic vectorization commander (`/admin/xray-library`). It allows platform administrators and curriculum teams to ingest large multi-chapter UPSC reference textbooks (e.g. *M. Laxmikanth's Indian Polity*, *Ramesh Singh's Indian Economy*, *Shankar IAS Environment*) directly into the central Pinecone vector memory array.

When students use the **X-Ray Reading Engine** on their personal textbook snapshots, the system queries this pre-indexed library to deliver verified pedagogical context, static linkages, and Prelims practice questions with sub-second latency.

---

## 2. Core Capabilities & Ingestion Modes

| Capability | Description | Workflow |
|---|---|---|
| **Massive PDF Uploader** | Ingest complete multi-page textbook chapters (up to 100MB) via asynchronous Cloud Storage and Cloud Run worker jobs. | PDF Dropzone & Subject Target Selector |
| **Quick Paste Interface** | Ingest raw textual passages or custom pedagogical notes directly into vector storage. | Textarea Editor & Direct Ingest Route |
| **Real-time Ingestion Telemetry** | Track document ingestion progress from 0% to 100% across extraction, chunking, embedding, and Pinecone upserting stages. | Polling loop over Firestore `admin_jobs/{jobId}` |
| **Multi-Subject Target Routing** | Route content directly to subject-specific namespaces: Polity, Economy, Geography, Environment, Science, or History. | Subject Dropdown Menu |

---

## 3. End-to-End Ingestion Topology

```mermaid
sequenceDiagram
    autonumber
    actor Admin as Platform Admin
    participant AdminUI as Library Commander (/admin/xray-library)
    participant Storage as Firebase Storage (admin_jobs/)
    participant Firestore as Firestore (admin_jobs/{jobId})
    participant Extractor as Cloud Run Ingest Worker (/admin/xray-ingest-job)
    participant Gemini as Google gemini-embedding-001
    participant Pinecone as Pinecone Subject Vector Array

    Admin->>AdminUI: Selects Subject & Drops Textbook PDF
    AdminUI->>Storage: uploadBytesResumable to admin_jobs/{jobId}.pdf (0-20% Progress)
    Storage-->>AdminUI: Upload Complete
    AdminUI->>Firestore: Create Tracker Record (status: 'uploading', progress: 20)
    AdminUI->>Extractor: POST /admin/xray-ingest-job (jobId, subject)
    AdminUI->>Firestore: Start Real-time Status Polling (every 3s)
    
    Extractor->>Storage: Download PDF & Extract Text (PyMuPDF)
    Extractor->>Firestore: Update status: 'extracting', progress: 40
    Extractor->>Extractor: Fracture Text into Semantic 500-Token Chunks
    Extractor->>Firestore: Update status: 'chunking', progress: 60
    Extractor->>Gemini: Generate 3072-dim Semantic Vector Embeddings
    Extractor->>Firestore: Update status: 'embedding', progress: 80
    Extractor->>Pinecone: Upsert Vector Signatures with Metadata
    Extractor->>Firestore: Update status: 'completed', progress: 100
    Firestore-->>AdminUI: Telemetry Reaches 100% (Completed)
```

---

## 4. Ingestion Pipeline Stages

1. **Storage Upload (0% - 20%)**: Document is uploaded to `admin_jobs/{jobId}.pdf` in Firebase Cloud Storage.
2. **Structural Extraction (20% - 40%)**: Cloud Run worker downloads the PDF and performs structural text and layout extraction using PyMuPDF and OCR.
3. **Semantic Chunking (40% - 60%)**: Content is fractured into 500-token semantic chunks with 100-token overlap to maintain context across chapter breaks.
4. **Vector Embedding (60% - 80%)**: Chunks are embedded into 3072-dimensional vector arrays using Google's `gemini-embedding-001` model.
5. **Pinecone Upsert (80% - 100%)**: Embeddings and metadata are indexed into Pinecone under the appropriate subject namespace.

---

## 5. Tri-Source Knowledge Architecture (X-Ray, Current Affairs & Blogs)

The X-Ray Matrix Library operates as one of three interconnected administrative knowledge pillars in the PrepAssist ecosystem:

1. **Static Textbook Matrix (`/admin/xray-library`)**: Heavy foundational reference texts (Laxmikanth, Ramesh Singh, Shankar IAS, NCERTs) providing the permanent conceptual bedrock.
2. **Dynamic Current Affairs Stream (`/admin/current-affairs`)**: Daily scraped, verified, and vectorized news articles (The Hindu, Indian Express, PIB) providing contemporary real-world developments.
3. **Editorial Blog & Mentor Deep Dives (`/admin/blog`)**: Curated editorial essays and micro-topic breakdown articles providing qualitative policy critiques and multi-dimensional analysis.

When a student initiates an X-Ray reading scan, the engine seamlessly blends these three sources so that static sentences receive both contemporary news data and editorial mentor insights.

---

## 6. Security & Operational Rules

- **Strict Size Ceiling**: PDF documents must not exceed **100MB** to prevent gateway crashes (HTTP 413).
- **Admin Identity Enforcement**: All routes require a valid Firebase Admin ID Token (`Bearer <token>`).
- **Subject Isolation**: Vectors must be assigned to their exact target subject namespace to prevent cross-subject RAG interference.

---
*PrepAssist AI Documentation — X-Ray Matrix Library Admin Manual.*
