import { NextResponse } from "next/server";
import { db } from "@/lib/firebase";
import { collection, getDocs, doc, writeBatch, query, limit, orderBy, deleteDoc } from "firebase/firestore";
import { CloudNote, UpdatePayload } from "@/lib/cloud_notes";
import { supabase } from "@/lib/supabase";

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

      return verified.map((v: any) => ({
         ...potentialMatches[v.id],
         excerpt: v.snippet
      }));
   } catch (e) {
      console.error("[AI Verification Failed]", e);
      return potentialMatches.slice(0, 3);
   }
}

function isHighFidelityMatch(keywords: string[], title: string, content: string = "", tags: string[] = []) {
   const combinedText = `${title} ${content} ${tags.join(" ")}`.toLowerCase();
   return keywords.some(k => {
      const lowerK = k.toLowerCase();
      if (lowerK.includes(" ")) return combinedText.includes(lowerK); // Phrase match
      if (lowerK.length > 5) return combinedText.includes(lowerK); // Looser match for long specific words
      const regex = new RegExp(`\\b${lowerK}\\b`, 'i');
      return regex.test(combinedText);
   });
}

export async function POST() {
  try {
    console.log("[RAG Sync] Initializing Ironclad Relevance Pipeline...");
    
    // FETCH ALL POOLS (Firestore + Supabase)
    const [notesSnap, affairsSnap, vaultSnap, supabaseNews] = await Promise.all([
       getDocs(collection(db, "cloud_notes")),
       getDocs(query(collection(db, "current_affairs"), orderBy("publish_date", "desc"), limit(250))),
       getDocs(query(collection(db, "cloud_notes"), orderBy("createdAt", "desc"), limit(500))),
       supabase.from('current_affairs').select('*').order('publish_date', { ascending: false }).limit(250)
    ]);

    const allMasterNotes = notesSnap.docs.map(d => ({ id: d.id, ...d.data() } as CloudNote)).filter(n => !n.isStaged);
    
    // Combine News Sources
    const firestoreNews = affairsSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    const sNews = (supabaseNews.data || []).map(d => ({
       title: d.title,
       content: d.content,
       tags: d.tags || [],
       source: d.source,
       publish_date: d.publish_date
    }));
    
    const recentAffairs = [...firestoreNews, ...sNews];
    const stagedVaultRaw = vaultSnap.docs.map(d => ({ id: d.id, ...d.data() } as CloudNote)).filter(n => n.isStaged);
    
    let purgeCount = 0;
    const sanitizedVault: CloudNote[] = [];

    // --- PHASE 1: THE EXCORCIST (PURGE JUNK) ---
    for (const vNote of stagedVaultRaw) {
       if (vNote.content?.includes("AI Extraction Offline") || vNote.content?.includes("Note: This vault resource")) {
          await deleteDoc(doc(db, "cloud_notes", vNote.id!));
          purgeCount++;
       } else {
          sanitizedVault.push(vNote);
       }
    }

    // --- PHASE 2: DEDUPLICATION ---
    const uniqueVaultMap = new Map<string, CloudNote>();
    sanitizedVault.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    sanitizedVault.forEach(v => {
       const key = v.title.toLowerCase().trim();
       if (!uniqueVaultMap.has(key)) uniqueVaultMap.set(key, v);
    });
    const finalVault = Array.from(uniqueVaultMap.values());

    // --- PHASE 3: IRONCLAD MATCHING ---
    const batch = writeBatch(db);
    let updatedCount = 0;

    for (const note of allMasterNotes) {
       if (note.disableUpdates) continue;

       const noteSubject = (note.subject || "").toLowerCase().trim();
       
       // PHASE 3.1: DYNAMIC HASHTAG NAMESPACING
       const searchNamespaces = generateDynamicHashtags(note.title, note.content || "", note.tags);

       if (searchNamespaces.length === 0 && !noteSubject) continue;

       const matchedNews: UpdatePayload[] = [];
       const matchedVault: UpdatePayload[] = [];

       // 1. SCAN NEWS (STRICTER)
       recentAffairs.forEach(m => {
          const title = (m.title || "").toLowerCase();
          const content = (m.content || "").toLowerCase();
          const tags = (m.tags || []).map((t: string) => t.toLowerCase().replace(/^#/, ''));
          
          const isKeywordMatch = isHighFidelityMatch(searchNamespaces, title, content, tags);
          
          // TAG OVERLAP (High Confidence Match)
          const hasTagOverlap = tags.some(t => searchNamespaces.includes(t));

          // Subject match: Check title OR tags for a clean whole-word match
          const isSubjectMatch = noteSubject && (
             new RegExp(`\\b${noteSubject}\\b`, 'i').test(title) ||
             tags.some(t => new RegExp(`\\b${noteSubject}\\b`, 'i').test(t))
          );

          if (isKeywordMatch || isSubjectMatch || hasTagOverlap) {
             matchedNews.push({
                title: m.title || "Global Update",
                source: `[Global News] ${m.source || "Current Affairs"}`,
                date: (m.publish_date || m.publishDate || new Date().toISOString().split('T')[0]),
                excerpt: m.content ? m.content.substring(0, 5000) : "Context synchronized.",
                imageUrl: m.imageUrl || m.fileUrl
             });
          }
       });

       // 2. SCAN VAULT (STRICTEST - NO GENERIC SUBJECT MATCH + SUBJECT ENFORCEMENT)
       finalVault.forEach(m => {
          const title = (m.title || "").toLowerCase();
          const content = (m.content || "").toLowerCase();
          const tags = (m.tags || []).map((t: string) => t.toLowerCase().replace(/^#/, ''));
          const vaultSubject = (m.subject || "").toLowerCase().trim();
          const isImage = /\.(jpg|jpeg|png|webp|gif|svg)$/i.test(m.fileUrl || "");

          // VAULT MUST HAVE KEYWORD OR TAG OVERLAP
          const isKeywordMatch = isHighFidelityMatch(searchNamespaces, title, content, tags);
          const hasTagOverlap = tags.some(t => searchNamespaces.includes(t));
          
          // STRICT SUBJECT ENFORCEMENT: If both have valid subjects, they MUST match
          const isSubjectMismatch = noteSubject && vaultSubject && 
                                  noteSubject !== vaultSubject && 
                                  !noteSubject.includes("uncategorized") && 
                                  !vaultSubject.includes("uncategorized");

           if ((isKeywordMatch || hasTagOverlap) && !isSubjectMismatch) {
              matchedVault.push({
                 title: `[Vault Data] ${m.title}`,
                 source: `[Cloud Vault] ${m.source || "User Data"}`,
                 date: m.createdAt ? new Date(m.createdAt).toISOString().split('T')[0] : "Synced",
                 excerpt: m.content || "[Empty Record]",
                 imageUrl: isImage ? m.fileUrl : undefined 
              });
           }
       });

        // Prioritize Keyword matches from Vault first, then News
        const combinedRaw = [...matchedVault, ...matchedNews];
        
        // --- PHASE 4: AI RE-RANKING & SNIPPETING ---
        // Only run AI verification if we have matches, to save on API costs/time
        const finalCombined = combinedRaw.length > 0 
           ? await verifyAndSnippetMatches(note.title, note.content, combinedRaw)
           : [];

        const syncPayload = JSON.parse(JSON.stringify({
           hasUpdates: finalCombined.length > 0,
           updatesList: finalCombined, // Show all verified high-confidence matches
           lastSyncDate: Date.now()
        }));

       batch.update(doc(db, "cloud_notes", note.id!), syncPayload);
       updatedCount++;
    }

    if (updatedCount > 0) await batch.commit();

    return NextResponse.json({ 
       success: true, 
       processed: allMasterNotes.length, 
       updated: updatedCount,
       purged: purgeCount
    });

  } catch (error: any) {
    console.error("[RAG Sync] Pipeline Crash:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
