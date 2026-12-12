import { db, storage } from "@/lib/firebase";
import { 
  collection, doc, getDocs, getDoc, setDoc, updateDoc, 
  deleteDoc, query, where, orderBy, increment 
} from "firebase/firestore";
import { ref, uploadBytesResumable, getDownloadURL, deleteObject } from "firebase/storage";

export interface TocItem {
  id: string;
  title: string;
  level: number;
}

export interface AdminNoteItem {
  id: string;
  title: string;
  subject: string;
  category?: string;
  badge?: string;
  description?: string;
  content?: string; // Rich blog markdown content
  contentType?: "pdf" | "html";
  pageCount?: number;
  thumbnailUrl?: string;
  keywords?: string[];
  readTimeMinutes?: number;
  keyTakeaways?: string[];
  tableOfContents?: TocItem[];
  pdfUrl: string;
  fileName: string;
  fileSizeBytes: number;
  storagePath?: string;
  status: 'published' | 'draft';
  viewCount?: number;
  createdAt: string;
  updatedAt: string;
  uploadedBy?: string;
}

export const NOTE_SUBJECTS = [
  "All Subjects",
  "Polity & Governance",
  "History & Culture",
  "Geography & Environment",
  "Economy & Development",
  "Science & Technology",
  "Current Affairs & Compendiums",
  "Ethics & Integrity",
  "General Studies",
] as const;

export type NoteSubject = typeof NOTE_SUBJECTS[number];

export const NOTE_BADGES = [
  "UPSC Prelims 2025",
  "Mains High-Yield",
  "Must Read Core",
  "Quick Revision Synopsis",
  "Monthly Compendium",
  "Standard Reference",
] as const;

import { marked } from "marked";

/**
 * Cleans heading text by stripping HTML tags, decoding all common HTML entities (&nbsp;, &amp;, etc.),
 * removing leading markdown hashes (#), and trimming markdown formatting for clean, human-readable display.
 */
export function cleanHeadingTitle(text: string): string {
  if (!text) return "";
  return text
    // 1. Strip HTML tags
    .replace(/<[^>]+>/g, " ")
    // 2. Decode numeric HTML character entities (decimal & hex)
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    // 3. Decode common named HTML entities
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;|&lsquo;|&rsquo;/gi, "'")
    .replace(/&ldquo;|&rdquo;/gi, '"')
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&ndash;/gi, "-")
    .replace(/&mdash;/gi, "—")
    .replace(/&hellip;/gi, "...")
    // 4. Strip leading markdown hashes (#, ##, ###)
    .replace(/^#+\s*/g, "")
    .replace(/#{1,6}\s*/g, "")
    // 5. Strip markdown formatting chars (*, _, ~, `)
    .replace(/[*_~`]/g, "")
    // 6. Normalize multiple whitespaces into a single space
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Generates a clean, URL-safe slug from a heading text or HTML fragment.
 * Strips HTML tags, decodes/normalizes HTML entities (&amp;, &nbsp;, etc.), and formats to lowercase hyphenated string.
 */
export function slugifyHeading(text: string): string {
  if (!text) return "";
  return text
    .replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, " ")
    .replace(/&[a-z0-9#]+;/gi, " ")
    .replace(/#{1,6}\s*/g, " ")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

/**
 * Renders markdown to HTML with generated anchor IDs matching extractTableOfContents,
 * plus realistic visual styling for diagrams, maps, and process flowcharts.
 */
export function renderMarkdownWithAnchors(markdown?: string): string {
  if (!markdown) return "";
  
  // 1. Normalize non-breaking spaces
  let preprocessed = markdown.replace(/&nbsp;|&#160;/gi, " ");

  // 2. Separate any inline markdown headings that were collapsed onto a single line
  preprocessed = preprocessed.replace(/(^|[^\n])\s*(#{1,6}\s+[^\n#]+)/g, "$1\n\n$2\n\n");

  // 3. Pre-process any raw markdown headings trapped inside HTML <p> tags or line breaks
  preprocessed = preprocessed.replace(/<p[^>]*>\s*(#{1,4})\s+([\s\S]*?)<\/p>/gi, (match, hashes, text) => {
    const level = hashes.length;
    return `<h${level}>${text.trim()}</h${level}>`;
  });

  const rawHtml = marked.parse(preprocessed) as string;
  const seenIds = new Set<string>();
  let fallbackIndex = 1;

  // 4. Process Headings with consistent anchor IDs
  let enhanced = rawHtml.replace(/<(h[1-3])(?:\s+[^>]*)?>(.*?)<\/\1>/gi, (match, tag, content) => {
    const cleanedTitle = cleanHeadingTitle(content);
    let baseId = slugifyHeading(cleanedTitle || content);
    if (!baseId) baseId = `section-${fallbackIndex++}`;
    let id = baseId;
    let count = 1;
    while (seenIds.has(id)) {
      id = `${baseId}-${count++}`;
    }
    seenIds.add(id);
    return `<${tag} id="${id}" class="scroll-mt-28 group font-black break-words">${content} <a href="#${id}" class="opacity-0 group-hover:opacity-40 text-amber-400 ml-1.5 no-underline text-xs">#</a></${tag}>`;
  });

  // 2. Format standard embedded images cleanly with figure and caption
  enhanced = enhanced.replace(/<img\s+([^>]+)>/gi, (match, attrs) => {
    if (attrs.includes("rounded-2xl") || attrs.includes("object-cover")) return match;
    const srcMatch = attrs.match(/src=["']([^"']+)["']/i);
    const altMatch = attrs.match(/alt=["']([^"']*)["']/i);
    const src = srcMatch ? srcMatch[1] : "";
    const alt = altMatch && altMatch[1] ? altMatch[1] : "";
    if (!src) return match;
    const captionHtml = alt
      ? `<figcaption class="mt-1.5 text-xs text-slate-500 font-medium tracking-wide flex items-center justify-center gap-1.5"><span class="w-1.5 h-1.5 rounded-full bg-amber-400 inline-block"></span>${alt}</figcaption>`
      : "";
    return `<figure class="my-3 text-center not-prose"><img src="${src}" alt="${alt}" class="rounded-xl max-w-full mx-auto border border-slate-200 shadow-xs object-contain max-h-[190px] bg-white" style="max-height: 190px;" loading="eager" />${captionHtml}</figure>`;
  });

  // 3. Unwrap figures nested inside empty or formatted <p> tags
  enhanced = enhanced.replace(/<p[^>]*>\s*(<figure[\s\S]*?<\/figure>)\s*(?:<br\s*\/?>)?\s*<\/p>/gi, "$1");

  // 4. Ensure all external hyperlinks have target="_blank" and rel="noopener noreferrer"
  enhanced = enhanced.replace(/<a\s+([^>]+)>/gi, (match, attrs) => {
    let newAttrs = attrs;
    if (!/target=/i.test(newAttrs) && !newAttrs.includes('href="#')) {
      newAttrs += ' target="_blank"';
    }
    if (!/rel=/i.test(newAttrs) && !newAttrs.includes('href="#')) {
      newAttrs += ' rel="noopener noreferrer"';
    }
    return `<a ${newAttrs}>`;
  });

  return enhanced;
}

/**
 * Fetch notes from Firestore notes_system collection.
 * If publishedOnly is true, only returns notes with status === 'published'.
 */
export async function fetchNotes(publishedOnly = false): Promise<AdminNoteItem[]> {
  try {
    const notesRef = collection(db, "notes_system");
    const q = publishedOnly 
      ? query(notesRef, where("status", "==", "published"))
      : notesRef;

    const snap = await getDocs(q);
    const items: AdminNoteItem[] = [];
    snap.forEach((d) => {
      const data = d.data();
      items.push({ ...data, id: d.id } as AdminNoteItem);
    });

    // In-memory sort by createdAt descending (requires zero Firestore composite indexes)
    return items.sort((a, b) => {
      const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return timeB - timeA;
    });
  } catch (err: any) {
    console.error("Failed to fetch notes:", err);
    return [];
  }
}

/**
 * Increment view count when a student opens a note
 */
export async function incrementNoteView(noteId: string): Promise<void> {
  try {
    const noteRef = doc(db, "notes_system", noteId);
    await updateDoc(noteRef, {
      viewCount: increment(1)
    });
  } catch (e) {
    // Non-fatal
  }
}

/**
 * Create or save a note record in Firestore.
 * Automatically sanitizes undefined properties to prevent Firestore serialization errors.
 */
export async function saveAdminNote(note: Omit<AdminNoteItem, 'id'>, customId?: string): Promise<string> {
  const id = customId || crypto.randomUUID();
  const noteRef = doc(db, "notes_system", id);

  const cleanData: Record<string, any> = {
    id,
    title: note.title || "Untitled Note",
    subject: note.subject || "General Studies",
    category: note.category || "",
    badge: note.badge || "UPSC Prelims 2025",
    description: note.description || "",
    content: note.content || "",
    readTimeMinutes: note.readTimeMinutes || 1,
    keyTakeaways: Array.isArray(note.keyTakeaways) ? note.keyTakeaways : [],
    tableOfContents: Array.isArray(note.tableOfContents) ? note.tableOfContents : [],
    pdfUrl: note.pdfUrl || "",
    fileName: note.fileName || "document.pdf",
    fileSizeBytes: note.fileSizeBytes || 0,
    status: note.status || "published",
    viewCount: note.viewCount || 0,
    createdAt: note.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    uploadedBy: note.uploadedBy || "Admin",
  };

  if (note.storagePath) {
    cleanData.storagePath = note.storagePath;
  }
  if (note.contentType) {
    cleanData.contentType = note.contentType;
  }
  if (typeof note.pageCount === "number") {
    cleanData.pageCount = note.pageCount;
  }
  if (note.thumbnailUrl) {
    cleanData.thumbnailUrl = note.thumbnailUrl;
  }
  if (Array.isArray(note.keywords)) {
    cleanData.keywords = note.keywords;
  }

  await setDoc(noteRef, cleanData);
  return id;
}

/**
 * Delete a note document from Firestore and delete its storage PDF file if present
 */
export async function deleteAdminNote(noteId: string, storagePath?: string): Promise<void> {
  try {
    await deleteDoc(doc(db, "notes_system", noteId));
  } catch (err) {
    console.error("Failed to delete Firestore document:", err);
    throw err;
  }

  if (storagePath) {
    try {
      const fileRef = ref(storage, storagePath);
      await deleteObject(fileRef);
    } catch (storageErr) {
      console.warn("Storage delete failed or file does not exist:", storageErr);
    }
  }
}

/**
 * Helper to format bytes to human readable string (KB, MB)
 */
export function formatBytes(bytes: number, decimals = 1): string {
  if (!bytes || bytes === 0) return "0 B";
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + " " + sizes[i];
}

/**
 * Calculates estimated read time in minutes based on word count.
 */
export function calculateReadTime(text?: string): number {
  if (!text) return 1;
  const clean = text.replace(/<[^>]+>/g, " ").trim();
  const wordCount = clean ? clean.split(/\s+/).length : 0;
  return Math.max(1, Math.ceil(wordCount / 200));
}

/**
 * Extracts headings from markdown or rich HTML to generate an interactive Table of Contents.
 */
export function extractTableOfContents(content?: string): TocItem[] {
  if (!content) return [];
  const toc: TocItem[] = [];
  const seenIds = new Set<string>();
  let fallbackIndex = 1;

  // 1. Normalize non-breaking spaces
  let preprocessed = content.replace(/&nbsp;|&#160;/gi, " ");

  // 2. Pre-process any raw markdown headings trapped inside HTML <p> tags
  preprocessed = preprocessed.replace(/<p[^>]*>\s*(#{1,4})\s+([\s\S]*?)<\/p>/gi, (match, hashes, text) => {
    const level = hashes.length;
    return `<h${level}>${text.trim()}</h${level}>`;
  });

  const hasHtmlHeadings = /<h[1-3][^>]*>/i.test(preprocessed);

  if (hasHtmlHeadings) {
    const htmlHeadingRegex = /<(h[1-3])[^>]*>(.*?)<\/\1>/gi;
    let htmlMatch: RegExpExecArray | null;
    while ((htmlMatch = htmlHeadingRegex.exec(preprocessed)) !== null) {
      const level = parseInt(htmlMatch[1].charAt(1), 10);
      const rawTitle = htmlMatch[2];
      const cleanedTitle = cleanHeadingTitle(rawTitle);
      if (!cleanedTitle) continue;
      let baseId = slugifyHeading(cleanedTitle);
      if (!baseId) baseId = `section-${fallbackIndex++}`;
      let id = baseId;
      let count = 1;
      while (seenIds.has(id)) {
        id = `${baseId}-${count++}`;
      }
      seenIds.add(id);
      toc.push({ id, title: cleanedTitle, level });
    }
  } else {
    const lines = preprocessed.split("\n");
    for (const line of lines) {
      const match = line.match(/^(#{1,3})\s+(.+)$/);
      if (match) {
        const level = match[1].length;
        const rawTitle = match[2];
        const cleanedTitle = cleanHeadingTitle(rawTitle);
        if (!cleanedTitle) continue;
        let baseId = slugifyHeading(cleanedTitle);
        if (!baseId) baseId = `section-${fallbackIndex++}`;
        let id = baseId;
        let count = 1;
        while (seenIds.has(id)) {
          id = `${baseId}-${count++}`;
        }
        seenIds.add(id);

        toc.push({ id, title: cleanedTitle, level });
      }
    }
  }
  return toc;
}

