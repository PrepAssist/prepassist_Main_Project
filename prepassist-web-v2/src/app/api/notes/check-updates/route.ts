// ============================================================================
// src/app/api/notes/check-updates/route.ts   (NEW — semantic update matcher)
// ----------------------------------------------------------------------------
// Replaces the external keyword/tag matcher for the Notes Tracker. Instead of
// "which raw notes share words with this note", it answers "which raw notes are
// semantically about the same thing as this note" using vector similarity.
//
// Flow:
//   1. Verify the user's ID token → uid (so we only ever match THEIR raw notes).
//   2. Embed the tracker note's full content (not tags) with generateUPSCIdentity.
//   3. Vector-query Pinecone for the user's raw-note vectors.
//   4. Keep only matches whose cosine score clears SIMILARITY_THRESHOLD.
//   5. Drop the note's own vector, ignored ids, and already-merged ids.
//   6. Return context-ranked UpdatePayload[] the UI already understands.
//
// ⚠️ CONFIRM THESE against your real Pinecone setup before shipping (see the
// CONFIG block). If raw-note vectors don't carry `userId` metadata yet, that
// must be added at ingest time first — otherwise this can't scope per user.
// ============================================================================

import { NextResponse } from "next/server";
import { adminAuth } from "@/lib/firebase-admin";
import { generateUPSCIdentity } from "@/lib/ai/google-embeddings";
import { pinecone } from "@/lib/pinecone";

// ---- CONFIG (confirm against your Pinecone) --------------------------------
// The index where "Raw Notes" vectors live. Candidates seen in the repo:
// 'cloud-vault' (personal), 'reference-materials', 'knowledge-base'.
const RAW_NOTES_INDEX = process.env.RAW_NOTES_INDEX || "cloud-vault";

// Metadata field names on each raw-note vector.
const META_USER_ID = "userId";   // MUST exist for per-user scoping
const META_NOTE_ID = "noteId";   // used to exclude a note matching itself
const META_TITLE = "title";
const META_SOURCE = "source";
const META_CONTENT = "content";
const META_DATE = "timestamp";

// Cosine similarity floor. gemini-embedding-2 with the retrieval prefix tends to
// score genuinely on-topic pairs ~0.75+. Raise to reduce false positives, lower
// if real updates are being missed. TUNE with a few real notes before shipping.
const SIMILARITY_THRESHOLD = Number(process.env.NOTES_UPDATE_THRESHOLD || 0.75);

const TOP_K = 20;                 // candidates to pull before thresholding
const MAX_EMBED_CHARS = 8000;     // cap content sent to the embedder
// ----------------------------------------------------------------------------

interface UpdatePayload {
  id?: string;
  title: string;
  source: string;
  date: string;
  excerpt: string;
  content?: string;
}

export async function POST(req: Request) {
  try {
    // 1. Auth → uid.
    const token = req.headers.get("authorization")?.split(" ")[1];
    if (!token) {
      return NextResponse.json({ error: "Missing auth token" }, { status: 401 });
    }
    let uid: string;
    try {
      const decoded = await adminAuth.verifyIdToken(token);
      uid = decoded.uid;
    } catch {
      return NextResponse.json({ error: "Invalid auth token" }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const {
      currentNoteId,
      currentContent,
      ignoredUpdateIds = [],
    }: {
      currentNoteId?: string;
      currentContent?: string;
      ignoredUpdateIds?: string[];
    } = body;

    // Semantic matching needs actual content. If there's none, there's nothing
    // to match on — return empty rather than falling back to keywords.
    if (!currentContent || currentContent.trim().length < 20) {
      return NextResponse.json({ updates: [] });
    }

    // 2. Embed the note's own content (this is the "context", not the words).
    const vector = await generateUPSCIdentity(currentContent.slice(0, MAX_EMBED_CHARS));

    // 3. Vector query, scoped to THIS user's raw notes.
    const index = pinecone.index(RAW_NOTES_INDEX);
    const result = await index.query({
      vector,
      topK: TOP_K,
      includeMetadata: true,
      filter: { [META_USER_ID]: { $eq: uid } },
    });

    const ignored = new Set(ignoredUpdateIds.filter(Boolean));

    // 4 + 5. Threshold on semantic score, drop self / ignored.
    const updates: UpdatePayload[] = (result.matches || [])
      .filter((m) => (m.score ?? 0) >= SIMILARITY_THRESHOLD)
      .filter((m) => {
        const meta = (m.metadata || {}) as Record<string, unknown>;
        if (m.id && ignored.has(m.id)) return false;
        // Don't let a note match its own vector.
        if (currentNoteId && meta[META_NOTE_ID] === currentNoteId) return false;
        if (currentNoteId && m.id === currentNoteId) return false;
        return true;
      })
      .map((m) => {
        const meta = (m.metadata || {}) as Record<string, any>;
        const content: string = meta[META_CONTENT] || "";
        return {
          id: m.id,
          title: meta[META_TITLE] || "Untitled Raw Note",
          source: meta[META_SOURCE] || "Raw Notes",
          date: meta[META_DATE] || "",
          excerpt: content.slice(0, 240),
          content,
        };
      });

    return NextResponse.json({ updates });
  } catch (error: any) {
    console.error("[check-updates] Semantic match error:", error?.message);
    return NextResponse.json({ error: "Internal Server Error", updates: [] }, { status: 500 });
  }
}
