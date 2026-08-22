const { onObjectFinalized } = require("firebase-functions/v2/storage");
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
            console.log(`[PDF CACHE HIT] Successfully retrieved cached ${cacheType} data for PDF ${hash.substring(0,8)}...`);
            const payload = cacheSnap.data().payload;
            if (isSingle) {
                await db.collection('pdf_jobs').doc(jobId).update({ status: 'COMPLETE', text: payload });
            } else {
                await db.collection('pdf_jobs').doc(jobId).update({ status: 'COMPLETE', chunks: payload });
            }
            await fileRef.delete().catch(() => {});
            return;
        }

        let extractedText;
        const rawCacheDocId = `${hash}_raw_text`;
        const rawCacheSnap = await db.collection('global_pdf_cache').doc(rawCacheDocId).get();
        
        if (rawCacheSnap.exists) {
            extractedText = rawCacheSnap.data().payload;
        } else {
            const tempFastPath = path.join(os.tmpdir(), `temp_pdf_fast_${jobId}.pdf`);
            fs.writeFileSync(tempFastPath, fileBuffer);
            
            const PDFParser = require("pdf2json");
            try {
                extractedText = await new Promise((resolve, reject) => {
                    const pdfParser = new PDFParser(this, 1);
                    pdfParser.on("pdfParser_dataError", errData => reject(errData.parserError));
                    pdfParser.on("pdfParser_dataReady", () => resolve(pdfParser.getRawTextContent()));
                    pdfParser.loadPDF(tempFastPath);
                });
            } catch (e) {
                console.log("pdf2json failed on Quiz worker, falling back to Gemini...");
            }
            try { fs.unlinkSync(tempFastPath); } catch(e) {}
            
            // If fast extraction didn't yield enough text (likely a scanned PDF), use Gemini Vision fallback
            if (!extractedText || extractedText.trim().length < 200) {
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
                } catch(err) {
                    console.error("Chunk extraction failed: ", err);
                } finally {

                    if (uploadResponse) {
                        try { await fileManager.deleteFile(uploadResponse.file.name); } catch(e) {}
                    }
                    if (fs.existsSync(tempFilePath)) {
                        try { fs.unlinkSync(tempFilePath); } catch(e) {}
                    }
                }
                await new Promise(resolve => setTimeout(resolve, 1500));
            }

            extractedText = allExtractedText;

            if (!extractedText || extractedText.trim().length < 50) {
                throw new Error("No readable text found via Gemini Engine across chunks.");
            }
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
        await fileRef.delete().catch(() => {});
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
        
        // --- CACHE ENABLED ---
        const cacheSnap = await db.collection('global_pdf_cache').doc(docId).get();
        if (cacheSnap.exists) {
            console.log(`[QUIZ CACHE HIT] Successfully retrieved cached quiz data for PDF ${hash.substring(0,8)}...`);
            const payload = cacheSnap.data().payload;
            await db.collection('quiz_jobs').doc(jobId).update({ status: 'COMPLETE', results: payload });
            await fileRef.delete().catch(() => {});
            return;
        }
        // --------------------------------
        const googleKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GOOGLE_API_KEY;
        if (!googleKey) throw new Error("Missing Google API Key");
        
        const genAI = new GoogleGenerativeAI(googleKey);
        
        const responseSchema = {
            type: "ARRAY",
            items: {
                type: "OBJECT",
                properties: {
                    questionText: { type: "STRING" },
                    options: {
                        type: "ARRAY",
                        items: {
                            type: "OBJECT",
                            properties: {
                                id: { type: "STRING" },
                                text: { type: "STRING" }
                            },
                            required: ["id", "text"]
                        }
                    },
                    correctOptionId: { type: "STRING" },
                    explanation: { type: "STRING" }
                },
                required: ["questionText", "options", "correctOptionId", "explanation"]
            }
        };

        const model = genAI.getGenerativeModel({ 
            model: "gemini-2.5-flash",
            generationConfig: { 
                responseMimeType: "application/json",
                responseSchema: responseSchema
            }
        });

        // 1. Try local PDF text extraction first to save tokens and speed up execution
        let extractedText = "";
        try {
            extractedText = await new Promise((resolve, reject) => {
                const pdfParser = new PDFParser(null, 1);
                pdfParser.on("pdfParser_dataError", errData => reject(errData.parserError));
                pdfParser.on("pdfParser_dataReady", () => resolve(pdfParser.getRawTextContent()));
                pdfParser.parseBuffer(fileBuffer);
            });
        } catch (e) {
            console.log("Local pdf2json extraction failed in Quiz worker, falling back to multimodal Gemini OCR...");
        }

        const isTextValid = extractedText && extractedText.replace(/-+Page \(\d+\) Break-+/g, "").trim().length > 200;
        let finalResults = [];

        const prompt1 = `You are an expert UPSC instructor.
Your task is to analyze the provided study document content and extract or generate Multiple-Choice Questions (MCQs).
Language: ${languageOption}.
Focus on the FIRST HALF (Beginning to Middle) of the content.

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
1. Scan the FIRST HALF of the content for pre-existing multiple-choice questions (MCQs). Extract them exactly as written.
2. If the total number of pre-existing MCQs in the first half is less than 50, you MUST dynamically generate highly challenging UPSC Prelims-style MCQs based strictly on the text until you reach EXACTLY 50 total questions.
3. CRITICAL TOKEN LIMIT RULE: The "explanation" for each question MUST be strictly ONE very short sentence to avoid getting cut off.
4. Ensure the output is strictly a JSON array matching the schema, with absolutely no surrounding introductory or explanatory text.`;

        const prompt2 = prompt1.replace(/FIRST HALF \(Beginning to Middle\)/g, "SECOND HALF (Middle to End)").replace(/FIRST HALF of the/g, "SECOND HALF of the");

        if (isTextValid) {
            // OPTIMIZED FAST PATH: Generate directly from text
            console.log("Extracted text successfully. Generating MCQs directly using Gemini Flash text processing...");
            
            const firstHalfText = extractedText.substring(0, Math.floor(extractedText.length / 2));
            const secondHalfText = extractedText.substring(Math.floor(extractedText.length / 2));

            const [result1, result2] = await Promise.all([
                model.generateContent([prompt1, firstHalfText]),
                model.generateContent([prompt2, secondHalfText])
            ]);

            const aiText1 = result1.response.text();
            const aiText2 = result2.response.text();

            const parseJsonSafely = (text) => {
                try {
                    return JSON.parse(text.replace(/\`\`\`json/g, '').replace(/\`\`\`/g, '').trim());
                } catch (e) {
                    console.error("JSON parse failed on direct structured response, fallback parsing...", e);
                    return [];
                }
            };

            finalResults = [...parseJsonSafely(aiText1), ...parseJsonSafely(aiText2)];

        } else {
            // MULTIMODAL FALLBACK PATH: Upload PDF to File Manager and call Gemini
            console.log("No selectable text found. Falling back to uploading PDF for Multimodal Gemini OCR...");
            const fileManager = new GoogleAIFileManager(googleKey);
            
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

                const [result1, result2] = await Promise.all([
                    model.generateContent([prompt1, pdfPart]),
                    model.generateContent([prompt2, pdfPart])
                ]);

                const aiText1 = result1.response.text();
                const aiText2 = result2.response.text();

                const parseJsonSafely = (text) => {
                    try {
                        return JSON.parse(text.replace(/\`\`\`json/g, '').replace(/\`\`\`/g, '').trim());
                    } catch (e) {
                        return [];
                    }
                };

                finalResults = [...parseJsonSafely(aiText1), ...parseJsonSafely(aiText2)];

            } catch (err) {
                console.warn("[extractQuizWorker] Multimodal Gemini OCR failed, trying OpenRouter fallback:", err);
                const openrouterKey = process.env.OPENROUTER_API_KEY || "";
                if (openrouterKey) {
                    try {
                        const base64Data = fileBuffer.toString("base64");
                        const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
                            method: "POST",
                            headers: {
                                "Authorization": `Bearer ${openrouterKey}`,
                                "Content-Type": "application/json"
                            },
                            body: JSON.stringify({
                                model: "openai/gpt-4o-mini",
                                messages: [{
                                    role: "user",
                                    content: [
                                        { type: "text", text: `${prompt1}\n\n${prompt2}` },
                                        { type: "image_url", image_url: { url: `data:application/pdf;base64,${base64Data}` } }
                                    ]
                                }],
                                response_format: { type: "json_object" }
                            })
                        });
                        if (res.ok) {
                            const data = await res.json();
                            const rawContent = data.choices[0]?.message?.content?.trim() || "";
                            try {
                                const parsed = JSON.parse(rawContent.replace(/```json/g, '').replace(/```/g, '').trim());
                                finalResults = Array.isArray(parsed) ? parsed : (parsed.questions || parsed.results || []);
                            } catch(pErr) {}
                        }
                    } catch (orErr) {
                        console.error("[extractQuizWorker] OpenRouter fallback failed:", orErr);
                    }
                }
            } finally {
                if (uploadResponse) {
                    try { await fileManager.deleteFile(uploadResponse.file.name); } catch(e) {}
                }
                try { fs.unlinkSync(tempFilePath); } catch(e) {}
            }
        }
        finalResults = normalizeQuestions(finalResults);

        if (finalResults.length === 0) {
          throw new Error("No multiple-choice questions (MCQs) could be found or extracted from this PDF.");
        }

        await db.collection('global_pdf_cache').doc(docId).set({
            hash, type: 'ai_quiz', payload: finalResults, createdAt: admin.firestore.FieldValue.serverTimestamp()
        });

        await db.collection('quiz_jobs').doc(jobId).update({ status: 'COMPLETE', results: finalResults });



    } catch (err) {
        console.error("Quiz Job Failed", err);
        await db.collection('quiz_jobs').doc(jobId).update({ status: 'FAILED', error: err.message || String(err) });
    } finally {
        await fileRef.delete().catch(() => {});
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
            console.log(`[DOCX CACHE HIT] Successfully retrieved cached text for DOCX ${hash.substring(0,8)}...`);
            const payload = cacheSnap.data().payload;
            await db.collection('docx_jobs').doc(jobId).update({ status: 'COMPLETE', text: payload });
            await fileRef.delete().catch(() => {});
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
        await fileRef.delete().catch(() => {});
    }
});

exports.xrayAgentWorker = require('./xrayAgentWorker').xrayAgentWorker;

const { onDocumentCreated } = require("firebase-functions/v2/firestore");

exports.notifyOnCurrentAffairsAdded = onDocumentCreated("current_affairs/{docId}", async (event) => {
    const snap = event.data;
    if (!snap) {
        console.log("No data associated with the event");
        return;
    }

    const docData = snap.data();
    const title = docData.title || "New Current Affairs Article";
    
    // --- Debouncing Transaction ---
    const notifRef = db.collection('system').doc('currentAffairsNotifications');
    
    let shouldSend = false;
    try {
        await db.runTransaction(async (transaction) => {
            const docSnapshot = await transaction.get(notifRef);
            if (!docSnapshot.exists) {
                transaction.set(notifRef, { lastSentAt: admin.firestore.FieldValue.serverTimestamp() });
                shouldSend = true;
            } else {
                const data = docSnapshot.data();
                const lastSentAt = data.lastSentAt;
                if (lastSentAt) {
                    const lastTime = lastSentAt.toDate ? lastSentAt.toDate().getTime() : lastSentAt;
                    const oneHourAgo = Date.now() - (60 * 60 * 1000); // 1 hour
                    if (lastTime < oneHourAgo) {
                        transaction.update(notifRef, { lastSentAt: admin.firestore.FieldValue.serverTimestamp() });
                        shouldSend = true;
                    }
                } else {
                    transaction.update(notifRef, { lastSentAt: admin.firestore.FieldValue.serverTimestamp() });
                    shouldSend = true;
                }
            }
        });
    } catch (err) {
        console.error("Debounce Transaction failed: ", err);
        return;
    }

    if (!shouldSend) {
        console.log(`[Push Notification] Debounced. Current Affairs notification was already sent recently.`);
        return;
    }
    // --------------------------------

    console.log(`[Push Notification] New current affairs added: ${title}`);

    // Query all users to collect FCM push tokens
    let fcmTokens = [];
    try {
        const usersSnap = await db.collection('users').select('fcmTokens').get();
        usersSnap.forEach(doc => {
            const data = doc.data();
            if (data.fcmTokens && Array.isArray(data.fcmTokens) && data.fcmTokens.length > 0) {
                fcmTokens.push(...data.fcmTokens);
            }
        });
    } catch (error) {
        console.error("Error fetching users for push notifications:", error);
        return;
    }

    // Deduplicate tokens
    fcmTokens = [...new Set(fcmTokens)];
    
    if (fcmTokens.length === 0) {
        console.log("No valid FCM push tokens found among users. Skipping notifications.");
        return;
    }

    console.log(`Sending push notification to ${fcmTokens.length} tokens.`);

    const message = {
        notification: {
            title: "New Current Affairs 📚",
            body: title
        },
        android: {
            notification: {
                channelId: 'prepassist_v4',
                icon: 'ic_notification'
            }
        },
        apns: {
            payload: {
                aps: {
                    sound: 'default',
                    badge: 1
                }
            }
        },
        data: { route: "/current-affairs" },
        tokens: fcmTokens
    };

    try {
        const response = await admin.messaging().sendEachForMulticast(message);
        console.log(`[FCM] Sent current affairs notification. Success: ${response.successCount}, Failed: ${response.failureCount}`);
        
        if (response.failureCount > 0) {
            response.responses.forEach((resp, idx) => {
                if (!resp.success) {
                    console.error(`[FCM] Failed to send to token ${fcmTokens[idx]}:`, resp.error);
                }
            });
        }
    } catch (error) {
        console.error("Error sending FCM push notification:", error);
    }
});

const { onDocumentUpdated } = require("firebase-functions/v2/firestore");

exports.notifyOnNoteUpdates = onDocumentUpdated("cloud_notes/{docId}", async (event) => {
    const snapBefore = event.data.before;
    const snapAfter = event.data.after;

    if (!snapBefore || !snapAfter) {
        return;
    }

    const beforeData = snapBefore.data();
    const afterData = snapAfter.data();

    // Trigger if lastSyncDate changed OR hasUpdates changed
    if (beforeData.lastSyncDate === afterData.lastSyncDate && beforeData.hasUpdates === afterData.hasUpdates) {
        return;
    }

    const userId = afterData.userId;
    const title = afterData.title || "your note";

    if (!userId) {
        console.log("No userId associated with this note. Skipping notification.");
        return;
    }

    try {
        // 1. Check State Machine first
        const allNotesSnapshot = await db.collection('cloud_notes').where('userId', '==', userId).get();
        
        let allScannedRecently = true;
        let anyHasUpdates = false;
        let maxSyncDate = 0;
        let validNotesCount = 0;
        
        const ONE_HOUR = 60 * 60 * 1000;
        const now = Date.now();

        allNotesSnapshot.forEach(doc => {
            const data = doc.data();
            
            // Critical Bug Fix: Ignore notes that fast_rag_sync.js also ignores
            if (data.isStaged === true || data.disableUpdates === true) {
                return; 
            }
            validNotesCount++;
            
            if (data.hasUpdates) {
                anyHasUpdates = true;
            }
            const syncTime = data.lastSyncDate || 0;
            if (syncTime > maxSyncDate) {
                maxSyncDate = syncTime;
            }
            if (!syncTime || (now - syncTime > ONE_HOUR)) {
                allScannedRecently = false;
            }
        });

        if (validNotesCount === 0) {
            return; // No valid notes to check
        }

        if (!allScannedRecently) {
            console.log(`[Push Notification] User ${userId} RAG batch still in progress. Waiting.`);
            return; 
        }

        if (!anyHasUpdates) {
            console.log(`[Push Notification] User ${userId} RAG batch finished, but NO updates found.`);
            return; 
        }

        // 2. State Machine Passed! Now grab the transaction lock using maxSyncDate (NO time-based cooldown!)
        const userRef = db.collection('users').doc(userId);
        let shouldSend = false;
        let fcmTokens = [];

        await db.runTransaction(async (transaction) => {
            const userDoc = await transaction.get(userRef);
            if (!userDoc.exists) return;

            const userData = userDoc.data();
            const lastNotifiedBatchDate = userData.lastNotifiedBatchDate || 0;
            
            // If we already sent a notification for this exact RAG batch, abort the duplicate
            if (lastNotifiedBatchDate === maxSyncDate) {
                return; 
            }

            // Update the batch signature IMMEDIATELY inside the transaction lock
            transaction.update(userRef, { lastNotifiedBatchDate: maxSyncDate });
            
            shouldSend = true;
            fcmTokens = userData.fcmTokens && Array.isArray(userData.fcmTokens) ? userData.fcmTokens : [];
        });

        if (!shouldSend) {
            console.log(`[Push Notification] User ${userId} duplicate notification caught by transaction lock. Skipping.`);
            return;
        }

        console.log(`[Push Notification] RAG batch completely finished for user ${userId}! Sending notification.`);
        
        if (fcmTokens.length === 0) {
            console.log(`User ${userId} has no FCM push tokens. Cannot send notification.`);
            return;
        }
        const uniqueTokens = [...new Set(fcmTokens)];
            
        const message = {
                notification: {
                    title: "Note Updates Available 📝",
                    body: `Your notes have been updated! New connections found. Tap to see updates.`
                },
                android: {
                    notification: {
                        channelId: 'prepassist_v2',
                        icon: 'ic_notification'
                    }
                },
                apns: {
                    payload: {
                        aps: {
                            sound: 'default',
                            badge: 1
                        }
                    }
                },
                data: { route: "/notes" },
                tokens: uniqueTokens
            };

            const response = await admin.messaging().sendEachForMulticast(message);
            console.log(`[FCM] Sent note updates notification. Success: ${response.successCount}, Failed: ${response.failureCount}`);
            
            if (response.failureCount > 0) {
                response.responses.forEach((resp, idx) => {
                    if (!resp.success) {
                        console.error(`[FCM] Failed to send to token ${uniqueTokens[idx]}:`, resp.error);
                    }
                });
            }

        } catch (error) {
            console.error(`Error processing note updates FCM push for user ${userId}:`, error);
        }
});

exports.notifyOnAdminBroadcast = onDocumentCreated("notifications/{docId}", async (event) => {
    const snap = event.data;
    if (!snap) {
        console.log("No data associated with the event");
        return;
    }

    const docData = snap.data();
    const title = docData.title || "Admin Broadcast";
    const body = docData.body || "New notification from Admin";
    const route = docData.contentUrl || "/";
    
    console.log(`[Push Notification] New Admin Broadcast: ${title}`);

    // Query all users to collect FCM push tokens
    let fcmTokens = [];
    try {
        const usersSnap = await db.collection('users').select('fcmTokens').get();
        usersSnap.forEach(doc => {
            const data = doc.data();
            if (data.fcmTokens && Array.isArray(data.fcmTokens) && data.fcmTokens.length > 0) {
                fcmTokens.push(...data.fcmTokens);
            }
        });
    } catch (error) {
        console.error("Error fetching users for push notifications:", error);
        return;
    }

    // Deduplicate tokens
    fcmTokens = [...new Set(fcmTokens)];
    
    if (fcmTokens.length === 0) {
        console.log("No valid FCM push tokens found among users. Skipping notifications.");
        return;
    }

    console.log(`Sending Admin broadcast to ${fcmTokens.length} tokens.`);

    const message = {
        notification: {
            title: title,
            body: body
        },
        android: {
            notification: {
                channelId: 'prepassist_v4',
                icon: 'ic_notification'
            }
        },
        apns: {
            payload: {
                aps: {
                    sound: 'default',
                    badge: 1
                }
            }
        },
        data: { route: route },
        tokens: fcmTokens
    };

    try {
        const response = await admin.messaging().sendEachForMulticast(message);
        console.log(`[FCM] Sent Admin broadcast. Success: ${response.successCount}, Failed: ${response.failureCount}`);
        
        if (response.failureCount > 0) {
            response.responses.forEach((resp, idx) => {
                if (!resp.success) {
                    console.error(`[FCM] Failed to send to token ${fcmTokens[idx]}:`, resp.error);
                }
            });
        }
    } catch (error) {
        console.error("Error sending FCM Admin broadcast:", error);
    }
});

// ============================================================================
// LEADNEST.AI INTEGRATION
// ============================================================================
const functions = require("firebase-functions");

exports.syncUserToLeadnest = functions.auth.user().onCreate(async (user) => {
    try {
        const leadnestApiKey = process.env.LEADNEST_API_KEY;
        if (!leadnestApiKey) {
            console.error("LEADNEST_API_KEY is not set in environment variables.");
            return;
        }
        const apiUrl = "https://api.leadnest.ai/v1/subscribers"; 
        
        const payload = {
            email: user.email || undefined,
            phone: user.phoneNumber || undefined,
            first_name: user.displayName || "New User",
            tags: ["prepassist", "new-user"]
        };

        const response = await fetch(apiUrl, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${leadnestApiKey}` // Or whichever header they require
            },
            body: JSON.stringify(payload)
        });

        if (!response.ok) {
            console.error(`Leadnest API error: ${response.status} ${response.statusText}`);
            const errorText = await response.text();
            console.error("Leadnest error details:", errorText);
        } else {
            console.log(`Successfully synced user ${user.uid} to Leadnest.`);
        }
    } catch (error) {
        // We catch all errors so it never breaks the authentication flow
        console.error("Failed to sync user to Leadnest (Exception):", error);
    }
});
