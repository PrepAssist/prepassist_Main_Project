# User Ecosystem CMS — Admin Documentation

## 1. Overview & Scope
The **User Ecosystem CMS** (`/admin/users`) is the central control plane for managing student accounts, subscriptions, credit balances, and role-based permissions across PrepAssist AI. It merges identities from Firebase Authentication with detailed profile telemetry from Firestore, providing administrators with real-time operational control.

---

## 2. Core Capabilities & Feature Matrix

| Feature | Description | Admin Control / Action |
|---|---|---|
| **Unified User Search** | Instant multi-parameter search across User ID, Email, Full Name, and Phone Number. | Live client-side search filter |
| **Credit Balance Overrides** | Manually grant, adjust, or revoke AI usage credits for student accounts. | Numeric credit editor in modal |
| **Tier Provisioning** | Assign subscription tiers: **Free**, **Pro**, or **Ultimate** with immediate feature unlock. | Tier selector dropdown |
| **Role Assignment & RBAC** | Elevate users to **admin** or assign access tiers (**user**, **student**, **banned**). | Role selector dropdown |
| **Cloud Notes Feature Toggle** | Explicitly toggle whether the user has access to Cloud Notes & Private Vector Vault. | Boolean toggle switch |
| **Dataset Merging Engine** | Dynamically merges Firebase Auth metadata (creation time, auth provider) with Firestore attributes. | Server-side `/api/admin/users` pipeline |
| **Auth & Access Telemetry** | Displays exact date & time stamps for User Signup and Last Login; links directly to filtered User Auth Logs. | In-row timestamps & "Auth Logs" action button |

---

## 3. Architecture & Technical Pipeline

```mermaid
sequenceDiagram
    autonumber
    actor Admin as System Administrator
    participant UI as Admin Users View (/admin/users)
    participant API as /api/admin/users (Next.js Route)
    participant Auth as Firebase Admin Auth (listUsers)
    participant DB as Firestore Admin (users collection)

    Admin->>UI: Opens User Ecosystem Dashboard
    UI->>API: GET /api/admin/users
    API->>Auth: Fetch Auth records (up to 1000 users)
    API->>DB: Fetch Firestore metadata documents
    API->>API: Merge Auth + Firestore records by UID
    API-->>UI: Returns Unified User Array
    UI-->>Admin: Renders Searchable User Matrix
    Admin->>UI: Edits Credits & Tier -> Clicks Save
    UI->>DB: UpdateDoc users/{uid} with new payload
    UI-->>Admin: Local state reflects update immediately
```

---

## 4. Data Models & Schemas

### TypeScript Interface: `PrepUserModel`
```typescript
export interface PrepUserModel {
  id: string;
  email: string;
  fullName: string | null;
  phoneNumber: string | null;
  credits: number;
  role: "admin" | "user" | "student" | "owner" | "banned";
  tier: "free" | "pro" | "ultimate";
  hasCloudNotes: boolean;
  createdAt: any;
}
```

### Mutation Payload:
```typescript
const updatePayload = {
  credits: tempCredits,
  role: tempRole,
  tier: tempTier,
  hasCloudNotes: tempCloudNotes,
};
```

---

## 5. Admin Step-by-Step Operations

1. **Locating a User**: Enter the user's email address or phone number in the search bar.
2. **Opening User Editor**: Click the **Edit Profile** button on the user row.
3. **Modifying Attributes**:
   - **Credits**: Adjust balance (e.g., granting $+100$ credits for customer support resolution).
   - **Tier**: Upgrade the user to **Pro** or **Ultimate**.
   - **Cloud Notes**: Enable to grant vector vault access.
   - **Role**: Assign `admin` for staff members or `banned` to lock out compromised accounts.
4. **Persisting Changes**: Click **Save Changes**. The update commits directly to Firestore and reflects instantly in the UI.

---

## 6. Security Guidelines & Audit Principles

> [!CAUTION]
> **Owner Role Protection**: The `owner` role cannot be reassigned or demoted through standard admin controls. Only direct database operations can alter owner permissions.

> [!IMPORTANT]
> **Zero-Loss Credit Auditing**: When manually adjusting user credits, always reference the corresponding ticket ID from the Support Desk in your operational log.
