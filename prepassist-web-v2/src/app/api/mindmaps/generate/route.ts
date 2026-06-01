import { NextResponse } from 'next/server';
import { GoogleGenerativeAI } from '@google/generative-ai';

export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const { topic } = await req.json();

    if (!topic) {
      return NextResponse.json({ error: 'Topic explicitly required.' }, { status: 400 });
    }

    const normalizedTopic = topic.toLowerCase().trim().replace(/[^a-z0-9]/g, '_');

    const { adminDb } = await import("@/lib/firebase-admin");
    const cacheSnap = await adminDb.collection('global_cache_mindmaps').doc(normalizedTopic).get();
    if (cacheSnap.exists) {
        return NextResponse.json({ mapData: cacheSnap.data()?.mapData });
    }

    const prompt = `Create a massive, highly detailed, deeply nested Mindmap structure for the UPSC Mains examination topic: "${topic}". 
    Outline: Historical Context, Causes/Factors, Impacts, Initiatives, Challenges, and Way Forward.
    
    The output MUST STRICTLY be a pristine JSON object matching this interface:
    {
      "title": "${topic}",
      "children": [
         {
           "title": "Causes",
           "children": [
              { "title": "Economic Factors", "children": [{"title": "Poverty"}] }
           ]
         }
      ]
    }
    
    Return ONLY valid JSON without any markdown.`;

    const googleKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GOOGLE_API_KEY;
    const genAI = new GoogleGenerativeAI(googleKey!);
    
    // Upgraded to Gemini 2.5 Flash as requested and verified by system logs
    const model = genAI.getGenerativeModel({ 
        model: "gemini-2.5-flash",
        generationConfig: { responseMimeType: "application/json" }
    });

    const result = await model.generateContent([prompt]);
    const response = await result.response;
    const text = response.text();
    
    let mapData;
    try {
        mapData = JSON.parse(text.replace(/```json/g, '').replace(/```/g, '').trim());
    } catch (e) {
        const match = text.match(/\{[\s\S]*\}/);
        mapData = match ? JSON.parse(match[0]) : null;
    }

    if (!mapData) throw new Error("Synthesis Failed.");

    try {
        await adminDb.collection('global_cache_mindmaps').doc(normalizedTopic).set({ mapData, originalTopic: topic });
    } catch(e) {}

    return NextResponse.json({ mapData });
  } catch (error: any) {
    console.error('Generation Error:', error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
