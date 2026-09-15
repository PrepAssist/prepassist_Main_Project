# PrepAssist AI — Admin CMS Architecture & Operations Manual

Welcome to the comprehensive operational, architectural, and security documentation for the **PrepAssist AI Admin CMS**. This suite empowers administrators, subject matter experts (SMEs), and operations teams to manage the UPSC platform's users, content pipelines, AI vector indexes, financial ledgers, and telemetry.

---

## 🏛️ Admin Modules Directory

| # | Admin Module | Documentation Link | Core Scope & Responsibilities |
|---|---|---|---|
| 01 | **User Ecosystem** | [users.md](file:///Users/praneeth/Desktop/PrepAssist-dashboard/Website/admin%20markdown%20files/users.md) | User management, RBAC (`user`, `student`, `admin`, `owner`), credit balance overrides & tier provisioning |
| 02 | **Financial Ledger** | [payments.md](file:///Users/praneeth/Desktop/PrepAssist-dashboard/Website/admin%20markdown%20files/payments.md) | Razorpay transaction verification, credit purchases, plan upgrades & revenue analytics |
| 03 | **Support Desk** | [support.md](file:///Users/praneeth/Desktop/PrepAssist-dashboard/Website/admin%20markdown%20files/support.md) | Student support tickets, payment issue resolutions, bug reporting & triage |
| 04 | **Hashtag Ontology** | [tags.md](file:///Users/praneeth/Desktop/PrepAssist-dashboard/Website/admin%20markdown%20files/tags.md) | UPSC micro-topic taxonomy, syllabus keyword mapping & global tagging system |
| 05 | **Notes Staging Triage** | [notes.md](file:///Users/praneeth/Desktop/PrepAssist-dashboard/Website/admin%20markdown%20files/notes.md) | Master UPSC syllabus notes review, extraction quality check & public publishing pipeline |
| 06 | **X-Ray Matrix Library** | [xray-library.md](file:///Users/praneeth/Desktop/PrepAssist-dashboard/Website/admin%20markdown%20files/xray-library.md) | Standard textbook PDF ingestion, OCR batching, 5-layer dimensional vectorization |
| 07 | **Curriculum Maps** | [maps.md](file:///Users/praneeth/Desktop/PrepAssist-dashboard/Website/admin%20markdown%20files/maps.md) | Cartographic question datasets, map-pointing markers, GIS coordinates & geographical assets |
| 08 | **Current Affairs Bank** | [current-affairs.md](file:///Users/praneeth/Desktop/PrepAssist-dashboard/Website/admin%20markdown%20files/current-affairs.md) | Daily news aggregation, PIB pipeline, news summarization & real-time vector indexing |
| 09 | **Question Bank DB** | [question-bank.md](file:///Users/praneeth/Desktop/PrepAssist-dashboard/Website/admin%20markdown%20files/question-bank.md) | Prelims MCQ database, bulk CSV/JSON question ingestion, bilingual editing & moderation |
| 10 | **Mains Answer Bank DB** | [mains-bank.md](file:///Users/praneeth/Desktop/PrepAssist-dashboard/Website/admin%20markdown%20files/mains-bank.md) | UPSC GS 1–4 & Essay model question curation, IBC structure validation & model answers |
| 11 | **Flash Cards Config** | [flashcards.md](file:///Users/praneeth/Desktop/PrepAssist-dashboard/Website/admin%20markdown%20files/flashcards.md) | Micro-revision decks, spaced repetition card authoring & subject indexing |
| 12 | **Promotional Matrix** | [promocodes.md](file:///Users/praneeth/Desktop/PrepAssist-dashboard/Website/admin%20markdown%20files/promocodes.md) | Discount coupon creation, affiliate referral campaigns, quota limits & expiration rules |
| 13 | **Push Notifications** | [notifications.md](file:///Users/praneeth/Desktop/PrepAssist-dashboard/Website/admin%20markdown%20files/notifications.md) | Broadcast message center, segment targeting (All/Pro/Free), FCM alerts & Engagespot |
| 14 | **Content Blog** | [blog.md](file:///Users/praneeth/Desktop/PrepAssist-dashboard/Website/admin%20markdown%20files/blog.md) | Public SEO articles, IAS toppers' strategies, syllabus guides & WYSIWYG publishing |
| 15 | **Marketing Reels** | [reels.md](file:///Users/praneeth/Desktop/PrepAssist-dashboard/Website/admin%20markdown%20files/reels.md) | Short educational video clips, Mux video transcoding, thumbnails & engagement metrics |
| 16 | **Social Moderation** | [social.md](file:///Users/praneeth/Desktop/PrepAssist-dashboard/Website/admin%20markdown%20files/social.md) | Community discussion feeds, student study groups, comment moderation & anti-spam |
| 17 | **User Auth Logs** | [logs.md](file:///Users/praneeth/Desktop/PrepAssist-dashboard/Website/admin%20markdown%20files/logs.md) | High-precision access audit trail for registrations, logins, and logouts with multi-parameter filters |
| 18 | **Notes System** | [notes-system.md](file:///Users/praneeth/Desktop/PrepAssist-dashboard/Website/admin%20markdown%20files/notes-system.md) | Centralized notes administration, templates, and content management console |

---

## 🔐 Admin CMS Architecture & Security Model

```mermaid
graph TD
    Admin([Administrator / SME]) --> AdminPortal[Admin CMS Portal /admin]
    AdminPortal --> AuthCheck{Role Guard: admin / owner}
    
    subgraph Data & Pipeline Layer
        AuthCheck -->|User & Credits| AdminUsersAPI[/api/admin/users]
        AuthCheck -->|Current Affairs Vectorization| RAGSyncAPI[/api/admin/rag-sync]
        AuthCheck -->|Textbook OCR & Ingestion| XRayIngestAPI[/api/admin/xray-ingest]
        AuthCheck -->|Payment Audit & Subscriptions| RazorpayLedger[(Firestore: payments)]
        AuthCheck -->|Content Moderation| MasterContent[(Firestore: question_bank, mains_questions)]
    end
    
    subgraph Storage & Vector Infrastructure
        RAGSyncAPI --> Pinecone[(Pinecone Vector Store: cloud-vault)]
        XRayIngestAPI --> Pinecone
        AdminUsersAPI --> FirebaseAdmin[Firebase Admin SDK / Firestore Admin]
    end
```

---

## 🛡️ Security & Role-Based Access Control (RBAC)
- **Superadmin / Owner**: Full system privileges including direct user credit balance modifications, financial refunds, and system configuration.
- **Content SME / Admin**: Access to Question Bank, Mains Bank, Notes Triage, Current Affairs, and Blog management.
- **Support Operator**: Access restricted to Support Desk tickets, user lookup, and transaction verification.
