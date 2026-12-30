"use client";

import { useState, useEffect } from "react";
import { Trash2, X, Loader2, AlertTriangle } from "lucide-react";

interface DeleteConfirmModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  entityLabel?: string;
  onConfirm: () => Promise<void>;
}

export default function DeleteConfirmModal({
  open,
  onClose,
  title,
  entityLabel = "post",
  onConfirm,
}: DeleteConfirmModalProps) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTyped("");
      setError(null);
      setBusy(false);
    }
  }, [open]);

  if (!open) return null;

  const expected = title.trim();
  const isMatch = typed.trim() === expected;

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isMatch || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
      onClose();
    } catch (err: any) {
      setError(err?.message || `Could not delete ${entityLabel}.`);
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[130] bg-[#1A1917]/40 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-[#FFFFFF] border border-[#E5DFD3] shadow-lg shadow-[#1A1917]/10 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#E5DFD3] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-[#FFF1F2] text-[#BE123C]">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#1A1917]">
                Delete {entityLabel}
              </h3>
              <p className="text-xs text-[#6B645C]">This action cannot be undone</p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close"
            className="!min-h-0 p-2 rounded-lg text-[#6B645C] hover:text-[#1A1917] hover:bg-[#EAE2D6] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleConfirm} className="p-5 space-y-4">
          <p className="text-xs sm:text-sm text-[#44403C] leading-relaxed">
            To confirm deletion, type the exact title of this {entityLabel}:
          </p>

          <div className="rounded-xl bg-[#F3EEE5] border border-[#E5DFD3] px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-[#1A1917] select-all break-words">
            {expected}
          </div>

          <input
            type="text"
            autoFocus
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder={`Type the ${entityLabel} title here...`}
            className="w-full rounded-xl bg-[#FAF7F2] border border-[#E5DFD3] px-3.5 py-2.5 text-sm text-[#1A1917] placeholder:text-[#6B645C] focus:outline-none focus:border-[#BE123C]"
          />

          {error && <p className="text-xs font-semibold text-[#BE123C]">{error}</p>}

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="flex-1 rounded-xl bg-[#F3EEE5] hover:bg-[#EAE2D6] border border-[#E5DFD3] text-[#292524] font-semibold text-sm py-2.5 px-4"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!isMatch || busy}
              className="flex-1 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] disabled:opacity-40 text-white font-semibold text-sm py-2.5 px-4 gap-1.5"
            >
              {busy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Trash2 className="w-4 h-4" />
              )}
              Delete {entityLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
