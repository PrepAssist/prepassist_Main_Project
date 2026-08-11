<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# RAG Notes AI Guidelines & Architecture

## Overview & Logic
RAG Notes AI is a Retrieval-Augmented Generation engine designed for UPSC Civil Services study notes generation and real-time current affairs synthesis:
1. **Vector Indexing**: Notes and documents are chunked (3000 chars, 500 overlap) and embedded into Pinecone (`cloud-vault` index) using Google Embeddings (`generateUPSCIdentity`).
2. **Retrieval**: User topics query Pinecone similarity vectors (similarity score threshold $\ge 0.60$) across Vault Uploads and Current Affairs DB.
3. **Augmented Generation**: Context passages are combined with UPSC Prompt Templates and synthesized by LLMs (Gemini Flash / GPT-4o) into structured Markdown study manuals.
5. **Strict Per-User Isolation (Multi-Tenancy)**: Vector queries MUST filter by `userId` (e.g. `{ userId: { $eq: userId } }`) so that retrieved context passages belong strictly to the querying user's uploaded data. Cross-user vector retrieval is strictly prohibited.

## Development Constraints & Scope Rules
- **Scoped Edits**: Only modify code strictly related to RAG Notes AI (`src/app/rag-notes/`, `src/app/api/notes/`, `src/app/api/rag/`, `Extractor/app/api/notes.py`, `Extractor/app/retrieval/langchain_notes.py`).
- **No Unrelated Code Changes**: Do not touch unrelated features or modules unless explicitly instructed.
- **Regression Prevention**: When modifying RAG Notes logic, verify dependencies to prevent breaking adjacent features such as Cloud Vault storage, Notes Tracker, Current Affairs tagging, or the User Credit Ledger.
- **Enforce Per-User Filtering**: Always pass `userId` in note generation requests and apply Pinecone metadata filtering (`filter: { userId: userId }`) during vector retrieval.

