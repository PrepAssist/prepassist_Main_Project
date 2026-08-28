# Global Financial Ledger CMS — Admin Documentation

## 1. Overview & Scope
The **Global Financial Ledger CMS** (`/admin/payments`) is the financial telemetry, transaction auditing, and subscription ledger console for PrepAssist AI. It unifies payment gateway events (Razorpay) with student credit ledger allocations, providing executive dashboards, transaction verification tools, and Lifetime Value (LTV) metrics.

---

## 2. Core Capabilities & Feature Matrix

| View Mode | Description | Key Metrics & Actions |
|---|---|---|
| **Global Transaction Stream** | Chronological feed of all transactions across all users. | Payment ID, Student Email, Amount (INR), Plan Name, Status (`Success` / `Failed` / `Pending`), Timestamp |
| **Account Financial Matrix** | Aggregates financial history grouped per student account. | Total Spent (LTV), Credits Remaining, Credits Consumed, Pro vs Ultimate purchase counts |
| **Deep Account Audit Modal** | Inspects individual user financial profiles and all past orders. | Detailed transaction timeline, phone number, plan tier |
| **Fast Clipboard Copier** | One-click copying of Razorpay Transaction IDs and User IDs for dispute resolution. | `handleCopy()` with visual feedback |
| **Search & Status Filtering** | Substring search across payment IDs, customer emails, and plan types. | Multi-parameter search filter |

---

## 3. Architecture & Financial Data Pipeline

```mermaid
sequenceDiagram
    autonumber
    actor Student as Student
    participant Gate as Razorpay Gateway
    participant Webhook as Next.js Webhook (/api/razorpay/webhook)
    participant DB as Firestore (users/{uid}/transactions & users/{uid})
    actor Admin as Finance / Support Admin
    participant CMS as Payments CMS View (/admin/payments)

    Student->>Gate: Completes UPI / Card / Netbanking Checkout
    Gate->>Webhook: Sends payment.captured event with signature
    Webhook->>Webhook: Verify SHA256 signature
    Webhook->>DB: Log transaction record & increment student credits
    Admin->>CMS: Opens Financial Ledger Dashboard
    CMS->>DB: Fetch global transactions & aggregate account summaries
    CMS-->>Admin: Displays Live Financial Stream & LTV Metrics
```

---

## 4. Data Models & Schemas

### TypeScript Interfaces
```typescript
export interface AdminTransactionRecord {
  id: string;                    // Razorpay Payment ID (e.g., 'pay_N9xQ8z...')
  userId: string;
  email: string;
  amount: number;                // Credits purchased
  costINR: number;               // Gross INR amount (e.g., ₹499, ₹1,999)
  planName: string;              // 'Pro Plan', 'Ultimate Pass', 'Cloud Vault Top-Up'
  status: 'Success' | 'Failed' | 'Pending';
  createdAt: Date;
}

export interface AccountSummary {
  userId: string;
  email: string;
  fullName: string;
  phoneNumber: string;
  tier: string;
  creditsUsed: number;
  creditsRemaining: number;
  totalSpent: number;            // Total INR gross contribution
  transactions: AdminTransactionRecord[];
}
```

---

## 5. Admin Dispute & Reconciliation Workflow

1. **Resolving Payment Queries**:
   - A student contacts support stating: *"Payment deducted but credits not added."*
   - Admin searches by student email or Razorpay `pay_...` ID in `/admin/payments`.
2. **Auditing Transaction Status**:
   - If status is `Success`: Verify if credits were added by checking `creditsRemaining`.
   - If status is `Failed` or `Pending`: Confirm webhook capture failure in Razorpay dashboard.
3. **Manual Reconciliation**:
   - If payment succeeded on Razorpay but webhook was delayed, open `/admin/users`, locate the user, and manually credit the balance with the corresponding ticket ID logged.

---

## 6. Financial Compliance Guidelines

> [!IMPORTANT]
> **Signature Verification**: Never manually mark a transaction as `Success` in the database without verifying the captured state in the official Razorpay merchant dashboard.
