# User Auth & Access Logs CMS — Admin Documentation

## 1. Overview & Scope
The **User Auth & Access Logs CMS** (`/admin/logs`) is the audit and telemetry console for monitoring user registrations, session logins, and manual logouts across PrepAssist AI. 

> [!IMPORTANT]
> **Strict Access Scope**: This module is strictly designed for **authentication lifecycle events** (`signup`, `login`, `logout`) with high-precision date and time stamps. Application-level event telemetry (e.g. quiz completions, note requests, or UI clicks) is intentionally segregated and excluded from this view.

---

## 2. Core Capabilities & Feature Matrix

| Feature | Description | Admin Control / Action |
|---|---|---|
| **High-Precision Timestamps** | Shows exact date and time (12-hour format with seconds + relative elapsed time). | Table columns & detailed modal |
| **Action Filter** | Isolate specific event types: **All**, **Signups Only**, **Logins Only**, or **Logouts Only**. | 4-way filter pill selector |
| **Timeframe Filter** | Constrain audit windows: **All Time**, **Today**, **Last 7 Days**, **Last 30 Days**, or **Custom Date Range**. | Preset buttons + date picker inputs |
| **Multi-Parameter Search** | Real-time filtering by user email, full name, or Firebase UID. | Client-side & server-side search input |
| **User Deep-Dive Modal** | Click **User History** to open an individual user's chronological access timeline. | Modal drawer view |
| **CSV Export** | Export the filtered or complete authentication audit log to CSV with one click. | "Export CSV" button |
| **Historical Data Synthesis** | Backfills registration dates and last-known logins for pre-existing Firebase accounts. | Automated merge pipeline in `/api/admin/auth-logs` |

---

## 3. Data Architecture & Event Pipeline

```mermaid
sequenceDiagram
    autonumber
    actor User as Student / Administrator
    participant Web as Next.js Web Client
    participant API as /api/auth/log (Route)
    participant FS as Firestore (auth_logs)
    participant Auth as Firebase Admin Auth
    participant AdminUI as Admin Logs View (/admin/logs)

    Note over User,Web: User Authenticates or Signs Out
    User->>Web: Login / Signup / Logout
    Web->>API: POST /api/auth/log { userId, email, action, method }
    API->>FS: Insert Document (timestamp, action, ip, userAgent)
    
    Note over AdminUI: Administrator Reviews Audit Log
    AdminUI->>API: GET /api/admin/auth-logs?action=login&dateRange=7days
    API->>FS: Query auth_logs (ordered by timestamp desc)
    API->>Auth: listUsers (backfill historical creation & lastSignIn times)
    API-->>AdminUI: Returns filtered & deduplicated access log array
    AdminUI-->>AdminUI: Renders KPI stats, timeline table, and user history modals
```

---

## 4. Log Schema & Payload

### Firestore Document Structure: `auth_logs`
```typescript
interface AuthLogDocument {
  userId: string;
  email: string;
  fullName: string | null;
  action: 'signup' | 'login' | 'logout';
  method: 'password' | 'google' | 'admin' | 'account-creation' | 'verified-session';
  timestamp: string; // ISO 8601 String
  createdAt: string;
  ip: string;
  userAgent: string;
  metadata?: Record<string, any> | null;
}
```

---

## 5. Security & Operational Rules

1. **Tamper Resistance**: Auth log writes are append-only. No admin UI action exists to edit or delete historical access records.
2. **IP & User Agent Auditing**: Every event records client IP and user agent headers for security tracing and duplicate session detection.
3. **Multi-User Isolation**: User-specific history filtering enables administrators to inspect single-account access behaviors during account recovery or suspicious activity audits.
