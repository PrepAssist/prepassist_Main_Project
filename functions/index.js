const { onObjectFinalized } = require("firebase-functions/v2/storage");
const { onCall } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");
const { PDFDocument } = require("pdf-lib");
const PDFParser = require("pdf2json");
const crypto = require("crypto");
const { GoogleGenerativeAI } = require("@google/generative-ai");
const { GoogleAIFileManager } = require("@google/generative-ai/server");
const mammoth = require("mammoth");
const fs = require('fs');
const os = require('os');
const path = require('path');

function getPdfHash(buffer) {
    return crypto.createHash('sha256').update(buffer).digest('hex');
}

admin.initializeApp();
const db = admin.firestore();

exports.extractPdfWorker = onObjectFinalized({
    memory: "2GiB",
    timeoutSeconds: 540,
}, async (event) => {
    const fileBucket = event.data.bucket;
    const filePath = event.data.name;

    const isSingle = filePath.startsWith('extract-single/');
    const isSplit = filePath.startsWith('extract-split/');

    if (!isSingle && !isSplit) return;

    const parts = filePath.split('/');
    if (parts.length < 3) return;
    const userId = parts[1];
    const fileName = parts[2];
    const jobId = fileName.replace('.pdf', '');

    const bucket = admin.storage().bucket(fileBucket);
    const fileRef = bucket.file(filePath);

    try {
        await db.collection('pdf_jobs').doc(jobId).set({
            status: 'PROCESSING',
            type: isSingle ? 'single' : 'split',
            userId,
            createdAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });

        const [fileBuffer] = await fileRef.download();

        const hash = getPdfHash(fileBuffer);
        const cacheType = isSingle ? 'ai_markdown' : 'ai_split';
        const docId = `${hash}_${cacheType}`;

        const cacheSnap = await db.collection('global_pdf_cache').doc(docId).get();
        if (cacheSnap.exists) {
            console.log(`[PDF CACHE HIT] Successfully retrieved cached ${cacheType} data for PDF ${hash.substring(0, 8)}...`);
            const payload = cacheSnap.data().payload;
            if (isSingle) {
                await db.collection('pdf_jobs').doc(jobId).update({ status: 'COMPLETE', text: payload });
            } else {
                await db.collection('pdf_jobs').doc(jobId).update({ status: 'COMPLETE', chunks: payload });
            }
            await fileRef.delete().catch(() => { });
            return;
        }

        let extractedText;
        const rawCacheDocId = `${hash}_raw_text`;
        const rawCacheSnap = await db.collection('global_pdf_cache').doc(rawCacheDocId).get();

        if (rawCacheSnap.exists) {
            extractedText = rawCacheSnap.data().payload;
        } else {
            const { PDFDocument } = require('pdf-lib');
            const apiKey = process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || "";
            const fileManager = new GoogleAIFileManager(apiKey);
            const genAI = new GoogleGenerativeAI(apiKey);
            const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
            const extractPrompt = "Extract literally all textual data, words, numbers, and references exactly as written from this document or image. Provide only the raw transcription.";

            const pdfDoc = await PDFDocument.load(fileBuffer);
            const numPages = pdfDoc.getPageCount();
            let allExtractedText = "";

            const CHUNK_PAGES = 10;
            for (let i = 0; i < numPages; i += CHUNK_PAGES) {
                console.log(`Extracting pages ${i + 1} to ${Math.min(i + CHUNK_PAGES, numPages)}...`);
                const chunkPdf = await PDFDocument.create();
                const pageIndices = [];
                for (let j = i; j < Math.min(i + CHUNK_PAGES, numPages); j++) {
                    pageIndices.push(j);
                }
                const copiedPages = await chunkPdf.copyPages(pdfDoc, pageIndices);
                copiedPages.forEach((page) => chunkPdf.addPage(page));
                const chunkBytes = await chunkPdf.save();

                const tempFilePath = path.join(os.tmpdir(), `temp_pdf_${jobId}_chunk_${i}.pdf`);
                let uploadResponse = null;
                try {
                    fs.writeFileSync(tempFilePath, chunkBytes);
                    uploadResponse = await fileManager.uploadFile(tempFilePath, {
                        mimeType: "application/pdf",
                        displayName: `${fileName}_chunk_${i}`,
                    });

                    let fileState = await fileManager.getFile(uploadResponse.file.name);
                    while (fileState.state === "PROCESSING") {
                        await new Promise((resolve) => setTimeout(resolve, 2000));
                        fileState = await fileManager.getFile(uploadResponse.file.name);
                    }

                    if (fileState.state === "FAILED") {
                        throw new Error(`Gemini File Processing Failed for chunk ${i}.`);
                    }

                    const extractResult = await model.generateContent([
                        { fileData: { mimeType: uploadResponse.file.mimeType, fileUri: uploadResponse.file.uri } },
                        { text: extractPrompt }
                    ]);

                    allExtractedText += extractResult.response.text() + "\n\n";
                } catch (err) {
                    console.error("Chunk extraction failed: ", err);
                } finally {
                    if (uploadResponse) {
                        try { await fileManager.deleteFile(uploadResponse.file.name); } catch (e) { }
                    }
                    if (fs.existsSync(tempFilePath)) {
                        try { fs.unlinkSync(tempFilePath); } catch (e) { }
                    }
                }
                await new Promise(resolve => setTimeout(resolve, 1500));
            }

            extractedText = allExtractedText;

            if (!extractedText || extractedText.trim().length < 50) {
                throw new Error("No readable text found via Gemini Engine across chunks.");
            }

            await db.collection('global_pdf_cache').doc(rawCacheDocId).set({
                hash, type: 'raw_text', payload: extractedText, createdAt: admin.firestore.FieldValue.serverTimestamp()
            });
        }

        const openRouterKey = process.env.OPENROUTER_API_KEY;

        if (isSingle) {
            let textToProcess = extractedText;
            if (textToProcess.length > 400000) textToProcess = textToProcess.substring(0, 400000);

            if (!openRouterKey) {
                await db.collection('pdf_jobs').doc(jobId).update({
                    status: 'COMPLETE',
                    text: "Mock single data: " + textToProcess.substring(0, 100)
                });
            } else {
                const prompt = `You are an expert UPSC instructor. I have extracted raw text from a PDF study document.
Your job is to read the raw, messy text and instantly clean it up into highly readable, structurally brilliant Markdown Study Notes.

CRITICAL INSTRUCTION: DO NOT summarize the content into short key points. You MUST retain all the comprehensive paragraphs, detailed explanations, and factual depths natively present in the text. 
Convert the messy raw text into fully comprehensive, highly detailed readable textbook-style notes.

Format using:
- # Main Headers
- ## Sub-Topics
- Keep full paragraphs and detailed explanations intact.
- **Bold** critical keywords.

DO NOT hallucinate information not present in the text. Simply clean up and structure the messiness of the raw PDF extraction into a beautiful, highly detailed Markdown textbook chapter for a student.

RAW EXTRACT:
${textToProcess}`;

                const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
                    method: "POST",
                    headers: { "Authorization": `Bearer ${openRouterKey}`, "Content-Type": "application/json" },
                    body: JSON.stringify({ model: "openai/gpt-4o-mini", messages: [{ role: "user", content: prompt }], temperature: 0.1 })
                });

                if (!response.ok) throw new Error("API Failed: " + response.statusText);
                const data = await response.json();
                const resultText = data.choices[0]?.message?.content?.trim() || "";

                await db.collection('global_pdf_cache').doc(docId).set({
                    hash, type: cacheType, payload: resultText, createdAt: admin.firestore.FieldValue.serverTimestamp()
                });
                await db.collection('pdf_jobs').doc(jobId).update({ status: 'COMPLETE', text: resultText });
            }
        } else {
            const MAX_CHUNK_LENGTH = 400000;
            const textChunks = [];
            for (let i = 0; i < extractedText.length; i += MAX_CHUNK_LENGTH) {
                textChunks.push(extractedText.substring(i, i + MAX_CHUNK_LENGTH));
            }

            if (!openRouterKey) {
                await db.collection('pdf_jobs').doc(jobId).update({
                    status: 'COMPLETE',
                    chunks: { "Economy": "Mock split Economy", "History": "Mock split History" }
                });
            } else {
                const processChunk = async (chunkText, index) => {
                    const prompt = `You are an expert UPSC instructor and data extraction AI.
I have extracted raw text from PART ${index + 1} of a massive PDF study document.
Your job is to read this specific text chunk and automatically categorize all relevant information into the following Core Subjects:
"Geography", "History", "Art & Culture", "Economy", "Environment", "Polity", "Science and Technology".

CRITICAL INSTRUCTION: DO NOT summarize the content into short key points. You MUST retain all the comprehensive paragraphs, detailed explanations, and factual depths natively present in the text. 
Convert the messy raw text into fully comprehensive, highly detailed readable textbook-style notes for each subject.

Rules:
1. For each piece of information, classify it into ONE of those subjects.
2. Group all facts belonging to the same subject together.
3. For each subject that has data, write a beautifully detailed Markdown study note retaining the full original context and paragraphs. Format using # Main Headers, ## Sub-Topics, and **Bold** keywords. Do NOT reduce everything to tiny bullet points.
4. Output your response strictly as a valid JSON object. DO NOT output markdown code blocks wrapping the JSON. Just output raw JSON.
5. The JSON keys MUST be exactly from the allowed subjects list. If a subject has no relevant data in this specific text chunk, do not include that key.
6. The JSON values MUST be the formatted Markdown strings.

RAW EXTRACT PART ${index + 1}:
${chunkText}`;

                    try {
                        let response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
                            method: "POST",
                            headers: { "Authorization": `Bearer ${openRouterKey}`, "Content-Type": "application/json" },
                            body: JSON.stringify({ model: "openai/gpt-4o-mini", messages: [{ role: "user", content: prompt }], temperature: 0.1, response_format: { type: "json_object" } })
                        });

                        if (!response.ok && response.status === 429) {
                            console.warn(`[RATE LIMIT] Chunk ${index + 1} hit 429. Waiting 5s...`);
                            await new Promise(r => setTimeout(r, 5000));
                            response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
                                method: "POST",
                                headers: { "Authorization": `Bearer ${openRouterKey}`, "Content-Type": "application/json" },
                                body: JSON.stringify({ model: "openai/gpt-4o-mini", messages: [{ role: "user", content: prompt }], temperature: 0.1, response_format: { type: "json_object" } })
                            });
                        }

                        if (!response.ok) {
                            console.error(`Chunk ${index + 1} API Error: ${response.statusText}`);
                            return {};
                        }
                        const data = await response.json();
                        let resultText = data.choices[0]?.message?.content?.trim() || "{}";
                        resultText = resultText.replace(/^```json\s*/i, '').replace(/\s*```$/i, '').replace(/^```\s*/i, '').replace(/\s*```$/i, '');
                        return JSON.parse(resultText.trim());
                    } catch (e) {
                        console.error(`Chunk ${index + 1} failed`, e);
                        return {};
                    }
                };

                const results = [];
                for (let i = 0; i < textChunks.length; i++) {
                    console.log(`Processing multi-subject chunk ${i + 1} of ${textChunks.length}...`);
                    const res = await processChunk(textChunks[i], i);
                    results.push(res);
                    // Add a tiny delay between chunks to be safe with rate limits
                    await new Promise(r => setTimeout(r, 1000));
                }
                const mergedChunks = {};
                for (const chunkObj of results) {
                    for (const [subject, content] of Object.entries(chunkObj)) {
                        if (typeof content === "string" && content.trim().length > 10) {
                            mergedChunks[subject] = mergedChunks[subject] ? mergedChunks[subject] + "\n\n" + content : content;
                        }
                    }
                }

                if (Object.keys(mergedChunks).length === 0) throw new Error("AI failed to extract any relevant subject categories.");

                await db.collection('global_pdf_cache').doc(docId).set({
                    hash, type: cacheType, payload: mergedChunks, createdAt: admin.firestore.FieldValue.serverTimestamp()
                });
                await db.collection('pdf_jobs').doc(jobId).update({ status: 'COMPLETE', chunks: mergedChunks });
            }
        }
    } catch (err) {
        console.error("PDF Job Failed", err);
        await db.collection('pdf_jobs').doc(jobId).update({ status: 'FAILED', error: err.message || String(err) });
    } finally {
        await fileRef.delete().catch(() => { });
    }
});

function bufferToGenerativePart(buffer, mimeType) {
    return {
        inlineData: {
            data: buffer.toString("base64"),
            mimeType,
        },
    };
}

function normalizeQuestions(rawQuestions) {
    if (!Array.isArray(rawQuestions)) return [];

    return rawQuestions.map(q => {
        if (!q || typeof q !== 'object') return null;

        // 1. Normalize Question Text
        const questionText = q.questionText || q.question || q.text || q.question_text || "";

        // 2. Normalize Options
        let options = q.options || q.choices || q.answers || [];
        if (typeof options === 'object' && !Array.isArray(options)) {
            options = Object.entries(options).map(([id, text]) => ({ id, text }));
        }
        const normalizedOptions = Array.isArray(options) ? options.map((opt, idx) => {
            if (typeof opt === 'string') {
                return { id: '', text: opt };
            }
            return {
                id: String(opt?.id || opt?.key || opt?.option || "").toLowerCase().trim(),
                text: String(opt?.text || opt?.value || opt?.content || "")
            };
        }) : [];

        normalizedOptions.forEach((opt, idx) => {
            if (!opt.id) {
                opt.id = String.fromCharCode(97 + idx); // a, b, c, d
            }
        });

        // 3. Normalize Correct Option ID
        let correctOptionId = String(q.correctOptionId || q.correctOption || q.correct_option || q.answer || q.correctAnswer || q.correct_answer || "").toLowerCase().trim();
        if (correctOptionId.length > 1) {
            const matchedOpt = normalizedOptions.find(o => o.text.toLowerCase() === correctOptionId.toLowerCase());
            if (matchedOpt) {
                correctOptionId = matchedOpt.id;
            } else {
                correctOptionId = correctOptionId.charAt(0);
            }
        }

        // 4. Normalize Explanation
        const explanation = q.explanation || q.desc || q.description || q.rationale || q.reason || "UPSC Academic Explanation.";

        return {
            questionText,
            options: normalizedOptions,
            correctOptionId,
            explanation
        };
    }).filter(q => q && q.questionText && q.options.length > 0);
}

exports.extractQuizWorker = onObjectFinalized({
    memory: "2GiB",
    timeoutSeconds: 540,
}, async (event) => {
    const fileBucket = event.data.bucket;
    const filePath = event.data.name;

    if (!filePath.startsWith('extract-quiz/')) return;

    const parts = filePath.split('/');
    if (parts.length < 4) return;
    const userId = parts[1];
    const languageOption = parts[2];
    const fileName = parts[3];
    const jobId = fileName.replace('.pdf', '');

    const bucket = admin.storage().bucket(fileBucket);
    const fileRef = bucket.file(filePath);

    try {
        const jobSnap = await db.collection('quiz_jobs').doc(jobId).get();
        const maxQuestions = jobSnap.exists ? (jobSnap.data().maxQuestions || 100) : 100;

        await db.collection('quiz_jobs').doc(jobId).set({
            status: 'PROCESSING',
            userId,
            language: languageOption,
            createdAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });

        const [fileBuffer] = await fileRef.download();

        // Check cache
        const hash = getPdfHash(fileBuffer);
        const docId = `${hash}_ai_quiz`;

        // --- TEMPORARILY BYPASS CACHE ---
        // const cacheSnap = await db.collection('global_pdf_cache').doc(docId).get();
        // if (cacheSnap.exists) {
        //     console.log(`[QUIZ CACHE HIT] Successfully retrieved cached quiz data for PDF ${hash.substring(0,8)}...`);
        //     const payload = cacheSnap.data().payload;
        //     await db.collection('quiz_jobs').doc(jobId).update({ status: 'COMPLETE', results: payload });
        //     await fileRef.delete().catch(() => {});
        //     return;
        // }
        // --------------------------------

        const googleKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GOOGLE_API_KEY;
        if (!googleKey) throw new Error("Missing Google API Key");

        const genAI = new GoogleGenerativeAI(googleKey);
        const fileManager = new GoogleAIFileManager(googleKey);

        const model = genAI.getGenerativeModel({
            model: "gemini-2.5-flash",
            generationConfig: { responseMimeType: "application/json" }
        });

        const tempFilePath = path.join(os.tmpdir(), `temp_quiz_${jobId}.pdf`);
        fs.writeFileSync(tempFilePath, fileBuffer);

        let uploadResponse;
        try {
            uploadResponse = await fileManager.uploadFile(tempFilePath, {
                mimeType: "application/pdf",
                displayName: `Quiz Document ${jobId}`,
            });

            let fileState = await fileManager.getFile(uploadResponse.file.name);
            while (fileState.state === "PROCESSING") {
                await new Promise((resolve) => setTimeout(resolve, 5000));
                fileState = await fileManager.getFile(uploadResponse.file.name);
            }

            if (fileState.state === "FAILED") {
                throw new Error("File processing failed by Gemini AI.");
            }

            const pdfPart = {
                fileData: {
                    mimeType: uploadResponse.file.mimeType,
                    fileUri: uploadResponse.file.uri
                }
            };

            const prompt1 = `You are an expert UPSC instructor. I have uploaded a PDF document.
Your task is to analyze this PDF document and extract or generate Multiple-Choice Questions (MCQs).
Language: ${languageOption}.
Focus on the FIRST HALF (Beginning to Middle) of the document.

You MUST strictly output a valid, parsable JSON Array matching this exact schema:
[
  {
    "questionText": "Sample question?",
    "options": [
      { "id": "a", "text": "Text for Option A" },
      { "id": "b", "text": "Text for Option B" },
      { "id": "c", "text": "Text for Option C" },
      { "id": "d", "text": "Text for Option D" }
    ],
    "correctOptionId": "a",
    "explanation": "Strictly ONE short sentence explaining the correct option."
  }
]

Persona Rules:
1. Scan the FIRST HALF of the document for pre-existing multiple-choice questions (MCQs). Extract them exactly as written.
2. If the total number of pre-existing MCQs in the first half is less than 50, you MUST dynamically generate highly challenging UPSC Prelims-style MCQs based strictly on the text until you reach EXACTLY 50 total questions.
3. CRITICAL TOKEN LIMIT RULE: The "explanation" for each question MUST be strictly ONE very short sentence to avoid getting cut off.
4. Ensure the output is strictly a JSON array matching the schema, with absolutely no surrounding introductory or explanatory text.`;

            const prompt2 = prompt1.replace(/FIRST HALF \(Beginning to Middle\)/g, "SECOND HALF (Middle to End)").replace(/FIRST HALF of the/g, "SECOND HALF of the");

            console.log("Launching 2 parallel Gemini requests to generate 50 questions each...");
            const [result1, result2] = await Promise.all([
                model.generateContent([prompt1, pdfPart]),
                model.generateContent([prompt2, pdfPart])
            ]);

            const aiText1 = (await result1.response).text();
            const aiText2 = (await result2.response).text();

            let parsedData1 = [];
            let parsedData2 = [];

            const parseJsonSafely = (text) => {
                try {
                    return JSON.parse(text.replace(/\`\`\`json/g, '').replace(/\`\`\`/g, '').trim());
                } catch (err) {
                    const match = text.match(/\[[\s\S]*\]/) || text.match(/\{[\s\S]*\}/);
                    return match ? JSON.parse(match[0]) : [];
                }
            };

            parsedData1 = parseJsonSafely(aiText1);
            parsedData2 = parseJsonSafely(aiText2);

            let arr1 = Array.isArray(parsedData1) ? parsedData1 : (parsedData1 && typeof parsedData1 === 'object' ? Object.values(parsedData1).find(val => Array.isArray(val)) || [] : []);
            let arr2 = Array.isArray(parsedData2) ? parsedData2 : (parsedData2 && typeof parsedData2 === 'object' ? Object.values(parsedData2).find(val => Array.isArray(val)) || [] : []);

            let finalResults = [...arr1, ...arr2];
            finalResults = normalizeQuestions(finalResults);

            if (finalResults.length === 0) {
                throw new Error("No multiple-choice questions (MCQs) could be found or extracted from this PDF.");
            }

            await db.collection('global_pdf_cache').doc(docId).set({
                hash, type: 'ai_quiz', payload: finalResults, createdAt: admin.firestore.FieldValue.serverTimestamp()
            });

            await db.collection('quiz_jobs').doc(jobId).update({ status: 'COMPLETE', results: finalResults });

        } finally {
            if (uploadResponse) {
                try { await fileManager.deleteFile(uploadResponse.file.name); } catch (e) { }
            }
            try { fs.unlinkSync(tempFilePath); } catch (e) { }
        }


    } catch (err) {
        console.error("Quiz Job Failed", err);
        await db.collection('quiz_jobs').doc(jobId).update({ status: 'FAILED', error: err.message || String(err) });
    } finally {
        await fileRef.delete().catch(() => { });
    }
});

exports.extractDocxWorker = onObjectFinalized({
    memory: "1GiB",
    timeoutSeconds: 300,
}, async (event) => {
    const fileBucket = event.data.bucket;
    const filePath = event.data.name;

    if (!filePath.startsWith('extract-docx/')) return;

    const parts = filePath.split('/');
    if (parts.length < 3) return;
    const userId = parts[1];
    const fileName = parts[2];
    const jobId = fileName.replace('.docx', '');

    const bucket = admin.storage().bucket(fileBucket);
    const fileRef = bucket.file(filePath);

    try {
        await db.collection('docx_jobs').doc(jobId).set({
            status: 'PROCESSING',
            userId,
            createdAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });

        const [fileBuffer] = await fileRef.download();

        // Check cache (reuse getPdfHash for generic buffer hashing)
        const hash = getPdfHash(fileBuffer);
        const docId = `${hash}_docx`;
        const cacheSnap = await db.collection('global_pdf_cache').doc(docId).get();
        if (cacheSnap.exists) {
            console.log(`[DOCX CACHE HIT] Successfully retrieved cached text for DOCX ${hash.substring(0, 8)}...`);
            const payload = cacheSnap.data().payload;
            await db.collection('docx_jobs').doc(jobId).update({ status: 'COMPLETE', text: payload });
            await fileRef.delete().catch(() => { });
            return;
        }

        const result = await mammoth.extractRawText({ buffer: fileBuffer });
        const text = result.value;

        if (!text || text.trim().length === 0) {
            throw new Error("No text could be extracted from this DOCX file.");
        }

        await db.collection('global_pdf_cache').doc(docId).set({
            hash, type: 'docx', payload: text, createdAt: admin.firestore.FieldValue.serverTimestamp()
        });

        await db.collection('docx_jobs').doc(jobId).update({ status: 'COMPLETE', text });

    } catch (err) {
        console.error("DOCX Job Failed", err);
        await db.collection('docx_jobs').doc(jobId).update({ status: 'FAILED', error: err.message || String(err) });
    } finally {
        await fileRef.delete().catch(() => { });
    }
});

exports.xrayAgentWorker = require('./xrayAgentWorker').xrayAgentWorker;

// --- PREVIOUSLY ADDED 5 ENDPOINTS ---

exports.generateQuiz = onCall({
    maxInstances: 20,
    timeoutSeconds: 60,
    memory: "512MiB",
}, async (request) => {
    const { topic, count, documentTitle, documentPassages } = request.data ?? {};
    const n = Math.max(1, Math.min(20, Number(count) || 5));
    const hasDoc = Array.isArray(documentPassages) && documentPassages.length > 0 && typeof documentTitle === "string" && documentTitle.trim();

    const t = hasDoc ? (documentTitle).trim() : (typeof topic === "string" && topic.trim() ? topic.trim() : "Indian Polity");

    const systemParts = [
        "You are a senior UPSC Prelims question-setter. Generate exam-grade MCQs.",
        "Return STRICT JSON ONLY (no markdown fences) matching:",
        "{ \"questions\": [ { \"id\": string, \"prompt\": string, \"options\": string[] /* exactly 4 */, \"correctIndex\": number /* 0-3 */, \"explanation\": string, \"subtopic\": string } ] }",
        "Rules: factually accurate, single best answer, plausible distractors, neutral framing, India-focused where relevant.",
    ];

    if (hasDoc) {
        const passages = documentPassages.map((p, i) => `[Passage ${i + 1}]\n${p}`).join("\n\n");
        systemParts.push(
            "\nThe questions MUST be grounded in the following passages from the aspirant's uploaded document. Do not invent facts outside these passages.",
            `--- DOCUMENT: ${t} ---`,
            passages,
            "--- END DOCUMENT ---",
            "Vary the questions across different passages and subtopics for broad coverage."
        );
    }

    const userPrompt = hasDoc
        ? `Generate exactly ${n} UPSC Prelims MCQs from the passages above. Assign topic labels that reflect the passage subtopic. Use ids q1..q${n}.`
        : `Topic: ${t}\nGenerate exactly ${n} MCQs. Vary subtopics. Use ids q1..q${n}.`;

    const openRouterKey = process.env.OPENROUTER_API_KEY;
    if (!openRouterKey) throw new Error("OPENROUTER_API_KEY not configured.");

    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: { "Authorization": `Bearer ${openRouterKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
            model: "openai/gpt-4o-mini",
            messages: [
                { role: "system", content: systemParts.join("\n") },
                { role: "user", content: userPrompt }
            ],
            temperature: 0.1,
            response_format: { type: "json_object" }
        })
    });

    if (!response.ok) throw new Error("Quiz API Failed: " + response.statusText);
    const data = await response.json();
    const raw = data.choices[0]?.message?.content?.trim() ?? "{}";
    let parsed;
    try {
        parsed = JSON.parse(raw);
    } catch {
        parsed = {};
    }
    return { questions: parsed.questions || [] };
});

exports.ragAnswer = onCall({
    maxInstances: 20,
    timeoutSeconds: 45,
    memory: "512MiB",
}, async (request) => {
    const { documentTitle, documentNotes, retrievedChunks, documentText, history, question } = request.data ?? {};
    if (typeof question !== "string" || !question.trim()) throw new Error("question is required");

    const hasChunks = Array.isArray(retrievedChunks) && retrievedChunks.length > 0;
    const hasDocText = !hasChunks && typeof documentText === "string" && documentText.trim().length > 0;

    let contextBlock;
    if (hasChunks) {
        contextBlock = `--- RETRIEVED PASSAGES (most relevant to the question) ---\n${retrievedChunks.map((c, i) => `[Passage ${i + 1}]\n${c}`).join("\n\n")}\n--- END PASSAGES ---`;
    } else if (hasDocText) {
        contextBlock = `--- DOCUMENT TEXT ---\n${documentText.trim().slice(0, 100000)}\n--- END DOCUMENT ---`;
    } else {
        contextBlock = "(No document text available — answer from general UPSC knowledge and flag as 'Outside the document'.)";
    }

    const system = [
        "You are PrepAssist Vault, an expert UPSC tutor.",
        `Document: ${documentTitle ?? "Untitled"}`,
        documentNotes ? `Context: ${documentNotes}` : "",
        contextBlock,
        "Rules:",
        "- Base your answer PRIMARILY on the passages/document above. Quote or paraphrase where possible.",
        "- If the document does NOT cover the question, say so explicitly and provide a brief general UPSC-level answer flagged as 'Outside the document'.",
        "- Be precise, structured, and exam-ready (Mains-style). Use short headers and bullets where useful.",
        "- Reply in 120–260 words unless the aspirant asks for more.",
    ].filter(Boolean).join("\n");

    const messages = [{ role: "system", content: system }];
    if (Array.isArray(history)) {
        for (const m of history.slice(-10)) {
            if (m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string") {
                messages.push({ role: m.role, content: m.content });
            }
        }
    }
    messages.push({ role: "user", content: question });

    const openRouterKey = process.env.OPENROUTER_API_KEY;
    if (!openRouterKey) throw new Error("OPENROUTER_API_KEY not configured.");

    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: { "Authorization": `Bearer ${openRouterKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
            model: "openai/gpt-4o-mini",
            messages,
            temperature: 0.1
        })
    });

    if (!response.ok) throw new Error("RAG API Failed: " + response.statusText);
    const data = await response.json();
    return { answer: data.choices[0]?.message?.content?.trim() ?? "" };
});

exports.notesExtractOcr = onCall({
    maxInstances: 20,
    timeoutSeconds: 60,
    memory: "512MiB",
}, async (request) => {
    const { base64Image } = request.data ?? {};
    if (!base64Image) throw new Error("base64Image is required");

    const openRouterKey = process.env.OPENROUTER_API_KEY;
    if (!openRouterKey) throw new Error("OPENROUTER_API_KEY not configured.");

    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: { "Authorization": `Bearer ${openRouterKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
            model: "openai/gpt-4o-mini",
            messages: [
                {
                    role: "system",
                    content: "You are an expert at reading handwritten UPSC study notes.\nExtract ALL handwritten text from the image faithfully.\nFormat the output as clean Markdown: use headers, bullets, and bold for key terms.\nIgnore crossed-out text. Preserve the logical structure of the notes.\nOutput Markdown only — no preamble or explanation."
                },
                {
                    role: "user",
                    content: [
                        { type: "image_url", image_url: { url: base64Image } },
                        { type: "text", text: "Extract and format all handwritten text from this image into clean Markdown study notes." }
                    ]
                }
            ],
            temperature: 0.1
        })
    });

    if (!response.ok) throw new Error("OCR API Failed: " + response.statusText);
    const data = await response.json();
    return { text: data.choices[0]?.message?.content?.trim() ?? "" };
});

exports.notesExtractUrl = onCall({
    maxInstances: 20,
    timeoutSeconds: 120,
    memory: "1GiB",
}, async (request) => {
    const { url } = request.data ?? {};
    if (typeof url !== "string" || !url.startsWith("http")) {
        throw new Error("A valid http(s) URL is required");
    }

    const apifyToken = process.env.APIFY_API_TOKEN;
    if (!apifyToken) throw new Error("APIFY_API_TOKEN is not configured.");

    if (url.toLowerCase().endsWith(".pdf") || url.includes("ext=.pdf")) {
        const cleanUrl = url.replace("ext=.pdf", "").replace("?&", "?");
        const pdfRes = await fetch(cleanUrl);
        if (!pdfRes.ok) throw new Error(`Failed to fetch PDF (${pdfRes.status})`);

        const arrayBuffer = await pdfRes.arrayBuffer();
        const { getDocumentProxy, extractText } = require("unpdf");
        const bytes = new Uint8Array(arrayBuffer);
        const doc = await getDocumentProxy(bytes);
        const { text } = await extractText(doc, { mergePages: true });

        const raw = (Array.isArray(text) ? text.join("\n\n") : text).trim();
        const pageTitle = decodeURIComponent(url.split("/").pop() ?? "").replace(/\.pdf$/i, "").replace(/[-_]/g, " ").trim() || "PDF Document";
        return { text: raw, title: pageTitle };
    }

    const response = await fetch(`https://api.apify.com/v2/acts/apify~website-content-crawler/runs?token=${apifyToken}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            startUrls: [{ url }],
            maxCrawlPages: 1,
            crawlerType: "playwright:adaptive"
        })
    });

    if (!response.ok) throw new Error("Apify Actor Trigger Failed");

    const runData = await response.json();
    const runId = runData.data.id;
    const defaultDatasetId = runData.data.defaultDatasetId;

    let items = [];
    let finished = false;
    for (let i = 0; i < 25; i++) {
        await new Promise(r => setTimeout(r, 3000));
        const statusRes = await fetch(`https://api.apify.com/v2/acts/apify~website-content-crawler/runs/${runId}?token=${apifyToken}`);
        if (statusRes.ok) {
            const statusData = await statusRes.json();
            const status = statusData.data.status;
            if (status === 'SUCCEEDED') {
                finished = true;
                break;
            } else if (status === 'FAILED' || status === 'ABORTED' || status === 'TIMED-OUT') {
                throw new Error(`Apify Crawler ${status} during extraction.`);
            }
        }
    }

    if (!finished) throw new Error("Apify Crawler polling timed out.");

    const datasetRes = await fetch(`https://api.apify.com/v2/datasets/${defaultDatasetId}/items?token=${apifyToken}`);
    if (datasetRes.ok) items = await datasetRes.json();

    if (!items || items.length === 0) throw new Error("No readable Markdown content could be extracted.");

    const item = items[0];
    const raw = item.markdown || item.text || "";
    const pageTitle = item.metadata?.title || url.split('/').pop() || "Extracted Resource";

    return { text: raw, title: pageTitle };
});

exports.notesGenerate = onCall({
    maxInstances: 20,
    timeoutSeconds: 60,
    memory: "512MiB",
}, async (request) => {
    const { topic } = request.data ?? {};
    if (typeof topic !== "string" || !topic.trim()) throw new Error("topic is required");

    const openRouterKey = process.env.OPENROUTER_API_KEY;
    if (!openRouterKey) throw new Error("OPENROUTER_API_KEY not configured.");

    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: { "Authorization": `Bearer ${openRouterKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
            model: "openai/gpt-4o-mini",
            messages: [
                {
                    role: "system",
                    content: "You are an elite UPSC Civil Services mentor creating comprehensive study notes. Generate exhaustive, exam-focused notes for the given topic. Structure using: # Title, ## Sub-topics, bullet points (-), **Bold** key terms. Include: Introduction, Historical Background, Multi-dimensional Analysis (Social/Economic/Political/Environmental/Security), relevant Articles/Acts/Committees, Current Affairs relevance, and a concise Way Forward. Output Markdown only — no preamble or meta-commentary."
                },
                {
                    role: "user",
                    content: `Generate comprehensive UPSC study notes on: ${topic.trim()}`
                }
            ],
            temperature: 0.1
        })
    });

    if (!response.ok) throw new Error("Generation API Failed: " + response.statusText);
    const data = await response.json();
    return { text: data.choices[0]?.message?.content?.trim() ?? "", title: topic.trim() };
});

// --- NEWLY ADDED 3 ENDPOINTS ---

exports.coreChat = onCall({
    maxInstances: 20,
    timeoutSeconds: 45,
    memory: "512MiB",
}, async (request) => {
    const { messages } = request.data ?? {};
    if (!Array.isArray(messages)) throw new Error("messages array is required");

    const openRouterKey = process.env.OPENROUTER_API_KEY;
    if (!openRouterKey) throw new Error("OPENROUTER_API_KEY not configured.");

    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: { "Authorization": `Bearer ${openRouterKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
            model: "openai/gpt-4o-mini",
            messages: messages,
            temperature: 0.7,
            max_tokens: 3000
        })
    });

    if (!response.ok) throw new Error("Core Chat API Failed: " + response.statusText);
    const data = await response.json();
    return { text: data.choices[0]?.message?.content ?? "" };
});

exports.aiMergeNotes = onCall({
    maxInstances: 20,
    timeoutSeconds: 60,
    memory: "512MiB",
}, async (request) => {
    const { prompt } = request.data ?? {};
    if (typeof prompt !== "string" || !prompt.trim()) throw new Error("prompt is required");

    const openRouterKey = process.env.OPENROUTER_API_KEY;
    if (!openRouterKey) throw new Error("OPENROUTER_API_KEY not configured.");

    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: { "Authorization": `Bearer ${openRouterKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
            model: "openai/gpt-4o-mini",
            messages: [{ role: "user", content: prompt }],
            temperature: 0.3,
            max_tokens: 3500
        })
    });

    if (!response.ok) throw new Error("AI Merge Failed from OpenRouter");
    const data = await response.json();
    return { mergedText: data.choices[0]?.message?.content ?? "" };
});

exports.ragNotesChat = onCall({
    maxInstances: 20,
    timeoutSeconds: 60,
    memory: "512MiB",
}, async (request) => {
    const { prompt } = request.data ?? {};
    if (typeof prompt !== "string" || !prompt.trim()) throw new Error("prompt is required");

    const openRouterKey = process.env.OPENROUTER_API_KEY;
    if (!openRouterKey) throw new Error("OPENROUTER_API_KEY not configured.");

    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: { "Authorization": `Bearer ${openRouterKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
            model: "openai/gpt-4o-mini",
            messages: [{ role: "user", content: prompt }],
            temperature: 0.3,
            max_tokens: 3500
        })
    });

    if (!response.ok) throw new Error("RAG Notes AI Responded with error");
    const data = await response.json();
    return { resultText: data.choices[0]?.message?.content ?? "" };
});

exports.evaluateMains = onCall({
    maxInstances: 20,
    timeoutSeconds: 120,
    memory: "512MiB",
}, async (request) => {
    const { question, paper, answerText, imageBase64, mimeType } = request.data ?? {};
    if (typeof question !== "string" || !question.trim()) throw new Error("question is required");

    const openRouterKey = process.env.OPENROUTER_API_KEY;
    if (!openRouterKey) throw new Error("OPENROUTER_API_KEY not configured.");

    const systemPrompt = `You are an elite UPSC evaluator checking a Mains answer for ${paper || "General Studies"}.
Evaluate the answer meticulously.
Return ONLY valid JSON matching this exact schema:
{
  "scores": { "Introduction": number, "Content": number, "Structure": number, "Conclusion": number },
  "totalScore": number,
  "maxScore": number,
  "feedback": "string (markdown bullets of feedback)",
  "modelAnswerHint": "string (markdown bullet points on what a perfect answer should contain)"
}
Do not use markdown fences for the JSON.`;

    const userContent = [{ type: "text", text: `Question: ${question}` }];
    if (imageBase64) {
        userContent.push({ type: "image_url", image_url: { url: `data:${mimeType || 'image/jpeg'};base64,${imageBase64}` } });
    } else {
        userContent.push({ type: "text", text: `Student Answer:\n${answerText}` });
    }

    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: { "Authorization": `Bearer ${openRouterKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
            model: "openai/gpt-4o-mini",
            messages: [
                { role: "system", content: systemPrompt },
                { role: "user", content: userContent }
            ],
            temperature: 0.1,
            response_format: { type: "json_object" }
        })
    });

    if (!response.ok) throw new Error("Evaluate API Failed: " + response.statusText);
    const data = await response.json();
    const raw = data.choices[0]?.message?.content?.trim() ?? "{}";
    let parsed;
    try { parsed = JSON.parse(raw); } catch (e) { parsed = { feedback: "Failed to parse JSON" }; }
    return parsed;
});

exports.xraySentenceExplain = onCall({
    maxInstances: 20,
    timeoutSeconds: 60,
    memory: "512MiB",
}, async (request) => {
    const { sentence, subject, surroundingContext } = request.data ?? {};
    if (typeof sentence !== "string" || !sentence.trim()) throw new Error("sentence is required");

    const openRouterKey = process.env.OPENROUTER_API_KEY;
    if (!openRouterKey) throw new Error("OPENROUTER_API_KEY not configured.");

    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: { "Authorization": `Bearer ${openRouterKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
            model: "openai/gpt-4o-mini",
            messages: [
                {
                    role: "system",
                    content: `You are an expert UPSC tutor for ${subject || "General Studies"}. Explain the given sentence in incredibly simple, conceptual terms. Provide real-world examples if helpful. Use markdown. Keep it under 150 words.`
                },
                {
                    role: "user",
                    content: `Context: ${surroundingContext}\n\nSentence to explain: "${sentence}"`
                }
            ],
            temperature: 0.3
        })
    });

    if (!response.ok) throw new Error("Explain API Failed");
    const data = await response.json();
    return { explanation: data.choices[0]?.message?.content ?? "" };
});
