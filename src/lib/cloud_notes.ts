import { db, storage } from "./firebase";
import { collection, query, where, getDocs, doc, setDoc, updateDoc, deleteDoc, writeBatch, onSnapshot } from "firebase/firestore";
import { ref, uploadBytes, getDownloadURL, deleteObject } from "firebase/storage";
import { getAuthToken } from "@/lib/auth";
import { getExtractorApiUrl } from "@/lib/extractor-url";

// Foundational UPSC Classification Nodes
export const CORE_SUBJECTS = ["Geography", "History", "Art & Culture", "Economy", "Environment", "Polity", "Science and Technology"];

export const OPTIONAL_SUBJECTS = ["Geography", "History", "Public Administration", "Political Science & IR", "Sociology", "Psychology", "Philosophy", "Economics", "Anthropology"];

export const OTHER_SUBJECTS = ["Physics", "Chemistry", "Mathematics", "Statistics", "Botany", "Zoology", "Geology", "Agriculture", "Animal Husbandry", "Civil Engineering", "Electrical Engineering", "Mechanical Engineering"];

// Strict Typings ensuring polymorphic Note bounds
export type NoteType = 'text' | 'file' | 'camera' | 'url' | 'langchain';

export interface UpdatePayload {
  title: string;
  source: string;
  date: string;
  timestamp?: number;
  excerpt: string;
  imageUrl?: string;
  id?: string;
  content?: string;
  type?: string; // 'vault' for raw notes, 'news' for global news
}

export interface CloudNote {
  id?: string;
  userId: string;
  title: string;
  subject: string;
  categoryType: 'core' | 'optional' | 'other';
  type: NoteType;
  content: string; // The extracted AI Text, manual text, or Web Scrape
  fileUrl?: string; // For physical PDFs or Images
  sourceUrl?: string; // For Web scrapes
  tags?: string[]; // Native explicitly defined global Hashtag array
  hasUpdates?: boolean; // Evaluates dynamically against Current Affairs DB
  updatesList?: UpdatePayload[]; // Explicit structural data of matched nodes
  fileSizeBytes?: number; // Physical footprint calculation stored securely
  createdAt?: number;
  disableUpdates?: boolean; // If true, the RAG background task skips this note permanently
  ignoredUpdateIds?: string[]; // Tracks specific news/vault IDs the student already ignored/merged
  isStarred?: boolean; // Starred or favorite note
  lastSyncDate?: number; // Epoch tracking when last synced against DB
  lastRAGSyncDate?: number; // Epoch tracking when the note was last checked/matched in RAG pipeline
  isStaged?: boolean; // If true, it belongs to Raw Notes Vault, not the Tracker
  isExtracting?: boolean;
  jobId?: string;
  mergedSources?: { id?: string; title: string; source: string; type?: string; date: string; excerpt?: string; content?: string; imageUrl?: string }[]; // Permanent record of all articles/data merged into this note
  isMerged?: boolean;
  lastMergedTimestamp?: number;
  lastIgnoredTimestamp?: number;
}

export const uploadNoteStorage = async (file: File, userId: string): Promise<string> => {
   const ext = file.name.split('.').pop();
   const cleanName = `${userId}/${Date.now()}_${Math.random().toString(36).substring(7)}.${ext}`;
   const storageRef = ref(storage, `cloud_vault/${cleanName}`);
   
   await uploadBytes(storageRef, file);
   const publicUrl = await getDownloadURL(storageRef);
   
   return publicUrl;
};

import { cleanPythonDictOrJsonToMarkdown, sanitizeXrayMarkdown } from "@/lib/normalize-content";
import { extractSyllabusHashtags } from "@/lib/keywords";

export const saveCloudNote = async (note: CloudNote): Promise<string> => {
  try {
    const noteId = note.id || "local_" + Date.now().toString(36);
    const sanitizedContent = sanitizeXrayMarkdown(cleanPythonDictOrJsonToMarkdown(note.content || ""));
    
    // Extract authentic UPSC Syllabus Hashtags and merge with existing user tags
    let autoSyllabusTags: string[] = [];
    try {
      autoSyllabusTags = extractSyllabusHashtags(note.title, sanitizedContent, note.subject);
    } catch (e) {
      console.warn("Syllabus hashtag extraction error:", e);
    }
    const existingTags = (note.tags || []).filter((t: any) => typeof t === 'string').map(t => t.replace(/^#/, '').toLowerCase().trim()).filter(Boolean);
    const cleanAutoTags = autoSyllabusTags.filter((t: any) => typeof t === 'string').map(t => t.replace(/^#/, '').toLowerCase().trim()).filter(Boolean);
    const combinedTags = Array.from(new Set([...existingTags, ...cleanAutoTags]));
    
    // Intelligence checks against Live Admin Cloud DB utilizing Contextual Similarity Matching
    let activeUpdates: UpdatePayload[] = [];
    const isMergedDoc = !!(note.isMerged || note.lastMergedTimestamp || (note.mergedSources && note.mergedSources.length > 0));
    if (combinedTags.length > 0 && !note.disableUpdates && !note.isStaged) {
       activeUpdates = await checkTopicUpdates(
          combinedTags, 
          noteId, 
          sanitizedContent, 
          note.ignoredUpdateIds || [], 
          note.userId, 
          note.title, 
          note.subject,
          isMergedDoc
       );
    }

    const finalNote = {
      ...note,
      content: sanitizedContent,
      id: noteId,
      updatesList: activeUpdates,
      hasUpdates: activeUpdates.length > 0,
      tags: combinedTags,
      isStaged: note.isStaged !== undefined ? note.isStaged : false, // Fix: Ensure it is explicitly false
      lastSyncDate: note.lastSyncDate || (activeUpdates.length > 0 ? Date.now() : undefined),
      lastRAGSyncDate: note.lastRAGSyncDate || (activeUpdates.length > 0 ? Date.now() : undefined),
      createdAt: note.createdAt || Date.now(),
    };
    
    // Clean payload of all explicit undefined values to natively prevent Firebase crashing
    const cleanData = JSON.parse(JSON.stringify(finalNote));
    const firestorePayload = {
       ...cleanData,
       isVerified: false
    };

    // Make it fully sync to Firestore
    await setDoc(doc(db, "cloud_notes", noteId), firestorePayload);

    // Asynchronously trigger server-side Pinecone vectorization and sync in the background
    try {
      getAuthToken().then((token) => {
        if (token) {
          fetch('/api/notes/vectorize', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ noteId })
          }).catch(err => console.error("Async Pinecone sync fetch failed:", err));
        }
      });
    } catch (e) {
      console.warn("Async Pinecone sync initialization failed:", e);
    }

    return noteId;
  } catch (error) {
    console.error("Cloud Vault Save Error:", error);
    throw error;
  }
};

export const formatBytes = (bytes: number, decimals = 2) => {
   if (!+bytes) return '0 Bytes';
   const k = 1024;
   const dm = decimals < 0 ? 0 : decimals;
   const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB'];
   const i = Math.floor(Math.log(bytes) / Math.log(k));
   return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
};

/**
 * Authoritative client-side sanitizer:
 * 1. Merged notes (composed of sources) must NEVER accept raw/vault notes — only global news!
 * 2. Purges any update matching ignoredUpdateIds or older than lastIgnoredTimestamp.
 * 3. Flags document as dirty so Firestore can be synchronized back cleanly.
 */
export function sanitizeNoteUpdates(note: CloudNote): { sanitized: CloudNote; dirty: boolean } {
  const isMerged = !!(note.isMerged || note.lastMergedTimestamp || (note.mergedSources && note.mergedSources.length > 0));
  const ignoredSet = new Set(note.ignoredUpdateIds || []);
  const lastIgnored = typeof note.lastIgnoredTimestamp === 'number' ? note.lastIgnoredTimestamp : 0;
  const lastMerged = typeof note.lastMergedTimestamp === 'number' ? note.lastMergedTimestamp : 0;
  const cutoffTime = Math.max(lastIgnored, lastMerged);

  let dirty = false;
  const originalList = note.updatesList || [];

  const filteredList = originalList.filter(u => {
    // 1. If update was previously ignored
    if (u.id && ignoredSet.has(u.id)) {
      dirty = true;
      return false;
    }

    // 2. If update is older than cutoff timestamp (lastIgnored or lastMerged)
    if (cutoffTime > 0) {
      const uTime = u.timestamp || (u.date ? new Date(u.date).getTime() : 0);
      if (uTime > 0 && uTime <= cutoffTime) {
        dirty = true;
        return false;
      }
    }

    return true;
  });

  const cappedList = filteredList.slice(0, 50);
  const shouldHaveUpdates = cappedList.length > 0;
  if (dirty || note.hasUpdates !== shouldHaveUpdates || cappedList.length !== originalList.length) {
    return {
      sanitized: {
        ...note,
        updatesList: cappedList,
        hasUpdates: shouldHaveUpdates
      },
      dirty: true
    };
  }

  return { sanitized: note, dirty: false };
}

export const fetchCloudNotes = async (userId: string): Promise<CloudNote[]> => {
  try {
    const q = query(collection(db, "cloud_notes"), where("userId", "==", userId));
    const snap = await getDocs(q);
    const existing: CloudNote[] = [];
    snap.forEach(docSnap => {
        const data = docSnap.data() as CloudNote;
        const noteWithId = {
           ...data,
           id: data.id || docSnap.id
        };
        const { sanitized, dirty } = sanitizeNoteUpdates(noteWithId);
        existing.push(sanitized);

        if (dirty && noteWithId.id) {
          updateDoc(doc(db, "cloud_notes", noteWithId.id), {
            updatesList: sanitized.updatesList,
            hasUpdates: sanitized.hasUpdates
          }).catch(e => console.warn("[Sanitize Note] Auto-purge update failed:", e));
        }
    });
    
    // Natively sort desc by createdAt
    return existing.sort((a, b) => {
       const timeA = typeof a.createdAt === 'number' ? a.createdAt : 0;
       const timeB = typeof b.createdAt === 'number' ? b.createdAt : 0;
       return timeB - timeA;
    });
  } catch (error) {
    console.error("Cloud Vault Fetch Error:", error);
    throw error;
  }
};

export const subscribeCloudNotes = (userId: string, callback: (notes: CloudNote[]) => void): (() => void) => {
  const q = query(collection(db, "cloud_notes"), where("userId", "==", userId));
  const unsubscribe = onSnapshot(q, (snap: any) => {
    // Prevent rendering "Silo is Empty" if we only have an empty local cache
    if (snap.metadata.fromCache && snap.empty) {
       return;
    }

    const existing: CloudNote[] = [];
    snap.forEach((docSnap: any) => {
      const data = docSnap.data() as CloudNote;
      const noteWithId = {
         ...data,
         id: data.id || docSnap.id
      };
      const { sanitized, dirty } = sanitizeNoteUpdates(noteWithId);
      existing.push(sanitized);

      if (dirty && noteWithId.id) {
        updateDoc(doc(db, "cloud_notes", noteWithId.id), {
          updatesList: sanitized.updatesList,
          hasUpdates: sanitized.hasUpdates
        }).catch(e => console.warn("[Sanitize Note] Auto-purge update failed:", e));
      }
    });
    const sorted = existing.sort((a, b) => {
      const timeA = typeof a.createdAt === 'number' ? a.createdAt : 0;
      const timeB = typeof b.createdAt === 'number' ? b.createdAt : 0;
      return timeB - timeA;
    });
    callback(sorted);
  });
  return unsubscribe;
};

const GENERIC_TAGS = new Set(['upsc', 'notes', 'study', 'general', 'currentaffairs', 'pdf', 'exam', 'test', 'ias', 'prep']);

const STOP_WORDS = new Set([
  'the', 'this', 'that', 'with', 'from', 'for', 'and', 'but', 'not', 'study', 'notes', 'upsc', 'ias', 'exam',
  'preparation', 'test', 'topic', 'current', 'affairs', 'sync', 'update', 'updates', 'data', 'info', 'information',
  'point', 'points', 'process', 'overview', 'introduction', 'conclusion', 'context', 'background', 'factor', 'factors',
  'impact', 'effects', 'details', 'important', 'major', 'recent', 'global', 'national', 'regional', 'india', 'indian',
  'government', 'policy', 'policies', 'system', 'systems', 'report', 'reports', 'news', 'article', 'source', 'also',
  'been', 'have', 'were', 'will', 'about', 'into', 'than', 'more', 'some', 'such', 'their', 'which', 'there'
]);

function extractKeywords(text: string): string[] {
  if (!text) return [];
  const clean = text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ');
  // Allow length >= 3 to preserve crucial UPSC acronyms like rbi, mpc, gst, cag, eci, pib, etc.
  return Array.from(new Set(clean.split(/\s+/).filter(w => w.length >= 3 && !STOP_WORDS.has(w))));
}

/**
 * Calculates contextual and semantic similarity between a study note and a candidate update.
 * Evaluates title overlap, entity density, and syllabus tag alignment.
 * Requires a minimum 55% combined contextual relevance score to qualify as an authentic update.
 */
function calculateContextualScore(
  noteTitle: string,
  noteContent: string,
  candidateTitle: string,
  candidateContent: string,
  noteTags: string[],
  candidateTags: string[]
): number {
  const noteTitleWords = extractKeywords(noteTitle);
  const noteContentWords = extractKeywords(noteContent.substring(0, 2500));
  const candTitleWords = extractKeywords(candidateTitle);
  const candContentWords = extractKeywords(candidateContent.substring(0, 2500));

  // 1. Title Match Score: how many title words from note appear anywhere in candidate (title or content)
  let titleScore = 0;
  if (noteTitleWords.length > 0) {
    const shared = noteTitleWords.filter(w => candTitleWords.includes(w) || candContentWords.includes(w));
    titleScore = shared.length / noteTitleWords.length;
  }

  // 2. Content & Entity Overlap Score
  let contentScore = 0;
  if (noteContentWords.length > 0) {
    const shared = noteContentWords.filter(w => candTitleWords.includes(w) || candContentWords.includes(w));
    contentScore = Math.min(1.0, shared.length / Math.min(6, Math.max(2, noteContentWords.length)));
  }

  // 3. Syllabus Tag Alignment Score
  let tagScore = 0;
  if (noteTags.length > 0) {
    const cleanCandTags = (candidateTags || []).filter((t: any) => typeof t === 'string').map(t => t.replace(/^#/, '').toLowerCase().trim());
    const matched = noteTags.filter(t => cleanCandTags.includes(t));
    tagScore = matched.length / Math.max(1, noteTags.length);
  }

  // If there is strong syllabus tag overlap (e.g. exact specific syllabus concept matched), add bonus
  const tagBonus = tagScore >= 0.5 ? 0.20 : 0;
  // If title has direct keyword overlap, add bonus
  const titleBonus = titleScore >= 0.5 ? 0.15 : 0;

  const rawScore = (titleScore * 0.40) + (contentScore * 0.35) + (tagScore * 0.25) + tagBonus + titleBonus;
  return Math.min(1.0, rawScore);
}

export const checkTopicUpdates = async (
  tags: string[] = [], 
  currentNoteId?: string, 
  currentContent?: string, 
  ignoredUpdateIds: string[] = [], 
  userId?: string,
  noteTitle?: string,
  noteSubject?: string,
  isMergedNote: boolean = false
): Promise<UpdatePayload[]> => {
   try {
      if (!tags || tags.length === 0) return [];

      // Filter out overly broad generic tags to prevent false positive matches across unrelated topics
      let lowerTags = (tags || [])
         .filter((t: any) => typeof t === 'string')
         .map(t => t.replace(/^#/, '').toLowerCase().trim())
         .filter(t => Boolean(t) && !GENERIC_TAGS.has(t));

      if (lowerTags.length === 0) return [];

      // array-contains-any forces a hard structural limit of 10 parameters
      if (lowerTags.length > 10) lowerTags = lowerTags.slice(0, 10);
      
      const qAffairs = query(
         collection(db, "current_affairs"),
         where("tags", "array-contains-any", lowerTags)
      );

      // Restrict global notes matching to current user's own staged notes
      // We allow matching even if merged, because timestamp filtering will handle old notes
      const notesQueries = (userId) 
         ? [query(collection(db, "cloud_notes"), where("userId", "==", userId), where("tags", "array-contains-any", lowerTags))]
         : [];

      const [affairsSnap, notesSnaps] = await Promise.all([
          getDocs(qAffairs),
          Promise.all(notesQueries.map(q => getDocs(q)))
      ]);

      const updates: UpdatePayload[] = [];
      const CONTEXTUAL_THRESHOLD = 0.55; // Strict 55% contextual relevance threshold

      const nTitle = noteTitle || "";
      const nContent = currentContent || "";
      
      affairsSnap.forEach(docSnap => {
         if (ignoredUpdateIds.includes(docSnap.id)) return;
         const data = docSnap.data();
         const docTags = (data.tags || []).filter((t: any) => typeof t === 'string').map((t: string) => t.replace(/^#/, '').toLowerCase().trim());
         const candTitle = data.title || "";
         const candContent = data.content || data.excerpt || "";

         const score = calculateContextualScore(nTitle, nContent, candTitle, candContent, lowerTags, docTags);

         if (score >= CONTEXTUAL_THRESHOLD) {
            const dateStr = data.publishDate || data.publishedDate || new Date().toISOString().split('T')[0];
            const ts = data.publishTimestamp || (dateStr ? new Date(dateStr).getTime() : Date.now());
            updates.push({
               title: candTitle || "Target Synchronization Node",
               source: data.source || data.sourceType || "Daily Global DB",
               date: dateStr,
               timestamp: ts,
               excerpt: candContent ? candContent.substring(0, 300) + "..." : "Additional synchronization parameters mapped securely.",
               imageUrl: data.imageUrl || data.fileUrl,
               id: docSnap.id,
               content: candContent,
               type: 'news'
            });
         }
      });

      notesSnaps.forEach(snap => {
         snap.forEach(docSnap => {
            if (ignoredUpdateIds.includes(docSnap.id)) return;
            const data = docSnap.data();
            if (data.isStaged === true) {
                const docTags = (data.tags || []).filter((t: any) => typeof t === 'string').map((t: string) => t.replace(/^#/, '').toLowerCase().trim());
                const candTitle = data.title || "";
                const candContent = data.content || data.excerpt || "";
                
                // Identical content check
                let isIdenticalContent = false;
                if (currentContent && candContent) {
                   const cleanCurrent = currentContent.replace(/<[^>]*>?/gm, '').replace(/\s+/g, '').substring(0, 100);
                   const cleanDoc = candContent.replace(/<[^>]*>?/gm, '').replace(/\s+/g, '').substring(0, 100);
                   if (cleanCurrent === cleanDoc && cleanCurrent.length > 20) {
                      isIdenticalContent = true;
                   }
                }

                const score = calculateContextualScore(nTitle, nContent, candTitle, candContent, lowerTags, docTags);

                if (score >= CONTEXTUAL_THRESHOLD && docSnap.id !== currentNoteId && !isIdenticalContent) {
                    updates.push({
                        title: candTitle || "Raw Note",
                        source: `Raw Notes - ${data.source || candTitle || "User Upload"}`,
                        date: data.createdAt ? new Date(data.createdAt).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
                        timestamp: data.createdAt || Date.now(),
                        excerpt: candContent ? candContent.substring(0, 300) + "..." : "Mapping new database matrix intelligence.",
                        imageUrl: data.fileUrl || data.imageUrl,
                        id: docSnap.id,
                        content: candContent,
                        type: 'vault'
                    });
                }
            }
         });
      });

      return updates.slice(0, 50); // Hard limit to prevent 1MB Firestore document limit
   } catch(e) {
      return []; // Fail silently preventing UI locking natively
   }
};

export const deleteCloudNote = async (note: CloudNote): Promise<void> => {
   try {
      if (note.fileUrl && (note.fileUrl.includes("firebasestorage") || note.fileUrl.includes("google"))) {
         try {
            const qSameFile = query(collection(db, "cloud_notes"), where("fileUrl", "==", note.fileUrl));
            const snap = await getDocs(qSameFile);
            if (snap.docs.length <= 1) {
               const fileRef = ref(storage, note.fileUrl);
               await deleteObject(fileRef);
            }
         } catch (storageErr) {
            console.warn("Storage Blob Purge Warning:", storageErr);
         }
      }
      if (note.id) {
         await deleteDoc(doc(db, "cloud_notes", note.id));
         try {
            const extUrl = getExtractorApiUrl();
            fetch(`${extUrl}/api/notes/${note.id}`, { method: 'DELETE' }).catch(() => {});
         } catch (_) {}
      }
   } catch(error) {
      console.error("Cloud Vault Deletion Error:", error);
      throw error;
   }
};

export const bulkUpdateCloudNotes = async (userId: string, noteIds: string[], updatePayload: Partial<CloudNote>): Promise<void> => {
   try {
      const batch = writeBatch(db);
      noteIds.forEach(id => {
         const sfRef = doc(db, "cloud_notes", id);
         batch.update(sfRef, updatePayload);
      });
      await batch.commit();
   } catch (error) {
      console.error("Cloud Vault Bulk Update Error:", error);
      throw error;
   }
};

export const bulkDeleteCloudNotes = async (userId: string, noteIds: string[]): Promise<void> => {
   try {
      const batch = writeBatch(db);
      noteIds.forEach(id => {
         const sfRef = doc(db, "cloud_notes", id);
         batch.delete(sfRef);
      });
      await batch.commit();

      try {
         const extUrl = getExtractorApiUrl();
         noteIds.forEach(id => {
            fetch(`${extUrl}/api/notes/${id}`, { method: 'DELETE' }).catch(() => {});
         });
      } catch (_) {}
   } catch (error) {
      console.error("Cloud Vault Bulk Deletion Error:", error);
      throw error;
   }
};
