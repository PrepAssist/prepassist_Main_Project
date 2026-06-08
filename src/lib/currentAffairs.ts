import { db } from "./firebase";
import { 
  collection, 
  addDoc, 
  getDocs, 
  query, 
  where, 
  orderBy, 
  limit, 
  deleteDoc, 
  doc, 
  serverTimestamp,
  writeBatch
} from "firebase/firestore";

export interface CurrentAffair {
  id?: string;
  title: string;
  source: string;
  content: string;
  tags: string[];
  publishDate: string;
  createdAt?: any;
}

export const addCurrentAffair = async (affair: Omit<CurrentAffair, 'id' | 'createdAt'>) => {
  try {
    const formattedTags = (affair.tags || []).map(t => t.toLowerCase().trim());
    
    const docRef = await addDoc(collection(db, "current_affairs"), {
      title: affair.title,
      source: affair.source,
      content: affair.content,
      tags: formattedTags,
      publishDate: affair.publishDate,
      createdAt: serverTimestamp()
    });
    
    return docRef.id;
  } catch (error) {
    console.error("Error pushing Current Affair to Firebase:", error);
    throw error;
  }
};

export const bulkAddCurrentAffairs = async (affairs: Omit<CurrentAffair, 'id' | 'createdAt'>[]) => {
  try {
    const batch = writeBatch(db);
    affairs.forEach(affair => {
      const docRef = doc(collection(db, "current_affairs"));
      batch.set(docRef, {
        title: affair.title || "Untitled UPSC Extraction",
        content: affair.content || "",
        source: affair.source || "Unknown Publication",
        tags: (affair.tags || []).map(t => t.toLowerCase().trim()),
        publishDate: affair.publishDate,
        createdAt: serverTimestamp()
      });
    });

    await batch.commit();
  } catch (error) {
    console.error("Error pushing batch Current Affairs to Firebase:", error);
    throw error;
  }
};

export const fetchRecentCurrentAffairs = async (maxResults: number = 10) => {
  try {
    const q = query(
      collection(db, "current_affairs"),
      orderBy("createdAt", "desc"),
      limit(maxResults)
    );
    
    const snap = await getDocs(q);
    
    return snap.docs.map(doc => ({
       id: doc.id,
       ...doc.data()
    })) as CurrentAffair[];
  } catch (error) {
    console.error("Error fetching Current Affairs from Firebase:", error);
    return [];
  }
};

export const fetchAffairsByDate = async (dateStr: string): Promise<CurrentAffair[]> => {
  try {
    const q = query(
      collection(db, "current_affairs"),
      where("publishDate", "==", dateStr)
    );

       
    const snap = await getDocs(q);

    return snap.docs.map(doc => ({
       id: doc.id,
       ...doc.data()
    })) as CurrentAffair[];
  } catch (error) {
    console.error("Error fetching affairs by date from Firebase: ", error);
    return [];
  }
};

export const deleteCurrentAffair = async (id: string) => {
  if (!id) throw new Error("Missing ID for deletion directive.");
  try {
    await deleteDoc(doc(db, "current_affairs", id));
  } catch (error) {
    console.error("Error destroying Current Affair Payload in Firebase:", error);
    throw error;
  }
};

