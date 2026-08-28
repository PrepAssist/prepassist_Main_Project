# Social Analytics & Community CMS — Admin Documentation

## 1. Overview & Scope
The **Social Analytics & Community CMS** (`/admin/social`) is the cross-platform social engagement and community telemetry dashboard for PrepAssist AI. It tracks student acquisition channels, organic reach, video click-through rates, and community growth across YouTube, Instagram, Telegram, and Facebook.

---

## 2. Core Capabilities & Feature Matrix

| Metric / Dimension | Description | Tracking Parameters |
|---|---|---|
| **Multi-Platform Telemetry** | Centralized tracking for **YouTube**, **Instagram**, and **Facebook** social channels. | Followers, Impressions, Engagement %, Clicks |
| **Dynamic Time Windowing** | Aggregate social engagement metrics across **Day**, **Week**, **Month**, and **Year** intervals. | Time-range selector |
| **Trend Sparklines** | Visual mini-charts depicting 7-point engagement momentum curves. | Animated SVG sparklines |
| **Traffic Acquisition & CTR** | Measures conversion from social media video views into registered platform users. | Click-Through-Rate (CTR) ledger |

---

## 3. Data Models & Schemas

### TypeScript Interface: `SocialPlatformAnalytics`
```typescript
export interface SocialPlatformAnalytics {
  name: string;                  // 'YouTube', 'Instagram', 'Facebook'
  handle: string;                // e.g., '@PrepAssist_Official'
  followers: number;
  engagementRate: number;        // Percentage (e.g., 5.8%)
  impressions: number;
  clicks: number;
  trends: number[];              // Historical trend points
}
```

---

## 4. Admin Management Guidelines

> [!TIP]
> **Correlation Tracking**: When publishing high-yield editorial videos or reels, monitor the 48-hour social CTR to measure direct conversion to the student web app.
