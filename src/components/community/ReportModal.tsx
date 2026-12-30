"use client";

import { useState } from "react";
import { X, Flag, ShieldAlert, CheckCircle2, Loader2 } from "lucide-react";
import {
  REPORT_REASONS,
  safeJson,
  type ReportEntityType,
  type ReportReason,
} from "@/lib/community/types";
import { getAuthToken } from "@/lib/auth";

interface ReportModalProps {
  open: boolean;
  onClose: () => void;
  entityType: ReportEntityType;
  entityId: string;
  entityLabel?: string;
}

export default function ReportModal({
  open,
  onClose,
  entityType,
  entityId,
  entityLabel,
}: ReportModalProps) {
  const [reason, setReason] = useState<ReportReason>("Copyright / IP Violation");
  const [details, setDetails] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const token = await getAuthToken();
      if (!token) {
        setError("Please sign in to submit a report.");
        setSubmitting(false);
        return;
      }

      const res = await fetch("/api/community/reports", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          entity_type: entityType,
          entity_id: entityId,
          reason,
          details,
        }),
      });
      const data = await safeJson(res);
      if (!res.ok) {
        throw new Error(data.error || "Failed to submit report.");
      }
      setSubmitted(true);
    } catch (err: any) {
      setError(err?.message || "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  };

  const resetAndClose = () => {
    setSubmitted(false);
    setDetails("");
    setError(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[120] bg-[#1A1917]/40 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={resetAndClose}
    >
      <div
        className="w-full max-w-md bg-[#FFFFFF] border border-[#E5DFD3] rounded-2xl shadow-lg shadow-[#1A1917]/10 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E5DFD3]">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-[#FFF1F2] text-[#BE123C]">
              <Flag className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[#1A1917]">
                Report {entityType === "post" ? "Post / Takedown" : "Comment"}
              </h3>
              {entityLabel && (
                <p className="text-xs text-[#6B645C] line-clamp-1">{entityLabel}</p>
              )}
            </div>
          </div>
          <button
            onClick={resetAndClose}
            className="!min-h-0 p-2 rounded-lg text-[#6B645C] hover:text-[#1A1917] hover:bg-[#EAE2D6] transition-colors"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {submitted ? (
          <div className="p-6 text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-full bg-[#ECFDF5] text-[#059669] flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <h4 className="text-base font-semibold text-[#1A1917]">Report sent</h4>
              <p className="text-sm text-[#57534E] mt-1">
                A moderator will review this shortly.
              </p>
            </div>
            <button
              onClick={resetAndClose}
              className="w-full rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white font-bold text-sm px-4 py-2.5 transition-colors"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            <div className="space-y-2">
              <label className="text-xs font-bold text-[#6B645C]">
                Select Reason
              </label>
              <div className="grid gap-2">
                {REPORT_REASONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setReason(r)}
                    className={`!justify-start w-full px-3.5 py-2.5 rounded-xl border text-left text-sm font-semibold transition-colors ${
 reason === r
 ? "bg-[#FFF1F2] border-[#FB7185] text-[#9F1239]"
 : "bg-[#F3EEE5] border-[#E5DFD3] text-[#44403C] hover:bg-[#EAE2D6]"
 }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#6B645C]">
                Additional Context (Optional)
              </label>
              <textarea
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                rows={3}
                maxLength={600}
                placeholder="Share a link or brief note to help reviewers..."
                className="w-full rounded-xl bg-[#F3EEE5] border border-[#E5DFD3] px-3.5 py-2.5 text-sm text-[#1A1917] placeholder:text-[#6B645C] focus:outline-none focus:border-[#FF6719]"
              />
            </div>

            {reason === "Copyright / IP Violation" && (
              <div className="flex gap-2.5 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] p-3 text-xs text-[#92400E]/90">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-[#D97706]" />
                <span>
                  Copyright takedown requests are prioritized. You may also contact our grievance officer from the Community menu.
                </span>
              </div>
            )}

            {error && (
              <p className="text-xs text-[#BE123C] font-semibold">{error}</p>
            )}

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={resetAndClose}
                className="flex-1 rounded-xl bg-[#F3EEE5] hover:bg-[#EAE2D6] border border-[#E5DFD3] text-[#292524] font-bold text-sm px-4 py-2.5 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] disabled:opacity-60 text-white font-bold text-sm px-4 py-2.5 transition-colors gap-2"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                Submit Report
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
