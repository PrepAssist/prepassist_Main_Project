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
        - OUTPUT ONLY flat JSON strings for the 5 requested keys ("deep_dive", "current_affairs", "prelims_practice", "history", "references"). Do not nest JSON objects under these keys.`;

        const synthesisModel = genAI.getGenerativeModel({ 
           model: "gemini-2.5-flash",
           systemInstruction: systemInstruction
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
