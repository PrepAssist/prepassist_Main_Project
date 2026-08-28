# Support Desk CMS — Admin Documentation

## 1. Overview & Scope
The **Support Desk CMS** (`/admin/support`) is the ticketing and customer issue resolution center for PrepAssist AI. It enables support operators to triage user inquiries, troubleshoot payment disputes, address document extraction bugs, and communicate solutions to UPSC aspirants.

---

## 2. Core Capabilities & Feature Matrix

| Feature | Description | Action |
|---|---|---|
| **Real-Time Ticket Stream** | Live Firestore listener automatically streams new student tickets as they are submitted. | `onSnapshot()` on `support_requests` |
| **Status Toggle (Open / Closed)** | One-click resolution status toggle with immediate color-coded feedback. | `toggleStatus()` action button |
| **Category Classification** | Groups tickets by category (**Payment/Billing**, **AI Evaluation Query**, **Bug Report**, **Account Access**). | Category badge filter |
| **Direct Email Integration** | One-click `mailto:` launcher pre-populated with student email and ticket subject. | Direct mailto link button |
| **Multi-Parameter Search** | Search tickets across Student Name, Email Address, and Inquiry Description. | Live search bar |

---

## 3. Architecture & Data Flow

```mermaid
sequenceDiagram
    autonumber
    actor Student as UPSC Student
    participant Form as Student Support Form (/support)
    participant DB as Firestore (support_requests)
    actor Operator as Support Admin
    participant CMS as Admin Support Desk (/admin/support)

    Student->>Form: Submits Issue (Category: "Payment Error", Description: "...")
    Form->>DB: addDoc({ name, email, category, description, status: "open", createdAt })
    DB-->>CMS: onSnapshot pushes new ticket to Admin Desk
    CMS-->>Operator: Displays Urgent Red/Open Alert Badge
    Operator->>CMS: Reviews description & clicks Email Student
    Operator->>CMS: Resolves issue & clicks 'Mark as Closed'
    CMS->>DB: updateDoc({ status: "closed" })
```

---

## 4. Data Models & Schemas

### TypeScript Interface: `SupportRequest`
```typescript
export interface SupportRequest {
  id: string;
  name: string;
  email: string;
  category: "Billing" | "AI Generation" | "Notes Tracker" | "General";
  description: string;
  status: "open" | "closed";
  createdAt: any;
}
```

---

## 5. Support Resolution Playbook

1. **Triage Priority**:
   - 🔴 **P1 (Billing / Deductions)**: Immediate reconciliation via `/admin/payments`.
   - 🟡 **P2 (Document OCR / PDF Parser Error)**: Check file size and format, advise student on optimal page ranges.
   - 🟢 **P3 (Study Guidance / Feature Request)**: Route to AI Mentor strategy recommendations or product backlog.
2. **Closing a Ticket**: Once the student is assisted, click **Mark as Resolved** to toggle status from `open` to `closed`.
