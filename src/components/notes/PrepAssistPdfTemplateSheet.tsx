"use client";

import React, { useRef, useMemo, useState } from "react";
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
 * Temporarily inlines any live image elements on the page as data URLs, then rasterizes via html-to-image.
 * Completely immune to canvas tainting and CORS SecurityErrors.
 */
async function rasterizePageToDataUrl(pageEl: HTMLElement): Promise<string> {
  const transparentPixel =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAZdEVYdFNvZnR3YXJlAEFkb2JlIEltYWdlUmVhZHlxyWU8AAAAElEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

  // 1. Temporarily inline any external images on the live DOM to prevent CORS/tainting
  const liveImages = Array.from(pageEl.querySelectorAll("img"));
  const originalSources = new Map<HTMLImageElement, string>();

  for (const img of liveImages) {
    if (img.src && !img.src.startsWith("data:")) {
      originalSources.set(img, img.src);
      try {
        const tempCanvas = document.createElement("canvas");
        tempCanvas.width = img.naturalWidth || img.width || 300;
        tempCanvas.height = img.naturalHeight || img.height || 200;
        const ctx = tempCanvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, tempCanvas.width, tempCanvas.height);
          const dataUrl = tempCanvas.toDataURL("image/png");
          img.src = dataUrl;
        }
      } catch (err) {
        // Cross-origin image cannot be exported via canvas, use safe placeholder
        img.src = transparentPixel;
      }
    }
  }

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

    // High-resolution rasterization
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

/**
 * Splits HTML content into multiple logical page chunks.
 * Page 1 has header banner, title, tags, synopsis, and takeaways.
 * Subsequent pages have a compact running header and footer.
 */
function paginateContent(
  rawHtml: string, 
  hasSynopsis: boolean, 
  hasTakeaways: boolean
): string[] {
  if (!rawHtml || !rawHtml.trim()) return [""];

  // Render markdown anchors if needed
  const html = renderMarkdownWithAnchors(rawHtml);
  
  // Extract all top-level HTML blocks
  const blockRegex = /(<(h[1-6]|p|ul|ol|blockquote|table|pre|div|figure|hr|img)[\s\S]*?(?:<\/\2>|\/>))/gi;
  
  const blocks: string[] = [];
  let match: RegExpExecArray | null;
  let lastIndex = 0;

  while ((match = blockRegex.exec(html)) !== null) {
    if (match.index > lastIndex) {
      const interstitial = html.slice(lastIndex, match.index).trim();
      if (interstitial) {
        blocks.push(`<p>${interstitial}</p>`);
      }
    }
    blocks.push(match[0]);
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < html.length) {
    const trailing = html.slice(lastIndex).trim();
    if (trailing) {
      blocks.push(`<p>${trailing}</p>`);
    }
  }

  if (blocks.length === 0) {
    return [html];
  }

  // Conservative A4 page budgeting — pages are locked to exactly 1123px tall.
  // Page 1 has banner (~80px) + title block + synopsis box + takeaways card, which consume ~500-600px.
  // Budget must leave enough room for the content article below those sections.
  // Page 2+ has a compact 48px running header + footer, leaving ~1000px for content.
  const page1Budget = (hasSynopsis ? 1000 : 1400) - (hasTakeaways ? 350 : 0);
  const subsequentPageBudget = 3200;

  const pages: string[] = [];
  let currentPageBlocks: string[] = [];
  let currentWeight = 0;
  let isFirstPage = true;

  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    const textLength = block.replace(/<[^>]+>/g, '').length;
    let blockWeight = textLength;

    if (/<(img|figure)/i.test(block)) blockWeight += 400;
    if (/<(table|pre)/i.test(block)) blockWeight += 250;
    if (/<(h[1-3])/i.test(block)) blockWeight += 60;
    if (/<(blockquote)/i.test(block)) blockWeight += 80;

    const targetBudget = isFirstPage ? page1Budget : subsequentPageBudget;

    if (currentWeight + blockWeight > targetBudget && currentPageBlocks.length > 0) {
      pages.push(currentPageBlocks.join("\n"));
      currentPageBlocks = [block];
      currentWeight = blockWeight;
      isFirstPage = false;
    } else {
      currentPageBlocks.push(block);
      currentWeight += blockWeight;
    }
  }

  if (currentPageBlocks.length > 0) {
    pages.push(currentPageBlocks.join("\n"));
  }

  return pages.length > 0 ? pages : [html];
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
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  // Font size mapping for typography
  const fontSizeClasses = {
    sm: "text-xs md:text-sm prose-p:text-xs md:prose-p:text-sm prose-li:text-xs md:prose-li:text-sm",
    base: "text-sm md:text-[15px] prose-p:text-sm md:prose-p:text-[15px] prose-li:text-sm md:prose-li:text-[15px]",
    lg: "text-base md:text-lg prose-p:text-base md:prose-p:text-lg prose-li:text-base md:prose-li:text-lg",
    xl: "text-lg md:text-xl prose-p:text-lg md:prose-p:text-xl prose-li:text-lg md:prose-li:text-xl",
  };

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

  // Paginate content into discrete authentic notes pages
  const pages = useMemo(() => {
    return paginateContent(
      note.content || `<h2>${note.title}</h2><p>${note.description || 'Comprehensive UPSC study notes curated for aspirants.'}</p>`,
      Boolean(note.description),
      Boolean(note.keyTakeaways && note.keyTakeaways.length > 0)
    );
  }, [note.content, note.title, note.description, note.keyTakeaways]);

  return (
    <div className="space-y-6 sm:space-y-8 max-w-[794px] mx-auto w-full">
      {/* Interactive Sheet Action Bar (Screen Only) */}
      {showToolbar && (
        <div className="no-print bg-slate-900/90 backdrop-blur-md rounded-2xl p-3 px-4 border border-slate-800 shadow-md flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-slate-300 font-medium">
            <span className="w-2.5 h-2.5 rounded-full bg-[#FF9900] shadow-xs" />
            <span className="w-2.5 h-2.5 rounded-full bg-[#0066FF] shadow-xs -ml-1.5" />
            <span className="font-bold text-white">PrepAssist Official PDF Compendium</span>
            <span className="text-slate-500 hidden sm:inline">• {pages.length} {pages.length === 1 ? 'Page' : 'Pages'}</span>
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

      {/* ========================================================================= */}
      {/* PAGINATED AUTHENTIC DOCUMENT SHEETS STACK (SCROLL DOWN PAGE-BY-PAGE)       */}
      {/* ========================================================================= */}
      <div ref={sheetRef} className="space-y-8 sm:space-y-12 flex flex-col items-center">
        {pages.map((pageContent, pageIndex) => {
          const pageNumber = pageIndex + 1;
          const isFirstPage = pageIndex === 0;
          const isLastPage = pageIndex === pages.length - 1;

          return (
            <div 
              key={pageIndex}
              id={pageIndex === 0 ? "prepassist-printable-document" : `prepassist-printable-document-page-${pageNumber}`}
              className={`prepassist-pdf-page bg-white text-slate-900 rounded-xl sm:rounded-2xl border border-slate-300 shadow-[0_15px_45px_-10px_rgba(0,0,0,0.2)] sm:shadow-[0_25px_60px_-15px_rgba(0,0,0,0.25)] overflow-hidden relative font-sans flex flex-col justify-between w-full max-w-[794px] min-h-[1123px] max-h-[1123px]`}
            >
              {/* ======================================================================= */}
              {/* OFFICIAL PAPER WATERMARK: CENTERED ON EVERY INDIVIDUAL PAGE SHEET       */}
              {/* ======================================================================= */}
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

              {/* ======================================================================= */}
              {/* 1. PAGE HEADER                                                          */}
              {/* ======================================================================= */}
              {isFirstPage ? (
                /* PAGE 1: FULL UNIFIED SOLID DUAL-TONE PREPASSIST PUBLICATION BANNER */
                <header className="relative z-10 w-full overflow-hidden shadow-sm">
                  <div className="absolute inset-0 w-full h-full bg-gradient-to-r from-[#0055FF] via-[#0066FF] to-[#0088FF]" aria-hidden="true">
                    <div 
                      className="h-full w-[52%] sm:w-[50%] md:w-[48%] bg-gradient-to-r from-[#FF7700] via-[#FF9900] to-[#FFAA00]" 
                      style={{ clipPath: "polygon(0 0, 100% 0, calc(100% - 12px) 100%, 0 100%)" }}
                    />
                  </div>

                  <div className="relative z-10 py-2.5 px-2.5 xs:px-3 sm:py-3.5 sm:px-6 md:px-8 flex flex-row items-center justify-between gap-2 sm:gap-4">
                    {/* Left: Official Logo + Wordmark + Tagline */}
                    <div className="flex items-center gap-1.5 xs:gap-2 sm:gap-3.5 min-w-0">
                      <div className="shrink-0 p-1 sm:p-1.5 rounded-lg sm:rounded-xl bg-white shadow-md flex items-center justify-center">
                        <Image
                          src={PREPASSIST_ICON_DATA}
                          alt="PrepAssist Emblem"
                          width={38}
                          height={38}
                          className="w-5 h-5 xs:w-6 xs:h-6 sm:w-8 sm:h-8 md:w-9 md:h-9 object-contain"
                          priority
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

                    {/* Right: UPSC Badge in Crisp White Text */}
                    {note.badge && (
                      <div className="flex items-center justify-end shrink-0 pl-1">
                        <span className="inline-flex items-center gap-0.5 sm:gap-1 text-[8px] xs:text-[9px] sm:text-[10.5px] md:text-[11px] font-black uppercase tracking-tight xs:tracking-normal sm:tracking-wider text-white whitespace-nowrap text-right">
                          ★ {note.badge}
                        </span>
                      </div>
                    )}
                  </div>
                </header>
              ) : (
                /* PAGE 2+: COMPACT RUNNING DOCUMENT HEADER */
                <header className="relative z-10 w-full overflow-hidden border-b border-slate-200 bg-slate-50/90 shadow-2xs">
                  {/* Top miniature 2px dual-tone hairline */}
                  <div className="w-full h-1 relative overflow-hidden bg-gradient-to-r from-[#0055FF] via-[#0066FF] to-[#0088FF]" aria-hidden="true">
                    <div 
                      className="h-full w-[52%] sm:w-[50%] md:w-[48%] bg-gradient-to-r from-[#FF7700] via-[#FF9900] to-[#FFAA00]" 
                      style={{ clipPath: "polygon(0 0, 100% 0, calc(100% - 12px) 100%, 0 100%)" }}
                    />
                  </div>

                  <div className="py-2 px-3 sm:px-8 flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="p-1 rounded-lg bg-white border border-slate-200 shadow-2xs shrink-0">
                        <Image
                          src={PREPASSIST_ICON_DATA}
                          alt="PrepAssist Emblem"
                          width={18}
                          height={18}
                          className="w-4 h-4 object-contain"
                          unoptimized
                        />
                      </div>
                      <p className="font-bold text-slate-800 truncate text-[10px] sm:text-xs">
                        <span className="text-[#FF7700] font-black">{note.subject}</span>
                        <span className="text-slate-400 mx-1.5">•</span>
                        <span className="text-slate-900">{note.title}</span>
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {note.badge && (
                        <span className="text-[9px] sm:text-[10px] font-black uppercase tracking-wider text-[#0066FF]">
                          ★ {note.badge}
                        </span>
                      )}
                    </div>
                  </div>
                </header>
              )}

              {/* ======================================================================= */}
              {/* 2. DOCUMENT BODY SHEET CANVAS                                           */}
              {/* ======================================================================= */}
              <div className="p-4 xs:p-5 sm:p-8 md:p-10 lg:p-12 space-y-4 sm:space-y-6 relative z-10 flex-1 overflow-hidden">
                {isFirstPage && (
                  /* Document Title, Tags, Synopsis & Takeaways (Page 1 Only) */
                  <div className="space-y-6 sm:space-y-8">
                    {/* Document Title Heading */}
                    <div className="space-y-2.5 sm:space-y-3 pb-5 sm:pb-6 border-b-2 border-slate-900">
                      <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
                        <span className="text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-[#FF7700]">
                          {note.subject}
                        </span>
                        <span className="text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-[#0055FF]">
                          UPSC Prelims & Mains Standard
                        </span>
                      </div>

                      <h1 className="text-xl sm:text-2xl md:text-3xl lg:text-4xl font-black text-slate-950 tracking-tight leading-snug sm:leading-tight">
                        {note.title}
                      </h1>

                      {/* Executive Synopsis Callout Box */}
                      {note.description && (
                        <div className="mt-3 sm:mt-4 p-3.5 sm:p-5 rounded-xl sm:rounded-2xl bg-gradient-to-r from-amber-50/70 via-slate-50/50 to-blue-50/50 border-l-4 border-l-[#FF9900] border-y border-r border-slate-200 text-slate-800 space-y-1">
                          <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-[#9A3412]">
                            <Bookmark className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#EA580C]" />
                            <span>Executive Synopsis & Syllabus Linkage</span>
                          </div>
                          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed font-medium">
                            {note.description}
                          </p>
                        </div>
                      )}
                    </div>

                    {/* High-Yield UPSC Takeaways Callout Card */}
                    {note.keyTakeaways && note.keyTakeaways.length > 0 && (
                      <div className="rounded-xl sm:rounded-2xl p-4 sm:p-6 bg-gradient-to-br from-amber-50/80 via-white to-blue-50/50 border border-amber-300 shadow-xs space-y-2.5 sm:space-y-3">
                        <div className="flex items-center gap-2 text-[#9A3412] font-black text-[11px] sm:text-xs uppercase tracking-wider">
                          <Sparkles className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#EA580C] stroke-[2.5]" />
                          <span>PrepAssist High-Yield Key Takeaways (UPSC Focus)</span>
                        </div>
                        <ul className="space-y-2 sm:space-y-2.5">
                          {note.keyTakeaways.map((point, idx) => (
                            <li key={idx} className="flex items-start gap-2.5 sm:gap-3 text-xs sm:text-sm font-medium text-slate-800 leading-relaxed">
                              <span className="w-4.5 h-4.5 sm:w-5 sm:h-5 rounded-md bg-[#FF9900] text-slate-950 font-black text-[9px] sm:text-[10px] flex items-center justify-center shrink-0 mt-0.5 shadow-xs">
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
                    prose-h1:text-xl sm:prose-h1:text-2xl md:prose-h1:text-3xl prose-h1:border-b-2 prose-h1:border-slate-200 prose-h1:pb-2.5 prose-h1:mt-6 sm:prose-h1:mt-8
                    prose-h2:text-lg sm:prose-h2:text-xl md:prose-h2:text-2xl prose-h2:font-extrabold prose-h2:text-slate-900 prose-h2:border-b prose-h2:border-slate-200 prose-h2:pb-2 prose-h2:mt-6 sm:prose-h2:mt-8
                    prose-h3:text-base sm:prose-h3:text-lg md:prose-h3:text-xl prose-h3:font-bold prose-h3:text-slate-800 prose-h3:mt-4 sm:prose-h3:mt-6
                    prose-p:text-slate-800 prose-p:leading-relaxed prose-p:font-normal prose-p:break-words
                    prose-strong:text-slate-950 prose-strong:font-bold
                    prose-ul:text-slate-800 prose-li:leading-relaxed marker:text-[#FF9900] prose-li:break-words
                    prose-blockquote:border-l-4 prose-blockquote:border-[#FF9900] prose-blockquote:bg-amber-50/60 prose-blockquote:py-2.5 sm:prose-blockquote:py-3 prose-blockquote:px-3.5 sm:prose-blockquote:px-5 prose-blockquote:rounded-r-xl prose-blockquote:text-slate-800 prose-blockquote:not-italic prose-blockquote:my-4 sm:prose-blockquote:my-6 prose-blockquote:border-y-0 prose-blockquote:border-r-0 prose-blockquote:break-words
                    prose-table:border-collapse prose-th:bg-slate-900 prose-th:text-white prose-th:p-2 sm:prose-th:p-3 prose-td:p-2 sm:prose-td:p-3 prose-td:border-t prose-td:border-slate-200 prose-tr:even:bg-slate-50/70
                    prose-a:text-[#0066FF] hover:prose-a:text-[#0052CC] prose-a:font-semibold prose-a:underline prose-a:break-all
                  `}
                  dangerouslySetInnerHTML={{ __html: pageContent }}
                />
              </div>

              {/* ======================================================================= */}
              {/* 3. PAGE FOOTER WITH AUTHENTIC PAGE NUMBERING INDICATOR                  */}
              {/* ======================================================================= */}
              <footer className="p-3.5 sm:p-5 md:p-6 border-t border-slate-200 bg-slate-50/90 relative z-10 text-slate-600 text-xs mt-auto">
                <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2.5 sm:gap-4 text-center sm:text-left">
                  {/* Left Brand Mark & Department */}
                  <div className="flex items-center justify-center sm:justify-start gap-2 sm:gap-2.5">
                    <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center p-1 shadow-2xs shrink-0">
                      <Image
                        src={PREPASSIST_ICON_DATA}
                        alt="PrepAssist Emblem"
                        width={28}
                        height={28}
                        className="w-full h-full object-contain"
                        unoptimized
                      />
                    </div>
                    <div>
                      <p className="font-black text-slate-900 text-[10px] sm:text-[11px] leading-tight">
                        PrepAssist Intelligence Systems
                      </p>
                      <p className="text-[8.5px] sm:text-[9.5px] text-slate-500 font-medium">
                        Academic Research & Civil Services Directorate
                      </p>
                    </div>
                  </div>

                  {/* Center: Page Indicator (Dead Center on Sheet) */}
                  <div className="flex items-center justify-center text-center">
                    <span className="inline-block px-3 py-0.5 rounded-full bg-slate-200/80 text-slate-800 font-black tracking-wider uppercase text-[8px] sm:text-[9px]">
                      PAGE {pageNumber} OF {pages.length}
                    </span>
                  </div>

                  {/* Right: Verified Web Portal Link */}
                  <div className="flex flex-col items-center sm:items-end justify-center text-center sm:text-right">
                    <a
                      href="https://www.prepassist.in"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-black text-[#0066FF] hover:underline"
                    >
                      <span>www.prepassist.in</span>
                    </a>
                    <p className="text-[8.5px] sm:text-[9.5px] text-slate-500 font-mono">
                      Verified Digital Edition
                    </p>
                  </div>
                </div>
              </footer>

              {/* ======================================================================= */}
              {/* 4. BOTTOM BRAND ACCENT BAR: UNIFIED SOLID DUAL-TONE BANNER               */}
              {/* ======================================================================= */}
              <div className="w-full h-1.5 sm:h-2 relative overflow-hidden bg-gradient-to-r from-[#0055FF] via-[#0066FF] to-[#0088FF]" aria-hidden="true">
                <div 
                  className="h-full w-[52%] sm:w-[50%] md:w-[48%] bg-gradient-to-r from-[#FF7700] via-[#FF9900] to-[#FFAA00]" 
                  style={{ clipPath: "polygon(0 0, 100% 0, calc(100% - 12px) 100%, 0 100%)" }}
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* ========================================================================= */}
      {/* 5. PRINT OPTIMIZATION CSS                                                 */}
      {/* ========================================================================= */}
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
