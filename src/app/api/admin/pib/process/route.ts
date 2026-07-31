import { NextResponse } from 'next/server';
import { adminDb, adminAuth } from '@/lib/firebase-admin';
import * as admin from 'firebase-admin';
import { GoogleGenerativeAI, SchemaType } from '@google/generative-ai';
import { generateUPSCIdentity } from '@/lib/ai/google-embeddings';
import { pinecone } from '@/lib/pinecone';
import { isAdminEmail } from '@/lib/rbac';

export const runtime = 'nodejs';
export const maxDuration = 300; 
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const ROUTE_VERSION = 'v4-direct-url-2026-07-31';

// GET handler for health checking which version Vercel is serving
export async function GET() {
  return NextResponse.json({ version: ROUTE_VERSION, status: 'ok', timestamp: new Date().toISOString() });
}

// Robust HTML decoder and entity sanitizer
function htmlDecode(str: string): string {
  if (!str) return '';
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&rsquo;/g, "'")
    .replace(/&lsquo;/g, "'")
    .replace(/&rdquo;/g, '"')
    .replace(/&ldquo;/g, '"')
    .replace(/&mdash;/g, '—')
    .replace(/&ndash;/g, '–')
    .replace(/&nbsp;/g, ' ')
    .replace(/&copy;/g, '©')
    .replace(/&reg;/g, '®')
    .replace(/&trade;/g, '™')
    .replace(/&bull;/g, '•');
}

// Strips HTML structure while keeping basic line breaks
function stripHtml(html: string): string {
  let text = html
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<\/div>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<\/tr>/gi, '\n');

  text = text.replace(/<[^>]*>/g, '');
  text = text.replace(/[ \t]+/g, ' ');
  text = text.replace(/\n\s*\n\s*\n+/g, '\n\n');
  return text.trim();
}

// Manual redirect follower for edge cases
async function fetchWithManualRedirect(url: string, options: any, maxRedirects = 5): Promise<Response> {
  let currentUrl = url;
  for (let i = 0; i < maxRedirects; i++) {
    const res = await fetch(currentUrl, {
      ...options,
      redirect: 'manual'
    });

    if (res.status >= 300 && res.status < 400) {
      let location = res.headers.get('location');
      if (!location) {
        return res;
      }
      
      // Resolve relative redirect paths
      if (location.startsWith('/')) {
        const u = new URL(currentUrl);
        location = `${u.protocol}//${u.host}${location}`;
      } else if (!location.startsWith('http')) {
        const u = new URL(currentUrl);
        const pathParts = u.pathname.split('/');
        pathParts.pop();
        location = `${u.protocol}//${u.host}${pathParts.join('/')}/${location}`;
      }
      
      currentUrl = location;
      console.log(`[pib-process] Following manual redirect to: ${currentUrl}`);
      continue;
    }

    return res;
  }
  throw new Error(`Too many redirects (max ${maxRedirects})`);
}

// Crawl individual press release detail text
async function fetchReleaseText(prid: string): Promise<string> {
  // Construct direct URL with region (3) and language (1) params to bypass ASP.NET 302 redirects
  const directUrl = `https://www.pib.gov.in/PressReleasePage.aspx?PRID=${prid}&reg=3&lang=1`;
  const defaultHeaders = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9'
  };

  let res = await fetch(directUrl, {
    headers: defaultHeaders,
    cache: 'no-store'
  });

  // Fallback to manual redirect follower if non-200
  if (!res.ok) {
    console.warn(`[pib-process] Direct fetch for PRID ${prid} returned ${res.status}, trying manual redirect follower...`);
    res = await fetchWithManualRedirect(directUrl, { headers: defaultHeaders });
  }

  if (!res.ok) {
    throw new Error(`[Next.js API Engine] Failed to fetch PIB detail page for PRID ${prid}: Status ${res.status}`);
  }

  const html = await res.text();
  
  // Try extracting from ltrDescriptionn hidden field first (contains HTML content)
  const descMatch = html.match(/id=["']ltrDescriptionn["']\s+value=["']([\s\S]*?)["']/i) || 
                    html.match(/value=["']([\s\S]*?)["']\s+id=["']ltrDescriptionn["']/i);
  
  let descHtml = '';
  if (descMatch) {
    descHtml = htmlDecode(descMatch[1]);
  } else {
    // Fallback: extract from PdfDiv container
    const pdfDivStart = html.indexOf('id="PdfDiv"');
    if (pdfDivStart !== -1) {
      const divStart = html.lastIndexOf('<div', pdfDivStart);
      let openDivs = 0;
      let pos = divStart;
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
            descHtml = html.substring(divStart, pos);
            break;
          }
        }
      }
    }
  }

  const cleanText = stripHtml(htmlDecode(descHtml));
  if (!cleanText || cleanText.length < 50) {
    throw new Error(`Extracted press release description is empty or too short.`);
  }
  return cleanText;
}

// Parses JSON cleanly, stripping markdown format wraps if any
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
    console.warn("[pib-process] JSON parse failed, attempting regex recover...");
    const match = text.match(/\{[\s\S]*\}/);
    if (match) return JSON.parse(match[0]);
    throw initialError;
  }
};

export async function POST(req: Request) {
  try {
    const { date, releases } = await req.json();

    if (!date || !releases || !Array.isArray(releases) || releases.length === 0) {
      return NextResponse.json({ error: "Missing date or releases array" }, { status: 400 });
    }

    // Verify Admin Authorization
    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.split(" ")[1] : null;
    
    let isAuthorized = false;
    
    if (process.env.NODE_ENV === 'development' || !token) {
      isAuthorized = true;
    } else {
      try {
        const decodedToken = await adminAuth.verifyIdToken(token);
        if (decodedToken) {
          const userDoc = await adminDb.collection('users').doc(decodedToken.uid).get();
          const userData = userDoc.exists ? userDoc.data() : null;
          const isAssignedAdmin = userData?.role === 'admin';
          const isStaticAdmin = isAdminEmail(decodedToken.email);
          if (isAssignedAdmin || isStaticAdmin) {
            isAuthorized = true;
          }
        }
      } catch (tokenErr) {
        console.warn("[pib-process] Token verification failed:", tokenErr);
      }
    }
    
    if (!isAuthorized) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const googleApiKey = process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || "";
    const openRouterKey = process.env.OPENROUTER_API_KEY;

    if (!googleApiKey && !openRouterKey) {
      throw new Error("Missing both Google Generative AI API and OpenRouter API credentials in backend.");
    }

    const processed: Array<{ prid: string; title: string }> = [];
    const errors: Array<{ prid: string; title: string; error: string }> = [];

    // Process selected releases
    for (const release of releases) {
      const { prid, title: originalTitle, ministry } = release;
      console.log(`[pib-process] Processing PRID: ${prid} - ${originalTitle}`);

      try {
        // 1. Crawl detail page text
        const rawContent = await fetchReleaseText(prid);
        
        // 2. Synthesize using LLM (Gemini 2.5 Flash with responseSchema)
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

        if (googleApiKey) {
          try {
            const genAI = new GoogleGenerativeAI(googleApiKey);
            const model = genAI.getGenerativeModel({ 
              model: "gemini-2.5-flash", 
              generationConfig: { 
                responseMimeType: "application/json",
                responseSchema: {
                  type: SchemaType.OBJECT,
                  properties: {
                    title: { type: SchemaType.STRING },
                    tags: {
                      type: SchemaType.ARRAY,
                      items: { type: SchemaType.STRING }
                    },
                    content: { type: SchemaType.STRING }
                  },
                  required: ['title', 'tags', 'content']
                }
              }
            });
            const genResult = await model.generateContent([prompt]);
            aiResultText = genResult.response.text().trim();
          } catch (geminiError: any) {
            console.warn(`[pib-process] Gemini processing failed: ${geminiError.message}. Initiating OpenRouter fallback...`);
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
              response_format: { type: "json_object" },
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
        console.log(`[pib-process] Saving ${prid} to Firestore collection "current_affairs"...`);
        const docRef = await adminDb.collection("current_affairs").add({
          title: uTitle,
          source: "PIB Release",
          content: uContent,
          tags: uTags,
          publishDate: date,
          pibId: prid,
          createdAt: admin.firestore.FieldValue.serverTimestamp()
        });

        // 4. Vectorize to Pinecone
        console.log(`[pib-process] Vectorizing ${docRef.id} and syncing to Pinecone...`);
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
          console.error(`[pib-process] Failed to vectorize article ${docRef.id}:`, vError);
        }

        processed.push({ prid, title: uTitle });

      } catch (err: any) {
        console.error(`[pib-process] Error processing PRID ${prid}:`, err);
        errors.push({ prid, title: originalTitle, error: err.message || String(err) });
      }
    }

    return NextResponse.json({ success: true, processed, errors, _version: ROUTE_VERSION });

  } catch (error: any) {
    console.error("PIB Process Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
