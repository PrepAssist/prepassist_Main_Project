# Question Bank CMS — Admin Documentation

## 1. Overview & Scope
The **Question Bank CMS** (`/admin/question-bank`) manages the thousands of UPSC Prelims MCQs powering the student-facing **Prelims Question Bank** and **AI Prelims Array**. It provides content curators and subject matter experts (SMEs) with high-throughput bulk ingestion utilities, universal CSV/JSON parsers, bilingual authoring tools, and moderation controls.

---

## 2. Core Capabilities & Feature Matrix

| Feature | Description | Key Mechanism |
|---|---|---|
| **Universal CSV Parser** | Ingests batches of 100–1,000 MCQs from spreadsheets; auto-detects commas, semicolons, and tabs. | `parseCSV()` heuristic token scanner |
| **JSON Bulk Ingestion** | Direct ingestion of structured JSON arrays exported from AI pipelines or coaching question banks. | Native JSON schema validator |
| **Manual MCQ Authoring** | Dedicated form with stem, options (A, B, C, D), correct option selector, subject, and rich explanation. | Dynamic state form |
| **Bilingual Classification** | Categorizes questions by language (**English** or **Hindi**) to maintain strict medium separation. | `language` index field |
| **Real-Time Live Feed** | View, search, and delete newly ingested questions via real-time Firestore snapshots. | `subscribeQuestions()` listener |
| **UPSC Format Staging** | Formats multi-statement stems with bolding, indentation, and Roman numeral lists. | `formatUPSC()` utility |

---

## 3. Bulk CSV Schema & Ingestion Format

Administrators can upload standard CSV spreadsheets following this columnar structure:

| Column # | Field Name | Description | Example |
|---|---|---|---|
| `1` | `Question Text` | Question stem including statements (1, 2, 3...) | *"Consider the following statements regarding..."* |
| `2` | `Option A` | Text for Option A | *"1 only"* |
| `3` | `Option B` | Text for Option B | *"1 and 2 only"* |
| `4` | `Option C` | Text for Option C | *"2 and 3 only"* |
| `5` | `Option D` | Text for Option D | *"1, 2 and 3"* |
| `6` | `Correct Option` | Single letter identifier (`A`, `B`, `C`, `D`) | `B` |
| `7` | `Explanation` | Exhaustive statement-by-statement reasoning | *"Statement 1 is correct because... Statement 2 is..."* |
| `8` | `Subject` | Core UPSC GS subject | `Polity` |
| `9` | `Language` | Language medium | `English` or `Hindi` |

---

## 4. Architecture & Technical Pipeline

```mermaid
graph TD
    CSVFile[Bulk CSV / Excel File] --> CSVParsingEngine[parseCSV Tokenizer]
    JSONFile[Bulk JSON File] --> JSONParsingEngine[JSON Array Normalizer]

    CSVParsingEngine & JSONParsingEngine --> BatchValidator[UPSC Integrity Validator]
    BatchValidator --> BulkAPI[bulkAddQuestions]
    BulkAPI --> FirestoreBatch[(Firestore: question_bank Batches of 500)]

    subgraph Moderation & Subscription
        FirestoreBatch --> LiveFeed[subscribeQuestions]
        LiveFeed --> AdminTable[Admin CMS Question Table]
        AdminTable --> DeleteAction[deleteQuestion]
    end
```

---

## 5. Admin Step-by-Step Operations

1. **Bulk Uploading Questions**:
   - Navigate to `/admin/question-bank` $\rightarrow$ **Bulk Ingest** tab.
   - Drag and drop your `.csv` or `.json` question batch.
   - The parser inspects columns and previews the first 5 questions with validation badges.
   - Click **Commit to Question Bank**. Batches are written in transactions of 500 records.
2. **Authoring a Single Question**:
   - Switch to the **Manual Entry** tab.
   - Enter the question stem, fill Options A through D, select the correct option radio button, and paste the comprehensive UPSC explanation.
   - Assign the Subject (e.g., *Environment & Ecology*) and Language.
   - Click **Save Question**.
3. **Auditing & Moderation**:
   - Scroll to the **Live Database** table.
   - Search for specific keywords (e.g., *"National Green Tribunal"*) to review existing questions and delete outdated or duplicate entries.

---

## 6. Content Quality Standards

> [!TIP]
> **Trap Statement Verification**: Always ensure that explanations explicitly refute incorrect statements by citing official statutory acts, constitutional articles, or government reports.

> [!IMPORTANT]
> **Delimiter Cleanliness**: When exporting from Excel to CSV, ensure cell contents containing commas are properly wrapped in quotes to prevent token misalignment.
