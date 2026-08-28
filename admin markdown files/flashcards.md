# Flash Cards Config CMS — Admin Documentation

## 1. Overview & Scope
The **Flash Cards Config CMS** (`/admin/flashcards`) is the authoring and curation environment for micro-revision flashcards used by aspirants for active recall and spaced repetition.

In UPSC preparation, memorizing factual building blocks—such as Constitutional Articles (e.g., *Article 279A — GST Council*), environmental treaties (e.g., *Minamata Convention on Mercury*), and historical chronology—is essential for Prelims speed and Mains precision. Flash Cards condense these facts into dual-sided cards.

---

## 2. Core Capabilities & Feature Matrix

| Feature | Description | Key Action |
|---|---|---|
| **Dual-Faced Authoring** | Create cards with clear prompts on the **Front** and high-impact summaries on the **Back**. | Front & Back text areas |
| **Bilingual Support** | Publish flashcard decks in **English** and **Hindi** with language-separated storage. | Language toggle pills |
| **Topic Tagging** | Organize cards under precise micro-topics (e.g., *Polity Articles*, *Modern History Battles*, *Environment Conventions*). | Topic input field |
| **Instant Live Ingestion** | Writes directly to Firestore `flashcards` collection for immediate client-side sync. | `addFlashcard()` mutation |

---

## 3. Data Models & Schemas

### TypeScript Interface: `Flashcard`
```typescript
export interface Flashcard {
  id?: string;
  topic: string;
  frontText: string;             // Question, prompt, or term (e.g., 'Article 280')
  backText: string;              // Answer, key clauses, and UPSC facts (e.g., 'Finance Commission...')
  language: "English" | "Hindi";
  subject?: string;              // 'Polity', 'Economy', 'History', etc.
  difficulty?: "Easy" | "Medium" | "Hard";
  createdAt?: any;
}
```

---

## 4. Admin Step-by-Step Operations

1. **Select Language Medium**: Toggle between **English** and **Hindi** at the top right.
2. **Author Flashcard Content**:
   - **Topic**: Enter the specific category (e.g., *Constitutional Amendments*).
   - **Front Face**: Enter the prompt (e.g., *"What were the key provisions of the 44th Constitutional Amendment Act 1978?"*).
   - **Back Face**: Enter the bulleted takeaway:
     - Replaced 'internal disturbance' with 'armed rebellion' in Art. 352.
     - Removed Right to Property from Fundamental Rights (made legal right under Art. 300A).
     - Mandated written advice of Cabinet for Emergency proclamation.
3. **Commit & Publish**: Click **Publish Flash Card**. The card becomes available across student mobile and web decks.

---

## 5. Authoring Best Practices

> [!TIP]
> **The One-Concept Rule**: Each flashcard should test exactly one concept or list. Avoid cramming multiple unrelated topics into a single card back.

> [!IMPORTANT]
> **Use Bold Highlights on Back Face**: Keep the back face scannable in under 5 seconds so students can cycle through 50 cards in a 10-minute revision session.
