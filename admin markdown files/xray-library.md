# X-Ray Matrix Library CMS — Admin Documentation

## 1. Overview & Scope
The **X-Ray Matrix Library CMS** (`/admin/xray-library`) is the master document ingestion and knowledge-vectorization console for standard UPSC reference textbooks (e.g., *M. Laxmikanth for Polity*, *Ramesh Singh for Economy*, *Spectrum for Modern History*, *PMF IAS for Environment*).

It allows administrators to ingest multi-hundred-page textbooks, chunk them into semantic passages, generate 5-layer dimensional analyses, and vector-index them so that student **X-Ray Reading** and **AI Mentor** queries can retrieve exact textbook citations.

---

## 2. Core Capabilities & Feature Matrix

| Feature | Description | Key Parameters |
|---|---|---|
| **High-Capacity PDF Ingestion** | Upload standard textbook PDFs up to **100 MB** with client-side chunking and progress tracking. | PDF upload engine & size validator |
| **Direct Text Matrix Ingestion** | Paste clean statutory texts, commission reports, or NCERT chapters directly. | Raw text console with chunker |
| **Subject Target Routing** | Ingest content specifically for **Polity**, **Economy**, **Geography**, **Environment**, **History**, or **Sci-Tech**. | Subject selector dropdown |
| **5-Layer Pre-Computation** | Pre-computes Depth, History/Statics, Prelims traps, Current linkages, and References. | Automated backend pipeline (`/api/admin/xray-ingest`) |
| **Progress & Telemetry Bar** | Live upload percentage meter and error diagnostic alerts. | `uploadProgress` state machine |

---

## 3. Ingestion Architecture & Pipeline

```mermaid
sequenceDiagram
    autonumber
    actor Admin as Content Administrator
    participant UI as X-Ray Library Console
    participant API as /api/admin/xray-ingest
    participant Parser as FastAPI PDF Chunker & OCR
    participant LLM as 5-Layer Dimensional Engine
    participant Pine as Pinecone Vector Store (cloud-vault)

    Admin->>UI: Selects Subject (e.g. Polity) & Uploads Laxmikanth Chapter PDF
    UI->>API: POST /api/admin/xray-ingest (Multipart / JSON)
    API->>Parser: Extract text page-by-page & chunk (3000 chars, 500 overlap)
    Parser->>LLM: Generate 5-Layer Dimensions & Terminology Definitions
    LLM-->>Parser: Returns Structured Semantic Matrix
    Parser->>Pine: Upsert Vectors with metadata { subject: "polity", type: "xray_master" }
    API-->>UI: Returns Success Status & Vector Count
    UI-->>Admin: Displays Confirmation & Ingested Metrics
```

---

## 4. Admin Step-by-Step Ingestion Workflow

1. **Select Subject Agent**: Choose the target UPSC subject from the dropdown (e.g., *Polity*, *Economy*, *Environment*).
2. **Choose Ingestion Mode**:
   - **Mode 1: PDF Document Upload**: Drag and drop the chapter PDF (ensure file size $\le 100\text{ MB}$).
   - **Mode 2: Raw Text Matrix**: Paste the raw text into the console.
3. **Execute Ingestion Protocol**:
   - Click **Inject into X-Ray Matrix**.
   - Monitor the upload progress bar.
4. **Verification**:
   - Upon completion, the system returns the total number of vector chunks successfully indexed into Pinecone.
   - Navigate to the student X-Ray Reader (`/xray-reader/polity`) to verify that the new chapter appears in the searchable index.

---

## 5. Master Textbook Ingestion Guidelines

> [!TIP]
> **Chapter-by-Chapter Ingestion**: Rather than uploading a 900-page single PDF, upload individual topic chapters (e.g., *Parliament (15MB)*, *Fundamental Rights (8MB)*). This maximizes OCR parsing accuracy and avoids gateway timeouts.

> [!IMPORTANT]
> **Metadata Precision**: Ensure the subject tag is set accurately before clicking Inject. Cross-subject vector contamination degrades RAG retrieval accuracy for students.
