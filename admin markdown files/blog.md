# Content Blog CMS — Admin Documentation

## 1. Overview & Scope
The **Content Blog CMS** (`/admin/blog`) is the long-form editorial, SEO marketing, and public strategy publishing platform for PrepAssist AI. It empowers content writers and IAS/IPS toppers to draft, format, optimize, and publish deep strategy guides, syllabus decoders, booklist recommendations, and current affairs roundups.

---

## 2. Core Capabilities & Feature Matrix

| Feature | Description | Key User Action |
|---|---|---|
| **Dual View Architecture** | Switch seamlessly between **Post Management List** and **Full-Screen Rich Editor**. | View state toggle |
| **Rich WYSIWYG Editor** | Full text formatting (Headings, quotes, code blocks, lists, image embeds) via React-Quill. | `@/components/QuillWrapper` |
| **SEO Meta Suite** | Configure meta title, custom slug, meta description, and social share image preview. | SEO settings tab |
| **Publishing Status Workflow** | Save articles as **Draft** for editorial review or publish live as **Published**. | `handleSave('draft' \| 'published')` |
| **Cover Image Curation** | Upload and embed high-resolution banner images for social card rendering. | Image URL input / uploader |

---

## 3. Data Models & Schemas

### TypeScript Interface: `BlogPost`
```typescript
export interface BlogPost {
  id?: string;
  title: string;
  slug: string;                  // e.g., 'how-to-prepare-polity-for-upsc-prelims'
  content: string;               // HTML / Markdown body
  coverImage?: string;
  metaTitle?: string;
  metaDescription?: string;
  status: 'draft' | 'published';
  authorName?: string;
  tags?: string[];
  createdAt: string | any;
  updatedAt?: string | any;
}
```

---

## 4. Admin Publishing Workflow

1. **Create New Post**: Click **+ Write New Article** in `/admin/blog`.
2. **Draft Content**: Enter title and compose the article using rich headings (`H2`, `H3`), callout blocks, and bullet points.
3. **Configure SEO & Slug**:
   - Switch to the **SEO Tab**.
   - Review the auto-generated slug (e.g., `upsc-mains-gs2-strategy-2026`).
   - Enter **Meta Description** (150–160 characters optimized for Google Search).
4. **Publish**: Click **Publish Live**. The article deploys instantly to the public blog URL.
