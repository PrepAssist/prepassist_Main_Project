# Query Your Database (RAG Notes AI) — In-Depth Documentation

## 1. Overview & Mission
**Query Your Database (RAG Notes AI)** is a state-of-the-art Retrieval-Augmented Generation engine designed specifically for UPSC Civil Services study notes synthesis and semantic search across an aspirant's private digital library.

Instead of manually searching through hundreds of pages across dozens of PDFs to find what a report said about *"Capital Adequacy Ratio"* or *"Tribal Land Rights"*, aspirants can converse directly with their document vault. The system retrieves exact semantic passages and synthesizes structured, UPSC-caliber markdown answers with source citations.

---

## 2. Core Capabilities & Feature Matrix

| Feature | Description | Technical Implementation |
|---|---|---|
| **Semantic Vector Retrieval** | Queries vector embeddings to find conceptually relevant text even when exact keywords differ. | Pinecone `cloud-vault` index with similarity score $\ge 0.60$ |
| **Strict Multi-Tenant Isolation** | Hardware-level query filtering ensures an aspirant only retrieves passages from their own uploaded documents. | Pinecone metadata filter `{ userId: { $eq: user.uid } }` |
| **Dual Knowledge Grounding** | Combines the user's private documents with PrepAssist's curated real-time Current Affairs database. | Multi-namespace Pinecone vector query |
| **Direct Citations & Lineage** | Every generated synthesis clearly cites the source document and page number for verification. | Context passage reference mapping |
| **One-Click Export to Notes** | Save any synthesized answer directly into the **Notes Tracker** as a permanent study note. | **Save to Notes** button with subject picker |
| **Direct Knowledge Ingestion** | Paste raw text or clippings into the ingestion console for instant vector embedding. | `handleSeed()` ingestion pipeline |

---

## 3. Architecture & Technical Pipeline

```mermaid
sequenceDiagram
    autonumber
    actor Aspirant as UPSC Aspirant
    participant Client as RAG Notes UI
    participant Embed as Google Embeddings API
    participant Vector as Pinecone Vector Store
    participant LLM as Gemini 2.0 Flash / GPT-4o
    participant Notes as Notes Tracker DB

    Aspirant->>Client: Types Query: "What are the environmental impacts of deep sea mining?"
    Client->>Embed: Generate Query Vector (768 / 1536 dim)
    Embed-->>Client: Returns Query Embedding Vector
    Client->>Vector: Query Top-K Vectors (filter: { userId: user.uid }, threshold >= 0.60)
    Vector-->>Client: Returns Retrieved Chunks from User's Vault + Current Affairs DB
    Client->>LLM: Pass UPSC Synthesis Prompt + Retrieved Context + User Query
    LLM-->>Client: Streams Structured Markdown Answer with Citations
    Client-->>Aspirant: Displays Comprehensive UPSC Study Note
    Aspirant->>Client: Clicks 'Save to Notes' (Subject: GS-3 Environment)
    Client->>Notes: saveCloudNote(synthesizedContent)
```

### Technical Rules & Constraints:
- **Vector Index**: Pinecone `cloud-vault` index.
- **Embedding Model**: Google Embeddings (`generateUPSCIdentity` pipeline).
- **Chunking Strategy**: 3,000 characters per chunk with 500-character sliding overlap.
- **Strict Isolation Rule**: Vector queries **MUST** include metadata filter `{ userId: { $eq: userId } }`. Cross-user vector retrieval is strictly prohibited.

---

## 4. Data Models & Schemas

### TypeScript Interfaces
```typescript
export interface RAGHistoryEntry {
  id: string;
  userId: string;
  query: string;
  response: string;
  sourceCitations?: {
    documentTitle: string;
    pageNumber?: number;
    similarityScore: number;
  }[];
  timestamp: number;
}
```

---

## 5. Step-by-Step User Journey

1. **Ingest or Verify Documents**: Ensure your study materials (e.g., *NCERT Geography*, *Vision IAS Monthly*, *Budget Speech*) are uploaded in **Cloud Vault** or paste raw text into the Ingestion box at `/rag-notes`.
2. **Formulate a UPSC Query**:
   - *Example 1*: *"Summarize the key recommendations of the 15th Finance Commission regarding horizontal tax devolution."*
   - *Example 2*: *"Compare the powers of Lok Sabha vs Rajya Sabha regarding Money Bills with relevant constitutional articles."*
3. **Inspect the Synthesized Output**:
   - The RAG engine returns a structured study note with headings, constitutional articles, data tables, and bulleted takeaways.
   - Look at the bottom citation badge to see which of your uploaded PDFs provided the context.
4. **Save to Notes Tracker**:
   - Click the **Save to Notes** icon.
   - Select your target subject (e.g., *Polity & Governance*) and add tags (e.g., `#GS2`, `#FinanceCommission`).
   - The note is immediately stored in your **Notes Tracker** for offline access and revision.

---

## 6. High-Yield Query Formulation Tips

> [!TIP]
> **Use Mains-Directive Phrasing**: Instead of searching single keywords (e.g., *"Federalism"*), ask full analytical questions: *"Explain the friction points between Centre and States regarding GST compensation and Article 293 borrowing limits."*

> [!IMPORTANT]
> **Cross-Reference Checking**: Always verify citations using the document name attached to the response to quickly locate the full chapter in your uploaded PDF when needed.
