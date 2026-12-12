"use client";

import React, { useRef, useState, useCallback } from "react";
import { Download, Maximize2, Minimize2, ZoomIn, ZoomOut } from "lucide-react";

interface PdfViewerProps {
  pdfUrl: string;
  fileName?: string;
  title?: string;
  pageCount?: number;
  showDownload?: boolean;
  showFullscreen?: boolean;
  onBack?: () => void;
}

export default function PdfViewer({
  pdfUrl,
  fileName = "notes.pdf",
  title,
  pageCount,
  showDownload = true,
  showFullscreen = true,
  onBack,
}: PdfViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [zoom, setZoom] = useState(100);
  const [page, setPage] = useState(1);

  const handleDownload = useCallback(async () => {
    try {
      const res = await fetch(pdfUrl);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      window.open(pdfUrl, "_blank", "noopener,noreferrer");
    }
  }, [pdfUrl, fileName]);

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen?.();
      setIsFullscreen(true);
    } else {
      document.exitFullscreen?.();
      setIsFullscreen(false);
    }
  };

  const iframeSrc = `${pdfUrl}#toolbar=0&navpanes=0&page=${page}&zoom=${zoom}`;

  return (
    <div ref={containerRef} className="bg-black rounded-xl border border-neutral-800 shadow-sm overflow-hidden flex flex-col w-full">
      <div className="bg-black border-b border-neutral-800 text-white px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="font-bold truncate max-w-[180px] sm:max-w-xs text-neutral-100">{title || fileName}</div>

        <div className="flex items-center gap-1.5">
          <span>Page</span>
          <input
            type="number"
            min={1}
            max={pageCount || 999}
            value={page}
            onChange={(e) => setPage(Math.max(1, Number(e.target.value) || 1))}
            className="w-12 px-1.5 py-0.5 rounded bg-neutral-900 border border-neutral-700 text-center text-white"
          />
          {pageCount ? <span className="text-neutral-400">of {pageCount}</span> : null}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setZoom((z) => Math.max(50, z - 15))}
            className="p-1.5 rounded-lg hover:bg-neutral-800 text-neutral-200 transition"
            title="Zoom Out"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="w-10 text-center font-mono text-neutral-300">{zoom}%</span>
          <button
            onClick={() => setZoom((z) => Math.min(200, z + 15))}
            className="p-1.5 rounded-lg hover:bg-neutral-800 text-neutral-200 transition"
            title="Zoom In"
          >
            <ZoomIn className="w-4 h-4" />
          </button>

          {showDownload && (
            <button
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-black transition ml-1"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Download</span>
            </button>
          )}
          {showFullscreen && (
            <button onClick={toggleFullscreen} className="p-1.5 rounded-lg hover:bg-neutral-800 text-neutral-200 transition" title="Fullscreen">
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          )}
          {onBack && (
            <button
              onClick={onBack}
              className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black transition ml-1"
              title="Back to Notes"
            >
              Back
            </button>
          )}
        </div>
      </div>

      <div className="w-full h-[82vh] overflow-auto bg-black relative">
        {isLoading && (
          <div className="absolute inset-0 flex items-center justify-center bg-black text-neutral-300 text-xs gap-2 z-10 pointer-events-none">
            <div className="w-4 h-4 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
            <span>Loading PDF…</span>
          </div>
        )}
        <iframe
          key={`${pdfUrl}#page=${page}`}
          src={`${pdfUrl}#toolbar=0&navpanes=0&page=${page}&view=FitH`}
          title={title || fileName}
          onLoad={() => setTimeout(() => setIsLoading(false), 1500)}
          style={{
            transform: `scale(${zoom / 100})`,
            transformOrigin: "top center",
          }}
          className="w-full h-full border-0 bg-black transition-transform duration-150"
        />
      </div>
    </div>
  );
}
