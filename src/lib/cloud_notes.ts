import { storage, db } from "./firebase";
import { ref, uploadBytes, getDownloadURL, deleteObject } from "firebase/storage";
import { collection, query, where, getDocs, onSnapshot, doc, getDoc, updateDoc } from "firebase/firestore";
import { getAuthToken } from "@/lib/auth";

// Foundational UPSC Classification Nodes
export const CORE_SUBJECTS = ["Geography", "History", "Art & Culture", "Economy", "Environment", "Polity", "Science and Technology"];
export const OPTIONAL_SUBJECTS = ["Geography", "History", "Public Administration", "Political Science & IR", "Sociology", "Psychology", "Philosophy", "Economics", "Anthropology"];
export const OTHER_SUBJECTS = ["Physics", "Chemistry", "Mathematics", "Statistics", "Botany", "Zoology", "Geology", "Agriculture", "Animal Husbandry", "Civil Engineering", "Electrical Engineering", "Mechanical Engineering"];

export type NoteType = 'text' | 'file' | 'camera' | 'url';

export interface UpdatePayload {
  title: string;
  source: string;
  date: string;
  excerpt: string;
  imageUrl?: string;
  id?: string;
  content?: string;
}

export interface CloudNote {
  id?: string;
  userId: string;
  title: string;
  subject: string;
  categoryType: 'core' | 'optional' | 'other';
  type: NoteType;
  content: string;
  fileUrl?: string;
  sourceUrl?: string;
  tags?: string[];
  hasUpdates?: boolean;
  updatesList?: UpdatePayload[];
  fileSizeBytes?: number;
  createdAt?: number;
  disableUpdates?: boolean;
  ignoredUpdateIds?: string[];
  isStarred?: boolean;
  lastSyncDate?: number;
  lastRAGSyncDate?: number;
  isStaged?: boolean;
  mergedSources?: { title: string; source: string; date: string; excerpt?: string; content?: string; imageUrl?: string }[];
  isExtracting?: boolean;
  jobId?: string;
}

const getApiUrl = () => (process.env.NEXT_PUBLIC_API_URL || "https://extractor-api-r928.onrender.com").replace(/^http:\/\/(?!localhost|127\.0\.0\.1)/, "https://");

const fetchWithAuth = async (url: string, options: RequestInit = {}) => {
  const token = await getAuthToken();
  const headers = new Headers(options.headers || {});
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  // Only set Content-Type for methods that send a body — setting it on GET
  // causes a CORS preflight that Chrome blocks for cross-origin requests.
  const method = (options.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(url, { ...options, headers });
};

export const uploadNoteStorage = async (file: File, userId: string): Promise<string> => {
   const ext = file.name.split('.').pop();
   const cleanName = `${userId}/${Date.now()}_${Math.random().toString(36).substring(7)}.${ext}`;
   const storageRef = ref(storage, `cloud_vault/${cleanName}`);
   await uploadBytes(storageRef, file);
   return await getDownloadURL(storageRef);
};

export const saveCloudNote = async (note: CloudNote): Promise<string> => {
  try {
    const res = await fetchWithAuth(`${getApiUrl()}/api/notes/`, {
      method: "POST",
      body: JSON.stringify(note)
    });
    if (!res.ok) throw new Error("Failed to save note via API");
    const data = await res.json();
    return data.id;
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

export const fetchCloudNotes = async (userId: string): Promise<CloudNote[]> => {
  try {
    const q = query(collection(db, "cloud_notes"), where("userId", "==", userId));
    const snap = await getDocs(q);
    const existing: CloudNote[] = [];
    snap.forEach(doc => {
        existing.push({ id: doc.id, ...doc.data() } as CloudNote);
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
    snap.forEach((doc: any) => {
      existing.push({ id: doc.id, ...doc.data() } as CloudNote);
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

export const checkTopicUpdates = async (tags: string[] = [], currentNoteId?: string, currentContent?: string, ignoredUpdateIds: string[] = []): Promise<UpdatePayload[]> => {
   try {
      const res = await fetchWithAuth(`${getApiUrl()}/api/notes/check-updates`, {
        method: "POST",
        body: JSON.stringify({
          tags,
          currentNoteId,
          currentContent,
          ignoredUpdateIds
        })
      });
      if (!res.ok) return [];
      const data = await res.json();
      return data.updates || [];
   } catch(e) {
      return [];
   }
};

export const deleteCloudNote = async (note: CloudNote): Promise<void> => {
   try {
      if (note.id) {
         const res = await fetchWithAuth(`${getApiUrl()}/api/notes/${note.id}`, { method: "DELETE" });
         if (!res.ok) throw new Error("Deletion failed");
      }
   } catch(error) {
      console.error("Cloud Vault Deletion Error:", error);
      throw error;
   }
};

export const bulkUpdateCloudNotes = async (userId: string, noteIds: string[], updatePayload: Partial<CloudNote>): Promise<void> => {
   try {
      for (const id of noteIds) {
         await fetchWithAuth(`${getApiUrl()}/api/notes/${id}`, {
            method: "PUT",
            body: JSON.stringify(updatePayload)
         });
      }
   } catch (error) {
      console.error("Cloud Vault Bulk Update Error:", error);
      throw error;
   }
};

export const bulkDeleteCloudNotes = async (userId: string, noteIds: string[]): Promise<void> => {
   try {
      for (const id of noteIds) {
         await fetchWithAuth(`${getApiUrl()}/api/notes/${id}`, { method: "DELETE" });
      }
   } catch (error) {
      console.error("Cloud Vault Bulk Deletion Error:", error);
      throw error;
   }
};
