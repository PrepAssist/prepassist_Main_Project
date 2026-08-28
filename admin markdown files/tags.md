# Hashtag Ontology CMS — Admin Documentation

## 1. Overview & Scope
The **Hashtag Ontology CMS** (`/admin/tags`) is the taxonomy management console for PrepAssist AI. It defines and standardizes the official UPSC hashtag taxonomy used across the platform for categorizing **Current Affairs**, **Notes Tracker**, **Question Bank**, and **RAG Search Filters**.

Consistent taxonomy prevents fragmented tags (e.g., `#Polity` vs `#polity_governance` vs `#indian-polity`), ensuring deterministic search and vector clustering.

---

## 2. Core Capabilities & Feature Matrix

| Feature | Description | Mechanism |
|---|---|---|
| **Canonical Tag Normalization** | Enforces clean, lowercase, hyphenated slugs for every tag (e.g., `gs2-fundamental-rights`). | `normalizedId` string sanitizer |
| **Tag Creation & Indexing** | Create new official syllabus micro-tags with instant Firestore indexing. | `pushUpdate()` setDoc action |
| **Usage Frequency Tracker** | Monitors how many articles, questions, and notes reference each tag. | `count` attribute scanner |
| **Tag Deprecation & Deletion** | Permanently remove obsolete or duplicate taxonomy tags. | `deleteDoc()` protocol |

---

## 3. Data Models & Schemas

### TypeScript Interface: `HashtagModel`
```typescript
export interface HashtagModel {
  id: string;                    // Normalized slug: e.g. 'gs3-biodiversity'
  name: string;
  count?: number;                // Total documents referencing this tag
  createdAt?: any;
}
```

---

## 4. Admin Step-by-Step Operations

1. **Create an Official Hashtag**:
   - Navigate to `/admin/tags` and click **+ Add Hashtag**.
   - Enter the tag name (e.g., `gs2-election-commission`).
   - The engine automatically formats the string into a validated lowercase slug.
   - Click **Save Hashtag**.
2. **Auditing the Taxonomy Grid**:
   - Review the tag grid to verify that all major UPSC micro-topics are represented.
   - Delete any malformed or legacy tags with non-standard characters.
