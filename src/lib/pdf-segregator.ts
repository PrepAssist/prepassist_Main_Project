import { CORE_SUBJECTS, OPTIONAL_SUBJECTS, OTHER_SUBJECTS } from './cloud_notes';
import { cleanNewspaperText } from './newspaper-cleaner';

export interface SegregatedSubjectNote {
  subject: string;
  categoryType: 'core' | 'optional' | 'other';
  title: string;
  content: string;
  tags: string[];
}

// Complete master list of allowed subjects in Notes Tracker
const ALL_ALLOWED_SUBJECTS = [
  ...CORE_SUBJECTS,
  ...OPTIONAL_SUBJECTS,
  ...OTHER_SUBJECTS
];

/**
 * Low-Token PDF Segregation Engine
 * 1. Cleans noise & headers locally.
 * 2. Uses structured JSON schema with Gemini 2.5 Flash / OpenRouter.
 * 3. Restricts subjects strictly to predefined Notes Tracker subject categories.
 */
export async function segregateTextToSubjects(
  rawText: string,
  pdfTitle: string
): Promise<SegregatedSubjectNote[]> {
  if (!rawText || rawText.trim().length < 50) {
    throw new Error("PDF text content is too short or empty for subject segregation.");
  }

  // Step 1: Zero-cost local noise removal
  const cleanedText = cleanNewspaperText(rawText);
  const truncatedText = cleanedText.length > 35000 ? cleanedText.substring(0, 35000) : cleanedText;

  // Step 2: Gemini / OpenRouter API configuration
  const geminiApiKey = process.env.GEMINI_API_KEY;
  const openRouterKey = process.env.OPENROUTER_API_KEY;

  const allowedSubjectsStr = CORE_SUBJECTS.join(", ");
  const allowedOptionalsStr = OPTIONAL_SUBJECTS.join(", ");

  const systemInstruction = `You are a high-efficiency UPSC Subject Classifier and Note Summarizer.
Your task is to take the extracted PDF document text and segregate ALL its key concepts into individual subject notes strictly matching the allowed Notes Tracker subjects.

ALLOWED CORE SUBJECTS: ${allowedSubjectsStr}
ALLOWED OPTIONAL SUBJECTS: ${allowedOptionalsStr}

RULES:
1. ONLY produce subject notes for subjects actually present in the document.
2. Subject field MUST strictly match one of the allowed subjects listed above. Do not invent new subject names.
3. For each subject, provide a clean descriptive title, rich comprehensive Markdown notes (with headers, bullet points, and key terms in bold), and relevant tags (e.g. ["polity", "constitution"]).
4. "categoryType" MUST be one of "core", "optional", or "other" depending on which list the subject belongs to.
5. Do NOT output fluff or redundant filler. Focus on high-yield exam facts, concepts, and analytical points.`;

  // Try Gemini 2.5 Flash with responseSchema first for 0 retry overhead
  if (geminiApiKey) {
    try {
      const { GoogleGenerativeAI, SchemaType } = await import('@google/generative-ai');
      const genAI = new GoogleGenerativeAI(geminiApiKey);

      const model = genAI.getGenerativeModel({
        model: 'gemini-2.5-flash',
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: SchemaType.ARRAY,
            items: {
              type: SchemaType.OBJECT,
              properties: {
                subject: { type: SchemaType.STRING },
                categoryType: { type: SchemaType.STRING },
                title: { type: SchemaType.STRING },
                content: { type: SchemaType.STRING },
                tags: {
                  type: SchemaType.ARRAY,
                  items: { type: SchemaType.STRING }
                }
              },
              required: ['subject', 'categoryType', 'title', 'content', 'tags']
            }
          }
        }
      });

      const prompt = `${systemInstruction}\n\nDOCUMENT TITLE: ${pdfTitle}\n\nDOCUMENT TEXT:\n${truncatedText}`;
      const response = await model.generateContent(prompt);
      const textOutput = response.response.text();

      const parsed: SegregatedSubjectNote[] = JSON.parse(textOutput);
      return sanitizeAndValidateNotes(parsed, pdfTitle);
    } catch (geminiErr) {
      console.warn("[Segregator] Gemini 2.5 Flash failed, falling back to OpenRouter:", geminiErr);
    }
  }

  // Fallback: OpenRouter gpt-4o-mini
  if (openRouterKey) {
    const prompt = `${systemInstruction}

Return a valid JSON array of objects with schema:
[
  {
    "subject": "Subject Name (must be from allowed list)",
    "categoryType": "core" | "optional" | "other",
    "title": "Clear Note Title",
    "content": "# Markdown formatted notes...",
    "tags": ["tag1", "tag2"]
  }
]

DOCUMENT TITLE: ${pdfTitle}

DOCUMENT TEXT:
${truncatedText}`;

    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${openRouterKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "openai/gpt-4o-mini",
        messages: [{ role: "user", content: prompt }],
        response_format: { type: "json_object" },
        temperature: 0.2
      })
    });

    if (!res.ok) {
      throw new Error(`OpenRouter segregation failed: ${res.statusText}`);
    }

    const data = await res.json();
    const rawContent = data.choices[0]?.message?.content?.trim() || "";
    
    let parsed: any;
    try {
      parsed = JSON.parse(rawContent);
      if (!Array.isArray(parsed) && parsed.notes && Array.isArray(parsed.notes)) {
        parsed = parsed.notes;
      }
      if (!Array.isArray(parsed) && parsed.data && Array.isArray(parsed.data)) {
        parsed = parsed.data;
      }
    } catch (e) {
      throw new Error("Failed to parse JSON response from LLM segregation.");
    }

    if (Array.isArray(parsed)) {
      return sanitizeAndValidateNotes(parsed, pdfTitle);
    }
  }

  throw new Error("No AI API keys available for PDF segregation.");
}

/**
 * Validates and normalizes extracted notes against Notes Tracker subject list.
 */
function sanitizeAndValidateNotes(notes: SegregatedSubjectNote[], pdfTitle: string): SegregatedSubjectNote[] {
  if (!Array.isArray(notes) || notes.length === 0) {
    return [{
      subject: 'Polity',
      categoryType: 'core',
      title: `${pdfTitle} - General Notes`,
      content: `# ${pdfTitle}\n\nAutomated extraction did not find distinct subject divisions. Notes saved under Polity.`,
      tags: ['polity', 'general']
    }];
  }

  return notes.map(n => {
    let subject = (n.subject || '').trim();
    
    // Fuzzy match subject to allowed list
    const matchedSubject = ALL_ALLOWED_SUBJECTS.find(s => s.toLowerCase() === subject.toLowerCase()) 
      || CORE_SUBJECTS.find(s => subject.toLowerCase().includes(s.toLowerCase()))
      || 'Polity'; // Fallback to Polity if completely unmatched

    let categoryType: 'core' | 'optional' | 'other' = 'core';
    if (CORE_SUBJECTS.includes(matchedSubject)) {
      categoryType = 'core';
    } else if (OPTIONAL_SUBJECTS.includes(matchedSubject)) {
      categoryType = 'optional';
    } else if (OTHER_SUBJECTS.includes(matchedSubject)) {
      categoryType = 'other';
    }

    const cleanTitle = n.title && n.title.length > 5 ? n.title : `${pdfTitle} - ${matchedSubject}`;
    const cleanTags = (n.tags || []).map(t => t.replace(/^#/, '').toLowerCase().trim()).filter(Boolean);

    return {
      subject: matchedSubject,
      categoryType,
      title: cleanTitle,
      content: n.content || `# ${cleanTitle}\n\nNo content extracted.`,
      tags: cleanTags.length > 0 ? cleanTags : [matchedSubject.toLowerCase().replace(/\s+/g, '')]
    };
  });
}
