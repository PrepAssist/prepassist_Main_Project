# Notes Staging Triage CMS — Admin Documentation

## 1. Overview & Scope
The **Notes Staging Triage CMS** (`/admin/notes`) is the quality assurance and content verification hub for master UPSC notes, syllabus study sheets, and uploaded study materials. It enables administrators and subject matter experts to audit extracted notes, verify accuracy, check subject classifications, and maintain database cleanliness.

---

## 2. Core Capabilities & Feature Matrix

| Feature | Description | Key Mechanism |
|---|---|---|
| **Global Notes Staging Stream** | Fetches all staged study notes across the platform with verification status flags. | Firestore `cloud_notes` collection scanner |
| **Deep Content Triage Modal** | Inspects full markdown body, attached file URLs, subject taxonomies, and user IDs. | `openTriageModal()` review drawer |
| **Verification Auditing** | Marks reviewed notes as `isVerified: true` to indicate verified quality. | Firestore document updates |
| **Purge Protocol** | Permanently deletes corrupted, incomplete, or spam notes from the global database. | `purgeNote()` with confirmation safety guard |
| **Subject & Category Filtering** | Filter notes by Core (`core`), Optional (`optional`), or Other (`other`) categories. | Search and pill filters |

---

## 3. Architecture & Technical Pipeline

```mermaid
graph TD
    UserNotes[Staged User & Master Notes] --> FirestoreDB[(Firestore: cloud_notes)]
    FirestoreDB --> TriageView[Notes Staging Triage CMS]
    
    subgraph Triage Actions
        TriageView --> ReviewModal[Inspect Markdown Content & Attached PDF]
        ReviewModal -->|Approve & Verify| VerifyAction[Update isVerified: true]
        ReviewModal -->|Corrupted / Incomplete| PurgeAction[Permanent Delete Protocol]
    end
    
    VerifyAction --> VerifiedFeed[Promoted to Master Verified Notes Feed]
```

---

## 4. Data Models & Schemas

### TypeScript Interface: `CloudNoteModel`
```typescript
export interface CloudNoteModel {
  id: string;
  userId: string;
  title: string;
  subject: string;
  categoryType: 'core' | 'optional' | 'other';
  type: string;
  content: string;
  fileUrl?: string;
  tags?: string[];
  isVerified?: boolean;
}
```

---

## 5. Admin Step-by-Step Triage Workflow

1. **Review Pending Notes**: Navigate to `/admin/notes`. Unverified notes appear with yellow alert badges at the top of the queue.
2. **Open Triage Drawer**: Click the **Inspect / Eye** icon on any note card.
3. **Verify Quality**:
   - Check if the text extraction completed cleanly without encoding artifacts (`\n\t` leaks, broken OCR).
   - Ensure the subject assignment (e.g., *GS-2: Polity*) matches the content topic.
   - If attached, click the external link to verify the source PDF.
4. **Approve or Purge**:
   - Click **Verify Note** to commit verification.
   - Click **Purge Note** if the note is corrupted or invalid.

---

## 6. Content Integrity Standards

> [!IMPORTANT]
> **Zero-Artifact Verification**: Never mark a note as verified if it contains raw JSON strings, unparsed HTML tags, or incomplete OCR cutoffs.
