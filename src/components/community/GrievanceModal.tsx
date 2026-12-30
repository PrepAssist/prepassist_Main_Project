"use client";

import { X, ShieldCheck, Mail } from "lucide-react";
import { GRIEVANCE_EMAIL } from "@/lib/community/types";

interface GrievanceModalProps {
  open: boolean;
  onClose: () => void;
}

export default function GrievanceModal({ open, onClose }: GrievanceModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[120] bg-[#1A1917]/40 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-[#FFFFFF] border border-[#E5DFD3] rounded-2xl shadow-lg shadow-[#1A1917]/10 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E5DFD3]">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-[#ECFDF5] text-[#059669]">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-semibold text-[#1A1917]">
              Copyright &amp; Grievance Desk
            </h3>
          </div>
          <button
            onClick={onClose}
            className="!min-h-0 p-2 rounded-lg text-[#6B645C] hover:text-[#1A1917] hover:bg-[#EAE2D6] transition-colors"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-sm text-[#44403C] leading-relaxed">
          <p>
            Uploaded newspaper clippings are only used to read the text and are deleted immediately. They are never saved or shown in the feed.
          </p>
          <p>
            If a post or uploaded diagram infringes your copyright, use the <strong className="text-[#1A1917]">Report</strong> button on that post or email us:
          </p>

          <a
            href={`mailto:${GRIEVANCE_EMAIL}?subject=Community%20Copyright%20%2F%20Grievance%20Request`}
            className="w-full rounded-lg bg-[#FFF1EB] hover:bg-[#FFE5D8] border border-[#FFD8C4] text-[#C2410C] font-semibold text-sm px-4 py-3 gap-2 transition-colors"
          >
            <Mail className="w-4 h-4" />
            {GRIEVANCE_EMAIL}
          </a>

          <p className="text-xs text-[#6B645C]">
            Include the post link and proof of ownership. Valid requests are handled within 24-48 hours.
          </p>
        </div>
      </div>
    </div>
  );
}
