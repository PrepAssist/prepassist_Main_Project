import { getAuth } from "firebase/auth";
import { app } from "./firebase";

export function getApiUrl(path: string) {
    let base = "";
    if (typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
        base = `http://${window.location.hostname}:8000`;
    } else if (typeof window === 'undefined' && process.env.NODE_ENV !== 'production') {
        base = (process.env.EXTRACTOR_API_URL || "http://127.0.0.1:8000").trim();
    } else {
        base = (process.env.NEXT_PUBLIC_API_URL || process.env.NEXT_PUBLIC_EXTRACTOR_API_URL || "").trim();
        if (!base || base.includes("localhost") || base.includes("127.0.0.1")) {
            base = "https://prepassist-extractor-848376794933.europe-west1.run.app";
        }
    }
    base = base.replace(/^http:\/\/(?!localhost|127\.0\.0\.1)/, "https://");
    base = base.replace(/\/+$/, "");
    let cleanPath = path ? path.replace(/^\/+/, "") : "";
    return cleanPath ? `${base}/${cleanPath}` : base;
}

export function getAdminUrl(path: string = "") {
    let base = "";
    if (typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
        base = `http://${window.location.hostname}:3001`;
    } else {
        base = (process.env.NEXT_PUBLIC_ADMIN_URL || "https://admin.prepassist.in").trim();
        if (!base || base.includes("localhost") || base.includes("127.0.0.1")) {
            base = "https://admin.prepassist.in";
        }
    }
    base = base.replace(/\/+$/, "");
    let cleanPath = path ? path.replace(/^\/+/, "") : "";
    return cleanPath ? `${base}/${cleanPath}` : base;
}


export async function uploadDocumentAPI(file: File) {
    const auth = getAuth(app);
    const token = await auth.currentUser?.getIdToken();

    if (!token) {
        throw new Error("You must be logged in to upload documents.");
    }

    const formData = new FormData();
    formData.append("file", file);

    const response = await fetch(getApiUrl("/api/upload/"), {
        method: "POST",
        headers: {
            "Authorization": `Bearer ${token}`
        },
        body: formData
    });

    if (!response.ok) {
        const error = await response.json();
        throw new Error(error.detail || "Upload failed");
    }

    return response.json();
}

export async function evaluateMainsAPI(payload: {
    imageBase64?: string;
    answerText?: string;
    questionContext: string;
    wordLimit: number;
    includeNotes: boolean;
    includeCurrentAffairs: boolean;
}) {
    const auth = getAuth(app);
    const token = await auth.currentUser?.getIdToken();

    if (!token) {
        throw new Error("You must be logged in to evaluate answers.");
    }

    const response = await fetch(`/api/evaluate`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify(payload)
    });

    if (!response.ok) {
        const error = await response.json();
        throw new Error(error.detail || error.error || "Evaluation failed");
    }

    return response.json();
}

export async function extractQuizAPI(file: File, language: string = "English", jobId?: string, signal?: AbortSignal) {
    console.log(`[extractQuizAPI] Starting extraction for file: ${file.name}, language: ${language}`);
    const auth = getAuth(app);
    let token = await auth.currentUser?.getIdToken();

    if (!token && typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
        token = "development";
    }

    if (!token) {
        console.error("[extractQuizAPI] Missing authentication token");
        throw new Error("You must be logged in to extract a quiz.");
    }

    const formData = new FormData();
    formData.append("file", file);
    formData.append("language", language);
    if (jobId) {
        formData.append("job_id", jobId);
    }

    console.log(`[extractQuizAPI] Sending request to ${getApiUrl("/quiz/process-pdf")}...`);

    try {
        const response = await fetch(getApiUrl("/quiz/process-pdf"), {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${token}`
            },
            body: formData,
            signal
        });

        console.log(`[extractQuizAPI] Response received with status: ${response.status}`);

        if (!response.ok) {
            const errorText = await response.text();
            console.error(`[extractQuizAPI] API Error:`, errorText);
            try {
                const errorJson = JSON.parse(errorText);
                throw new Error(errorJson.detail || "Quiz extraction failed");
            } catch (e) {
                throw new Error("Quiz extraction failed: " + errorText.slice(0, 100));
            }
        }

        const data = await response.json();
        console.log(`[extractQuizAPI] Successfully retrieved ${data.results?.length || 0} questions.`);
        return data;
    } catch (err) {
        console.error(`[extractQuizAPI] Fetch crashed:`, err);
        throw err;
    }
}

export async function extractQuizChunkedAPI(
    file: File,
    language: string = "English",
    jobId?: string,
    onProgress?: (percent: number, message: string) => void,
    signal?: AbortSignal
) {
    console.log(`[extractQuizChunkedAPI] Starting chunked extraction for file: ${file.name}, language: ${language}`);
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");

    const auth = getAuth(app);
    let token = await auth.currentUser?.getIdToken();

    if (!token && typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
        token = "development";
    }

    if (!token) {
        console.error("[extractQuizChunkedAPI] Missing authentication token");
        throw new Error("You must be logged in to extract a quiz.");
    }

    const actualJobId = jobId || `job_${Date.now()}_${Math.random().toString(36).substring(7)}`;
    onProgress?.(10, "Analyzing document...");

    // PHASE 1: Init Extract & Check Server Cache (L1 Disk & L2 Firestore across all users)
    const formData = new FormData();
    formData.append("file", file);
    formData.append("language", language);
    formData.append("job_id", actualJobId);

    let initData: any = null;
    try {
        const initUrl = getApiUrl("/quiz/init-extract");
        console.log(`[extractQuizChunkedAPI] Initializing extraction via ${initUrl}`);
        const initRes = await fetch(initUrl, {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${token}`
            },
            body: formData,
            signal
        });

        if (!initRes.ok) {
            const errText = await initRes.text();
            console.warn(`[extractQuizChunkedAPI] init-extract returned ${initRes.status}: ${errText}. Falling back to standard pipeline.`);
            return await extractQuizAPI(file, language, actualJobId, signal);
        }

        initData = await initRes.json();
    } catch (err: any) {
        if (err.name === "AbortError" || signal?.aborted) throw err;
        console.warn("[extractQuizChunkedAPI] init-extract fetch failed, attempting fallback:", err);
        return await extractQuizAPI(file, language, actualJobId, signal);
    }

    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");

    // Instant Global Cache Hit across users!
    if (initData?.cached && Array.isArray(initData?.results) && initData.results.length >= 100) {
        console.log(`[extractQuizChunkedAPI] Instant server cache hit: ${initData.results.length} questions loaded.`);
        onProgress?.(100, "Exam ready!");
        return { results: initData.results.slice(0, 100), cached: true };
    }

    const totalSections = Math.max(1, initData?.totalSections || 5);
    const resolvedJobId = initData?.jobId || actualJobId;
    let collectedQuestions: any[] = [];

    onProgress?.(18, "Synthesizing UPSC questions & analytical solutions...");

    // PHASE 2: Heavy Parallel Processing (Dispatch all sections concurrently!)
    let completedSectionsCount = 0;
    const sectionSlots: any[][] = new Array(totalSections).fill(null).map(() => []);
    const sectionTasks = [];

    for (let i = 0; i < totalSections; i++) {
        const sectionIndex = i;
        const task = (async () => {
            if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
            try {
                const secRes = await fetch(getApiUrl("/quiz/process-section"), {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "Authorization": `Bearer ${token}`
                    },
                    body: JSON.stringify({
                        job_id: resolvedJobId,
                        section_index: sectionIndex,
                        language: language
                    }),
                    signal
                });

                if (secRes.ok) {
                    const secData = await secRes.json();
                    const qs = Array.isArray(secData.questions) ? secData.questions : [];
                    sectionSlots[sectionIndex] = qs;
                    completedSectionsCount++;
                    const progressStep = Math.min(88, 18 + Math.round((completedSectionsCount / totalSections) * 70));
                    onProgress?.(
                        progressStep,
                        "Synthesizing UPSC questions & analytical solutions..."
                    );
                    return qs;
                } else {
                    console.warn(`[extractQuizChunkedAPI] Section ${sectionIndex + 1} error: HTTP ${secRes.status}`);
                    completedSectionsCount++;
                    const progressStep = Math.min(88, 18 + Math.round((completedSectionsCount / totalSections) * 70));
                    onProgress?.(
                        progressStep,
                        "Synthesizing UPSC questions & analytical solutions..."
                    );
                    return [];
                }
            } catch (secErr: any) {
                if (secErr.name === "AbortError" || signal?.aborted) throw secErr;
                console.warn(`[extractQuizChunkedAPI] Section ${sectionIndex + 1} network issue:`, secErr);
                completedSectionsCount++;
                const progressStep = Math.min(88, 18 + Math.round((completedSectionsCount / totalSections) * 70));
                onProgress?.(
                    progressStep,
                    "Synthesizing UPSC questions & analytical solutions..."
                );
                return [];
            }
        })();
        sectionTasks.push(task);
    }

    await Promise.all(sectionTasks);

    // Assemble strictly in chronological section order (Section 0, Section 1, Section 2, Section 3, Section 4)
    for (let i = 0; i < totalSections; i++) {
        if (Array.isArray(sectionSlots[i]) && sectionSlots[i].length > 0) {
            collectedQuestions.push(...sectionSlots[i]);
        }
    }

    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");

    // PHASE 3: Finalize & Compile Exactly 100 Questions
    onProgress?.(90, "Verifying syllabus coverage & calibrating answer keys...");

    try {
        const finRes = await fetch(getApiUrl("/quiz/finalize-job"), {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${token}`
            },
            body: JSON.stringify({
                job_id: resolvedJobId,
                language: language,
                client_questions: collectedQuestions
            }),
            signal
        });

        if (finRes.ok) {
            const finData = await finRes.json();
            onProgress?.(100, "Exam ready!");
            return finData;
        } else {
            const finErr = await finRes.text();
            console.error(`[extractQuizChunkedAPI] Finalize returned HTTP ${finRes.status}: ${finErr}`);
        }
    } catch (finCatch: any) {
        if (finCatch.name === "AbortError" || signal?.aborted) throw finCatch;
        console.error("[extractQuizChunkedAPI] Finalize network error:", finCatch);
    }

    // Fallback: If finalize failed but we collected questions, ensure exactly 100 or return available
    if (collectedQuestions.length >= 50) {
        onProgress?.(100, "Exam ready!");
        return { results: collectedQuestions.slice(0, 100) };
    }

    // Final safety fallback: run standard monolithic extraction
    onProgress?.(50, "Running deep compilation fallback...");
    return await extractQuizAPI(file, language, actualJobId, signal);
}

