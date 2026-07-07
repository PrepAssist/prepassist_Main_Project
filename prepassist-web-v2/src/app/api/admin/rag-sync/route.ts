export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase-admin";
import * as admin from 'firebase-admin';
import { CloudNote, UpdatePayload } from "@/lib/cloud_notes";
import { generateUPSCIdentity } from "@/lib/ai/google-embeddings";
import { pinecone } from "@/lib/pinecone";

export const maxDuration = 300; // Allow 5 minutes for massive RAG syncing

// UPSC Stop-words to prevent junk matches - AGGRESSIVELY FILTER BROAD TERMS
const STOP_WORDS = new Set([
   "the", "this", "that", "with", "from", "for", "and", "but", "not", "study", "notes", "upsc", "ias", "exam", "preparation", "test", "topic", "current", "affairs", "sync", "update", "updates", "data", "info", "information", "result", "results", "analysis", "point", "points", "process", "overview", "introduction", "conclusion", "context", "background", "factor", "factors", "impact", "effects", "details", "important", "major", "recent", "global", "national", "regional",
   "india", "indian", "government", "central", "state", "states", "policy", "policies", "system", "systems", "report", "reports", "minister", "ministry", "board", "commission", "department", "news", "article", "source", "provide", "provides", "including", "across", "within"
]);

function generateDynamicHashtags(title: string, content: string, existingTags: string[] = []) {
   const cleanedExisting = (existingTags || []).map(t => t.replace(/^#/, '').toLowerCase().trim());
   const titleWords = title.toLowerCase().split(/\s+/)
      .map(w => w.replace(/[^a-z]/g, ''))
      .filter(w => w.length > 4 && !STOP_WORDS.has(w));

   const contentKeywords = extractKeywords(content, 5);

   // Merge into a unique, normalized hashtag set (namespace)
   return Array.from(new Set([...cleanedExisting, ...titleWords, ...contentKeywords])).filter(Boolean);
}

function extractKeywords(text: string, count: number = 8) {
   if (!text) return [];
   const words = text.toLowerCase().split(/\s+/)
      .map(w => w.replace(/[^a-z]/g, ''))
      .filter(w => w.length > 4 && !STOP_WORDS.has(w));

   const freq: Record<string, number> = {};
   words.forEach(w => freq[w] = (freq[w] || 0) + 1);

   return Object.entries(freq)
      .sort((a, b) => b[1] - a[1])
      .slice(0, count)
      .map(e => e[0]);
}

async function verifyAndSnippetMatches(noteTitle: string, noteContent: string, potentialMatches: UpdatePayload[]) {
   if (potentialMatches.length === 0) return [];

   try {
      const prompt = `
         You are a UPSC Metadata Architect. Your task is to verify if potential updates are TRULY related to a study note using a flexible Metadata Array strategy.
         
         ### STUDY NOTE (Master Metadata):
         Title: ${noteTitle}
         Content: ${noteContent.substring(0, 1000)}
         
         ### CANDIDATE UPDATES (Metadata Pool):
         ${potentialMatches.map((m, i) => `[ID: ${i}] ${m.title}\nSource/Tags: ${m.source}\nContent: ${m.excerpt.substring(0, 800)}`).join('\n\n')}
         
         ### FLEXIBLE MATCHING PROTOCOL (75% RELEVANCE):
         1. **Multi-Category Mapping**: Check for overlaps in the metadata array (e.g., #economy, #prelims, #2026). If the study note mentions "Economy" and the update is tagged "#economy", it is a strong match.
         2. **Broad-to-Specific Bridge**: Allow flexible subject mapping (e.g. "Climate Change" matches "Environment" namespace) but only if the specific content overlap is 75% or higher.
         3. **Snippet Synthesis**: Extract ONLY the specific 1-3 sentences that represent the updated data or factual point.
         4. **Source Verification**: Ensure the source is correctly identified from the candidate's metadata.
         
         OUTPUT ONLY A VALID JSON ARRAY. Format: [{"id": 0, "snippet": "Specific metadata-aligned data point..."}]
      `;

      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
         method: "POST",
         headers: {
            "Authorization": `Bearer ${process.env.OPENROUTER_API_KEY}`,
            "Content-Type": "application/json"
         },
         body: JSON.stringify({
            model: "openai/gpt-4o-mini",
            messages: [{ role: "user", content: prompt }],
            temperature: 0.1
         })
      });

      if (!res.ok) return potentialMatches.slice(0, 3); // Fallback to raw if AI fails

      const data = await res.json();
      const rawOutput = data.choices?.[0]?.message?.content || "[]";
      const cleanedOutput = rawOutput.replace(/```json/g, '').replace(/```/g, '').trim();
      const verified = JSON.parse(cleanedOutput);
      const verifiedIds = JSON.parse(cleanedOutput);

      const uniqueIndexes = new Set<number>();
      const finalVerified: UpdatePayload[] = [];

      if (!verifiedIds || !Array.isArray(verifiedIds) || verifiedIds.length === 0) {
            console.log(`[RAG DEBUG] AI Verification rejected matches or failed. Falling back to semantic matches.`);
            return potentialMatches.map(m => ({
               ...m,
               excerpt: m.excerpt.substring(0, 150) + "..."
            }));
      }

      for (const v of verifiedIds) {
         if (typeof v.id === 'number' && v.id >= 0 && v.id < potentialMatches.length) {
            if (!uniqueIndexes.has(v.id)) {
               uniqueIndexes.add(v.id);
               finalVerified.push({
                  ...potentialMatches[v.id],
                  excerpt: v.snippet
               });
            } else {
               // Append snippet to existing match if AI returned multiple facts for the same source
               const existingIndex = finalVerified.findIndex(x => x.id === potentialMatches[v.id].id);
               if (existingIndex !== -1) {
                  finalVerified[existingIndex].excerpt += " " + v.snippet;
               }
            }
         }
      }

      return finalVerified;
   } catch (e) {
      console.error("[AI Verification Failed]", e);
      return potentialMatches.slice(0, 3);
   }
}

export async function POST(req: Request) {
   let sessionId = Date.now().toString();
   let trigger = 'manual';
   let startTime = Date.now();
   try {
      console.log("[RAG Sync] Initializing Pinecone Relevance Pipeline...");

      try {
         const body = await req.json();
         console.log("[RAG Sync] Received body:", body);
         if (body.sessionId) sessionId = body.sessionId.toString();
         if (body.trigger) trigger = body.trigger.toString();
      } catch (e) {
         console.log("[RAG Sync] No JSON body found (probably GET request)");
      }

      console.log(`[RAG Sync] Using sessionId: '${sessionId}' (type: ${typeof sessionId})`);

      if (!sessionId || sessionId.trim() === '') {
         console.error("[RAG Sync] FATAL: sessionId is empty string!");
         sessionId = Date.now().toString() + "_fallback";
      }

      const logRef = adminDb.collection("rag_logs").doc(sessionId);
      const logSnap = await logRef.get();

      let sessionStartTime = startTime;
      if (logSnap.exists) {
         sessionStartTime = logSnap.data()?.startTime || startTime;
      }

      if (!logSnap.exists) {
         await logRef.set({
            id: sessionId,
            startTime: startTime,
            trigger: trigger,
            status: 'running',
            syncedCount: 0,
            processedCount: 0,
            durationMs: 0
         });
      } else {
         await logRef.update({
            status: 'running'
         });
      }

      const [notesSnap, vaultSnap] = await Promise.all([
         adminDb.collection("cloud_notes").get(),
         adminDb.collection("cloud_notes").orderBy("createdAt", "desc").limit(500).get()
      ]);

      // --- DIAGNOSTIC LOGS: Show raw counts before any filtering ---
      const rawDocs = notesSnap.docs.map((d: any) => ({ id: d.id, ...d.data() } as CloudNote));
      const stagedCount = rawDocs.filter((n: CloudNote) => n.isStaged).length;
      const disabledCount = rawDocs.filter((n: CloudNote) => n.disableUpdates).length;
      const hasUpdatesCount = rawDocs.filter((n: CloudNote) => n.hasUpdates).length;
      console.log(`[RAG Sync] 🔍 RAW total docs in cloud_notes collection: ${rawDocs.length}`);
      console.log(`[RAG Sync] 🔍 isStaged=true count: ${stagedCount}`);
      console.log(`[RAG Sync] 🔍 disableUpdates=true count: ${disabledCount}`);
      console.log(`[RAG Sync] 🔍 hasUpdates=true count: ${hasUpdatesCount}`);

      // Sync notes that:
      // 1. Are NOT staged (raw vault notes are skipped)
      // 2. Have NOT disabled updates (student opt-out)
      // 3. Do NOT already have unread pending updates (don't overwrite what student hasn't acted on)
      // → New notes and notes where student already ignored/merged will always be picked up
      const twentyFourHoursAgo = Date.now() - 24 * 60 * 60 * 1000;
      const sixHoursAgo = Date.now() - 6 * 60 * 60 * 1000;
      const allMasterNotes = rawDocs
         .filter((n: CloudNote) => !n.isStaged && !n.disableUpdates)
         .filter((n: CloudNote) => {
            // If never synced, always run it
            if (!n.lastRAGSyncDate) return true;
            // If the note has new content since last RAG sync, run it
            if (n.lastRAGSyncDate < (n.lastSyncDate || 0)) return true;
            // Manual trigger: only re-sync notes not touched in the last 6 hours
            // This prevents re-running all 118 notes every manual click
            if (trigger === 'manual') return n.lastRAGSyncDate < sixHoursAgo;
            // Scheduled/realtime: 24-hour cadence
            if (n.lastRAGSyncDate < twentyFourHoursAgo) return true;
            return false;
         })
         .filter((n: CloudNote) => !(n.lastRAGSyncDate && n.lastRAGSyncDate >= sessionStartTime))
         .sort((a: CloudNote, b: CloudNote) => (a.lastRAGSyncDate || 0) - (b.lastRAGSyncDate || 0));

      const stagedVaultRaw = vaultSnap.docs.map((d: any) => ({ id: d.id, ...d.data() } as CloudNote)).filter((n: CloudNote) => n.isStaged);

      console.log(`[RAG Sync] ✅ Notes eligible for sync after filter: ${allMasterNotes.length}`);
      console.log(`[RAG Sync] 🗑️  Staged vault docs for purge check: ${stagedVaultRaw.length}`);


      let purgeCount = 0;

      // --- PHASE 1: THE EXCORCIST (PURGE JUNK) ---
      for (const vNote of stagedVaultRaw) {
         if (vNote.content?.includes("AI Extraction Offline") || vNote.content?.includes("Note: This vault resource")) {
            if (!vNote.id) {
               console.error("[RAG Sync] FATAL: vNote.id is empty! Skipping delete.");
               continue;
            }
            await adminDb.collection("cloud_notes").doc(vNote.id).delete();
            purgeCount++;
         }
      }

      // --- PHASE 3: IRONCLAD MATCHING WITH PINECONE (BATCHED) ---
      const batchSize = 5;
      const totalEligible = allMasterNotes.length;
      const batchNotes = allMasterNotes.slice(0, batchSize);
      const hasMore = totalEligible > batchNotes.length;

      // Always update total eligible count so the UI always shows the correct number
      await logRef.update({
         processedCount: totalEligible
      });

      const batch = adminDb.batch();
      let updatedCount = 0;
      let currentProcessed = 0;

      console.log(`[RAG Sync] 🚀 Starting Pinecone matching for ${batchNotes.length} notes (batch of total ${totalEligible})...`);

      for (const note of batchNotes) {
         currentProcessed++;
         console.log(`[RAG Sync] [${currentProcessed}/${batchNotes.length}] Processing: "${note.title}" (user: ${note.userId})`);

         let finalCombined: UpdatePayload[] = [];
         let vector = (note as any).embedding;

         try {
            const noteSubject = (note.subject || "").toLowerCase().trim();
            const searchNamespaces = generateDynamicHashtags(note.title, note.content || "", note.tags);

            if (searchNamespaces.length > 0 || noteSubject) {
               // Pinecone vector match with Caching to save API costs
               const textToEmbed = `${note.title}\n${(note.content || "").substring(0, 1000)}`;
               if (typeof vector === 'string') {
                  try { vector = JSON.parse(vector); } catch (e) { vector = null; }
               }
               if (vector && vector.length !== 768) {
                  vector = null; // Force regeneration using Gemini (768 dims) to prevent Pinecone crash
               }

               if (!vector) {
                  try {
                     vector = await generateUPSCIdentity(textToEmbed);
                  } catch (e) {
                     console.warn("Failed to generate vector for note:", note.title);
                  }
               }

               if (vector) {
                  const matchedNews: UpdatePayload[] = [];
                  const matchedVault: UpdatePayload[] = [];

                  // 1. SCAN NEWS FROM PINECONE (70% Threshold)
                  const affairsIndex = pinecone.index('current-affairs');
                  const affairsQuery = await affairsIndex.query({
                     vector,
                     topK: 3,
                     includeMetadata: true
                  });
                  const affairsResults = (affairsQuery.matches || []).filter(m => (m.score || 0) >= 0.55);

                  for (const res of affairsResults) {
                     const payload = res.metadata as any;
                     if (!payload) continue;

                     matchedNews.push({
                        title: payload.title || payload.metadata?.title || "Global Update",
                        source: `${payload.source || payload.metadata?.source || "Current Affairs"}`,
                        date: (payload.publish_date || payload.publishDate || payload.created_at || payload.metadata?.created_at || new Date().toISOString().split('T')[0]),
                        excerpt: payload.content ? payload.content.substring(0, 5000) : "Context synchronized.",
                        imageUrl: payload.imageUrl || payload.fileUrl || payload.metadata?.imageUrl,
                        id: res.id,
                        content: payload.content || ""
                     });
                  }

                  // 2. SCAN VAULT FROM PINECONE
                  const vaultIndex = pinecone.index('knowledge-base');
                  const vaultQuery = await vaultIndex.query({
                     vector,
                     topK: 50,
                     includeMetadata: true
                  });

                  // 3. SCAN PERSONAL CLOUD VAULT FROM PINECONE — only match raw notes (isStaged: true)
                  const personalVaultIndex = pinecone.index('cloud-vault');
                  const personalVaultQuery = await personalVaultIndex.query({
                     vector,
                     topK: 50,
                     filter: { userId: note.userId || "unknown", isStaged: true },
                     includeMetadata: true
                  });
                  console.log(`[RAG DEBUG] Personal vault query for note "${note.title}" returned ${personalVaultQuery.matches?.length || 0} raw note matches`);

                  const rawVaultMatches = [
                     ...(vaultQuery.matches || []).map(m => ({ ...m, isGlobal: true })),
                     ...(personalVaultQuery.matches || []).map(m => ({ ...m, isGlobal: false }))
                  ];
                  const vaultResults = rawVaultMatches.filter(m => {
                     if (!m.isGlobal) return (m.score || 0) >= 0.30; // Highly permissive for Personal Vault
                     return (m.score || 0) >= 0.55;
                  });

                  for (const res of vaultResults) {
                     if (res.id === note.id) continue;
                     
                     const payload = res.metadata as any;
                     if (!payload) continue;

                     const vaultContent = payload.text || payload.content || payload.metadata?.text || payload.metadata?.content || "";
                     const cleanVault = vaultContent.replace(/<[^>]*>?/gm, '').replace(/\s+/g, '').substring(0, 100);
                     const cleanNote = (note.content || "").replace(/<[^>]*>?/gm, '').replace(/\s+/g, '').substring(0, 100);
                     if (cleanVault && cleanNote && cleanVault === cleanNote && cleanNote.length > 20) continue;

                     const vaultSubject = (payload.subject || payload.metadata?.subject || "").toLowerCase().trim();

                     // STRICT SUBJECT ENFORCEMENT
                     let isSubjectMismatch = noteSubject && vaultSubject &&
                        noteSubject !== vaultSubject &&
                        !noteSubject.includes("uncategorized") &&
                        !vaultSubject.includes("uncategorized");
                        
                     // Bypass strict subject mismatch for Personal Vault to ensure user's data surfaces
                     if (!res.isGlobal) {
                        isSubjectMismatch = false;
                     }

                     if (!isSubjectMismatch) {
                        if (!res.isGlobal) {
                            const matchSnap = await adminDb.collection("cloud_notes").doc(res.id).get();
                            if (!matchSnap.exists) {
                               console.log(`[RAG DEBUG] Skipping ${res.id} - not found in DB`);
                               continue;
                            }
                            // Raw notes from cloud-vault are always trusted — no isStaged gate needed
                         }

                        // Skip junk global vault entries (no real title or source is current_affairs_sync)
                        const rawTitle = payload.title || payload.metadata?.title || "";
                        const rawSource = payload.source || payload.metadata?.source || "";
                        if (res.isGlobal && (!rawTitle || rawTitle === "Data Insight" || rawSource.toLowerCase().includes("current_affairs_sync"))) {
                           console.log(`[RAG DEBUG] Skipping junk global vault entry: ${res.id} (title: "${rawTitle}", source: "${rawSource}")`);
                           continue;
                        }

                        console.log(`[RAG DEBUG] MATCHED VAULT! ${rawTitle}`);
                        matchedVault.push({
                           title: res.isGlobal ? rawTitle : `[Personal Vault] ${rawTitle || "Data Insight"}`,
                           source: res.isGlobal ? rawSource : `Raw Notes - ${rawSource || "User Upload"}`,
                           date: payload.createdAt || payload.metadata?.createdAt ? new Date(payload.createdAt || payload.metadata?.createdAt).toISOString().split('T')[0] : "Recent",
                           excerpt: payload.content || "[Empty Record]",
                           imageUrl: payload.fileUrl || payload.metadata?.fileUrl,
                           id: res.id,
                           content: payload.content || ""
                        });
                     } else {
                        console.log(`[RAG DEBUG] Skipping ${res.id} due to Subject Mismatch (Note: ${noteSubject}, Vault: ${vaultSubject})`);
                     }
                  }

                   // Personal vault matches (raw notes) are already trusted by Pinecone — skip AI verification
                   const personalVaultMatches = matchedVault.filter(m => m.source?.includes("Raw Notes"));
                   const otherMatches = [...matchedVault.filter(m => !m.source?.includes("Raw Notes")), ...matchedNews];

                   const ignoredSet = new Set(note.ignoredUpdateIds || []);
                   const validPersonal = personalVaultMatches.filter(item => !ignoredSet.has(item.id));
                   const validOther = otherMatches.filter(item => !ignoredSet.has(item.id));

                   // --- PHASE 4: AI RE-RANKING & SNIPPETING (news only) ---
                   let verifiedOther: typeof validOther = [];
                   if (validOther.length > 0) {
                      verifiedOther = await verifyAndSnippetMatches(note.title, note.content || "", validOther);
                   }

                   // Personal vault matches go in directly — no AI gate
                   finalCombined = [...validPersonal, ...verifiedOther];
               }
            }
         } catch (err) {
            console.error(`Error processing note ${note.title}:`, err);
         }

          const existingUpdates = Array.isArray(note.updatesList) ? note.updatesList : [];
          const mergedUpdates = [...existingUpdates, ...finalCombined];
          const uniqueUpdates = mergedUpdates.filter((v, i, a) => a.findIndex(t => (t.id === v.id)) === i);

          // ALWAYS update lastSyncDate, lastRAGSyncDate, and cache vector if we generated it, even if there are no matches or it was skipped/failed
          let syncPayload: any = {
             hasUpdates: uniqueUpdates.length > 0,
             updatesList: uniqueUpdates,
             lastSyncDate: Date.now(),
             lastRAGSyncDate: Date.now()
          };
          if (vector) syncPayload.embedding = vector;

         // Strip undefined values to prevent Firestore crashes
         syncPayload = JSON.parse(JSON.stringify(syncPayload));

         if (note.id && note.id.trim() !== '') {
            batch.update(adminDb.collection("cloud_notes").doc(note.id), syncPayload);
            if (finalCombined.length > 0) {
               updatedCount++;
            }
         }

         // LIVE INCREMENT: Update the frontend logs in real-time so the user sees the count tick up!
         await adminDb.collection("rag_logs").doc(sessionId).update({
            syncedCount: admin.firestore.FieldValue.increment(1)
         });
      }

      if (batchNotes.length > 0) {
         await batch.commit();
      }

      const endTime = Date.now();
      console.log(`[RAG Sync] ✅ FINISHED BATCH! Processed: ${batchNotes.length} | Notes with new updates: ${updatedCount} | Purged: ${purgeCount} | Duration: ${((endTime - startTime) / 1000).toFixed(1)}s`);

      const logSnapForTime = await logRef.get();
      const originalStartTime = logSnapForTime.exists ? logSnapForTime.data()?.startTime || startTime : startTime;

      if (!hasMore) {
         await logRef.update({
            status: 'success',
            endTime: endTime,
            durationMs: endTime - originalStartTime
         });
      } else {
         await logRef.update({
            durationMs: endTime - originalStartTime
         });
      }

      return NextResponse.json({
         success: true,
         processed: batchNotes.length,
         updated: updatedCount,
         purged: purgeCount,
         hasMore,
         totalEligible
      });

   } catch (error: unknown) {
      console.error("[RAG Sync] Pipeline Crash:", error);
      try {
         const endTime = Date.now();
         const logSnapForTime = await adminDb.collection("rag_logs").doc(sessionId).get();
         const originalStartTime = logSnapForTime.exists ? logSnapForTime.data()?.startTime || startTime : startTime;

         await adminDb.collection("rag_logs").doc(sessionId).update({
            status: 'error',
            endTime: endTime,
            durationMs: endTime - originalStartTime,
            error: error instanceof Error ? error.message : String(error)
         });
      } catch (e) { console.error("Failed to log crash to DB", e); }

      return NextResponse.json({ error: error instanceof Error ? error.message : String(error) }, { status: 500 });
   }
}

export async function GET(req: Request) {
   return POST(req);
}
