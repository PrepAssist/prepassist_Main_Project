import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';

// Next.js route segment config to allow a longer timeout if deploying to Vercel Pro/Enterprise (max 300s)
export const maxDuration = 300;
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
    try {
        const body = await req.json();

        // Proxy the request to the Python Extractor backend
        const isDev = process.env.NODE_ENV !== 'production';
        let extractorUrl = process.env.EXTRACTOR_API_URL || process.env.NEXT_PUBLIC_API_URL;

        if (!extractorUrl || extractorUrl.includes('127.0.0.1') || extractorUrl.includes('localhost')) {
            if (!isDev) {
                // Force production URL if running in Firebase Cloud Functions
                extractorUrl = 'https://prepassist-extractor-848376794933.asia-south1.run.app';
            } else {
                extractorUrl = 'https://prepassist-extractor-848376794933.asia-south1.run.app';
            }
        }

        console.log(`[NextJS Proxy] Forwarding RAG sync request to Extractor: ${extractorUrl}/admin/rag-sync`);

        // Use AbortController with generous timeout (500s) to survive long RAG operations
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 500_000);

        const res = await fetch(`${extractorUrl}/admin/rag-sync`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json'
            },
            body: JSON.stringify(body),
            cache: 'no-store',
            signal: controller.signal
        });

        clearTimeout(timeoutId);

        // If the Python backend times out or returns a non-JSON response, catch it
        const contentType = res.headers.get("content-type") || "";
        if (!contentType.includes("application/json")) {
            const rawText = await res.text();
            console.error(`[NextJS Proxy] Extractor returned non-JSON response:`, rawText.substring(0, 200));
            return NextResponse.json({ success: false, error: "Extractor returned non-JSON response (timeout or crash)." }, { status: 502 });
        }

        const data = await res.json();

        // FastAPI returns errors in a "detail" field
        if (!res.ok && data.detail && !data.error) {
            data.error = typeof data.detail === 'string' ? data.detail : JSON.stringify(data.detail);
        }

        // Server-side authoritative sanitation: guarantee no merged note receives vault updates,
        // and no ignored updates reappear in Firestore.
        if (adminDb) {
            try {
                const snapshot = await adminDb.collection('cloud_notes').where('hasUpdates', '==', true).get();
                const batch = adminDb.batch();
                let cleanCount = 0;

                snapshot.forEach((docSnap: any) => {
                    const docData = docSnap.data();
                    const isMerged = !!(docData.isMerged || docData.lastMergedTimestamp || (docData.mergedSources && docData.mergedSources.length > 0));
                    const ignoredSet = new Set(docData.ignoredUpdateIds || []);
                    const lastIgnored = typeof docData.lastIgnoredTimestamp === 'number' ? docData.lastIgnoredTimestamp : 0;
                    const lastMerged = typeof docData.lastMergedTimestamp === 'number' ? docData.lastMergedTimestamp : 0;
                    const cutoffTime = Math.max(lastIgnored, lastMerged);

                    const originalList = docData.updatesList || [];
                    const filteredList = originalList.filter((u: any) => {
                        // Merged notes must NEVER accept raw/vault notes
                        if (isMerged) {
                            const isVault = u.type === 'vault' ||
                                (u.source || '').toLowerCase().includes('raw notes') ||
                                (u.source || '').toLowerCase().includes('user upload') ||
                                (u.source || '').toLowerCase().includes('vault') ||
                                (u.title || '').toLowerCase().includes('[personal vault]') ||
                                (u.title || '').includes('[Vault Data]');
                            if (isVault) return false;
                        }

                        // Ignored IDs
                        if (u.id && ignoredSet.has(u.id)) return false;

                        // Older than cutoff timestamp (lastIgnored or lastMerged)
                        if (cutoffTime > 0 && u.date) {
                            const uTime = new Date(u.date).getTime();
                            if (!isNaN(uTime) && uTime <= cutoffTime) return false;
                        }

                        return true;
                    });

                    const cappedList = filteredList.slice(0, 50);
                    if (cappedList.length !== originalList.length || (docData.hasUpdates && cappedList.length === 0)) {
                        batch.update(docSnap.ref, {
                            updatesList: cappedList,
                            hasUpdates: cappedList.length > 0
                        });
                        cleanCount++;
                    }
                });

                if (cleanCount > 0) {
                    await batch.commit();
                    console.log(`[NextJS Proxy] Cleaned and synchronized ${cleanCount} notes in Firestore.`);
                }
            } catch (cleanErr) {
                console.warn("[NextJS Proxy] Post-sync Firestore cleanup warning:", cleanErr);
            }
        }

        return NextResponse.json(data, { status: res.status });
    } catch (e: any) {
        console.error("[NextJS Proxy] RAG Sync Proxy Error:", e);
        return NextResponse.json({ success: false, error: e.message || "Failed to contact Python Extractor backend" }, { status: 500 });
    }
}

