# Promotional Matrix CMS — Admin Documentation

## 1. Overview & Scope
The **Promotional Matrix CMS** (`/admin/promocodes`) is the campaign and discount voucher engine for PrepAssist AI. It enables growth, marketing, and operations teams to issue promotional coupon codes, allocate promotional credit bonuses, configure usage caps, track redemptions, and toggle campaigns on or off in real time.

---

## 2. Core Capabilities & Feature Matrix

| Feature | Description | Admin Parameter |
|---|---|---|
| **Coupon Code Creation** | Generate unique alphanumeric promo codes (e.g., `UPSC2026`, `AIR1BONUS`). | `newCode` string |
| **Credit Grant Allocation** | Define the exact number of AI credits granted upon redemption (e.g., `50 credits`). | `newCredits` numeric input |
| **Usage Cap Limits** | Set maximum total redemptions across all users (e.g., first 500 redemptions). | `newMaxUses` numeric input |
| **Campaign Status Toggle** | Instantly activate or pause promotional codes with zero downtime. | `togglePromocodeStatus()` toggle |
| **Real-Time Redemptions Ledger** | Displays total times redeemed vs. allowed maximum usage for each campaign. | Progress ratio indicator |

---

## 3. Architecture & Technical Pipeline

```mermaid
sequenceDiagram
    autonumber
    actor Admin as Marketing / Operations Admin
    participant UI as Promocodes Admin View
    participant DB as Firestore (promocodes collection)
    actor Student as UPSC Student
    participant Redeem as Redeem API Engine

    Admin->>UI: Creates Code: 'IAS100' (100 Credits, 500 Max Uses)
    UI->>DB: createPromocode('IAS100', 100, 500)
    DB-->>UI: Code Active in Global Ledger
    Student->>Redeem: Redeems 'IAS100' in Student Account
    Redeem->>DB: Verify active status & check currentUses < maxUses
    Redeem->>DB: Increment currentUses & append student uid to redeemedBy array
    Redeem-->>Student: Credits (+100) added to student wallet
```

---

## 4. Data Models & Schemas

### TypeScript Interface: `Promocode`
```typescript
export interface Promocode {
  code: string;                  // e.g., 'TOPPER2026'
  credits: number;               // Bonus credits awarded upon redemption
  maxUses: number;               // Maximum allowed redemptions
  currentUses: number;           // Total successful redemptions to date
  isActive: boolean;
  redeemedBy?: string[];         // Array of user IDs who have redeemed this code
  createdAt: any;
  expiresAt?: any;
}
```

---

## 5. Admin Step-by-Step Operations

1. **Launch a Promotional Campaign**:
   - Navigate to `/admin/promocodes`.
   - Enter **Promo Code Name** (uppercase recommended, e.g., `REVISE50`).
   - Enter **Credit Value** (e.g., `50`).
   - Enter **Max Redemptions** (e.g., `200`).
   - Click **Create Promo Code**.
2. **Monitoring Campaign Utilization**:
   - Inspect the live table to view the `Used / Total` counter.
3. **Pausing / Terminating a Campaign**:
   - Click the **Pause** icon next to an active code to immediately invalidate future redemption attempts without deleting historical records.

---

## 6. Campaign Security Guidelines

> [!CAUTION]
> **One-Time Redemption Constraint**: The redemption engine strictly enforces that each student UID can redeem a specific promo code at most once.

> [!IMPORTANT]
> **Cap Verification for Social Campaigns**: For public influencer or social media campaigns, always set an explicit `maxUses` cap to avoid credit inflation.
