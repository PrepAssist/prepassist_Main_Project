import { collection, addDoc, getDocs, doc, getDoc, query, where, orderBy, Timestamp, deleteDoc } from "firebase/firestore";
import { db } from "./firebase";

export interface MainsQuestion {
  id?: string;
  topic: string;
  questionText: string;
  modelAnswer: string;
  language: "English" | "Hindi";
  createdAt: Date | any;
}

export async function addMainsQuestion(data: Omit<MainsQuestion, "id" | "createdAt">): Promise<string> {
  try {
    const docRef = await addDoc(collection(db, "mains_questions"), {
      ...data,
      createdAt: Timestamp.now()
    });
    return docRef.id;
  } catch (error) {
    console.error("Crash natively adding Mains Question:", error);
    throw error;
  }
}

export async function fetchMainsQuestions(language: "English" | "Hindi"): Promise<MainsQuestion[]> {
  try {
    const q = query(
      collection(db, "mains_questions"),
      where("language", "==", language)
      // Note: Omit orderBy locally to dynamically bypass complex index configuration crashes gracefully via local mapping.
    );
    const snap = await getDocs(q);
    
    const questions = snap.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    })) as MainsQuestion[];
    
    // Natively sort descending matching Date variables safely
    return questions.sort((a, b) => b.createdAt.toMillis() - a.createdAt.toMillis());
  } catch (error) {
    console.error("Crash executing Mains Question logic fetching:", error);
    return [];
  }
}

import { onSnapshot } from "firebase/firestore";

export function subscribeMainsQuestions(language: "English" | "Hindi", callback: (questions: MainsQuestion[]) => void) {
  const q = query(
    collection(db, "mains_questions"),
    where("language", "==", language)
  );
  
  return onSnapshot(q, (snap) => {
    const questions = snap.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    })) as MainsQuestion[];
    
    callback(questions.sort((a: any, b: any) => {
       const timeA = a.createdAt?.toMillis ? a.createdAt.toMillis() : (a.createdAt?.getTime ? a.createdAt.getTime() : 0);
       const timeB = b.createdAt?.toMillis ? b.createdAt.toMillis() : (b.createdAt?.getTime ? b.createdAt.getTime() : 0);
       return timeB - timeA;
    }));
  }, (error) => {
    console.error("Crash executing Mains Question subscription:", error);
    callback([]);
  });
}

export async function fetchMainsQuestionById(id: string): Promise<MainsQuestion | null> {
  try {
    const docRef = doc(db, "mains_questions", id);
    const snap = await getDoc(docRef);
    if (snap.exists()) {
       return { id: snap.id, ...snap.data() } as MainsQuestion;
    }
    return null;
    return null;
  } catch (error) {
    console.error("Crash extracting individual question node:", error);
    return null;
  }
}

export async function deleteMainsQuestion(id: string): Promise<void> {
  if (!id) throw new Error("Missing document ID constraint.");
  try {
     const docRef = doc(db, "mains_questions", id);
     await deleteDoc(docRef);
  } catch (error) {
     console.error("Crash executing Mains Question destruction:", error);
     throw error;
  }
}

/**
 * Generates an authentic, domain-tailored UPSC Civil Services Mains question for any given topic/keyword.
 */
export function generateUPSCQuestionForTopic(topic: string, paper?: string, variant: number = 0): string {
  if (!topic || !topic.trim()) return "";
  const cleanTopic = topic.trim();
  const lower = cleanTopic.toLowerCase();

  // GS4 Ethics
  if (paper === "GS4" || lower.includes("ethics") || lower.includes("probity") || lower.includes("integrity") || lower.includes("attitude") || lower.includes("moral")) {
    const templates = [
      `Examine the foundational ethical principles and public service values underlying "${cleanTopic}". Discuss how moral leadership, accountability, and institutional safeguards can resolve potential ethical dilemmas in modern governance. (15 Marks, 250 Words)`,
      `"Probity and integrity are the bedrock of effective administration." In the context of "${cleanTopic}", critically analyze the key moral dilemmas faced by civil servants and suggest practical measures to reinforce ethical decision-making. (15 Marks, 250 Words)`,
      `How does "${cleanTopic}" influence ethical governance and administrative empathy? Illustrate with suitable real-world case studies from Indian public administration. (10 Marks, 150 Words)`
    ];
    return templates[variant % templates.length];
  }

  // GS2 Polity, Governance, IR, Social Justice
  if (paper === "GS2" || lower.includes("article") || lower.includes("constitution") || lower.includes("judiciary") || lower.includes("parliament") || lower.includes("governor") || lower.includes("federal") || lower.includes("election") || lower.includes("panchayat") || lower.includes("tribunal") || lower.includes("rights") || lower.includes("bilateral") || lower.includes("treaty") || lower.includes("scheme") || lower.includes("welfare")) {
    const templates = [
      `Critically analyze the constitutional, statutory, and institutional framework governing "${cleanTopic}" in India. Discuss the key emerging challenges and propose structural reforms to enhance democratic accountability. (15 Marks, 250 Words)`,
      `"Institutional effectiveness and democratic decentralization are vital for good governance." In light of this statement, examine the role of "${cleanTopic}" in empowering citizens and reforming administrative delivery. (15 Marks, 250 Words)`,
      `Examine the major judicial pronouncements and statutory provisions concerning "${cleanTopic}". What policy gaps continue to hinder its effective execution on the ground? (10 Marks, 150 Words)`
    ];
    return templates[variant % templates.length];
  }

  // GS3 Economy, Environment, Agriculture, Sci-Tech, Internal Security
  if (paper === "GS3" || lower.includes("economy") || lower.includes("gdp") || lower.includes("inflation") || lower.includes("rbi") || lower.includes("fiscal") || lower.includes("agriculture") || lower.includes("biodiversity") || lower.includes("climate") || lower.includes("forest") || lower.includes("ai") || lower.includes("tech") || lower.includes("security") || lower.includes("cyber") || lower.includes("disaster")) {
    const templates = [
      `Discuss the strategic and socio-economic significance of "${cleanTopic}" in India's sustainable growth trajectory. Highlight the primary policy bottlenecks and suggest a pragmatic, forward-looking roadmap. (15 Marks, 250 Words)`,
      `"Technological innovation and sustainable resource management are indispensable for inclusive growth." Critically assess this statement with specific reference to "${cleanTopic}". (15 Marks, 250 Words)`,
      `Analyze the key challenges confronting "${cleanTopic}" in India. What measures should the government undertake to balance economic development with environmental and security imperatives? (10 Marks, 150 Words)`
    ];
    return templates[variant % templates.length];
  }

  // GS1 History, Geography, Society, Art & Culture
  if (paper === "GS1" || lower.includes("history") || lower.includes("culture") || lower.includes("art") || lower.includes("temple") || lower.includes("monsoon") || lower.includes("geography") || lower.includes("river") || lower.includes("urban") || lower.includes("women") || lower.includes("society") || lower.includes("caste") || lower.includes("tribal")) {
    const templates = [
      `Examine the historical, socio-cultural, and geographical dimensions of "${cleanTopic}". How does it continue to shape contemporary regional patterns and societal dynamics in India? (15 Marks, 250 Words)`,
      `"India's rich civilizational heritage and geographical diversity reflect continuous adaptation." Elucidate with special reference to "${cleanTopic}". (15 Marks, 250 Words)`,
      `Discuss the salient characteristics and socio-economic impact of "${cleanTopic}" in India's developmental and cultural landscape. (10 Marks, 150 Words)`
    ];
    return templates[variant % templates.length];
  }

  // General GS Template
  const defaultTemplates = [
    `Critically examine the core issues, constitutional significance, and emerging policy challenges surrounding "${cleanTopic}" in India. Suggest actionable measures for effective implementation. (15 Marks, 250 Words)`,
    `Analyze the key strategic imperatives and structural bottlenecks associated with "${cleanTopic}". How can coordinated institutional action drive sustainable outcomes? (15 Marks, 250 Words)`,
    `Discuss the multifaceted dimensions of "${cleanTopic}" in contemporary Indian governance and socio-economic transformation. (10 Marks, 150 Words)`
  ];
  return defaultTemplates[variant % defaultTemplates.length];
}
