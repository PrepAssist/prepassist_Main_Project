const { onObjectFinalized } = require("firebase-functions/v2/storage");
const admin = require("firebase-admin");
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require("crypto");
const { GoogleGenerativeAI } = require("@google/generative-ai");
const { GoogleAIFileManager } = require("@google/generative-ai/server");
const { Pinecone } = require('@pinecone-database/pinecone');
const { PDFDocument } = require('pdf-lib');

async function generateUPSCIdentity(text) {
  const apiKey = process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || "";
  const taskText = `Represent this UPSC academic sentence for retrieval: ${text}`;
  
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-2-preview:embedContent?key=${apiKey}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "models/gemini-embedding-2-preview",
      content: { parts: [{ text: taskText }] },
      outputDimensionality: 3072
    })
  });

  if (!response.ok) {
    throw new Error(`Native Embedding Fetch Failed`);
  }

  const data = await response.json();
  const embeddingValues = data.embedding?.values;

  if (!embeddingValues) {
    throw new Error("No vector sequences extracted natively.");
  }
  return embeddingValues;
}

// Parse page filter string like "4-10", "5", "3,5,7" into a Set of 1-indexed page numbers
const parsePagesFilter = (filterStr) => {
    const pages = new Set();
    if (!filterStr) return pages;
    
    const parts = filterStr.split(',');
    for (let part of parts) {
        part = part.trim();
        if (part.includes('-')) {
            const range = part.split('-');
            const start = parseInt(range[0], 10);
            const end = parseInt(range[1], 10);
            if (!isNaN(start) && !isNaN(end)) {
                for (let i = start; i <= end; i++) {
                    pages.add(i);
                }
            }
        } else {
            const pageNum = parseInt(part, 10);
            if (!isNaN(pageNum)) {
                pages.add(pageNum);
            }
        }
    }
    return pages;
};

// Split raw document text into separate page contents
const getPagesFromText = (text) => {
    // 1. Try standard pdf2json page break pattern
    const pdf2jsonRegex = /----------------Page \(\d+\) Break----------------/;
    if (pdf2jsonRegex.test(text)) {
        const parts = text.split(/----------------Page \(\d+\) Break----------------/);
        if (parts.length > 0 && parts[0].trim() === "") {
            parts.shift();
        }
        return parts;
    }
    
    // 2. Try generic "Page N" page break patterns
    const genericRegex = /\n+(?:Page\s+\d+|--- Page\s+\d+\s+---)\n+/i;
    if (genericRegex.test(text)) {
        const parts = text.split(/\n+(?:Page\s+\d+|--- Page\s+\d+\s+---)\n+/i);
        if (parts.length > 0 && parts[0].trim() === "") {
            parts.shift();
        }
        return parts;
    }
    
    return [text];
};

// Slices a PDF file to include only the specified 1-indexed target pages.
// Returns a Buffer of the new sliced PDF.
async function slicePdf(pdfBuffer, targetPages) {
    if (!targetPages || targetPages.size === 0) return pdfBuffer;
    
    try {
        const srcDoc = await PDFDocument.load(pdfBuffer, { ignoreEncryption: true });
        const pageCount = srcDoc.getPageCount();
        
        // Convert Set to sorted array of 0-indexed page numbers
        const pagesToKeep = Array.from(targetPages)
            .map(p => p - 1)
            .filter(idx => idx >= 0 && idx < pageCount);
            
        if (pagesToKeep.length === 0) {
            console.log("No valid target pages found within PDF range. Using original PDF.");
            return pdfBuffer;
        }
        
        const dstDoc = await PDFDocument.create();
        const copiedPages = await dstDoc.copyPages(srcDoc, pagesToKeep);
        copiedPages.forEach(page => dstDoc.addPage(page));
        
        const savedBytes = await dstDoc.save();
        console.log(`Successfully sliced PDF from ${pageCount} pages to ${copiedPages.length} pages.`);
        return Buffer.from(savedBytes);
    } catch (e) {
        console.error("Failed to slice PDF digitally using pdf-lib:", e);
        return pdfBuffer;
    }
}

exports.xrayAgentWorker = onObjectFinalized({
    memory: "2GiB",
    timeoutSeconds: 540,
}, async (event) => {
    const fileBucket = event.data.bucket;
    const filePath = event.data.name;

    if (!filePath.startsWith('xray-uploads/')) return;

    const parts = filePath.split('/');
    if (parts.length < 4) return;
    const userId = parts[1];
    const subject = parts[2];
    const fileName = parts[3];
    const jobId = fileName.substring(0, fileName.lastIndexOf('.')) || fileName;
    
    const db = admin.firestore();
    const bucket = admin.storage().bucket(fileBucket);
    const fileRef = bucket.file(filePath);
    let tempFilePath = null;
    let hasSlicedPdf = false;

    try {
        // Retrieve optional page range selection staged by the client
        const jobSnap = await db.collection('xray_jobs').doc(jobId).get();
        const pageFilter = jobSnap.exists ? jobSnap.data().pageFilter : "";

        await db.collection('xray_jobs').doc(jobId).set({
            status: 'PROCESSING',
            userId,
            subject,
            createdAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });

        tempFilePath = path.join(os.tmpdir(), `temp_xray_${jobId}_${fileName}`);
        const [fileBuffer] = await fileRef.download();

        const mimeType = fileName.endsWith(".pdf") ? "application/pdf" : "image/jpeg";
        let finalBuffer = fileBuffer;

        if (mimeType === "application/pdf" && pageFilter) {
            const targetPages = parsePagesFilter(pageFilter);
            if (targetPages.size > 0) {
                finalBuffer = await slicePdf(fileBuffer, targetPages);
                if (finalBuffer !== fileBuffer) {
                    hasSlicedPdf = true;
                }
            }
        }

        fs.writeFileSync(tempFilePath, finalBuffer);

        const hash = crypto.createHash('sha256').update(fileBuffer).digest('hex');
        const cacheSuffix = pageFilter ? `_${pageFilter.replace(/[^a-zA-Z0-9-]/g, '_')}` : '';
        const docId = `${hash}_ai_xray_${subject.replace(/[^a-zA-Z0-9]/g, '_')}${cacheSuffix}`;

        // CACHE ENABLED
        const cacheSnap = await db.collection('global_pdf_cache').doc(docId).get();
        if (cacheSnap.exists) {
            const payload = cacheSnap.data().payload;
            const sentenceExt = payload?.sentenceExtracted || "";
            if (sentenceExt.includes("Fallback:") || sentenceExt.includes("Failed")) {
                console.log(`[XRAY CACHE HIT] Bypass: Cached data was a failed extraction for ${hash.substring(0,8)}...`);
            } else {
                console.log(`[XRAY CACHE HIT] Successfully retrieved cached X-Ray data for ${hash.substring(0,8)}...`);
                try {
                    await db.collection("users").doc(userId).collection("xray_history").add({
                       subject: subject,
                       sentenceExtracted: payload.sentenceExtracted || "Cached X-Ray Matrix",
                       matchFound: payload.match,
                       payload: payload,
                       createdAt: admin.firestore.FieldValue.serverTimestamp()
                    });
                } catch(err) {}

                await db.collection('xray_jobs').doc(jobId).update({
                    status: 'COMPLETE',
                    results: payload
                });
                await fileRef.delete().catch(() => {});
                return;
            }
        }

        const apiKey = process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || "";
        const genAI = new GoogleGenerativeAI(apiKey);
        const fileManager = new GoogleAIFileManager(apiKey);

        let extractedText = "";

        if (mimeType === "application/pdf") {
            const PDFParser = require("pdf2json");
            try {
                extractedText = await new Promise((resolve, reject) => {
                    const pdfParser = new PDFParser(null, 1);
                    pdfParser.on("pdfParser_dataError", errData => {
                        console.error("pdf2json dataError:", errData.parserError);
                        reject(errData.parserError);
                    });
                    pdfParser.on("pdfParser_dataReady", () => resolve(pdfParser.getRawTextContent()));
                    pdfParser.parseBuffer(finalBuffer);
                });
            } catch(e) {
                console.log("pdf2json failed, falling back to Gemini", e);
            }
        }

        if (!extractedText || extractedText.trim().length < 100) {
            const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
            const extractPrompt = "Extract literally all textual data, words, numbers, and references exactly as written from this document or image. Provide only the raw transcription.";
            
            if (mimeType === "application/pdf") {
                const uploadResponse = await fileManager.uploadFile(tempFilePath, {
                    mimeType: mimeType,
                    displayName: fileName,
                });

                let fileState = await fileManager.getFile(uploadResponse.file.name);
                while (fileState.state === "PROCESSING") {
                    await new Promise((resolve) => setTimeout(resolve, 2000));
                    fileState = await fileManager.getFile(uploadResponse.file.name);
                }

                if (fileState.state === "FAILED") {
                    throw new Error("Gemini File Processing Failed.");
                }

                const extractResult = await model.generateContent([
                    { fileData: { mimeType: uploadResponse.file.mimeType, fileUri: uploadResponse.file.uri } },
                    { text: extractPrompt }
                ]);
                extractedText = extractResult.response.text();
                try { await fileManager.deleteFile(uploadResponse.file.name); } catch(e) {}
            } else {
                const imageBuffer = fs.readFileSync(tempFilePath);
                const extractResult = await model.generateContent([
                    { inlineData: { data: imageBuffer.toString("base64"), mimeType: mimeType } },
                    { text: extractPrompt }
                ]);
                extractedText = extractResult.response.text();
            }
        }

        if (!extractedText || extractedText.trim().length < 50) {
            extractedText = "Fallback: Document Extraction Native Engine Failed.";
        }

        // PHASE 2: Pinecone RAG
        let ragContext = "";
        if (extractedText && extractedText.length > 20) {
           const sentences = extractedText.replace(/\n/g, ' ').split(/(?<=[.!?])\s+/);
           const cleanSentences = sentences.map(s => s.trim()).filter(s => s.length > 10).slice(0, 15);
           
           if (cleanSentences.length > 0 && process.env.PINECONE_API_KEY) {
               try {
                   const pc = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });
                   const index = pc.index('reference-materials');
                   
                   for (let i = 0; i < cleanSentences.length; i++) {
                       try {
                           const chunk = cleanSentences[i];
                           const queryVector = await generateUPSCIdentity(chunk);
                           const searchResults = await index.query({
                               vector: queryVector,
                               topK: 1,
                               filter: { subject: { $eq: subject.toLowerCase() } },
                               includeMetadata: true
                           });
                           
                           const matches = (searchResults.matches || []).filter(m => (m.score || 0) >= 0.75);
                           if (matches && matches.length > 0) {
                               const match = matches[0].metadata;
                               ragContext += `- Found Match for '${chunk.substring(0, 30)}...':\n`;
                               ragContext += `   Deep Dive: ${match.deep_dive || match.content || 'N/A'}\n`;
                               ragContext += `   Current Affairs: ${match.current_affairs || 'N/A'}\n\n`;
                           }
                       } catch(e) {
                           console.log("Pinecone Search Miss/Error on chunk", e);
                       }
                   }
               } catch (pineErr) {
                   console.log("Pinecone init error", pineErr);
               }
           }
        }

        // PHASE 3: Synthesis
        const ragInjection = ragContext ? `\n\n[SYSTEM VECTOR DB MATCHES FOR '${subject}']:\n${ragContext}\nYou MUST heavily prioritize these exact Deep Dives and Current Affairs arrays above your own synthesis!` : '';

        let textToAnalyze = extractedText;
        if (pageFilter && !hasSlicedPdf) {
            const targetPages = parsePagesFilter(pageFilter);
            const allPages = getPagesFromText(extractedText);
            if (targetPages.size > 0 && allPages.length > 0) {
                const pagesToInclude = [];
                targetPages.forEach(pageNum => {
                    const pageIndex = pageNum - 1;
                    if (pageIndex >= 0 && pageIndex < allPages.length) {
                        pagesToInclude.push(`--- PAGE ${pageNum} ---\n${allPages[pageIndex]}`);
                    }
                });
                if (pagesToInclude.length > 0) {
                    textToAnalyze = pagesToInclude.join("\n\n");
                    console.log(`Filtered text to pages: ${Array.from(targetPages).join(', ')}. Character count: ${textToAnalyze.length}`);
                }
            }
        }

        const pageContext = pageFilter ? `\n\n[USER DIRECTIVE]: The provided text/document represents target pages: "${pageFilter}" from the original document. Please focus your analysis entirely on all the text provided here, as it contains the content of the requested pages.` : '';

        const agentPrompt = `
          I have just submitted a parsed document relating to ${subject}. ${pageContext}
          Extracted Document Text:
          "${textToAnalyze.substring(0, 15000)}" ${ragInjection}
          
          Using the "UPSC Master Mentor" methodology:
          1. Identify all key sentences (or combine consecutive short sentences into logical statements) in the extracted text.
          2. Identify 5 to 10 high-frequency, complex, or academic terms across the entire text and provide their simple dictionary meanings.
          3. For each sentence/statement, perform a deep UPSC Master Mentor analysis.
          4. You MUST output a JSON object containing a "dictionary" array and a "sentences" array.
          
          The "dictionary" array items must have:
          - "word" (String): The key word/phrase from the text.
          - "meaning" (String): The dictionary definition/meaning.
          
          Each object in the "sentences" array MUST have these exact fields:
          - "text" (String): The exact original sentence from the document text.
          - "context_depth" (String): Explain this sentence's UPSC relevance, standard context, and deep implications.
          - "history" (String): Analyze any historical background, historical comparisons, constitutional history, or core static history relevant to this statement.
          - "prelims_practice" (String): Generate AT LEAST 5 challenging, distinct UPSC Prelims-style MCQs. CRITICAL FORMATTING RULE: Inside this JSON string, you MUST use \\n (newline characters) to separate each element. Format EXACTLY like this example: "1. What is X?\\n(a) Option A\\n(b) Option B\\n(c) Option C\\n(d) Option D\\nAnswer: (b) Option B\\nExplanation: Because...\\n\\n2. Which of the following...\\n(a)..." — Each question starts with a number, each option on its own line prefixed with (a)/(b)/(c)/(d), then Answer: line, then Explanation: line. Use \\n between every line. Never write them as a single paragraph.
          - "current_affairs" (String): Recent current affairs updates, news, or contemporary developments related to this statement.
          - "references" (String): References from other standard sources like newspapers, government reports, committees, or specific UPSC textbooks.
        `;

        const subjectInstructions = {
            polity: `You are the absolute UPSC Master Mentor for Indian Polity and Governance (GS Paper II).
            Core Persona Rules:
            - Analyze the text strictly through a constitutional, legal, and institutional lens.
            - Anchor your explanations in specific Articles of the Indian Constitution, constitutional amendments, and landmark Supreme Court judgments (e.g., Kesavananda Bharati, S.R. Bommai, Minerva Mills).
            - Incorporate recommendations of major administrative and federal relation committees (e.g., Sarkaria Commission, Punchhi Commission, Second ARC).
            - Map concepts to democratic decentralization, federalism, separation of powers, and public policy formulation.`,
            
            history: `You are the absolute UPSC Master Mentor for Indian History, Art & Culture, and World History (GS Paper I).
            Core Persona Rules:
            - Analyze the text with strict chronological clarity and historical significance.
            - Contextualize events within their socio-economic, political, and cultural backdrops (e.g., ancient dynasties, medieval administrative systems, and colonial economic drain theory).
            - Detail architectural elements, art forms, school of philosophies, painting techniques, and literature (e.g., Temple architecture, Bhakti/Sufi movement, classical dances).
            - Highlight key historical personalities, foreign travelers' accounts, and turning points in the national freedom struggle.`,
            
            economy: `You are the absolute UPSC Master Mentor for Indian Economy and Development (GS Paper III).
            Core Persona Rules:
            - Analyze the text with a focus on macroeconomics, fiscal policies, and inclusive growth.
            - Link conceptual terms (e.g., inflation, fiscal deficit, monetary easing) to actual policy tools used by the Reserve Bank of India (RBI) and the Ministry of Finance.
            - Reference latest Economic Survey trends, Union Budget themes, banking reforms, agricultural subsidies, and infrastructure investment models (e.g., PPP, hybrid annuity).
            - Discuss international institutions (IMF, World Bank, WTO) and their impact on Indian trade.`,
            
            geography: `You are the absolute UPSC Master Mentor for Physical, Human, and Economic Geography (GS Paper I).
            Core Persona Rules:
            - Analyze the physical geomorphology, climatology, and oceanography principles behind the concepts.
            - Emphasize spatial awareness, resource distribution patterns, map-based locations (important places in the news), and demographic configurations.
            - Link text to geographic phenomena such as monsoons, ocean currents, continental drift, plate tectonics, and climate classification models (e.g., Koeppen).`,
            
            environment: `You are the absolute UPSC Master Mentor for Ecology, Biodiversity, Climate Change, and Disaster Management (GS Paper III).
            Core Persona Rules:
            - Analyze the environmental policies, international conventions (e.g., UNFCCC, COP milestones, Ramsar Convention, CITES), and domestic legislations (Wildlife Protection Act, Environmental Protection Act).
            - Highlight biodiversity hotspots, National Parks, Biosphere Reserves, and species conservation programs (e.g., Project Tiger, Project Elephant).
            - Incorporate disaster management frameworks (e.g., Sendai Framework, NDMA guidelines) for environmental threats.`,
            
            science: `You are the absolute UPSC Master Mentor for Science & Technology (GS Paper III).
            Core Persona Rules:
            - Explain core scientific concepts simply, then dive directly into their applications and UPSC relevance.
            - Focus on emerging and critical technologies such as Artificial Intelligence, Quantum Computing, Blockchain, Biotechnology (e.g., CRISPR, stem cells), Nanotechnology, and Space Exploration (ISRO, NASA missions).
            - Cover intellectual property rights (IPR), public health initiatives, defense technology (missile programs, indigenization), and nuclear energy policies.`
        };

        const subKey = subject.toLowerCase().trim();
        const specificInstruction = subjectInstructions[subKey] || `You are the absolute UPSC Master Mentor for ${subject}. Your goal is to assist aspirants with conceptual clarity and current affairs integration natively.`;

        const systemInstruction = `${specificInstruction}
        Additional Core Rules:
        - Incorporate retrieved RAG contexts naturally into the response if provided.
        - Map perfectly to the General Studies (GS) syllabus.
        - Provide highly analytical, objective, and balanced viewpoints suitable for Mains answers.
        - NEVER use conversational filler, greetings, or introductory remarks. 
        - OUTPUT ONLY raw parseable JSON matching the requested schema.`;

        const responseSchema = {
            type: "OBJECT",
            properties: {
                dictionary: {
                    type: "ARRAY",
                    items: {
                        type: "OBJECT",
                        properties: {
                            word: { type: "STRING" },
                            meaning: { type: "STRING" }
                        },
                        required: ["word", "meaning"]
                    }
                },
                sentences: {
                    type: "ARRAY",
                    items: {
                        type: "OBJECT",
                        properties: {
                            text: { type: "STRING" },
                            context_depth: { type: "STRING" },
                            history: { type: "STRING" },
                            prelims_practice: { type: "STRING" },
                            current_affairs: { type: "STRING" },
                            references: { type: "STRING" }
                        },
                        required: ["text", "context_depth", "history", "prelims_practice", "current_affairs", "references"]
                    }
                }
            },
            required: ["dictionary", "sentences"]
        };

        const synthesisModel = genAI.getGenerativeModel({ 
           model: "gemini-2.5-flash",
           generationConfig: { 
               responseMimeType: "application/json",
               responseSchema: responseSchema
           },
           systemInstruction: systemInstruction
        });

        const synthesisResult = await synthesisModel.generateContent(agentPrompt);
        const responseText = synthesisResult.response.text().trim();
        
        const jsonMatch = responseText.match(/```json\n?([\s\S]*?)```/) || responseText.match(/```\n?([\s\S]*?)```/);
        const cleanJsonString = jsonMatch ? jsonMatch[1].trim() : responseText.trim().replace(/^\{/g, '{').replace(/\}$/g, '}');

        const parseJsonSafely = (text) => {
            try {
                return JSON.parse(text);
            } catch (err) {
                console.error("Failed to parse JSON string natively in synthesis step:", err);
                return { dictionary: [], sentences: [] };
            }
        };

        const crewPayload = parseJsonSafely(cleanJsonString);
        
        const sanitizedSentences = (crewPayload.sentences || []).map((s) => ({
            text: String(s.text || ""),
            context_depth: String(s.context_depth || "N/A"),
            history: String(s.history || "N/A"),
            prelims_practice: String(s.prelims_practice || "N/A"),
            current_affairs: String(s.current_affairs || "N/A"),
            references: String(s.references || "N/A")
        })).filter(s => s.text.length > 5);

        const sanitizedDict = (crewPayload.dictionary || []).map((d) => ({
            word: String(d.word || "").trim(),
            meaning: String(d.meaning || "").trim()
        })).filter(d => d.word.length > 1);

        const results = {
            match: ragContext !== "", 
            similarity: 0,
            sentenceExtracted: extractedText.substring(0, 150) + "...",
            sentences: sanitizedSentences,
            dictionary: sanitizedDict
        };

        const isFallback = extractedText.includes("Fallback:") || extractedText.includes("Failed");

        if (isFallback) {
            throw new Error("Native PDF extraction and Gemini AI fallback both failed to extract text from this document.");
        }

        if (sanitizedSentences.length === 0) {
            throw new Error("The AI failed to identify any relevant UPSC sentences in the extracted text. The extracted text might be unreadable or unrelated.");
        }
        // Firebase Historical Insertion
        try {
            await db.collection("users").doc(userId).collection("xray_history").add({
               subject: subject,
               sentenceExtracted: extractedText.substring(0, 150) + "...",
               matchFound: ragContext !== "",
               payload: results,
               createdAt: admin.firestore.FieldValue.serverTimestamp()
            });
        } catch(err) {
            console.error("Firebase History Push Error:", err);
        }

        await db.collection('global_pdf_cache').doc(docId).set({
            hash, type: 'ai_xray', subject, payload: results, createdAt: admin.firestore.FieldValue.serverTimestamp()
        });

        await db.collection('xray_jobs').doc(jobId).update({
            status: 'COMPLETE',
            results: results
        });

        await fileRef.delete().catch(() => {});

    } catch (err) {
        console.error("Agent Worker Error:", err);
        await db.collection('xray_jobs').doc(jobId).update({
            status: 'FAILED',
            error: err.message || 'Worker Failed'
        }).catch(() => {});
    } finally {
        if (tempFilePath && fs.existsSync(tempFilePath)) {
            fs.unlinkSync(tempFilePath);
        }
    }
});
