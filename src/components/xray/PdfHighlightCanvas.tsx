import React, { useState, useMemo } from "react";
import { ExternalLink, Sparkles } from "lucide-react";
import ReactMarkdown from 'react-markdown';
import rehypeRaw from 'rehype-raw';

interface PdfHighlightCanvasProps {
  extractedText: string;
  documentTitle?: string;
  sentences?: Array<{ text: string; is_key_insight?: boolean; type?: "yellow" | "blue" | "none"; payload?: any; [key: string]: any }>;
  dictionary?: Array<{ word: string; meaning: string }>;
  yellowHighlights?: string[];
  blueHighlights?: string[];
  onSentenceClick: (sentence: any) => void;
  onWordClick: (wordObj: { word: string; meaning: string }) => void;
}

export const PdfHighlightCanvas: React.FC<PdfHighlightCanvasProps> = ({
  extractedText = "",
  documentTitle = "How can States use disaster funds for heatwaves?",
  sentences = [],
  dictionary = [],
  yellowHighlights = [],
  blueHighlights = [],
  onSentenceClick,
  onWordClick,
}) => {
  const defaultDictionary: Record<string, string> = {
    "ministry of home affairs": "The central executive ministry of India responsible for internal security, disaster management policy, and statutory calamity notifications under the DM Act 2005.",
    "lok sabha": "The lower house of India's bicameral Parliament, representing citizens directly and exercising primary authority over money bills and statutory disaster allocations.",
    "article 280": "Constitutional provision mandating the President of India to constitute a Finance Commission every 5 years for vertical and horizontal fiscal devolution.",
    "finance commission": "A constitutional body formed under Article 280 to recommend revenue distribution formulas and grants-in-aid allocations between Central and State governments.",
    "sdrf": "State Disaster Response Fund established under Section 48(1)(a) of the DM Act 2005 for immediate disaster response and relief.",
    "sdmf": "State Disaster Mitigation Fund established under Section 48(1)(c) of the DM Act 2005 for financing long-term structural disaster risk reduction projects.",
    "constitution": "The supreme constitutional law of India establishing state structures, executive powers, and statutory governance principles.",
    "national disaster management authority": "The apex statutory body for disaster management in India, headed by the Prime Minister.",
    "disaster management act": "Enacted in 2005 to provide institutional mechanisms for drawing up and monitoring implementation of disaster management plans.",
    "sixteenth finance commission": "Constituted under Article 280 to make recommendations on tax devolution and grants for 2026-2031.",
    "article 279a": "Constitutional provision establishing the GST Council with joint Union-State decision-making and weighted voting mechanisms.",
    "gst council": "A constitutional body under Article 279A responsible for setting GST rates, exemptions, and dispute resolution mechanisms.",
    "frbm act": "Fiscal Responsibility and Budget Management Act 2003 mandating fiscal deficit targets, debt caps, and statutory escape clauses.",
    "cacp": "Commission for Agricultural Costs and Prices, a statutory body recommending Minimum Support Prices (MSP) based on A2, A2+FL, and C2 cost metrics.",
    "msp": "Minimum Support Price, an agricultural price guarantee announced by the Government of India for 22 mandated crops and FRP for sugarcane.",
    "campa act": "Compensatory Afforestation Fund Act 2016 establishing National and State funds with a 90:10 devolution ratio for forest conservation.",
    "monetary policy committee": "Statutory committee constituted under Section 45ZB of the RBI Act 1934 to set policy benchmark rates for 4% +/- 2% inflation targeting.",
    "rule of law": "The legal principle that law should govern a nation, as opposed to arbitrary government decisions (A.V. Dicey).",
    "bicameralism": "A legislative system comprising two separate assemblies, chambers, or houses (e.g. Lok Sabha and Rajya Sabha in India)."
  };

  const dictionaryMap = useMemo(() => {
    const map = new Map<string, string>();
    Object.entries(defaultDictionary).forEach(([term, def]) => {
      map.set(term.toLowerCase(), def);
    });
    dictionary.forEach(item => {
      if (item.word && item.meaning) {
        map.set(item.word.toLowerCase(), item.meaning);
      }
    });
    return map;
  }, [dictionary]);

  // Clean Blue Statutory Highlight Terms (< 4 words / < 35 chars)
  const blueTermsList = useMemo(() => {
    const defaultBlue = [
      "article 280", "finance commission", "ministry of home affairs",
      "lok sabha", "rajya sabha", "sdrf", "sdmf", "state disaster response fund",
      "state disaster mitigation fund", "national disaster management authority",
      "constitution", "disaster management act", "sixteenth finance commission",
      "article 279a", "gst council", "frbm act", "cacp", "msp", "campa act",
      "monetary policy committee", "rule of law", "bicameralism"
    ];

    const stopWords = new Set(["india", "about", "author", "other", "former", "private", "limited", "printed", "edition", "rights", "reserved", "published", "http", "telegram", "targetgovtjobs"]);

    const combined = new Set([
      ...blueHighlights.map(b => b.toLowerCase()),
      ...defaultBlue
    ]);

    return Array.from(combined)
      .filter(term => term && term.length > 2 && term.length < 35 && term.split(" ").length < 4 && !stopWords.has(term.toLowerCase()))
      .slice(0, 15);
  }, [blueHighlights]);

  // Use backend provided yellow sentences. Only fallback to 20% budget if no backend highlights are provided.
  const sentenceItems = useMemo<any[]>(() => {
    if (sentences && sentences.length > 0) return sentences;
    if (extractedText) {
      const raw = extractedText.split(/(?<=[.!?])\s+/).filter(s => s.trim().length > 5);
      return raw.map(t => ({ text: t }));
    }
    return [];
  }, [sentences, extractedText]);

  const activeYellows = useMemo(() => {
    if (yellowHighlights && yellowHighlights.length > 0) return yellowHighlights;
    // Fallback logic
    const set = new Set<string>();
    sentenceItems.forEach((sObj, idx) => {
      if (sObj.is_key_insight || sObj.type === "yellow") {
        set.add(sObj.text);
      }
    });
    return Array.from(set);
  }, [yellowHighlights, sentenceItems]);

  // Pre-process markdown string to inject HTML <mark> tags
  const processedMarkdown = useMemo(() => {
    if (!extractedText) return "";
    
    // Fix glued or inline ### headings (e.g. "word### HEADING" -> "word\n\n### HEADING\n\n")
    let md = extractedText.replace(/([^\n\s])\s*#{1,6}\s*/g, '$1\n\n### ');
    // Ensure any ### in the middle of a line starts on its own paragraph
    md = md.replace(/(?<!\n)(#{1,6}\s+[^\n]+)/g, '\n\n$1\n\n');
    // Strip raw rogue consecutive # symbols that are stuck inside words (e.g. "an###" -> "an")
    md = md.replace(/#{2,}/g, '');
    // Fix hyphenated line breaks from OCR (e.g. "offi-\ncer" -> "officer")
    md = md.replace(/-\s*\n\s*/g, '');
    // Strip leading spaces to prevent markdown from rendering text as code blocks (dark boxes)
    md = md.replace(/^[ \t]+/gm, '');
    // Strip any rogue HTML <mark> tags that the AI vision model hallucinated in the OCR text
    md = md.replace(/<\/?mark[^>]*>/gi, '');
    // Strip OCR hallucinated headline markers like "--#"
    md = md.replace(/^--#\s*/gm, '');
    // Do NOT enforce markdown hard breaks (two spaces before \n) for single newlines,
    // otherwise the text will wrap early like a narrow newspaper column and waste horizontal space.
    // Standard markdown will naturally treat single \n as a space and \n\n as a paragraph.
    
    // Track seen blue terms so we only highlight first occurrence globally
    const seenBlue = new Set<string>();

    // 1. Inject Yellow Marks
    activeYellows.forEach((yh, idx) => {
      if (!yh || yh.trim().length < 5) return;
      // Make it whitespace insensitive so it matches OCR text with newlines
      const escapedYh = yh.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
      const flexibleYh = escapedYh.replace(/\s+/g, '\\s+');
      const regex = new RegExp(`(${flexibleYh})`, 'i'); // first occurrence
      md = md.replace(regex, `<mark class="yellow-insight" data-idx="${idx}">$1</mark>`);
    });

    // 2. Inject Blue Marks (only outside yellow marks)
    // Split by yellow blocks to protect them from blue replacement
    const parts = md.split(/(<mark class="yellow-insight" data-idx="\d+">[\s\S]*?<\/mark>)/);
    
    const sortedBlue = [...blueTermsList].sort((a, b) => b.length - a.length);
    const escapedBlue = sortedBlue.map(t => t.replace(/[-\/\\^$*+?.()|[\]{}]/g, "\\$&"));
    const blueRegex = escapedBlue.length > 0 ? new RegExp(`\\b(${escapedBlue.join("|")})\\b`, "gi") : null;

    const finalParts = parts.map(part => {
       if (part.startsWith("<mark")) return part; // protected yellow block
       if (!blueRegex) return part;
       
       return part.replace(blueRegex, (match) => {
           const lower = match.toLowerCase();
           let alreadySeen = false;
           for (const seen of seenBlue) {
              if (seen.includes(lower) || lower.includes(seen)) {
                  alreadySeen = true; break;
              }
           }
           if (alreadySeen) return match;
           seenBlue.add(lower);
           return `<mark class="blue-term" data-term="${match}">${match}</mark>`;
       });
    });

    return finalParts.join("");
  }, [extractedText, activeYellows, blueTermsList]);


  return (
    <div className="bg-slate-100 border border-slate-300 rounded-3xl p-4 md:p-8 shadow-sm space-y-6 animate-in fade-in duration-300">
      {/* Top Controls Switcher */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center font-black text-lg shadow-md">
            📝
          </div>
          <div>
            <h3 className="text-base font-black text-slate-900 tracking-tight">PrepAssist Markdown Reader</h3>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-3 text-xs font-bold mr-2">
            <div className="flex items-center gap-1.5 bg-sky-100 border border-sky-300 text-sky-900 px-2.5 py-1 rounded-lg">
              <span className="w-2.5 h-2.5 rounded-full bg-sky-400 border border-sky-500"></span>
              <span>Cyan: Statutory/Articles</span>
            </div>

            <div className="flex items-center gap-1.5 bg-amber-100 border border-amber-300 text-amber-900 px-2.5 py-1 rounded-lg">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400 border border-amber-500"></span>
              <span>Yellow: Key Insights</span>
            </div>
          </div>
        </div>
      </div>

      {/* MARKDOWN CANVAS */}
      <div className="bg-white border-2 border-slate-300 rounded-2xl p-6 md:p-12 shadow-lg max-w-4xl mx-auto font-sans leading-relaxed text-slate-900 text-sm md:text-base space-y-6 relative overflow-hidden">
          
          <div className="border-b-4 border-slate-900 pb-4 mb-6">
            <div className="flex items-start justify-between gap-4">
              <h1 className="text-2xl md:text-3xl font-black text-slate-950 tracking-tight leading-tight max-w-4xl">
                {documentTitle || "Document Analysis"}
              </h1>

            </div>
          </div>

          <div className="prose prose-slate prose-base max-w-none prose-headings:font-bold prose-headings:tracking-tight prose-h1:text-2xl prose-h2:text-xl prose-p:leading-relaxed prose-li:my-1 marker:text-slate-400">
            <ReactMarkdown
              rehypePlugins={[rehypeRaw]}
              components={{
                mark: ({ node, className, children, ...props }: any) => {
                  const cls = className || props.className || "";
                  
                  if (cls.includes("yellow-insight")) {
                    const idx = parseInt(props["data-idx"] || "0");
                    const yh = activeYellows[idx];
                    const sObj = sentenceItems.find(s => s.text === yh) || { text: yh };
                    return (
                      <span
                        onClick={(e) => {
                          e.stopPropagation();
                          onSentenceClick(sObj);
                        }}
                        className="bg-amber-200/80 cursor-pointer transition-colors duration-200 hover:bg-amber-300 rounded-sm inline"
                        title="Click for UPSC Mentorship X-Ray Drawer"
                      >
                        {children}
                      </span>
                    );
                  }
                  
                  if (cls.includes("blue-term")) {
                    const term = props["data-term"] || "";
                    const meaning = dictionaryMap.get(term.toLowerCase()) || `UPSC Entity: ${term} is a key statutory term.`;
                    return (
                      <span
                        onClick={(e) => {
                          e.stopPropagation();
                          onWordClick({ word: term, meaning });
                        }}
                        className="bg-sky-200 text-sky-950 border-b border-sky-400 hover:bg-sky-300 font-semibold cursor-pointer px-1 mx-0.5 rounded-xs transition-all duration-150 inline"
                        title="Click for UPSC Dictionary Definition"
                      >
                        {children}
                      </span>
                    );
                  }

                  return <mark>{children}</mark>;
                },
                a: ({ node, children, href, ...props }) => (
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sky-700 font-semibold underline mx-1 inline-flex items-center gap-0.5"
                    title={`Visit link: ${href}`}
                  >
                    {children}
                    <ExternalLink className="w-3 h-3 inline text-sky-600" />
                  </a>
                )
              }}
            >
              {processedMarkdown}
            </ReactMarkdown>
          </div>
      </div>
    </div>
  );
};
