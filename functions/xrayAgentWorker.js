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
  
  try {
    if (!apiKey) throw new Error("Missing Google API Key");
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/text-embedding-004:embedContent?key=${apiKey}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "models/text-embedding-004",
        content: { parts: [{ text: taskText }] },
        outputDimensionality: 3072
      })
    });

    if (response.ok) {
      const data = await response.json();
      const embeddingValues = data.embedding?.values;
      if (embeddingValues) return embeddingValues;
    }
  } catch (err) {
    console.warn("[generateUPSCIdentity] Gemini embedding failed, falling back to OpenRouter:", err);
  }

  // Fallback to OpenRouter embedding if Google API fails/depleted
  const openrouterKey = process.env.OPENROUTER_API_KEY || "";
  if (openrouterKey) {
    try {
      const orResp = await fetch("https://openrouter.ai/api/v1/embeddings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${openrouterKey}`
        },
        body: JSON.stringify({
          model: "text-embedding-3-small",
          input: text
        })
      });
      if (orResp.ok) {
        const orData = await orResp.json();
        const vals = orData?.data?.[0]?.embedding;
        if (vals && Array.isArray(vals)) return vals;
      }
    } catch (orErr) {
      console.error("[generateUPSCIdentity] OpenRouter fallback failed:", orErr);
    }
  }

  throw new Error("Failed to generate vector embedding signature.");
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
    const pdf2jsonRegex = /----------------Page \(\d+\) Break----------------/;
    if (pdf2jsonRegex.test(text)) {
        const parts = text.split(/----------------Page \(\d+\) Break----------------/);
        if (parts.length > 0 && parts[0].trim() === "") {
            parts.shift();
        }
        return parts;
    }
    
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
async function slicePdf(pdfBuffer, targetPages) {
    if (!targetPages || targetPages.size === 0) return pdfBuffer;
    
    try {
        const srcDoc = await PDFDocument.load(pdfBuffer, { ignoreEncryption: true });
        const pageCount = srcDoc.getPageCount();
        
        const validIndices = [];
        for (let p of Array.from(targetPages).sort((a, b) => a - b)) {
            if (p >= 1 && p <= pageCount) {
                validIndices.push(p - 1);
            }
        }
        
        if (validIndices.length === 0) return pdfBuffer;
        
        const newDoc = await PDFDocument.create();
        const copiedPages = await newDoc.copyPages(srcDoc, validIndices);
        copiedPages.forEach(page => newDoc.addPage(page));
        
        const slicedBytes = await newDoc.save();
        return Buffer.from(slicedBytes);
    } catch (err) {
        console.warn("[xrayAgentWorker] PDF slicing failed, using full PDF buffer:", err);
        return pdfBuffer;
    }
}

exports.xrayAgentWorker = onObjectFinalized(
    {
        region: "asia-south1",
        memory: "2GiB",
        timeoutSeconds: 300,
    },
    async (event) => {
        const object = event.data;
        const filePath = object.name;
        
        if (!filePath.startsWith("xray-uploads/")) return;

        const pathParts = filePath.split("/");
        if (pathParts.length < 4) return;
        
        const userId = pathParts[1];
        const subject = pathParts[2];
        const fileFullName = pathParts[3];
        const jobId = fileFullName.split(".")[0];
        const mimeType = object.contentType || "application/octet-stream";

        const bucket = admin.storage().bucket(object.bucket);
        const fileRef = bucket.file(filePath);

        let targetPagesStr = "";
        let pagesFilter = new Set();
        try {
            const [metadata] = await fileRef.getMetadata();
            if (metadata && metadata.metadata && metadata.metadata.pages) {
                targetPagesStr = metadata.metadata.pages;
                pagesFilter = parsePagesFilter(targetPagesStr);
            }
        } catch (mErr) {
            console.warn("[xrayAgentWorker] Could not read GCS custom metadata:", mErr);
        }

        const tempFilePath = path.join(os.tmpdir(), `${jobId}_${fileFullName}`);
        await fileRef.download({ destination: tempFilePath });

        let fileBuffer = fs.readFileSync(tempFilePath);
        let finalBuffer = fileBuffer;
        let fileName = fileFullName;

        if (mimeType === "application/pdf" && pagesFilter.size > 0) {
            finalBuffer = await slicePdf(fileBuffer, pagesFilter);
            fs.writeFileSync(tempFilePath, finalBuffer);
        }

        const md5Hash = crypto.createHash("md5").update(finalBuffer).digest("hex");
        const pagesKey = Array.from(pagesFilter).sort((a,b)=>a-b).join(",");
        const cacheDocId = pagesKey ? `${md5Hash}_pages_${pagesKey}` : md5Hash;
        const cacheRef = admin.firestore().collection("xray_cache").doc(cacheDocId);
        
        try {
            const cacheSnap = await cacheRef.get();
            if (cacheSnap.exists) {
                const cachedData = cacheSnap.data();
                const payload = cachedData.payload;
                await admin.firestore().collection("xray_jobs").doc(jobId).set({
                    status: "COMPLETE",
                    results: payload
                });
                await fileRef.delete().catch(() => {});
                return;
            }
        } catch (cErr) {
            console.warn("[xrayAgentWorker] Cache lookup failed:", cErr);
        }

        const apiKey = process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || "";
        const openrouterKey = process.env.OPENROUTER_API_KEY || "";

        let extractedText = "";

        // Attempt 1: Native pdf2json text extraction
        if (mimeType === "application/pdf") {
            const PDFParser = require("pdf2json");
            try {
                extractedText = await new Promise((resolve, reject) => {
                    const pdfParser = new PDFParser(null, 1);
                    pdfParser.on("pdfParser_dataError", errData => reject(errData.parserError));
                    pdfParser.on("pdfParser_dataReady", () => resolve(pdfParser.getRawTextContent()));
                    pdfParser.parseBuffer(finalBuffer);
                });

                if (extractedText && pagesFilter.size > 0) {
                    const allPages = getPagesFromText(extractedText);
                    const selectedPagesText = [];
                    for (let pNum of Array.from(pagesFilter).sort((a,b)=>a-b)) {
                        if (pNum >= 1 && pNum <= allPages.length) {
                            selectedPagesText.push(allPages[pNum - 1]);
                        }
                    }
                    if (selectedPagesText.length > 0) {
                        extractedText = selectedPagesText.join("\n\n");
                    }
                }
            } catch(e) {
                console.log("pdf2json failed, falling back to AI extraction:", e);
            }
        }

        // Attempt 2: AI extraction via Gemini 2.5 Flash with OpenRouter fallback
        if (!extractedText || extractedText.trim().length < 100) {
            const extractPrompt = "Extract literally all textual data, words, numbers, and references exactly as written from this document or image. Provide only the raw transcription.";
            
            if (apiKey) {
                try {
                    const genAI = new GoogleGenerativeAI(apiKey);
                    const fileManager = new GoogleAIFileManager(apiKey);
                    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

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
                } catch (geminiErr) {
                    console.warn("[xrayAgentWorker] Gemini extraction failed, trying OpenRouter fallback:", geminiErr);
                }
            }

            // Fallback: OpenRouter gpt-4o-mini
            if ((!extractedText || extractedText.trim().length < 50) && openrouterKey) {
                try {
                    const imageBuffer = fs.readFileSync(tempFilePath);
                    const base64Data = imageBuffer.toString("base64");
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
                                    { type: "text", text: extractPrompt },
                                    { type: "image_url", image_url: { url: `data:${mimeType};base64,${base64Data}` } }
                                ]
                            }]
                        })
                    });
                    if (res.ok) {
                        const data = await res.json();
                        extractedText = data.choices[0]?.message?.content?.trim() || "";
                    }
                } catch (orErr) {
                    console.error("[xrayAgentWorker] OpenRouter vision fallback failed:", orErr);
                }
            }
        }

        if (!extractedText || extractedText.trim().length < 50) {
            extractedText = "Fallback: Document Extraction Native Engine Failed.";
        }

        // PHASE 2: Pinecone RAG Context Retrieval
        let ragContext = "";
        try {
            const pineconeKey = process.env.PINECONE_API_KEY || "";
            if (pineconeKey) {
                const pc = new Pinecone({ apiKey: pineconeKey });
                const index = pc.index("reference-materials");
                const first500 = extractedText.substring(0, 500);
                const queryVector = await generateUPSCIdentity(first500);
                
                const queryResponse = await index.query({
                    vector: queryVector,
                    topK: 3,
                    includeMetadata: true
                });

                if (queryResponse.matches && queryResponse.matches.length > 0) {
                    ragContext = queryResponse.matches.map(m => m.metadata?.content || "").filter(Boolean).join("\n---\n");
                }
            }
        } catch (rErr) {
            console.warn("[xrayAgentWorker] RAG Context retrieval skipped:", rErr);
        }

        // PHASE 3: UPSC Master Mentor Synthesis
        const agentPrompt = `
          DOCUMENT TEXT FOR ANALYSIS:
          ${extractedText}
          
          CENTRALIZED RAG VAULT CONTEXT:
          ${ragContext || "No exact matching RAG vault context found."}
          
          TASK:
          1. Parse through the document text carefully.
          2. Identify 5 to 10 high-frequency, complex, or academic terms across the entire text and provide their simple dictionary meanings.
          3. For EACH sentence/statement in the document text, perform a deep, comprehensive UPSC Master Mentor analysis.
          4. CRITICAL QUALITY REQUIREMENTS FOR EACH SENTENCE:
             - "context_depth": Write a comprehensive, multi-paragraph (at least 3-4 detailed sentences) UPSC analysis explaining core conceptual depth, constitutional/policy implications, administrative relevance, and analytical breakdown. NEVER output single-word answers like "High" or short summaries.
             - "history": Write 3-4 detailed sentences tracing historical evolution, background, key committee recommendations, turning points, or historical comparisons relevant to this topic.
             - "current_affairs": Write 3-4 detailed sentences providing contemporary events, news developments, government schemes, or recent metrics over the past 12-24 months.
             - "references": List 2-3 specific standard UPSC reference books, reports, or commissions (e.g. Laxmikanth, NCERT Class XI Indian Economic Development, Economic Survey, ARC Reports).
             - "prelims_practice": Generate EXACTLY 5 distinct, highly challenging UPSC Prelims MCQs for each sentence/topic. You MUST provide 5 complete questions numbered 1, 2, 3, 4, and 5. Format each of the 5 MCQs EXACTLY like this with newlines:
               1. What is the main objective of X?
               (a) Option A
               (b) Option B
               (c) Option C
               (d) Option D
               Answer: (b) Option B
               Explanation: Detailed explanation of why B is correct...

               2. Consider the following statements regarding Y...
               (a) 1 only
               (b) 2 only
               (c) Both 1 and 2
               (d) Neither 1 nor 2
               Answer: (c) Both 1 and 2
               Explanation: Detailed explanation...

               3. Question 3...
               (a) Option A
               (b) Option B
               (c) Option C
               (d) Option D
               Answer: (a) Option A
               Explanation: Detailed explanation...

               4. Question 4...
               (a) Option A
               (b) Option B
               (c) Option C
               (d) Option D
               Answer: (d) Option D
               Explanation: Detailed explanation...

               5. Question 5...
               (a) Option A
               (b) Option B
               (c) Option C
               (d) Option D
               Answer: (a) Option A
               Explanation: Detailed explanation...

          5. You MUST output a JSON object containing a "dictionary" array and a "sentences" array.
        `;

        const subjectInstructions = {
            polity: `You are the absolute UPSC Master Mentor for Indian Polity and Governance (GS Paper II). Provide exhaustive, highly detailed analytical breakdowns. Anchor explanations in specific Articles of the Indian Constitution, amendments, landmark Supreme Court judgments (e.g., Kesavananda Bharati, S.R. Bommai), and committee recommendations (Sarkaria, Punchhi, 2nd ARC).`,
            history: `You are the absolute UPSC Master Mentor for Indian History, Art & Culture, and World History (GS Paper I). Provide exhaustive, multi-sentence historical contextualization across socio-economic, political, and cultural backdrops.`,
            economy: `You are the absolute UPSC Master Mentor for Indian Economy and Development (GS Paper III). Provide exhaustive, multi-sentence macroeconomic analysis linking concepts to RBI monetary policy tools, Union Budget themes, Economic Survey data, and industrial policy resolutions.`,
            geography: `You are the absolute UPSC Master Mentor for Physical, Human, and Economic Geography (GS Paper I). Provide exhaustive, multi-sentence explanations covering geomorphology, climatology, oceanography, spatial distribution, and demographic patterns.`,
            environment: `You are the absolute UPSC Master Mentor for Ecology, Biodiversity, Climate Change, and Disaster Management (GS Paper III). Provide detailed multi-sentence breakdowns covering environmental laws, UNFCCC COP conventions, Ramsar sites, and NDMA guidelines.`,
            science: `You are the absolute UPSC Master Mentor for Science & Technology (GS Paper III). Provide detailed multi-sentence explanations covering core scientific principles and real-world applications across AI, Quantum Computing, ISRO space missions, and Biotechnology.`
        };

        const subKey = subject.toLowerCase().trim();
        const specificInstruction = subjectInstructions[subKey] || `You are the absolute UPSC Master Mentor for ${subject}.`;

        const systemInstruction = `${specificInstruction}
        Additional Core Rules:
        - NEVER return truncated, single-word, or superficial responses (e.g., NEVER write "High" for context_depth). Every field must contain thorough, academic UPSC analysis.
        - Output ONLY raw parseable JSON matching the requested schema.
        - NEVER use conversational filler or greetings.`;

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

        let responseText = "";

        // Attempt Synthesis with Gemini
        if (apiKey) {
            try {
                const genAI = new GoogleGenerativeAI(apiKey);
                const synthesisModel = genAI.getGenerativeModel({ 
                   model: "gemini-2.5-flash",
                   generationConfig: { 
                       responseMimeType: "application/json",
                       responseSchema: responseSchema
                   },
                   systemInstruction: systemInstruction
                });
                const synthesisResult = await synthesisModel.generateContent(agentPrompt);
                responseText = synthesisResult.response.text().trim();
            } catch (gSynthErr) {
                console.warn("[xrayAgentWorker] Gemini synthesis failed, trying OpenRouter fallback:", gSynthErr);
            }
        }

        // Fallback Synthesis with OpenRouter
        if (!responseText && openrouterKey) {
            try {
                const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
                    method: "POST",
                    headers: {
                        "Authorization": `Bearer ${openrouterKey}`,
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({
                        model: "openai/gpt-4o-mini",
                        messages: [
                            { role: "system", content: `${systemInstruction}\nReturn JSON with schema: {"dictionary": [{"word": "", "meaning": ""}], "sentences": [{"text": "", "context_depth": "", "history": "", "prelims_practice": "", "current_affairs": "", "references": ""}]}` },
                            { role: "user", content: agentPrompt }
                        ],
                        response_format: { type: "json_object" },
                        temperature: 0.2
                    })
                });
                if (res.ok) {
                    const data = await res.json();
                    responseText = data.choices[0]?.message?.content?.trim() || "";
                }
            } catch (orSynthErr) {
                console.error("[xrayAgentWorker] OpenRouter synthesis fallback failed:", orSynthErr);
            }
        }

        if (!responseText) {
            throw new Error("AI Synthesis engine encountered a rate limit or credential issue. Please try again shortly.");
        }

        const jsonMatch = responseText.match(/```json\n?([\s\S]*?)```/) || responseText.match(/```\n?([\s\S]*?)```/);
        const cleanJsonString = jsonMatch ? jsonMatch[1].trim() : responseText.trim().replace(/^\{/g, '{').replace(/\}$/g, '}');

        const parseJsonSafely = (text) => {
            try {
                return JSON.parse(text);
            } catch (err) {
                console.error("Failed to parse JSON string in synthesis step:", err);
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
            throw new Error("Native PDF extraction and AI fallback both failed to extract text from this document.");
        }

        if (sanitizedSentences.length === 0) {
            throw new Error("The AI failed to identify any relevant UPSC sentences in the extracted text. The extracted text might be unreadable or unrelated.");
        }

        // Save Cache & Firestore Job Completion
        try {
            await cacheRef.set({
                payload: results,
                cachedAt: admin.firestore.FieldValue.serverTimestamp()
            });
        } catch (cWriteErr) {
            console.warn("[xrayAgentWorker] Cache write skipped:", cWriteErr);
        }

        await admin.firestore().collection("xray_jobs").doc(jobId).set({
            status: "COMPLETE",
            results: results
        });

        await fileRef.delete().catch(() => {});
        console.log(`[xrayAgentWorker] Job ${jobId} completed successfully.`);

    }
);
