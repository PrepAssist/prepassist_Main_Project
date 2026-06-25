const { onObjectFinalized } = require("firebase-functions/v2/storage");
const admin = require("firebase-admin");
const { PDFDocument } = require("pdf-lib");
const PDFParser = require("pdf2json");
const crypto = require("crypto");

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

        let finalBuffer = fileBuffer;

        try {
            const tempDoc = await PDFDocument.load(fileBuffer, { ignoreEncryption: true });
            const rebuiltBytes = await tempDoc.save();
            finalBuffer = Buffer.from(rebuiltBytes);
        } catch (err) {
            console.warn("pdf-lib rebuild skipped", err);
        }

        let extractedText;
        const rawCacheDocId = `${hash}_raw_text`;
        const rawCacheSnap = await db.collection('global_pdf_cache').doc(rawCacheDocId).get();
        
        if (rawCacheSnap.exists) {
            extractedText = rawCacheSnap.data().payload;
        } else {
            extractedText = await new Promise((resolve, reject) => {
                const pdfParser = new PDFParser(null, true);
                pdfParser.on("pdfParser_dataError", errData => reject(errData.parserError));
                pdfParser.on("pdfParser_dataReady", () => resolve(pdfParser.getRawTextContent()));
                pdfParser.parseBuffer(finalBuffer);
            });

            if (!extractedText || extractedText.trim().length < 50) {
                throw new Error("No readable text found.");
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
            const MAX_CHUNK_LENGTH = 50000;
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
                        const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
                            method: "POST",
                            headers: { "Authorization": `Bearer ${openRouterKey}`, "Content-Type": "application/json" },
                            body: JSON.stringify({ model: "openai/gpt-4o-mini", messages: [{ role: "user", content: prompt }], temperature: 0.1, response_format: { type: "json_object" }, max_tokens: 16000 })
                        });
                        if (!response.ok) return {};
                        const data = await response.json();
                        let resultText = data.choices[0]?.message?.content?.trim() || "{}";
                        resultText = resultText.replace(/^```json\s*/i, '').replace(/\s*```$/i, '').replace(/^```\s*/i, '').replace(/\s*```$/i, '');
                        return JSON.parse(resultText.trim());
                    } catch (e) {
                        console.error("Chunk failed", e);
                        return {};
                    }
                };

                const results = await Promise.all(textChunks.map((c, i) => processChunk(c, i)));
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
