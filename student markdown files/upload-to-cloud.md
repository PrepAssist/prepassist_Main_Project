# Upload to Cloud (Cloud Vault) — In-Depth Documentation

## 1. Overview & Mission
The **Upload to Cloud (Cloud Vault)** is a secure, multi-tenant digital vault and vector storage system engineered for UPSC Civil Services preparation assets. Over an aspirant's preparation journey, they accumulate gigabytes of study material: NCERT PDFs, coaching booklets, topper answer copies, government reports (Economic Survey, Budget), and handwritten notes.

Cloud Vault provides centralized cloud storage, automated text extraction, storage quota telemetry, and vector indexing, enabling instant document previewing, bulk management, and semantic AI queries across all uploaded files.

---

## 2. Core Capabilities & Feature Matrix

| Feature | Description | Key User Action |
|---|---|---|
| **Multi-Format Ingestion** | Upload **PDFs**, **DOCX**, **Images (PNG/JPG)**, and **Text** files up to standard quota limits. | Drag-and-drop file upload zone |
| **Quota & Storage Telemetry** | Live tracking of storage consumption (e.g., `45.2 MB / 500 MB used`) with clean byte formatting. | Header storage meter (`formatBytes()`) |
| **Automated Title Normalization** | Intelligently cleans raw file names (e.g., `[Extracted]_Polity_Ch_4.pdf` $\rightarrow$ `Polity Ch 4`). | `formatNoteTitle()` utility |
| **Instant In-App Preview** | View full document contents, rendered markdown, or download original files without leaving the dashboard. | Eye / View button & preview modal |
| **Bulk Actions** | Select multiple documents for bulk deletion or mass subject reclassification. | Multi-select checkboxes & action bar |
| **Strict Multi-Tenant Isolation** | Storage buckets and vector records are strictly isolated by `userId` to ensure data privacy. | Firebase security rules & Pinecone filter |

---

## 3. Architecture & Technical Pipeline

```mermaid
sequenceDiagram
    autonumber
    actor Aspirant as UPSC Aspirant
    participant Client as Cloud Vault UI (Next.js)
    participant Auth as Firebase Auth
    participant Storage as Firebase Cloud Storage
    participant DB as Firestore (users/{uid}/notes)
    participant Worker as FastAPI Extractor & Vectorizer
    participant Pine as Pinecone Vector Index (cloud-vault)

    Aspirant->>Client: Drops PDF (e.g., Economic Survey 2026.pdf)
    Client->>Auth: Verify user authentication & credit quota
    Client->>Storage: uploadBytesResumable to storage path `notes/{uid}/{fileId}`
    Storage-->>Client: Returns Download URL & File Size
    Client->>DB: Create Note Record (title, fileUrl, subject, fileSize)
    Client->>Worker: Trigger Background Ingestion & Vector Indexing
    Worker->>Worker: Chunk text (3000 chars, 500 overlap)
    Worker->>Pine: Upsert Vector Chunks with metadata { userId: uid, noteId: fileId }
    DB-->>Client: Real-time update renders document card in vault grid
```

### Technical Components:
- **Client Route**: `src/app/cloud-vault/page.tsx`
- **Vault Helpers**: `src/lib/cloud_notes.ts` (`fetchCloudNotes`, `deleteCloudNote`, `bulkUpdateCloudNotes`, `formatBytes`)
- **Storage & DB**: Firebase Storage (`storage.rules`), Firestore (`firestore.rules`)
- **Vector Database**: Pinecone (`cloud-vault` index, 1536-dim / 768-dim embeddings)

---

## 4. Multi-Tenancy & Data Security

> [!CAUTION]
> **Strict Multi-Tenancy Constraint**: Cross-user document leakage is strictly prevented at both the storage and vector layers. Vector queries **must** enforce `{ userId: { $eq: user.uid } }` to ensure no user can ever retrieve another user's private documents.

### Storage Rules Snapshot:
```javascript
// storage.rules
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /notes/{userId}/{allPaths=**} {
      allow read, write: if request.auth != null && request.auth.uid == userId;
    }
  }
}
```

---

## 5. Step-by-Step User Journey

1. **Accessing the Vault**: Navigate to `/cloud-vault`. The storage telemetry bar at the top displays your used storage and remaining quota.
2. **Uploading Study Material**:
   - Drag and drop a PDF (e.g., *NITI Aayog Strategy Document*) or click **Browse Files**.
   - Select the target UPSC Subject (e.g., *GS-3: Economy*).
   - The upload progress bar tracks file transfer to Firebase Cloud Storage.
3. **Background Vector Indexing**:
   - The backend automatically extracts text and creates vector embeddings, making the document immediately searchable via **Query Your Database (RAG)**.
4. **Managing Documents**:
   - **Preview**: Click the **Eye** icon to inspect extracted text.
   - **Download**: Click the **Download** icon to retrieve the original file.
   - **Bulk Reorganize**: Check multiple files to move them to a different subject or delete outdated material.

---

## 6. High-Yield Vault Management Tips

> [!TIP]
> **Upload Standard Government Reports**: Upload official source documents (e.g., *Economic Survey*, *Budget Speeches*, *NITI Aayog India @75*, *ISFR Forest Report*) into Cloud Vault. This enables you to query authentic government data during Mains answer writing.

> [!IMPORTANT]
> **Maintain Subject Discipline**: Always assign a specific subject tag upon upload rather than leaving files under "General" to optimize vector retrieval precision during RAG queries.
