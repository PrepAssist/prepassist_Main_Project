import { db } from "./firebase";
import { 
  collection, addDoc, getDocs, doc, getDoc, updateDoc, deleteDoc, 
  query, where, serverTimestamp, setDoc 
} from "firebase/firestore";

export interface QuizResult {
  id?: string;
  userId: string;
  source?: string;
  topic?: string;
  testSeriesId?: string;
  totalQuestions: number;
  correctAnswers: number;
  wrongAnswers: number;
  accuracy: number;
  subjectAnalytics?: Record<string, { attempted: number; correct: number; wrong: number }>;
  questions?: any[];
  answers?: any[];
  score?: number;
  timestamp?: any;
}

export interface TestSeriesItem {
  id: string;
  userId: string;
  title: string;
  fileName: string;
  fileSize: number;
  fileHash?: string;
  language: "English" | "Hindi";
  totalQuestions: number;
  questions: any[];
  attemptsCount: number;
  bestScore?: number;
  bestAccuracy?: number;
  lastScore?: number;
  lastAccuracy?: number;
  lastAttemptedAt: any;
  createdAt: any;
}

export const saveQuizResult = async (result: Omit<QuizResult, 'id' | 'timestamp'>) => {
  try {
    const docRef = await addDoc(collection(db, "quiz_results"), {
      ...result,
      timestamp: serverTimestamp()
    });
    return docRef.id;
  } catch (error) {
    console.error("Error saving QA metrics:", error);
    throw error;
  }
};

export const fetchUserProgress = async (userId: string = "guest_user"): Promise<QuizResult[]> => {
   try {
     const q = query(collection(db, "quiz_results"), where("userId", "==", userId));
     const snap = await getDocs(q);
     const results: QuizResult[] = [];
     snap.forEach(doc => results.push({ id: doc.id, ...doc.data() } as QuizResult));
     
     // In-memory bypass of composite indexing
     return results.sort((a,b) => (b.timestamp?.seconds || 0) - (a.timestamp?.seconds || 0));
   } catch(error) {
     console.error("Error fetching progress analytics:", error);
     return [];
   }
};

/**
 * Saves or updates a test series PDF record in the user's private library.
 */
export const saveUserTestSeries = async (
  userId: string,
  seriesData: {
    title?: string;
    fileName: string;
    fileSize: number;
    fileHash?: string;
    language: "English" | "Hindi";
    totalQuestions: number;
    questions: any[];
  }
): Promise<string> => {
  try {
    const userSeriesCol = collection(db, "users", userId, "test_series");
    
    // Check if duplicate exists by fileHash or fileName
    let existingDocId: string | null = null;
    if (seriesData.fileHash) {
      const q = query(userSeriesCol, where("fileHash", "==", seriesData.fileHash));
      const snap = await getDocs(q);
      if (!snap.empty) {
        existingDocId = snap.docs[0].id;
      }
    }

    if (existingDocId) {
      const ref = doc(db, "users", userId, "test_series", existingDocId);
      await updateDoc(ref, {
        questions: seriesData.questions,
        totalQuestions: seriesData.totalQuestions,
        language: seriesData.language,
        lastAttemptedAt: serverTimestamp(),
      });
      return existingDocId;
    } else {
      const docRef = await addDoc(userSeriesCol, {
        userId,
        title: seriesData.title || seriesData.fileName.replace(/\.pdf$/i, "").replace(/[-_]/g, " "),
        fileName: seriesData.fileName,
        fileSize: seriesData.fileSize,
        fileHash: seriesData.fileHash || "",
        language: seriesData.language,
        totalQuestions: seriesData.totalQuestions,
        questions: seriesData.questions,
        attemptsCount: 1,
        bestScore: 0,
        bestAccuracy: 0,
        lastScore: 0,
        lastAccuracy: 0,
        createdAt: serverTimestamp(),
        lastAttemptedAt: serverTimestamp(),
      });
      return docRef.id;
    }
  } catch (error) {
    console.error("Error saving user test series:", error);
    throw error;
  }
};

/**
 * Fetches all test series uploaded by the user, sorted by lastAttemptedAt descending.
 */
export const fetchUserTestSeries = async (userId: string): Promise<TestSeriesItem[]> => {
  try {
    const snap = await getDocs(collection(db, "users", userId, "test_series"));
    const list: TestSeriesItem[] = [];
    snap.forEach((d) => {
      const data = d.data();
      list.push({
        id: d.id,
        userId: data.userId || userId,
        title: data.title || data.fileName || "UPSC Test Series",
        fileName: data.fileName || "Exam_Paper.pdf",
        fileSize: data.fileSize || 0,
        fileHash: data.fileHash || "",
        language: data.language || "English",
        totalQuestions: data.totalQuestions || (data.questions?.length || 0),
        questions: data.questions || [],
        attemptsCount: data.attemptsCount || 1,
        bestScore: data.bestScore || 0,
        bestAccuracy: data.bestAccuracy || 0,
        lastScore: data.lastScore || 0,
        lastAccuracy: data.lastAccuracy || 0,
        lastAttemptedAt: data.lastAttemptedAt || data.createdAt,
        createdAt: data.createdAt,
      });
    });

    // In-memory sort by lastAttemptedAt (descending)
    return list.sort((a, b) => {
      const timeA = a.lastAttemptedAt?.seconds || (typeof a.lastAttemptedAt === 'number' ? a.lastAttemptedAt : 0);
      const timeB = b.lastAttemptedAt?.seconds || (typeof b.lastAttemptedAt === 'number' ? b.lastAttemptedAt : 0);
      return timeB - timeA;
    });
  } catch (error) {
    console.error("Error fetching user test series library:", error);
    return [];
  }
};

/**
 * Updates a test series after an attempt (increments attemptsCount, updates accuracy/score).
 */
export const updateTestSeriesStats = async (
  userId: string,
  seriesId: string,
  score: number,
  accuracy: number
) => {
  try {
    const ref = doc(db, "users", userId, "test_series", seriesId);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;

    const data = snap.data();
    const currentAttempts = data.attemptsCount || 0;
    const currentBestAcc = data.bestAccuracy || 0;
    const currentBestScore = data.bestScore || 0;

    const newBestAcc = Math.max(currentBestAcc, accuracy);
    const newBestScore = Math.max(currentBestScore, score);

    await updateDoc(ref, {
      attemptsCount: currentAttempts + 1,
      lastScore: score,
      lastAccuracy: accuracy,
      bestScore: newBestScore,
      bestAccuracy: newBestAcc,
      lastAttemptedAt: serverTimestamp(),
    });
  } catch (error) {
    console.error("Error updating test series stats:", error);
  }
};

/**
 * Deletes a test series from the user's library.
 */
export const deleteUserTestSeries = async (userId: string, seriesId: string) => {
  try {
    await deleteDoc(doc(db, "users", userId, "test_series", seriesId));
  } catch (error) {
    console.error("Error deleting test series:", error);
    throw error;
  }
};

