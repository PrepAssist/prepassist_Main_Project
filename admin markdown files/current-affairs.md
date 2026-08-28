# Current Affairs Bank CMS — Admin Documentation

## 1. Overview & Scope
The **Current Affairs Bank CMS** (`/admin/current-affairs`) is the central editorial and vector ingestion workstation for daily UPSC current affairs. It aggregates, filters, summarizes, tags, and vector-indexes news from premier national dailies (*The Hindu*, *The Indian Express*) and official government sources (*PIB — Press Information Bureau*).

Every article published here directly feeds the student **Daily News** feed and the **RAG Notes AI Vector Knowledge Base** in Pinecone.

---

## 2. Core Capabilities & Feature Matrix

| Sub-Module / Mode | Description | Key Capabilities |
|---|---|---|
| **PIB Automated Scraper** | Directly queries the Press Information Bureau website by date. | Date picker, release parser, batch summarizer |
| **Bulk Newspaper Extraction** | Upload full daily edition PDFs of *The Hindu* or *Indian Express*. | Automated OCR, article segmentation & UPSC value-add tagging |
| **Manual Article Authoring** | Custom editor for high-priority policy breakthroughs or Supreme Court verdicts. | Markdown WYSIWYG, source URL, GS paper tags, publish date |
| **Live RAG Vector Sync** | Triggers Pinecone vector embedding for newly published news items. | `/api/admin/rag-sync` with real-time streaming logs |
| **Article Management & Purging** | Search, inspect, edit, or delete published current affairs records. | Date-filtered article stream with delete guards |

---

## 3. Ingestion & Vectorization Pipeline

```mermaid
graph TD
    subgraph Sources
        S1[Daily PIB Feed]
        S2[Newspaper PDF: The Hindu / IE]
        S3[Manual Editorial Entry]
    end

    S1 --> ScraperAPI[/api/admin/pib]
    S2 --> ExtractorAPI[/api/admin/process-newspaper]
    S3 --> ManualForm[Current Affairs CMS Editor]

    ScraperAPI & ExtractorAPI & ManualForm --> Staging[Editorial Staging & Review]
    Staging --> Firestore[(Firestore: current_affairs)]
    
    subgraph Vector Sync
        Firestore --> RAGSync[/api/admin/rag-sync]
        RAGSync --> Chunker[Text Chunker: 3000 chars, 500 overlap]
        Chunker --> Embedder[Google Embeddings / OpenAI]
        Embedder --> Pinecone[(Pinecone Vector DB: cloud-vault)]
    end
```

---

## 4. Data Models & Schemas

### TypeScript Interface: `CurrentAffair`
```typescript
export interface CurrentAffair {
  id?: string;
  title: string;
  content: string;               // Markdown formatted with sub-headings
  summary?: string;              // 50-word quick synopsis
  source: string;               // 'PIB Delhi', 'The Hindu', 'Indian Express'
  sourceUrl?: string;
  publishDate: string;           // 'YYYY-MM-DD'
  paper?: "GS1" | "GS2" | "GS3" | "GS4" | "Prelims";
  tags: string[];                // e.g., ['#GS3_Economy', '#RBI', '#Inflation']
  isVectorIndexed?: boolean;
  createdAt: any;
}
```

---

## 5. Daily Editorial Workflow

1. **Step 1: Morning PIB Ingestion**:
   - Open `/admin/current-affairs` and navigate to the **PIB Scraper** tab.
   - Select today's date and click **Fetch Releases**.
   - Review the fetched press releases and click **Process & Publish to Feed**.
2. **Step 2: Newspaper Extraction**:
   - Switch to the **Bulk Extraction** tab.
   - Upload *The Hindu* daily PDF.
   - The Python extractor segments the newspaper into 8–12 core UPSC articles with Prelims Pointers and Mains Takeaways.
3. **Step 3: Triggering Vector Sync**:
   - Click the **Sync to RAG Vector DB** button.
   - The system embeds all unindexed articles and commits them to Pinecone, making them immediately retrievable in student RAG searches.

---

## 6. Editorial Standards for UPSC Content

> [!TIP]
> **The 3-Part Article Structure**: Every published current affair must contain:
> 1. **Why in News?** (Context & event summary)
> 2. **Key Highlights & Static Linkage** (Constitutional/statutory background, data)
> 3. **Prelims & Mains Pointers** (Probable question angles).

> [!IMPORTANT]
> **Mandatory GS Tagging**: Every article must include at least one official GS tag (e.g., `#GS2_Judiciary`, `#GS3_Environment`) to ensure correct filtering in student feeds.
