const { onObjectFinalized } = require("firebase-functions/v2/storage");
const admin = require("firebase-admin");
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require("crypto");
const { GoogleGenerativeAI } = require("@google/generative-ai");
const { GoogleAIFileManager } = require("@google/generative-ai/server");
const { Pinecone } = require('@pinecone-database/pinecone');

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

    try {
        await db.collection('xray_jobs').doc(jobId).set({
            status: 'PROCESSING',
            userId,
            subject,
            createdAt: admin.firestore.FieldValue.serverTimestamp()
        });

        tempFilePath = path.join(os.tmpdir(), `temp_xray_${jobId}_${fileName}`);
        const [fileBuffer] = await fileRef.download();
        fs.writeFileSync(tempFilePath, fileBuffer);

        const hash = crypto.createHash('sha256').update(fileBuffer).digest('hex');
        const docId = `${hash}_ai_xray_${subject.replace(/[^a-zA-Z0-9]/g, '_')}`;

        // CACHE ENABLED
        const cacheSnap = await db.collection('global_pdf_cache').doc(docId).get();
        if (cacheSnap.exists) {
            console.log(`[XRAY CACHE HIT] Successfully retrieved cached X-Ray data for ${hash.substring(0,8)}...`);
            const payload = cacheSnap.data().payload;
            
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

        const apiKey = process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || "";
        const genAI = new GoogleGenerativeAI(apiKey);
        const fileManager = new GoogleAIFileManager(apiKey);

        const mimeType = fileName.endsWith(".pdf") ? "application/pdf" : "image/jpeg";
        let extractedText = "";

        if (mimeType === "application/pdf") {
            const PDFParser = require("pdf2json");
            try {
                extractedText = await new Promise((resolve, reject) => {
                    const pdfParser = new PDFParser(this, 1);
                    pdfParser.on("pdfParser_dataError", errData => reject(errData.parserError));
                    pdfParser.on("pdfParser_dataReady", () => resolve(pdfParser.getRawTextContent()));
                    pdfParser.loadPDF(tempFilePath);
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

        const agentPrompt = `
          I have just submitted a parsed document to you relating to ${subject}.
          Extracted Document Text:
          "${extractedText.substring(0, 15000)}" ${ragInjection}
          
          Using the "UPSC Master Mentor" methodology:
          Analyze this text strictly from a UPSC Civil Services perspective.
          1. Formulate your response using standard 'Intro-Body-Conclusion' flow.
          2. Synthesize Vector DB Matches if any exist into the Deep Dive and current affairs nodes.
          
          You MUST output EXACTLY raw parseable JSON strictly using this format, and absolutely nothing else.
          IMPORTANT: DO NOT USE NESTED JSON OBJECTS. Write highly readable, plain-text paragraphs or markdown bullet points natively inside these 5 exact string fields:
          {
            "deep_dive": "Write detailed, fully readable paragraphs here...",
            "current_affairs": "Write your readable notes here...",
            "prelims_practice": "...",
            "history": "...",
            "references": "..."
          }
        `;

        const synthesisModel = genAI.getGenerativeModel({ 
           model: "gemini-2.5-flash",
           systemInstruction: `You are the absolute UPSC Master Mentor for ${subject}. 
           Your goal is to assist aspirants with conceptual clarity and current affairs integration natively.
           Core Persona Rules:
           - Incorporate retrieved RAG contexts naturally into the response if provided.
           - Map perfectly to GS Papers.
           - Provide analytical & objective viewpoints.
           - NEVER use conversational filler. OUTPUT ONLY flat JSON strings for the 5 requested keys. Do not nest objects.`
        });

        const synthesisResult = await synthesisModel.generateContent(agentPrompt);
        const responseText = synthesisResult.response.text().trim();
        
        const jsonMatch = responseText.match(/```json\n?([\s\S]*?)```/) || responseText.match(/```\n?([\s\S]*?)```/);
        const cleanJsonString = jsonMatch ? jsonMatch[1].trim() : responseText.trim().replace(/^\{/g, '{').replace(/\}$/g, '}');

        const parseJsonSafely = (text) => {
            let parsedObj = null;
            try {
                parsedObj = JSON.parse(text);
                if (parsedObj && typeof parsedObj === 'object') return parsedObj;
            } catch (err) {}

            const regex = /\{\s*\"deep_dive\"[\s\S]*\}\s*$/g;
            let match;
            while ((match = regex.exec(text)) !== null) {
                try {
                    return JSON.parse(match[0]);
                } catch (e) {}
            }
            return {
                deep_dive: "Partial failure in JSON parsing.",
                current_affairs: "",
                prelims_practice: "",
                history: "",
                references: ""
            };
        };

        const crewPayload = parseJsonSafely(cleanJsonString);
        
        const enforceString = (val) => {
           if (typeof val === 'string') {
               return val.replace(/```json/gi, '').replace(/```/g, '').trim();
           }
           if (Array.isArray(val)) {
               return val.map(v => enforceString(v)).join('\n\n');
           }
           if (typeof val === 'object' && val !== null) {
               return Object.entries(val).map(([k, v]) => `**${k.toUpperCase().replace(/_/g, ' ')}**\n${enforceString(v)}`).join('\n\n');
           }
           return String(val || "Processing Synthesis Missing");
        };
        
        const enforcedPayload = {
           deep_dive: enforceString(crewPayload.deep_dive),
           current_affairs: enforceString(crewPayload.current_affairs),
           prelims_practice: enforceString(crewPayload.prelims_practice),
           history: enforceString(crewPayload.history),
           references: enforceString(crewPayload.references)
        };

        // Firebase Historical Insertion
        try {
            await db.collection("users").doc(userId).collection("xray_history").add({
               subject: subject,
               sentenceExtracted: extractedText.substring(0, 150) + "...",
               matchFound: ragContext !== "",
               payload: enforcedPayload,
               createdAt: admin.firestore.FieldValue.serverTimestamp()
            });
        } catch(err) {
            console.error("Firebase History Push Error:", err);
        }

        const results = {
           match: ragContext !== "", 
           similarity: 0,
           sentenceExtracted: extractedText.substring(0, 150) + "...",
           ...enforcedPayload
        };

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
