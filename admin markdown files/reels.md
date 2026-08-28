# Marketing Reels CMS — Admin Documentation

## 1. Overview & Scope
The **Marketing Reels CMS** (`/admin/reels`) is the video content and micro-learning management console for PrepAssist AI. It allows content creators to upload, transcode, manage, and attach dynamic Call-To-Action (CTA) overlays to short educational reels (60–90 second UPSC concept explanations, mnemonic shorts, and exam strategy clips).

Videos are streamed with adaptive bitrate delivery via **Mux Video**.

---

## 2. Core Capabilities & Feature Matrix

| Feature | Description | Key Parameters |
|---|---|---|
| **Mux Video Streaming Engine** | Video assets transcode through Mux for low-latency HLS/DASH streaming across all network conditions. | `playbackId`, `assetId` |
| **Dynamic In-Reel CTAs** | Configure custom interactive CTA buttons overlaid directly onto video reels. | `courseLink`, `ctaLabel`, `ctaIcon` |
| **Custom CTA Icon Picker** | Choose from 12 distinct icons (**Zap**, **Flame**, **Star**, **Gift**, **BookOpen**, **Sparkles**, etc.). | Visual icon picker |
| **Direct Upload & Transcoding** | Upload raw MP4/MOV files with automated Mux asset generation. | Direct chunked uploader |
| **Live In-App Player Preview** | Test video playback, aspect ratios (9:16 vertical), and CTA interactivity before launching. | Mux player modal |

---

## 3. Architecture & Video Pipeline

```mermaid
sequenceDiagram
    autonumber
    actor Admin as Video Creator
    participant UI as Reels Admin View
    participant API as /api/admin/reels (Upload Endpoint)
    participant Mux as Mux Video Cloud (Transcoder)
    participant DB as Firestore (reels collection)
    actor Student as Student App View

    Admin->>UI: Uploads 9:16 Short Video + Sets CTA ("Enroll in Prelims Batch")
    UI->>API: POST /api/admin/reels (Multipart)
    API->>Mux: Create Direct Upload / Transcode Asset
    Mux-->>API: Returns assetId & playbackId
    API->>DB: Save Reel Document (title, playbackId, ctaLabel, courseLink)
    DB-->>UI: Real-time update renders new reel card
    Student->>Student: Streams HLS video via Mux & clicks overlaid CTA
```

---

## 4. Data Models & Schemas

### TypeScript Interface: `Reel`
```typescript
export interface Reel {
  id: string;
  title: string;
  description: string;
  playbackId?: string;           // Mux HLS Playback ID
  assetId?: string;              // Mux Asset ID for administrative deletion
  videoUrl?: string;             // Direct storage URL
  courseLink?: string;           // Deep link or checkout URL
  ctaLabel?: string;             // e.g., 'Claim Free Notes', 'Watch Full Lecture'
  ctaIcon?: string;              // 'zap', 'flame', 'sparkles', 'book-open'
  createdAt: any;
}
```

---

## 5. Admin Step-by-Step Operations

1. **Upload Video Asset**:
   - Navigate to `/admin/reels` and click **+ New Reel**.
   - Select a 9:16 vertical video file (recommended: 1080x1920, under 60 seconds).
2. **Configure Title & Metadata**:
   - Enter **Reel Title** (e.g., *"How to Remember All 12 Schedules of the Indian Constitution"*).
   - Enter concise description.
3. **Configure CTA Overlay**:
   - Enter **CTA Label** (e.g., *"Read Polity Notes"*).
   - Enter **Target Route** (e.g., `/notes-tracker?subject=polity`).
   - Select an eye-catching icon (e.g., `⚡ Lightning / Zap`).
4. **Publish**: Click **Upload & Launch Reel**. The asset streams immediately on the student mobile app and website.
