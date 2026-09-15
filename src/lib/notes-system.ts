import { db, storage } from "@/lib/firebase";
import { 
  collection, doc, getDocs, getDoc, setDoc, updateDoc, 
  deleteDoc, query, where, orderBy, increment 
} from "firebase/firestore";
import { ref, uploadBytesResumable, getDownloadURL, deleteObject } from "firebase/storage";

export interface AdminNoteItem {
  id: string;
  title: string;
  subject: string;
  category?: string;
  badge?: string;
  description?: string;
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
 * Create or save a note record in Firestore
 */
export async function saveAdminNote(note: Omit<AdminNoteItem, 'id'>, customId?: string): Promise<string> {
  const id = customId || crypto.randomUUID();
  const noteRef = doc(db, "notes_system", id);
  await setDoc(noteRef, {
    ...note,
    id,
    viewCount: note.viewCount || 0,
    updatedAt: new Date().toISOString()
  });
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
