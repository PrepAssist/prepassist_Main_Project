require('dotenv').config({ path: '.env.local' });
const { GoogleGenerativeAI } = require('@google/generative-ai');
const { GoogleAIFileManager } = require('@google/generative-ai/server');
const fs = require('fs');

async function run() {
    const googleKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GOOGLE_API_KEY;
    if (!googleKey) {
        console.error("Missing Google API Key");
        return;
    }
    
    console.log("Initializing Gemini SDK...");
    const genAI = new GoogleGenerativeAI(googleKey);
    const fileManager = new GoogleAIFileManager(googleKey);
    
    // Exact model and config from the Cloud Function
    const model = genAI.getGenerativeModel({ 
        model: "gemini-2.5-flash",
        generationConfig: { responseMimeType: "application/json" }
    });

    const filePath = "/Users/praneeth/Downloads/1_CURRENT_AFFAIRS_JANUARY_2025 - converted.pdf";
    console.log(`Uploading PDF to Gemini AI FileManager: ${filePath}`);
    
    let uploadResponse;
    try {
        uploadResponse = await fileManager.uploadFile(filePath, {
            mimeType: "application/pdf",
            displayName: "Test PDF",
        });
        console.log("Upload successful! Waiting for processing...");

        let fileState = await fileManager.getFile(uploadResponse.file.name);
        while (fileState.state === "PROCESSING") {
            await new Promise((resolve) => setTimeout(resolve, 5000));
            console.log("Still processing...");
            fileState = await fileManager.getFile(uploadResponse.file.name);
        }
        
        if (fileState.state === "FAILED") {
            throw new Error("File processing failed by Gemini AI.");
        }
        console.log("Processing complete. Generating content...");

        const pdfPart = {
            fileData: {
                mimeType: uploadResponse.file.mimeType,
                fileUri: uploadResponse.file.uri
            }
        };

        const prompt = `You are an expert UPSC instructor. I have uploaded a PDF document.
Your task is to analyze this PDF document and extract or generate Multiple-Choice Questions (MCQs) based on its contents.
Language: English.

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
1. Scan the document for pre-existing multiple-choice questions (MCQs). Extract them exactly as written.
2. If the total number of pre-existing MCQs is less than 50, or if there are no pre-existing MCQs, you MUST dynamically generate highly challenging, conceptual UPSC Prelims-style MCQs based strictly on the factual and analytical concepts presented in the text until you reach AT LEAST 50 total questions. 
3. You are encouraged to generate up to 50 questions if the document contains enough content.
4. CRITICAL TOKEN LIMIT RULE: Because you are generating 100+ questions, you must keep the text extremely concise to avoid getting cut off by the output token limit. The "explanation" for each question MUST be strictly ONE very short sentence. The options must be as brief as possible.
5. For each question (whether extracted or generated), formulate exactly 4 distinct options (a, b, c, d), specify the correctOptionId, and write the 1-sentence explanation.
6. Ensure the output is strictly a JSON array matching the schema, with absolutely no surrounding introductory or explanatory text.`;

        console.log("Calling model.generateContent... (This may take a minute)");
        const result = await model.generateContent([prompt, pdfPart]);
        const response = await result.response;
        const aiText = response.text();

        console.log(`Received response! Length: ${aiText.length} characters.`);
        
        let parsedData = null;
        try {
            parsedData = JSON.parse(aiText.replace(/\`\`\`json/g, '').replace(/\`\`\`/g, '').trim());
        } catch (err) {
            console.log("Direct parse failed, trying regex fallback...");
            const match = aiText.match(/\[[\s\S]*\]/) || aiText.match(/\{[\s\S]*\}/);
            parsedData = match ? JSON.parse(match[0]) : null;
        }

        let finalResults = [];
        if (Array.isArray(parsedData)) {
           finalResults = parsedData;
        } else if (parsedData && typeof parsedData === 'object') {
           const foundArray = Object.values(parsedData).find(val => Array.isArray(val));
           finalResults = Array.isArray(foundArray) ? foundArray : [];
        }

        console.log(`\n🎉 SUCCESS! Successfully extracted/generated ${finalResults.length} questions!`);
        if (finalResults.length > 0) {
            console.log("First question preview:");
            console.log(`Q: ${finalResults[0].questionText}`);
            console.log(`Explanation: ${finalResults[0].explanation}`);
        }

    } catch (e) {
        console.error("TEST FAILED:", e);
    } finally {
        if (uploadResponse) {
            try { await fileManager.deleteFile(uploadResponse.file.name); } catch(e) {}
        }
    }
}

run();
