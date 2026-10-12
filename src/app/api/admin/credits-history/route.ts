import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';

export const dynamic = 'force-dynamic';

function categorizeFeature(featureName: string = ''): { category: string; standardCost: number; displayName: string } {
  const f = (featureName || '').toLowerCase();
  if (f.includes('x-ray') || f.includes('xray')) {
    return { category: 'xray', standardCost: 5, displayName: 'X-Ray Reading & Analysis' };
  }
  if (f.includes('mains') || f.includes('evaluation')) {
    return { category: 'mains', standardCost: 3, displayName: 'Mains Answer Evaluation' };
  }
  if (f.includes('pdf split') || f.includes('multi-subject')) {
    return { category: 'pdf_split', standardCost: 4, displayName: 'AI Multi-Subject PDF Split' };
  }
  if (f.includes('langchain') || f.includes('rag') || f.includes('synthesis')) {
    return { category: 'rag_notes', standardCost: 2, displayName: 'LangChain RAG Notes & Synthesis' };
  }
  if (f.includes('mentor')) {
    return { category: 'ai_mentor', standardCost: 1, displayName: 'UPSC AI Mentor Guidance' };
  }
  if (f.includes('mindmap')) {
    return { category: 'mindmap', standardCost: 2, displayName: 'AI Mindmap Generation' };
  }
  if (f.includes('mcq') || f.includes('prelims') || f.includes('quiz') || f.includes('question')) {
    return { category: 'mcq_gen', standardCost: 2, displayName: 'Prelims MCQ Question Bank' };
  }
  if (f.includes('pdf data extract') || f.includes('pdf extract') || f.includes('single') || f.includes('insight extract') || f.includes('document extract') || f.includes('topic extract') || f.includes('extraction') || f.includes('extract')) {
    return { category: 'doc_extract', standardCost: 3, displayName: 'Document & PDF Extraction' };
  }
  if (f.includes('camera') || f.includes('ocr') || f.includes('vision')) {
    return { category: 'camera_ocr', standardCost: 2, displayName: 'Vision Camera OCR' };
  }
  if (f.includes('url') || f.includes('web scrape')) {
    return { category: 'url_scrape', standardCost: 1, displayName: 'Web URL Scraper' };
  }
  if (f.includes('merge') || f.includes('blockchain') || f.includes('pipeline merging')) {
    return { category: 'notes_merge', standardCost: 0.5, displayName: 'Notes Pipeline Merging' };
  }
  return { category: 'general', standardCost: 1, displayName: featureName || 'General AI Operation' };
}

export async function GET() {
  try {
    if (!adminDb) {
      return NextResponse.json({ success: false, error: 'Firebase Admin SDK not initialized.' }, { status: 503 });
    }

    // 1. Fetch all users from Firestore
    const usersSnap = await adminDb.collection('users').get();
    const userMap = new Map<string, any>();

    usersSnap.forEach((doc: any) => {
      const data = doc.data() || {};
      const rawTier = (data.tier || 'free').toString().toLowerCase().trim();
      const tier = rawTier === 'ultimate' ? 'ultimate' : rawTier === 'pro' || rawTier === 'premium' ? 'pro' : 'free';

      userMap.set(doc.id, {
        userId: doc.id,
        email: data.email || 'Unknown Email',
        fullName: data.fullName || data.displayName || data.name || 'Student Aspirant',
        phoneNumber: data.phoneNumber || data.phone || 'Not Provided',
        tier,
        creditsRemaining: typeof data.credits === 'number' ? data.credits : 0,
        createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : null,
      });
    });

    // 2. Fetch all credit deductions
    interface RawUsageDoc {
      id: string;
      userId: string;
      cost: number;
      featureName: string;
      createdAt: any;
    }

    const rawUsageDocs: RawUsageDoc[] = [];

    // Attempt 1: collectionGroup query (very fast if index exists)
    let collectionGroupSucceeded = false;
    try {
      const groupSnap = await adminDb.collectionGroup('credit_usage').get();
      if (!groupSnap.empty) {
        groupSnap.forEach((d: any) => {
          const data = d.data();
          rawUsageDocs.push({
            id: d.id,
            userId: data.userId || d.ref.parent.parent?.id || 'unknown',
            cost: typeof data.cost === 'number' ? data.cost : (Number(data.cost) || 1),
            featureName: data.featureName || 'AI Feature Execution',
            createdAt: data.createdAt,
          });
        });
        collectionGroupSucceeded = true;
      }
    } catch (groupErr: any) {
      console.warn('[Credits History API] collectionGroup query skipped or requires index:', groupErr.message);
    }

    // Attempt 2: Per-user subcollection fetch fallback if collectionGroup didn't return
    if (!collectionGroupSucceeded) {
      const userIds = Array.from(userMap.keys());
      const BATCH_SIZE = 40;
      for (let i = 0; i < userIds.length; i += BATCH_SIZE) {
        const batchSlice = userIds.slice(i, i + BATCH_SIZE);
        await Promise.all(
          batchSlice.map(async (uid) => {
            try {
              const uSnap = await adminDb.collection('users').doc(uid).collection('credit_usage').get();
              uSnap.forEach((d: any) => {
                const data = d.data();
                rawUsageDocs.push({
                  id: d.id,
                  userId: uid,
                  cost: typeof data.cost === 'number' ? data.cost : (Number(data.cost) || 1),
                  featureName: data.featureName || 'AI Feature Execution',
                  createdAt: data.createdAt,
                });
              });
            } catch (_) {}
          })
        );
      }
    }

    // 3. Process, clean and normalize all deduction records
    let totalCreditsDeducted = 0;
    const tierVolume = {
      free: { credits: 0, ops: 0 },
      pro: { credits: 0, ops: 0 },
      ultimate: { credits: 0, ops: 0 },
    };

    // Feature aggregators
    const featureStatsMap = new Map<
      string,
      {
        categoryKey: string;
        displayName: string;
        standardCost: number;
        totalCalls: number;
        totalCredits: number;
        uniqueUsersSet: Set<string>;
        tierBreakdown: { free: number; pro: number; ultimate: number };
      }
    >();

    // Initial populate all canonical UPSC features so the analytics table shows everything even with 0 runs
    const CANONICAL_FEATURES = [
      { key: 'xray', name: 'X-Ray Reading & Analysis', cost: 5 },
      { key: 'doc_extract', name: 'Document & PDF Extraction', cost: 3 },
      { key: 'pdf_split', name: 'AI Multi-Subject PDF Split', cost: 4 },
      { key: 'mains', name: 'Mains Answer Evaluation', cost: 3 },
      { key: 'ai_mentor', name: 'UPSC AI Mentor Guidance', cost: 1 },
      { key: 'mindmap', name: 'AI Mindmap Generation', cost: 2 },
      { key: 'rag_notes', name: 'LangChain RAG Notes & Synthesis', cost: 2 },
      { key: 'notes_merge', name: 'Notes Pipeline Merging', cost: 0.5 },
      { key: 'mcq_gen', name: 'Prelims MCQ Question Bank', cost: 2 },
      { key: 'camera_ocr', name: 'Vision Camera OCR', cost: 2 },
      { key: 'url_scrape', name: 'Web URL Scraper', cost: 1 },
      { key: 'general', name: 'General AI Operation', cost: 1 },
    ];

    for (const cf of CANONICAL_FEATURES) {
      featureStatsMap.set(cf.key, {
        categoryKey: cf.key,
        displayName: cf.name,
        standardCost: cf.cost,
        totalCalls: 0,
        totalCredits: 0,
        uniqueUsersSet: new Set<string>(),
        tierBreakdown: { free: 0, pro: 0, ultimate: 0 },
      });
    }

    // User aggregation
    const userSummaryMap = new Map<
      string,
      {
        userId: string;
        email: string;
        fullName: string;
        phoneNumber: string;
        tier: 'free' | 'pro' | 'ultimate';
        creditsRemaining: number;
        totalCreditsSpent: number;
        totalDeductionsCount: number;
        featuresUsed: Record<string, { calls: number; credits: number }>;
        lastDeductionEpoch: number;
        deductions: any[];
      }
    >();

    // Seed userSummaryMap with existing users
    userMap.forEach((u, uid) => {
      userSummaryMap.set(uid, {
        userId: uid,
        email: u.email,
        fullName: u.fullName,
        phoneNumber: u.phoneNumber,
        tier: u.tier,
        creditsRemaining: u.creditsRemaining,
        totalCreditsSpent: 0,
        totalDeductionsCount: 0,
        featuresUsed: {},
        lastDeductionEpoch: 0,
        deductions: [],
      });
    });

    const deductionRecords: any[] = [];

    for (const item of rawUsageDocs) {
      const user = userMap.get(item.userId) || {
        userId: item.userId,
        email: 'Unknown User',
        fullName: 'Unknown Aspirant',
        phoneNumber: 'N/A',
        tier: 'free',
        creditsRemaining: 0,
      };

      const userTier: 'free' | 'pro' | 'ultimate' = user.tier || 'free';
      const cost = Math.max(0, item.cost);
      const parsedCat = categorizeFeature(item.featureName);

      // Parse timestamp
      let dateObj: Date;
      if (item.createdAt?.toDate) {
        dateObj = item.createdAt.toDate();
      } else if (item.createdAt?.seconds) {
        dateObj = new Date(item.createdAt.seconds * 1000);
      } else if (typeof item.createdAt === 'string' || typeof item.createdAt === 'number') {
        dateObj = new Date(item.createdAt);
      } else {
        dateObj = new Date(0);
      }

      const epochMs = isNaN(dateObj.getTime()) ? 0 : dateObj.getTime();

      // Update global totals
      totalCreditsDeducted += cost;
      tierVolume[userTier].credits += cost;
      tierVolume[userTier].ops += 1;

      // Update feature analytics
      if (!featureStatsMap.has(parsedCat.category)) {
        featureStatsMap.set(parsedCat.category, {
          categoryKey: parsedCat.category,
          displayName: parsedCat.displayName,
          standardCost: parsedCat.standardCost,
          totalCalls: 0,
          totalCredits: 0,
          uniqueUsersSet: new Set<string>(),
          tierBreakdown: { free: 0, pro: 0, ultimate: 0 },
        });
      }

      const fStat = featureStatsMap.get(parsedCat.category)!;
      fStat.totalCalls += 1;
      fStat.totalCredits += cost;
      fStat.uniqueUsersSet.add(item.userId);
      fStat.tierBreakdown[userTier] += 1;

      // Clean record
      const record = {
        id: item.id,
        userId: item.userId,
        email: user.email,
        fullName: user.fullName,
        phoneNumber: user.phoneNumber,
        tier: userTier,
        cost,
        featureName: item.featureName,
        category: parsedCat.category,
        categoryDisplayName: parsedCat.displayName,
        timestamp: epochMs,
        formattedDate: dateObj.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
        formattedTime: dateObj.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
      };

      deductionRecords.push(record);

      // Update user summary
      if (!userSummaryMap.has(item.userId)) {
        userSummaryMap.set(item.userId, {
          userId: item.userId,
          email: user.email,
          fullName: user.fullName,
          phoneNumber: user.phoneNumber,
          tier: userTier,
          creditsRemaining: user.creditsRemaining,
          totalCreditsSpent: 0,
          totalDeductionsCount: 0,
          featuresUsed: {},
          lastDeductionEpoch: 0,
          deductions: [],
        });
      }

      const uSummary = userSummaryMap.get(item.userId)!;
      uSummary.totalCreditsSpent += cost;
      uSummary.totalDeductionsCount += 1;
      if (epochMs > uSummary.lastDeductionEpoch) {
        uSummary.lastDeductionEpoch = epochMs;
      }
      if (!uSummary.featuresUsed[parsedCat.displayName]) {
        uSummary.featuresUsed[parsedCat.displayName] = { calls: 0, credits: 0 };
      }
      uSummary.featuresUsed[parsedCat.displayName].calls += 1;
      uSummary.featuresUsed[parsedCat.displayName].credits += cost;
      uSummary.deductions.push(record);
    }

    // Sort deduction records descending by timestamp
    deductionRecords.sort((a, b) => b.timestamp - a.timestamp);

    // Format feature analytics array
    const totalOps = rawUsageDocs.length;
    const featureAnalytics = Array.from(featureStatsMap.values())
      .map((f) => {
        const pctCalls = totalOps > 0 ? (f.totalCalls / totalOps) * 100 : 0;
        const pctCredits = totalCreditsDeducted > 0 ? (f.totalCredits / totalCreditsDeducted) * 100 : 0;
        
        // Find dominant tier
        let dominantTier: 'free' | 'pro' | 'ultimate' = 'free';
        let maxTierCalls = f.tierBreakdown.free;
        if (f.tierBreakdown.pro > maxTierCalls) {
          dominantTier = 'pro';
          maxTierCalls = f.tierBreakdown.pro;
        }
        if (f.tierBreakdown.ultimate > maxTierCalls) {
          dominantTier = 'ultimate';
        }

        return {
          categoryKey: f.categoryKey,
          displayName: f.displayName,
          standardCost: f.standardCost,
          totalCalls: f.totalCalls,
          totalCredits: Math.round(f.totalCredits * 10) / 10,
          uniqueUsersCount: f.uniqueUsersSet.size,
          tierBreakdown: f.tierBreakdown,
          dominantTier,
          percentageOfTotalCalls: Math.round(pctCalls * 10) / 10,
          percentageOfTotalCredits: Math.round(pctCredits * 10) / 10,
        };
      })
      .sort((a, b) => b.totalCalls - a.totalCalls);

    // Sort user summaries by total credits spent descending
    const userSummaries = Array.from(userSummaryMap.values())
      .map((u) => ({
        ...u,
        totalCreditsSpent: Math.round(u.totalCreditsSpent * 10) / 10,
        deductions: u.deductions.sort((a, b) => b.timestamp - a.timestamp),
      }))
      .sort((a, b) => b.totalCreditsSpent - a.totalCreditsSpent);

    // Find most used and most costly feature
    const mostUsed = featureAnalytics.length > 0 && featureAnalytics[0].totalCalls > 0 ? featureAnalytics[0].displayName : 'None Yet';
    const sortedByCost = [...featureAnalytics].sort((a, b) => b.totalCredits - a.totalCredits);
    const mostCostly = sortedByCost.length > 0 && sortedByCost[0].totalCredits > 0 ? sortedByCost[0].displayName : 'None Yet';

    const uniqueActiveUsers = new Set(rawUsageDocs.map((d) => d.userId)).size;

    return NextResponse.json({
      success: true,
      summary: {
        totalCreditsDeducted: Math.round(totalCreditsDeducted * 10) / 10,
        totalOperations: totalOps,
        uniqueActiveUsers,
        totalRegisteredUsers: userMap.size,
        mostUsedFeature: mostUsed,
        mostCostlyFeature: mostCostly,
        tierVolume,
      },
      featureAnalytics,
      records: deductionRecords,
      userSummaries,
    });
  } catch (error: any) {
    console.error('[Credits History API Error]:', error);
    return NextResponse.json({ success: false, error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
