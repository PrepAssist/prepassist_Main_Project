# Push Notifications CMS — Admin Documentation

## 1. Overview & Scope
The **Push Notifications CMS** (`/admin/notifications`) is the broadcast message center for sending real-time announcements, daily current affairs alerts, mock test reminders, and feature releases to all registered UPSC aspirants across web and mobile platforms.

---

## 2. Core Capabilities & Feature Matrix

| Feature | Description | Admin Control |
|---|---|---|
| **Global Broadcast Messenger** | Composes broadcast title, body, and category type for instant transmission. | Broadcast authoring form |
| **Deep Link URL Routing** | Embeds in-app navigation routes (e.g., `/daily-news`, `/quiz`, `/mains-bank`) directly into notification payloads. | `contentUrl` input field |
| **Notification Category Types** | Classify by **General**, **Daily News / Editorial Alert**, **Mock Test**, or **System Maintenance**. | Type selector dropdown |
| **Past Broadcast History** | Inspect recent transmissions with timestamps, delivery statuses, and payloads. | Slide-out History drawer |

---

## 3. Data Models & Schemas

### TypeScript Interface: `BroadcastNotification`
```typescript
export interface BroadcastNotification {
  id?: string;
  title: string;                 // e.g., 'Daily Current Affairs Analysis is Live!'
  body: string;                  // e.g., 'Read today\'s top 5 PIB and Hindu takeaways for GS-2 & GS-3.'
  type: "general" | "editorial" | "quiz_alert" | "system";
  contentUrl?: string | null;    // e.g., '/daily-news?date=2026-08-28'
  isRead: boolean;
  createdAt: any;                // Firestore serverTimestamp
}
```

---

## 4. Admin Step-by-Step Operations

1. **Craft Notification**:
   - Navigate to `/admin/notifications`.
   - Enter a punchy **Broadcast Title** (e.g., *🎯 Today's 10-Question Prelims Array is Ready!*).
   - Enter the **Message Body** (clear call-to-action).
   - Select **Broadcast Type** (e.g., `quiz_alert`).
   - (Optional) Enter the target **Deep Link URL** (e.g., `/ai-prelims?topic=Environment`).
2. **Execute Transmission**: Click **Broadcast to Students**. The payload commits to Firestore and triggers FCM / Engagespot push delivery.
3. **Verify in History**: Open the **History** drawer to verify timestamp and payload integrity.
