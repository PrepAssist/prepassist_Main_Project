import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { pinecone } from '@/lib/pinecone';
import { generateUPSCIdentity } from '@/lib/ai/google-embeddings';
import admin from 'firebase-admin';

export const runtime = 'nodejs';
export const maxDuration = 300; // Allow 5 minutes total run time

// Robust JSON Sanitizer and Parser
const sanitizeAndParseJson = (text: string) => {
  try {
    let cleanText = text.replace(/```json/g, '').replace(/```/g, '').trim();
    const firstBracket = cleanText.indexOf('{');
    const lastBracket = cleanText.lastIndexOf('}');
    if (firstBracket !== -1 && lastBracket !== -1) {
      cleanText = cleanText.substring(firstBracket, lastBracket + 1);
    }
    return JSON.parse(cleanText);
  } catch (initialError) {
    console.warn("[pib-scraper] Initial JSON parse failed, attempting regex recover...");
    const match = text.match(/\{[\s\S]*\}/);
    if (match) return JSON.parse(match[0]);
    throw initialError;
  }
};

// Helper to crawl press release detail text
async function fetchReleaseText(prid: string): Promise<string> {
  const url = `https://www.pib.gov.in/PressReleasePage.aspx?PRID=${prid}`;
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    }
  });

  if (!res.ok) {
    throw new Error(`Failed to fetch detail page for PRID ${prid}: ${res.statusText}`);
  }

  const html = await res.text();
  const pdfDivStart = html.indexOf('id="PdfDiv"');
  if (pdfDivStart === -1) {
    throw new Error(`Detail page for PRID ${prid} is missing id="PdfDiv" content container.`);
  }

  const divStart = html.lastIndexOf('<div', pdfDivStart);
  let openDivs = 0;
  let pos = divStart;
  let pdfDivContent = "";

  while (pos < html.length) {
    const nextOpen = html.indexOf('<div', pos);
    const nextClose = html.indexOf('</div>', pos);

    if (nextClose === -1) break;
    if (nextOpen !== -1 && nextOpen < nextClose) {
      openDivs++;
      pos = nextOpen + 4;
    } else {
      openDivs--;
      pos = nextClose + 6;
      if (openDivs === 0) {
        pdfDivContent = html.substring(divStart, pos);
        break;
      }
    }
  }

  // Clean HTML structure to get pure text content
  return pdfDivContent
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<\/tr>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/div>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\r\n/g, '\n')
    .replace(/\n\s*\n/g, '\n\n')
    .trim();
}

export async function POST(req: Request) {
  try {
    const { date, releases } = await req.json();

    if (!date || !releases || !Array.isArray(releases) || releases.length === 0) {
      return NextResponse.json({ error: "Missing date or releases array" }, { status: 400 });
    }

    const googleApiKey = process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || "";
    const openRouterKey = process.env.OPENROUTER_API_KEY;

    if (!googleApiKey && !openRouterKey) {
      throw new Error("Missing both Google Generative AI API and OpenRouter API credentials in backend.");
    }

    const processed: Array<{ prid: string; title: string }> = [];
    const errors: Array<{ prid: string; title: string; error: string }> = [];

    // Loop through selected releases and process one by one
    for (const release of releases) {
      const { prid, title: originalTitle, ministry } = release;
      console.log(`[pib-scraper] Processing PRID: ${prid} - ${originalTitle}`);

      try {
        // 1. Crawl detail page text
        const rawContent = await fetchReleaseText(prid);
        
        // 2. Synthesize using LLM
        const prompt = `You are a top-tier UPSC Civil Services Examiner. 
Analyze the following official Press Information Bureau (PIB) press release from "${ministry}". 
Provide a high-yield, comprehensive UPSC-focused summary suitable for Civil Services candidates.

You MUST format your entire response as a RAW JSON object containing:
- title (String): A descriptive UPSC syllabus-aligned topic name.
- tags (Array of Strings): 2-4 syllabus tags (e.g. ["GS3", "Economy", "Infrastructure"]).
- content (String): A detailed UPSC Mains analysis in markdown format. 

CRITICAL: In the 'content' string, use markdown headers (### Context, ### Key Highlights, ### Implications, ### Mains Takeaways) and bullet points to structure the analysis. Filter out Hindi translations, links, and minor administrative references.

PIB RELEASE CONTENT:
${rawContent}`;

        let aiResultText = "";

        // First choice: Gemini 2.5 Flash
        if (googleApiKey) {
          try {
            const genAI = new GoogleGenerativeAI(googleApiKey);
            const model = genAI.getGenerativeModel({ 
              model: "gemini-2.5-flash", 
              generationConfig: { responseMimeType: "application/json" }
            });
            const genResult = await model.generateContent([prompt]);
            aiResultText = genResult.response.text().trim();
          } catch (geminiError: any) {
            console.warn(`[pib-scraper] Gemini processing failed: ${geminiError.message}. Initiating OpenRouter fallback...`);
          }
        }

        // Fallback: OpenRouter
        if (!aiResultText && openRouterKey) {
          const orResponse = await fetch("https://openrouter.ai/api/v1/chat/completions", {
            method: "POST",
            headers: {
              "Authorization": `Bearer ${openRouterKey}`,
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              model: "openai/gpt-4o-mini",
              messages: [
                { role: "system", content: "You are a top-tier UPSC Civil Services Examiner." },
                { role: "user", content: prompt }
              ]
            })
          });
          
          if (orResponse.ok) {
            const orData = await orResponse.json();
            aiResultText = orData.choices[0].message.content.trim();
          } else {
            const orError = await orResponse.text();
            throw new Error(`OpenRouter request failed: ${orError}`);
          }
        }

        if (!aiResultText) {
          throw new Error("Both primary Gemini and OpenRouter fallback failed to synthesize content.");
        }

        const parsedResult = sanitizeAndParseJson(aiResultText);
        const uTitle = parsedResult.title || originalTitle;
        const uTags = (parsedResult.tags || []).map((t: string) => t.toLowerCase().trim()).filter(Boolean);
        const uContent = parsedResult.content || "";

        if (!uContent) {
          throw new Error("AI successfully parsed text but output empty summary content.");
        }

        // 3. Save to Firestore
        console.log(`[pib-scraper] Saving ${prid} to Firestore collection "current_affairs"...`);
        const docRef = await adminDb.collection("current_affairs").add({
          title: uTitle,
          source: "PIB Release",
          content: uContent,
          tags: uTags,
          publishDate: date,
          createdAt: admin.firestore.FieldValue.serverTimestamp()
        });

        // 4. Vectorize to Pinecone
        console.log(`[pib-scraper] Vectorizing ${docRef.id} and syncing to Pinecone...`);
        const textToEmbed = `${uTitle}\n${uContent.substring(0, 5000)}`;
        try {
          const vector = await generateUPSCIdentity(textToEmbed);
          const index = pinecone.index('current-affairs');
          await index.upsert({
            records: [{
              id: docRef.id,
              values: vector,
              metadata: {
                title: uTitle,
                source: "PIB Release",
                content: uContent.substring(0, 5000),
                publish_date: date
              }
            }]
          });
        } catch (vError: any) {
          console.error(`[pib-scraper] Failed to vectorize article ${docRef.id}:`, vError);
          // Don't fail the whole process if vectorization fails, just log it
        }

        processed.push({ prid, title: uTitle });

      } catch (err: any) {
        console.error(`[pib-scraper] Error processing PRID ${prid}:`, err);
        errors.push({ prid, title: originalTitle, error: err.message || String(err) });
      }
    }

    return NextResponse.json({ success: true, processed, errors });

  } catch (err: any) {
    console.error("PIB Process Error:", err);
    return NextResponse.json({ 
      error: "Execution crashed at: " + (err.message || String(err)) 
    }, { status: 500 });
  }
}
