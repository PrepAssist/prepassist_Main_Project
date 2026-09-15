# Official Notes System — Admin Documentation

## 1. Overview & Scope
The **Official Notes System** enables PrepAssist administrators to upload, curate, and publish official UPSC revision manuals, compendiums, and syllabi notes directly to the student dashboard with native high-fidelity PDF viewing.

---

## 2. Architecture & Pipeline

```mermaid
sequenceDiagram
    autonumber
    actor Admin as Administrator
    actor Student as Aspirant / Student
    participant CMS as Admin CMS (/admin/notes-system)
    participant Storage as Firebase Cloud Storage (notes_system_pdfs/)
    participant FS as Firestore (notes_system)
    participant Hub as Student Notes Hub (/notes)
    participant Viewer as PDF Viewer Studio (Native Engine)

    Note over Admin,CMS: Admin Uploads Verified PDF Note
    Admin->>CMS: Selects PDF file & fills metadata (Title, Subject, Badge)
    CMS->>Storage: uploadBytesResumable (streams PDF binary)
    Storage-->>CMS: Returns secure public download URL
    CMS->>FS: setDoc (persists note metadata, URL, and published status)

    Note over Student,Hub: Student Accesses Study Notes
    Student->>Hub: Navigates to /notes in Student Dashboard
    Hub->>FS: Query notes_system where status == 'published'
    FS-->>Hub: Returns catalogue array
    Student->>Hub: Clicks "Open PDF Viewer"
    Hub->>Viewer: Mounts Native PDF Studio iframe
    Viewer->>Student: Displays exact PDF with zoom, search & pagination
```

---

## 3. Data Schema

### Firestore Collection: `notes_system`
```typescript
interface AdminNoteItem {
  id: string;
  title: string;
  subject: string; // e.g. Polity, History, Economy, Geography, Environment, Science, Current Affairs
  category?: string;
  badge?: string; // e.g. "UPSC Prelims 2025", "Mains High-Yield", "Must Read Core"
  description?: string;
  pdfUrl: string; // Secure download URL from Firebase Storage
  fileName: string;
  fileSizeBytes: number;
  storagePath?: string; // e.g. notes_system_pdfs/1726410000000_polity.pdf
  status: 'published' | 'draft';
  viewCount: number;
  createdAt: string; // ISO 8601
  updatedAt: string; // ISO 8601
  uploadedBy?: string;
}
```

---

## 4. Key Endpoints & Routes

| Surface | Route | Description |
|---|---|---|
| **Admin CMS** | `/admin/notes-system` | Dashboard to upload, preview, publish, and delete official study PDFs. |
| **Student Dashboard** | `/notes` | Catalogue and embedded PDF Viewer Studio for enrolled aspirants. |
| **Student Sidebar** | `DashboardLayout.tsx` | Linked under *Core Ecosystem* as **Notes System**. |
| **Helper Module** | `@/lib/notes-system` | Shared TypeScript types, Firestore CRUD, and storage deletion utilities. |
