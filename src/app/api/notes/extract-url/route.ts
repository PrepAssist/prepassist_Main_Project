import { NextResponse } from 'next/server';

export async function POST(req: Request) {
  try {
    const { url } = await req.json();

    if (!url || !url.startsWith("http")) {
      return NextResponse.json({ error: "Invalid URL provided." }, { status: 400 });
    }

    const APIFY_API_TOKEN = process.env.APIFY_API_TOKEN;
    if (!APIFY_API_TOKEN) {
      return NextResponse.json({ error: "APIFY_API_TOKEN missing." }, { status: 500 });
    }

    // Call Apify Actor via REST API to avoid library bundling issues
    const response = await fetch(`https://api.apify.com/v2/acts/apify~website-content-crawler/runs?token=${APIFY_API_TOKEN}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        startUrls: [{ url }],
        maxCrawlPages: 1,
        crawlerType: "playwright:adaptive"
      })
    });

    if (!response.ok) {
      const errData = await response.json();
      throw new Error(errData.error?.message || "Apify Actor Trigger Failed");
    }

    const runData = await response.json();
    const runId = runData.data.id;
    const defaultDatasetId = runData.data.defaultDatasetId;

    // Hardened Polling Engine: Wait for Actor to transition to SUCCEEDED
    let items = [];
    let finished = false;
    
    for (let i = 0; i < 25; i++) { // Max ~75 seconds of polling
      await new Promise(r => setTimeout(r, 3000));
      
      // 1. Check Run Status
      const statusRes = await fetch(`https://api.apify.com/v2/acts/apify~website-content-crawler/runs/${runId}?token=${APIFY_API_TOKEN}`);
      if (statusRes.ok) {
        const statusData = await statusRes.json();
        const status = statusData.data.status;
        if (status === 'SUCCEEDED') {
          finished = true;
          break;
        } else if (status === 'FAILED' || status === 'ABORTED' || status === 'TIMED-OUT') {
          throw new Error(`Apify Crawler ${status} during extraction.`);
        }
      }
    }

    // 2. Fetch final dataset items
    const datasetRes = await fetch(`https://api.apify.com/v2/datasets/${defaultDatasetId}/items?token=${APIFY_API_TOKEN}`);
    if (datasetRes.ok) {
      items = await datasetRes.json();
    }

    if (!items || items.length === 0) {
       throw new Error("Target URL analysis complete, but no readable Markdown content could be extracted. The site may be protected by advanced anti-bot measures.");
    }

    const markdownContext = items[0].markdown || items[0].text;
    const pageTitle = items[0].metadata?.title || url.split('/').pop() || "Extracted Resource";

    return NextResponse.json({ text: markdownContext, pageTitle });

  } catch (error: any) {
    console.error("Extraction Failed:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
