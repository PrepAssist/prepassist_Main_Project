# Saved Articles — In-Depth Documentation

## 1. Overview & Mission
The **Saved Articles** module is a smart web-clipping and current-affairs curation engine. Reading daily newspapers (*The Hindu*, *The Indian Express*) and policy portals (*PIB*, *Down to Earth*, *LiveMint*, *EPW*) is indispensable for UPSC Civil Services preparation. However, aspirants often lose track of saved bookmarks or spend hours manually copying editorial text into documents.

The Saved Articles module allows aspirants to save article URLs, automatically extract cleaned readable text (stripping ads and clutter), and instantly convert high-yield editorials into structured **Cloud Notes** categorized by GS Paper and Optional subjects.

---

## 2. Core Capabilities & Feature Matrix

| Feature | Description | Key User Action |
|---|---|---|
| **URL Bookmarking** | Paste article links from any news website or government portal with instant title fetching. | URL input bar & **Save Article** button |
| **Clean Text Extraction** | Scrapes the core editorial body, removing paywall popups, navigation headers, and ads. | **Extract & Read** modal |
| **One-Click Note Conversion** | Converts extracted article text directly into a structured note in the user's **Notes Tracker**. | **Save as Cloud Note** button |
| **Subject & Paper Tagging** | Assign the extracted article directly to a Core Subject (e.g., *Polity*, *Environment*) or Optional Subject. | Subject selector dropdown |
| **Real-Time Subscription Sync** | Changes, deletions, and additions sync instantly across devices via real-time Firestore listeners. | `subscribeSavedWebsites()` listener |
| **Sub-String Search** | Fast client-side filtering across article URLs, titles, and extracted content snippets. | Search bar |

---

## 3. Architecture & Technical Pipeline

```mermaid
sequenceDiagram
    autonumber
    actor Aspirant as UPSC Aspirant
    participant Client as Saved Articles UI
    participant Scraper as Web Scraper & Article Extractor API
    participant Store as Firestore (saved_websites)
    participant Notes as Cloud Notes Engine (cloud_notes)

    Aspirant->>Client: Pastes Editorial URL (e.g., Indian Express)
    Client->>Store: Save URL record to users/{userId}/saved_websites
    Aspirant->>Client: Clicks 'Extract & Read'
    Client->>Scraper: POST /api/scrape (URL)
    Scraper-->>Client: Returns Clean Title + Main Article Markdown
    Client-->>Aspirant: Displays distraction-free reading modal
    Aspirant->>Client: Selects Subject (e.g. 'International Relations') & clicks 'Save to Notes'
    Client->>Notes: saveCloudNote({ title, content, subject, sourceUrl })
    Notes-->>Client: Confirmation & Badge
    Client-->>Aspirant: Article converted into searchable GS-2 Note
```

### Technical Components:
- **Client Route**: `src/app/saved-articles/page.tsx`
- **Data Layer**: `src/lib/saved_articles.ts` (`subscribeSavedWebsites`, `addSavedWebsite`, `deleteSavedWebsite`, `updateSavedWebsite`)
- **Cloud Note Bridge**: `src/lib/cloud_notes.ts` (`saveCloudNote`)

---

## 4. Data Models & Schemas

### TypeScript Interface: `SavedWebsite`
```typescript
export interface SavedWebsite {
  id: string;
  userId: string;
  url: string;
  title?: string;
  extractedContent?: string;
  subject?: string;
  notes?: string;
  createdAt: number;
  updatedAt?: number;
}
```

---

## 5. Step-by-Step User Journey

1. **Clip an Article**:
   - Aspirant copies a URL from *The Hindu* or *PIB*.
   - Navigates to `/saved-articles` and pastes the URL into the top input bar.
   - Clicks **Save Link**. The article is cataloged immediately in the cards grid.
2. **Extract & Read**:
   - Click the **Read Article** button on any card.
   - The extraction modal opens, displaying the clean editorial text in distraction-free typography.
3. **Save to UPSC Subject Notes**:
   - In the modal header, select the target Subject (e.g., *Economy & Agriculture* or *Internal Security*).
   - Click **Save as Note**.
   - The article is converted into a full `CloudNote`, automatically tagged with the origin source URL, ready for further editing or RAG search.
4. **Organize & Purge**: Use the delete icon to remove processed articles or use search to find past bookmarked editorials.

---

## 6. Current Affairs Integration Strategies

> [!TIP]
> **The 24-Hour Rule for Editorials**: Do not hoard hundreds of saved URLs. Every evening, spend 30 minutes opening your Saved Articles, extracting the top 3 editorials, and converting them into structured GS notes with your own 2-bullet summary.

> [!IMPORTANT]
> **PIB Press Release Conversion**: Regularly clip PIB scheme announcements into Saved Articles and file them under *Governance & Schemes (GS-2)* to build an authentic government data repository for Mains.
