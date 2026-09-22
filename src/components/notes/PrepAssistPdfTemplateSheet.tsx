"use client";

import React, { useRef, useMemo, useState, useLayoutEffect, useEffect } from "react";
import Image from "next/image";
import { 
  AdminNoteItem, 
  renderMarkdownWithAnchors 
} from "@/lib/notes-system";
import { 
  Sparkles, 
  Bookmark,
  Download,
  Loader2
} from "lucide-react";

import { PREPASSIST_ICON_DATA } from "./prepassist-icon-data";

/**
 * Robust Client-Side Page Rasterizer
 * Fetches and inlines external images as base64 Data URLs via the internal proxy route,
 * then rasterizes via html-to-image without canvas tainting or CORS SecurityErrors.
 */
async function rasterizePageToDataUrl(pageEl: HTMLElement): Promise<string> {
  const transparentPixel =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAZdEVYdFNvZnR3YXJlAEFkb2JlIEltYWdlUmVhZHlxyWU8AAAAElEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

  // 1. Temporarily inline any external images on the live DOM as base64 Data URLs to prevent CORS/tainting
  const liveImages = Array.from(pageEl.querySelectorAll("img"));
  const originalSources = new Map<HTMLImageElement, string>();

  await Promise.all(
    liveImages.map(async (img) => {
      const src = img.getAttribute("src") || img.src;
      if (src && !src.startsWith("data:")) {
        originalSources.set(img, src);
        try {
          // Use internal proxy to fetch base64 data url cleanly
          const proxyUrl = `/api/proxy-image?format=base64&url=${encodeURIComponent(src)}`;
          const res = await fetch(proxyUrl);
          if (res.ok) {
            const data = await res.json();
            if (data?.base64) {
              img.src = data.base64;
              if (img.decode) {
                await img.decode().catch(() => {});
              }
            }
          }
        } catch (err) {
          console.warn("Could not inline image via proxy:", src, err);
        }
      }
    })
  );

  try {
    const { toJpeg } = await import("html-to-image");
    const dataUrl = await toJpeg(pageEl, {
      quality: 0.95,
      pixelRatio: 2,
      backgroundColor: "#ffffff",
      fontEmbedCSS: "",
      skipFonts: true,
      cacheBust: false,
      imagePlaceholder: transparentPixel,
      filter: (node) => {
        const tag = node?.nodeName?.toLowerCase();
        return tag !== "video" && tag !== "iframe" && tag !== "audio";
      },
    });

    if (dataUrl && dataUrl.startsWith("data:image")) {
      return dataUrl;
    }
  } catch (err) {
    console.warn("Primary rasterizer encountered an issue:", err);
  } finally {
    // Restore live DOM image sources
    originalSources.forEach((src, img) => {
      img.src = src;
    });
  }

  return transparentPixel;
}

/**
 * Direct Client-Side PDF Generation & Download Engine
 * Converts authentic on-screen A4 sheet pages to a crisp, high-DPI downloadable PDF file.
 * Automatically embeds interactive clickable hyperlinks for all URLs on each page.
 */
export async function downloadNoteAsPdf(note: AdminNoteItem): Promise<void> {
  if (typeof window === "undefined") return;

  const { jsPDF } = await import("jspdf");

  const pageElements = Array.from(
    document.querySelectorAll(".prepassist-pdf-page")
  ) as HTMLElement[];

  if (!pageElements.length) {
    console.error("No printable note page elements found in DOM");
    return;
  }

  // Initialize PDF in A4 portrait mode (210mm x 297mm)
  const pdf = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
    compress: true,
  });

  const pdfWidth = 210;
  const pdfHeight = 297;
  const a4Ratio = 297 / 210; // 1.4142857

  let isFirstPdfPage = true;

  for (let i = 0; i < pageElements.length; i++) {
    const pageEl = pageElements[i];
    const pageRect = pageEl.getBoundingClientRect();

    // High-resolution rasterization with inlined base64 images
    const imgData = await rasterizePageToDataUrl(pageEl);

    // Measure natural dimensions
    const img = new (window.Image || Image)();
    img.src = imgData;
    await new Promise<void>((resolve) => {
      if (img.complete) {
        resolve();
      } else {
        img.onload = () => resolve();
        img.onerror = () => resolve();
      }
    });

    const canvasWidth = img.naturalWidth || img.width || 1588;
    const canvasHeight = img.naturalHeight || img.height || 2246;
    const singlePageHeightPx = Math.floor(canvasWidth * a4Ratio);

    // If canvas fits neatly within 1 A4 page (tolerance of 5px for rounding)
    if (canvasHeight <= singlePageHeightPx + 5) {
      if (!isFirstPdfPage) {
        pdf.addPage("a4", "portrait");
      }
      pdf.addImage(imgData, "JPEG", 0, 0, pdfWidth, pdfHeight, undefined, "FAST");

      // Annotate clickable hyperlinks for all <a> elements on this page
      const anchorElements = Array.from(pageEl.querySelectorAll("a[href]")) as HTMLAnchorElement[];
      for (const a of anchorElements) {
        const href = a.getAttribute("href") || a.href;
        if (!href || href.startsWith("#") || href.startsWith("javascript:")) continue;

        const aRect = a.getBoundingClientRect();
        if (aRect.width > 0 && aRect.height > 0 && pageRect.width > 0 && pageRect.height > 0) {
          const relLeftMm = ((aRect.left - pageRect.left) / pageRect.width) * pdfWidth;
          const relTopMm = ((aRect.top - pageRect.top) / pageRect.height) * pdfHeight;
          const relWidthMm = (aRect.width / pageRect.width) * pdfWidth;
          const relHeightMm = (aRect.height / pageRect.height) * pdfHeight;

          pdf.link(relLeftMm, relTopMm, relWidthMm, relHeightMm, { url: href });
        }
      }

      isFirstPdfPage = false;
    } else {
      // If element is taller than 1 A4 page, slice it into discrete A4 pages
      const totalSlices = Math.ceil(canvasHeight / singlePageHeightPx);

      const masterCanvas = document.createElement("canvas");
      masterCanvas.width = canvasWidth;
      masterCanvas.height = canvasHeight;
      const masterCtx = masterCanvas.getContext("2d");

      if (masterCtx) {
        masterCtx.drawImage(img, 0, 0);

        for (let s = 0; s < totalSlices; s++) {
          const sliceY = s * singlePageHeightPx;
          const currentSliceHeightPx = Math.min(singlePageHeightPx, canvasHeight - sliceY);

          const sliceCanvas = document.createElement("canvas");
          sliceCanvas.width = canvasWidth;
          sliceCanvas.height = singlePageHeightPx;
          const ctx = sliceCanvas.getContext("2d");

          if (ctx) {
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, canvasWidth, singlePageHeightPx);
            ctx.drawImage(
              masterCanvas,
              0,
              sliceY,
              canvasWidth,
              currentSliceHeightPx,
              0,
              0,
              canvasWidth,
              currentSliceHeightPx
            );

            const sliceData = sliceCanvas.toDataURL("image/jpeg", 0.95);
            if (!isFirstPdfPage) {
              pdf.addPage("a4", "portrait");
            }
            pdf.addImage(sliceData, "JPEG", 0, 0, pdfWidth, pdfHeight, undefined, "FAST");

            // Annotate clickable hyperlinks for all <a> elements on this slice
            const anchorElements = Array.from(pageEl.querySelectorAll("a[href]")) as HTMLAnchorElement[];
            for (const a of anchorElements) {
              const href = a.getAttribute("href") || a.href;
              if (!href || href.startsWith("#") || href.startsWith("javascript:")) continue;

              const aRect = a.getBoundingClientRect();
              if (aRect.width > 0 && aRect.height > 0 && pageRect.width > 0 && pageRect.height > 0) {
                const relLeftMm = ((aRect.left - pageRect.left) / pageRect.width) * pdfWidth;
                const relTopMm = ((aRect.top - pageRect.top) / pageRect.height) * pdfHeight;
                const relWidthMm = (aRect.width / pageRect.width) * pdfWidth;
                const relHeightMm = (aRect.height / pageRect.height) * pdfHeight;

                pdf.link(relLeftMm, relTopMm, relWidthMm, relHeightMm, { url: href });
              }
            }

            isFirstPdfPage = false;
          }
        }
      }
    }
  }

  const safeTitle = (note.title || "PrepAssist_Study_Note")
    .replace(/[^a-zA-Z0-9_\-]/g, "_")
    .replace(/_+/g, "_")
    .substring(0, 60);

  // Directly trigger client-side download of the compiled PDF file
  pdf.save(`${safeTitle}_PrepAssist.pdf`);
}

interface PrepAssistPdfTemplateSheetProps {
  note: AdminNoteItem;
  fontSize?: "sm" | "base" | "lg" | "xl";
  isHelpful?: boolean | null;
  onHelpfulToggle?: (helpful: boolean) => void;
  onScrollToTop?: () => void;
  showToolbar?: boolean;
}

interface AtomItem {
  id: number;
  type: string; // 'sentence' | 'h1'..'h6' | 'image' | 'table' | 'blockquote' | 'ul' | 'ol' | 'hr'
  pId?: number;
  sIdx?: number;
  text?: string;
  html?: string;
  estHeight?: number;
}

/**
 * Prepares annotated HTML where sentences inside paragraphs are wrapped in measurable spans,
 * and block elements have data-atom-id attributes for exact DOM measurement.
 */
function prepareAnnotatedHtml(rawHtml: string): { atoms: AtomItem[]; annotatedHtml: string } {
  if (!rawHtml || !rawHtml.trim()) return { atoms: [], annotatedHtml: "" };

  const htmlWithAnchors = renderMarkdownWithAnchors(rawHtml);
  let html = htmlWithAnchors.replace(/&nbsp;|&#160;/gi, " ");
  html = html.replace(/<p[^>]*>\s*(?:&nbsp;|\s)*<\/p>/gi, "");

  const blockRegex = /(<(h[1-6]|p|ul|ol|blockquote|table|pre|figure|hr|img|div)[\s\S]*?(?:<\/\2>|\/>))/gi;
  const rawBlocks: { type: string; raw: string }[] = [];
  let match: RegExpExecArray | null;
  let lastIndex = 0;

  while ((match = blockRegex.exec(html)) !== null) {
    if (match.index > lastIndex) {
      const inter = html.slice(lastIndex, match.index).trim();
      if (inter && inter !== "<p></p>") {
        rawBlocks.push({ type: "p", raw: `<p>${inter}</p>` });
      }
    }
    const tag = match[2].toLowerCase();
    rawBlocks.push({ type: tag, raw: match[0] });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < html.length) {
    const trailing = html.slice(lastIndex).trim();
    if (trailing && trailing !== "<p></p>") {
      rawBlocks.push({ type: "p", raw: `<p>${trailing}</p>` });
    }
  }

  let atomId = 0;
  let pId = 0;
  const atoms: AtomItem[] = [];
  const annotatedParts: string[] = [];

  for (const blk of rawBlocks) {
    if (blk.type === "p") {
      pId++;
      if (/<img[\s\S]*?>/i.test(blk.raw)) {
        const imgRegex = /<img\s+([^>]+)>/gi;
        let imgMatch: RegExpExecArray | null;
        while ((imgMatch = imgRegex.exec(blk.raw)) !== null) {
          const srcMatch = imgMatch[1].match(/src=["']([^"']+)["']/i);
          const altMatch = imgMatch[1].match(/alt=["']([^"']*)["']/i);
          const src = srcMatch ? srcMatch[1] : "";
          const alt = altMatch && altMatch[1] ? altMatch[1] : "";
          if (src) {
            const id = ++atomId;
            const figureHtml = `<figure class="my-2.5 text-center not-prose"><img src="${src}" alt="${alt}" class="rounded-xl max-w-full mx-auto border border-slate-200 shadow-xs object-contain max-h-[190px] bg-white" style="max-height: 190px;" loading="eager" />${alt ? `<figcaption class="mt-1 text-xs text-slate-500 font-medium">${alt}</figcaption>` : ""}</figure>`;
            atoms.push({ id, type: "image", html: figureHtml, estHeight: 200 });
            annotatedParts.push(`<div data-atom-id="${id}">${figureHtml}</div>`);
          }
        }
        continue;
      }

      const innerHtml = blk.raw.replace(/^<p[\s\S]*?>/i, "").replace(/<\/p>$/i, "").trim();
      if (!innerHtml) continue;

      const sentences = innerHtml.split(/(?<=[.!?])\s+(?=[A-Z0-9<"'])/);
      const spanParts: string[] = [];

      sentences.forEach((s, sIdx) => {
        const trimmed = s.trim();
        if (trimmed) {
          const id = ++atomId;
          const textLen = trimmed.replace(/<[^>]+>/g, "").length;
          const estH = Math.max(1, Math.ceil(textLen / 92)) * 22;
          atoms.push({
            id,
            pId,
            sIdx,
            type: "sentence",
            text: trimmed,
            estHeight: estH,
          });
          spanParts.push(`<span data-atom-id="${id}" data-pid="${pId}">${trimmed} </span>`);
        }
      });

      if (spanParts.length > 0) {
        annotatedParts.push(`<p data-pid="${pId}">${spanParts.join("")}</p>`);
      }
    } else {
      const id = ++atomId;
      const textLen = blk.raw.replace(/<[^>]+>/g, "").length;
      let estH = 40;
      if (blk.type === "h1" || blk.type === "h2") estH = 50;
      if (blk.type === "h3" || blk.type === "h4") estH = 40;
      if (blk.type === "table" || blk.type === "figure") estH = 210;
      atoms.push({ id, type: blk.type, html: blk.raw, estHeight: estH });
      annotatedParts.push(`<div data-atom-id="${id}">${blk.raw}</div>`);
    }
  }

  return { atoms, annotatedHtml: annotatedParts.join("\n") };
}

/**
 * Reconstructs a list of atoms on a page into clean, valid semantic HTML.
 * Merges contiguous sentences from the same paragraph into a single <p> tag.
 */
function reconstructPageHtml(atoms: AtomItem[]): string {
  const output: string[] = [];
  let currentParagraph: { pId: number; spans: string[] } | null = null;

  for (const atom of atoms) {
    if (atom.type === "sentence" && atom.pId !== undefined) {
      if (currentParagraph && currentParagraph.pId === atom.pId) {
        currentParagraph.spans.push(atom.text || "");
      } else {
        if (currentParagraph) {
          output.push(`<p>${currentParagraph.spans.join(" ")}</p>`);
        }
        currentParagraph = { pId: atom.pId, spans: [atom.text || ""] };
      }
    } else {
      if (currentParagraph) {
        output.push(`<p>${currentParagraph.spans.join(" ")}</p>`);
        currentParagraph = null;
      }
      output.push(atom.html || "");
    }
  }

  if (currentParagraph) {
    output.push(`<p>${currentParagraph.spans.join(" ")}</p>`);
  }

  return output.join("\n");
}

/**
 * Initial fast static fallback paginator for SSR / Hydration.
 */
function staticInitialPaginate(
  atoms: AtomItem[],
  briefingHeightEst: number
): string[] {
  if (!atoms.length) return [""];

  const SAFE_BUDGET = 740;
  const page1Capacity = Math.max(160, SAFE_BUDGET - briefingHeightEst);

  const pages: string[] = [];
  let currentPageAtoms: AtomItem[] = [];
  let currentH = 0;
  let isPage1 = true;

  for (let i = 0; i < atoms.length; i++) {
    const atom = atoms[i];
    const budget = isPage1 ? page1Capacity : SAFE_BUDGET;
    const atomH = atom.estHeight || 25;

    if (currentH + atomH > budget && currentPageAtoms.length > 0) {
      const last = currentPageAtoms[currentPageAtoms.length - 1];
      if (last.type && /^h[1-6]$/.test(last.type)) {
        currentPageAtoms.pop();
        pages.push(reconstructPageHtml(currentPageAtoms));
        currentPageAtoms = [last, atom];
        currentH = (last.estHeight || 40) + atomH;
      } else {
        pages.push(reconstructPageHtml(currentPageAtoms));
        currentPageAtoms = [atom];
        currentH = atomH;
      }
      isPage1 = false;
    } else {
      currentPageAtoms.push(atom);
      currentH += atomH;
    }
  }

  if (currentPageAtoms.length > 0) {
    pages.push(reconstructPageHtml(currentPageAtoms));
  }

  return pages.length > 0 ? pages : [""];
}

export default function PrepAssistPdfTemplateSheet({
  note,
  fontSize = "base",
  isHelpful = null,
  onHelpfulToggle,
  onScrollToTop,
  showToolbar = true,
}: PrepAssistPdfTemplateSheetProps) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const measureContainerRef = useRef<HTMLDivElement>(null);
  const measureBriefingRef = useRef<HTMLDivElement>(null);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [containerWidth, setContainerWidth] = useState<number>(794);

  // Font size mapping for typography
  const fontSizeClasses = {
    sm: "text-xs md:text-sm prose-p:text-xs md:prose-p:text-sm prose-li:text-xs md:prose-li:text-sm",
    base: "text-sm md:text-[15px] prose-p:text-sm md:prose-p:text-[15px] prose-li:text-sm md:prose-li:text-[15px]",
    lg: "text-base md:text-lg prose-p:text-base md:prose-p:text-lg prose-li:text-base md:prose-li:text-lg",
    xl: "text-lg md:text-xl prose-p:text-lg md:prose-p:text-xl prose-li:text-lg md:prose-li:text-xl",
  };

  const hasSynopsis = Boolean(note.description);
  const hasTakeaways = Boolean(note.keyTakeaways && note.keyTakeaways.length > 0);

  // Prepare annotated HTML and atom models
  const { atoms, annotatedHtml } = useMemo(() => {
    return prepareAnnotatedHtml(
      note.content || `<h2>${note.title}</h2><p>${note.description || "Comprehensive UPSC study notes curated for aspirants."}</p>`
    );
  }, [note.content, note.title, note.description]);

  // Initial SSR/Hydration state
  const [pages, setPages] = useState<string[]>(() => {
    const briefingEst = hasSynopsis && hasTakeaways ? 220 : hasSynopsis || hasTakeaways ? 140 : 80;
    return staticInitialPaginate(atoms, briefingEst);
  });

  // Dynamic DOM Measurement in Browser Layout Phase
  const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

  useIsomorphicLayoutEffect(() => {
    const runMeasurement = () => {
      if (!measureContainerRef.current) return;

      // Sync measurement width with live container width
      let activeWidth = 794;
      if (sheetRef.current) {
        const measuredW = sheetRef.current.getBoundingClientRect().width;
        if (measuredW > 300) {
          activeWidth = measuredW;
          setContainerWidth(measuredW);
        }
      }

      // 1. Measure Page 1 Briefing Header exact pixel height
      let briefingHeight = 0;
      if (measureBriefingRef.current) {
        briefingHeight = measureBriefingRef.current.getBoundingClientRect().height || 0;
      }

      const articleEl = measureContainerRef.current.querySelector("article");
      if (!articleEl) return;

      const containerRect = articleEl.getBoundingClientRect();
      const atomEls = Array.from(articleEl.querySelectorAll("[data-atom-id]")) as HTMLElement[];
      if (atomEls.length === 0) return;

      // Measured Atom Metrics
      const atomMetrics = new Map<number, { top: number; bottom: number; height: number }>();
      atomEls.forEach((el) => {
        const id = Number(el.getAttribute("data-atom-id"));
        const rect = el.getBoundingClientRect();
        const top = rect.top - containerRect.top;
        const bottom = rect.bottom - containerRect.top;
        atomMetrics.set(id, { top, bottom, height: Math.max(15, bottom - top) });
      });

      // Calibrated Safe Content Limits:
      // Total A4 Sheet Height: 1123px
      // Header (56px) + Footer (64px) + Top/Bottom Padding (56px) = 176px fixed overhead
      // Pure usable height = 947px
      // Safe subsequent capacity: 750px (guarantees a 197px safety cushion above footer with ZERO collision)
      const SAFE_SUBSEQUENT_CAPACITY = 750;
      const page1Capacity = Math.max(160, SAFE_SUBSEQUENT_CAPACITY - briefingHeight);

      const measuredPages: string[] = [];
      let currentPageAtoms: AtomItem[] = [];
      let pageStartTop = 0;
      let isFirstPage = true;

      for (let i = 0; i < atoms.length; i++) {
        const atom = atoms[i];
        const metric = atomMetrics.get(atom.id);
        const atomTop = metric ? metric.top : (pageStartTop + (atom.estHeight || 25));
        const atomBottom = metric ? metric.bottom : (atomTop + (atom.estHeight || 25));

        const relativeHeight = atomBottom - pageStartTop;
        const targetCapacity = isFirstPage ? page1Capacity : SAFE_SUBSEQUENT_CAPACITY;

        if (relativeHeight > targetCapacity && currentPageAtoms.length > 0) {
          const last = currentPageAtoms[currentPageAtoms.length - 1];
          if (last.type && /^h[1-6]$/.test(last.type)) {
            currentPageAtoms.pop();
            measuredPages.push(reconstructPageHtml(currentPageAtoms));
            currentPageAtoms = [last, atom];
            const lastMetric = atomMetrics.get(last.id);
            pageStartTop = lastMetric ? lastMetric.top : atomTop;
          } else {
            measuredPages.push(reconstructPageHtml(currentPageAtoms));
            currentPageAtoms = [atom];
            pageStartTop = atomTop;
          }
          isFirstPage = false;
        } else {
          currentPageAtoms.push(atom);
        }
      }

      if (currentPageAtoms.length > 0) {
        measuredPages.push(reconstructPageHtml(currentPageAtoms));
      }

      if (measuredPages.length > 0) {
        setPages(measuredPages);
      }
    };

    runMeasurement();

    window.addEventListener("resize", runMeasurement);
    return () => window.removeEventListener("resize", runMeasurement);
  }, [atoms, fontSize, hasSynopsis, hasTakeaways]);

  const handleDownload = async () => {
    if (isGeneratingPdf) return;
    setIsGeneratingPdf(true);
    try {
      await downloadNoteAsPdf(note);
    } catch (err) {
      console.error("Direct PDF download failed:", err);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  return (
    <div className="space-y-6 sm:space-y-8 max-w-[794px] mx-auto w-full">
      {/* HIDDEN OFFSCREEN DOM MEASUREMENT SANDBOX */}
      <div 
        ref={measureContainerRef}
        style={{ width: `${containerWidth}px` }}
        className="fixed -left-[9999px] top-0 pointer-events-none opacity-0 select-none overflow-hidden z-[-100]"
        aria-hidden="true"
      >
        <div ref={measureBriefingRef} className="p-4 xs:p-5 sm:p-7 md:p-8 space-y-2.5 sm:space-y-3 pb-1">
          <div className="space-y-1.5 pb-2 border-b-2 border-slate-900">
            <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
              <span className="text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-[#FF7700]">
                {note.subject}
              </span>
              <span className="text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-[#0055FF]">
                UPSC Prelims & Mains Standard
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl md:text-3xl font-black text-slate-950 tracking-tight leading-snug">
              {note.title}
            </h1>
            {note.description && (
              <div className="mt-2 p-2.5 sm:p-3 rounded-xl bg-gradient-to-r from-amber-50/70 via-slate-50/50 to-blue-50/50 border-l-4 border-l-[#FF9900] border-y border-r border-slate-200 text-slate-800 space-y-1">
                <p className="text-xs sm:text-[13px] text-slate-700 leading-relaxed font-medium">
                  {note.description}
                </p>
              </div>
            )}
          </div>
          {note.keyTakeaways && note.keyTakeaways.length > 0 && (
            <div className="rounded-xl p-2.5 sm:p-3 border border-amber-300 space-y-1.5">
              <ul className="space-y-1 sm:space-y-1.5">
                {note.keyTakeaways.map((point, idx) => (
                  <li key={idx} className="text-xs sm:text-[13px] font-medium text-slate-800 leading-relaxed">{point}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="p-4 xs:p-5 sm:p-7 md:p-8 pb-6">
          <article 
            className={`prose prose-slate max-w-none break-words [overflow-wrap:anywhere] ${fontSizeClasses[fontSize]}
              prose-headings:text-slate-900 
              prose-headings:font-black 
              prose-headings:tracking-tight
              prose-headings:break-words
              prose-h1:text-lg sm:prose-h1:text-xl md:prose-h1:text-2xl prose-h1:border-b prose-h1:border-slate-200 prose-h1:pb-1.5 prose-h1:mt-2.5 prose-h1:mb-1.5
              prose-h2:text-base sm:prose-h2:text-lg md:prose-h2:text-xl prose-h2:font-extrabold prose-h2:text-slate-900 prose-h2:border-b prose-h2:border-slate-200 prose-h2:pb-1 prose-h2:mt-2.5 prose-h2:mb-1.5
              prose-h3:text-sm sm:prose-h3:text-base md:prose-h3:text-lg prose-h3:font-bold prose-h3:text-slate-800 prose-h3:mt-2 prose-h3:mb-1
              prose-p:text-slate-800 prose-p:leading-relaxed prose-p:font-normal prose-p:my-1 sm:prose-p:my-1.5 prose-p:break-words
              prose-strong:text-slate-950 prose-strong:font-bold
              prose-ul:text-slate-800 prose-ul:my-1.5 prose-li:leading-relaxed marker:text-[#FF9900] prose-li:break-words
              prose-blockquote:border-l-4 prose-blockquote:border-[#FF9900] prose-blockquote:bg-amber-50/60 prose-blockquote:py-1.5 prose-blockquote:px-3 sm:prose-blockquote:px-4 prose-blockquote:rounded-r-xl prose-blockquote:text-slate-800 prose-blockquote:not-italic prose-blockquote:my-2 prose-blockquote:border-y-0 prose-blockquote:border-r-0 prose-blockquote:break-words
              prose-table:border-collapse prose-th:bg-slate-900 prose-th:text-white prose-th:p-2 prose-td:p-2 prose-td:border-t prose-td:border-slate-200 prose-tr:even:bg-slate-50/70
              prose-a:text-[#0066FF] hover:prose-a:text-[#0052CC] prose-a:font-semibold prose-a:underline prose-a:break-all cursor-pointer
            `}
            dangerouslySetInnerHTML={{ __html: annotatedHtml }}
          />
        </div>
      </div>

      {/* Interactive Sheet Action Bar (Screen Only) */}
      {showToolbar && (
        <div className="no-print bg-slate-900/90 backdrop-blur-md rounded-2xl p-3 px-4 border border-slate-800 shadow-md flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-slate-300 font-medium">
            <span className="w-2.5 h-2.5 rounded-full bg-[#FF9900] shadow-xs" />
            <span className="w-2.5 h-2.5 rounded-full bg-[#0066FF] shadow-xs -ml-1.5" />
            <span className="font-bold text-white">PrepAssist Official PDF Compendium</span>
            <span className="text-slate-500 hidden sm:inline">• {pages.length} {pages.length === 1 ? "Page" : "Pages"}</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownload}
              disabled={isGeneratingPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-[#FF9900] to-[#FF7700] hover:from-[#FFaa00] hover:to-[#FF8800] disabled:opacity-75 text-slate-950 font-black text-xs transition shadow-md shadow-amber-500/20 cursor-pointer"
              title="Download this note as a clean official PDF document"
            >
              {isGeneratingPdf ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Generating PDF...</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" />
                  <span>Download PDF</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* PAGINATED AUTHENTIC DOCUMENT SHEETS STACK */}
      <div ref={sheetRef} className="space-y-8 sm:space-y-12 flex flex-col items-center">
        {pages.map((pageContent, pageIndex) => {
          const pageNumber = pageIndex + 1;
          const isFirstPage = pageIndex === 0;

          return (
            <div 
              key={pageIndex}
              id={pageIndex === 0 ? "prepassist-printable-document" : `prepassist-printable-document-page-${pageNumber}`}
              className="prepassist-pdf-page bg-white text-slate-900 rounded-xl sm:rounded-2xl border border-slate-300 shadow-[0_15px_45px_-10px_rgba(0,0,0,0.2)] sm:shadow-[0_25px_60px_-15px_rgba(0,0,0,0.25)] overflow-hidden relative font-sans flex flex-col justify-between w-full max-w-[794px] min-h-[1123px] max-h-[1123px]"
            >
              {/* OFFICIAL PAPER WATERMARK */}
              <div 
                className="prepassist-watermark absolute inset-0 pointer-events-none select-none flex items-center justify-center z-0 overflow-hidden"
                style={{ opacity: 0.12 }}
                aria-hidden="true"
              >
                <Image
                  src={PREPASSIST_ICON_DATA}
                  alt="PrepAssist Watermark Icon"
                  width={420}
                  height={420}
                  className="object-contain w-[220px] xs:w-[280px] sm:w-[420px] h-auto max-w-[75vw]"
                  priority={isFirstPage}
                  unoptimized
                />
              </div>

              {/* 1. PAGE HEADER: UNIFIED SOLID DUAL-TONE BANNER */}
              <header className="relative z-10 w-full overflow-hidden shadow-sm shrink-0">
                <div className="absolute inset-0 w-full h-full bg-gradient-to-r from-[#0055FF] via-[#0066FF] to-[#0088FF]" aria-hidden="true">
                  <div 
                    className="h-full w-[52%] sm:w-[50%] md:w-[48%] bg-gradient-to-r from-[#FF7700] via-[#FF9900] to-[#FFAA00]" 
                    style={{ clipPath: "polygon(0 0, 100% 0, calc(100% - 12px) 100%, 0 100%)" }}
                  />
                </div>

                <div className="relative z-10 py-2.5 px-2.5 xs:px-3 sm:py-3.5 sm:px-6 md:px-8 flex flex-row items-center justify-between gap-2 sm:gap-4">
                  <div className="flex items-center gap-1.5 xs:gap-2 sm:gap-3.5 min-w-0">
                    <div className="shrink-0 p-1 sm:p-1.5 rounded-lg sm:rounded-xl bg-white shadow-md flex items-center justify-center">
                      <Image
                        src={PREPASSIST_ICON_DATA}
                        alt="PrepAssist Emblem"
                        width={38}
                        height={38}
                        className="w-5 h-5 xs:w-6 xs:h-6 sm:w-8 sm:h-8 md:w-9 md:h-9 object-contain"
                        priority={isFirstPage}
                        unoptimized
                      />
                    </div>

                    <div className="min-w-0">
                      <h2 className="text-sm xs:text-base sm:text-xl md:text-2xl font-black text-slate-950 tracking-tight leading-none truncate">
                        PrepAssist
                      </h2>
                      <p className="text-[6.5px] xs:text-[7.5px] sm:text-[9.5px] md:text-[10px] font-black tracking-[0.08em] xs:tracking-[0.14em] sm:tracking-[0.2em] text-slate-900/85 uppercase mt-0.5 whitespace-nowrap">
                        AI Mentor For Your Preparation
                      </p>
                    </div>
                  </div>

                  {note.badge && (
                    <div className="flex items-center justify-end shrink-0 pl-1">
                      <span className="inline-flex items-center gap-0.5 sm:gap-1 text-[8px] xs:text-[9px] sm:text-[10.5px] md:text-[11px] font-black uppercase tracking-tight xs:tracking-normal sm:tracking-wider text-white whitespace-nowrap text-right">
                        ★ {note.badge}
                      </span>
                    </div>
                  )}
                </div>
              </header>

              {/* 2. DOCUMENT BODY SHEET CANVAS */}
              <div className="p-4 xs:p-5 sm:p-7 md:p-8 pb-6 space-y-2.5 relative z-10 flex-1 min-h-0 overflow-hidden flex flex-col justify-start">
                {isFirstPage && (
                  <div className="space-y-2.5 sm:space-y-3 pb-1">
                    <div className="space-y-1.5 pb-2 border-b-2 border-slate-900">
                      <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
                        <span className="text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-[#FF7700]">
                          {note.subject}
                        </span>
                        <span className="text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-[#0055FF]">
                          UPSC Prelims & Mains Standard
                        </span>
                      </div>

                      <h1 className="text-xl sm:text-2xl md:text-3xl font-black text-slate-950 tracking-tight leading-snug">
                        {note.title}
                      </h1>

                      {note.description && (
                        <div className="mt-2 p-2.5 sm:p-3 rounded-xl bg-gradient-to-r from-amber-50/70 via-slate-50/50 to-blue-50/50 border-l-4 border-l-[#FF9900] border-y border-r border-slate-200 text-slate-800 space-y-1">
                          <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-[#9A3412]">
                            <Bookmark className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#EA580C]" />
                            <span>Executive Synopsis & Syllabus Linkage</span>
                          </div>
                          <p className="text-xs sm:text-[13px] text-slate-700 leading-relaxed font-medium">
                            {note.description}
                          </p>
                        </div>
                      )}
                    </div>

                    {note.keyTakeaways && note.keyTakeaways.length > 0 && (
                      <div className="rounded-xl p-2.5 sm:p-3 bg-gradient-to-br from-amber-50/80 via-white to-blue-50/50 border border-amber-300 shadow-xs space-y-1.5">
                        <div className="flex items-center gap-2 text-[#9A3412] font-black text-[10.5px] sm:text-xs uppercase tracking-wider">
                          <Sparkles className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#EA580C] stroke-[2.5]" />
                          <span>PrepAssist High-Yield Key Takeaways (UPSC Focus)</span>
                        </div>
                        <ul className="space-y-1 sm:space-y-1.5">
                          {note.keyTakeaways.map((point, idx) => (
                            <li key={idx} className="flex items-start gap-2 text-xs sm:text-[13px] font-medium text-slate-800 leading-relaxed">
                              <span className="w-4 h-4 sm:w-4.5 sm:h-4.5 rounded-md bg-[#FF9900] text-slate-950 font-black text-[9px] flex items-center justify-center shrink-0 mt-0.5 shadow-xs">
                                {idx + 1}
                              </span>
                              <span>{point}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {/* Page Content Slice */}
                <article 
                  className={`prose prose-slate max-w-none break-words [overflow-wrap:anywhere] ${fontSizeClasses[fontSize]}
                    prose-headings:text-slate-900 
                    prose-headings:font-black 
                    prose-headings:tracking-tight
                    prose-headings:break-words
                    prose-h1:text-lg sm:prose-h1:text-xl md:prose-h1:text-2xl prose-h1:border-b prose-h1:border-slate-200 prose-h1:pb-1.5 prose-h1:mt-2.5 prose-h1:mb-1.5
                    prose-h2:text-base sm:prose-h2:text-lg md:prose-h2:text-xl prose-h2:font-extrabold prose-h2:text-slate-900 prose-h2:border-b prose-h2:border-slate-200 prose-h2:pb-1 prose-h2:mt-2.5 prose-h2:mb-1.5
                    prose-h3:text-sm sm:prose-h3:text-base md:prose-h3:text-lg prose-h3:font-bold prose-h3:text-slate-800 prose-h3:mt-2 prose-h3:mb-1
                    prose-p:text-slate-800 prose-p:leading-relaxed prose-p:font-normal prose-p:my-1 sm:prose-p:my-1.5 prose-p:break-words
                    prose-strong:text-slate-950 prose-strong:font-bold
                    prose-ul:text-slate-800 prose-ul:my-1.5 prose-li:leading-relaxed marker:text-[#FF9900] prose-li:break-words
                    prose-blockquote:border-l-4 prose-blockquote:border-[#FF9900] prose-blockquote:bg-amber-50/60 prose-blockquote:py-1.5 prose-blockquote:px-3 sm:prose-blockquote:px-4 prose-blockquote:rounded-r-xl prose-blockquote:text-slate-800 prose-blockquote:not-italic prose-blockquote:my-2 prose-blockquote:border-y-0 prose-blockquote:border-r-0 prose-blockquote:break-words
                    prose-table:border-collapse prose-th:bg-slate-900 prose-th:text-white prose-th:p-2 prose-td:p-2 prose-td:border-t prose-td:border-slate-200 prose-tr:even:bg-slate-50/70
                    prose-a:text-[#0066FF] hover:prose-a:text-[#0052CC] prose-a:font-semibold prose-a:underline prose-a:break-all cursor-pointer
                  `}
                  dangerouslySetInnerHTML={{ __html: pageContent }}
                />
              </div>

              {/* 3. PAGE FOOTER WITH AUTHENTIC PAGE NUMBERING */}
              <div className="shrink-0 relative z-20 mt-auto bg-slate-50 border-t border-slate-200">
                <footer className="p-3 sm:p-3.5 text-slate-600 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2 text-center sm:text-left">
                    <div className="flex items-center justify-center sm:justify-start gap-2">
                      <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-white border border-slate-200 flex items-center justify-center p-1 shadow-2xs shrink-0">
                        <Image
                          src={PREPASSIST_ICON_DATA}
                          alt="PrepAssist Emblem"
                          width={24}
                          height={24}
                          className="w-full h-full object-contain"
                          unoptimized
                        />
                      </div>
                      <div>
                        <p className="font-black text-slate-900 text-[9.5px] sm:text-[10.5px] leading-tight">
                          PrepAssist Intelligence Systems
                        </p>
                        <p className="text-[8px] sm:text-[9px] text-slate-500 font-medium">
                          Academic Research & Civil Services Directorate
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-center text-center">
                      <span className="inline-block px-3 py-0.5 rounded-full bg-slate-200/80 text-slate-800 font-black tracking-wider uppercase text-[8px] sm:text-[9px]">
                        PAGE {pageNumber} OF {pages.length}
                      </span>
                    </div>

                    <div className="flex flex-col items-center sm:items-end justify-center text-center sm:text-right">
                      <a
                        href="https://www.prepassist.in"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[10.5px] font-black text-[#0066FF] hover:underline cursor-pointer"
                      >
                        <span>www.prepassist.in</span>
                      </a>
                      <p className="text-[8px] sm:text-[9px] text-slate-500 font-mono">
                        Verified Digital Edition
                      </p>
                    </div>
                  </div>
                </footer>

                {/* 4. BOTTOM BRAND ACCENT BAR */}
                <div className="w-full h-1.5 relative overflow-hidden bg-gradient-to-r from-[#0055FF] via-[#0066FF] to-[#0088FF]" aria-hidden="true">
                  <div 
                    className="h-full w-[52%] sm:w-[50%] md:w-[48%] bg-gradient-to-r from-[#FF7700] via-[#FF9900] to-[#FFAA00]" 
                    style={{ clipPath: "polygon(0 0, 100% 0, calc(100% - 12px) 100%, 0 100%)" }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* 5. PRINT OPTIMIZATION CSS */}
      <style jsx global>{`
        @page {
          size: A4 portrait;
          margin: 0mm !important;
        }
        @media print {
          html, body {
            background: #ffffff !important;
            color: #0f172a !important;
            margin: 0 !important;
            padding: 0 !important;
            width: 210mm !important;
            height: 100% !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          nav, aside, footer, header:not(.prepassist-pdf-page header), .no-print, [class*="no-print"] {
            display: none !important;
          }
          .prepassist-pdf-page {
            page-break-after: always !important;
            break-after: page !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
            border: none !important;
            box-shadow: none !important;
            border-radius: 0 !important;
            width: 210mm !important;
            max-width: 210mm !important;
            min-height: 297mm !important;
            height: 297mm !important;
            max-height: 297mm !important;
            margin: 0 auto !important;
            padding: 0 !important;
            overflow: hidden !important;
            position: relative !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .prepassist-watermark {
            position: absolute !important;
            top: 50% !important;
            left: 50% !important;
            transform: translate(-50%, -50%) !important;
            width: 440px !important;
            height: 440px !important;
            opacity: 0.12 !important;
            display: flex !important;
            align-items: center !important;
            justify-content: center !important;
            z-index: 0 !important;
            pointer-events: none !important;
          }
          * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          h1, h2, h3 {
            page-break-after: avoid !important;
          }
          table, figure, blockquote {
            page-break-inside: avoid !important;
          }
        }
      `}</style>
    </div>
  );
}
