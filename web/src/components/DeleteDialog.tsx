import { useEffect, useRef, useState } from "react";
import { useI18n } from "../i18n/index";

/** In-page confirmation for "Delete my data" (never window.confirm). */
export function DeleteDialog({
  open,
  onClose,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  /** Resolves when deletion finished; the dialog closes itself on success. */
  onConfirm: () => Promise<void>;
}) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, busy, onClose]);

  if (!open) return null;

  const confirm = async () => {
    setBusy(true);
    try {
      await onConfirm();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/80 p-5 backdrop-blur-sm" role="presentation" onClick={() => !busy && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-title"
        className="w-full max-w-md rounded-3xl bg-paper p-6 text-ink shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="delete-title" className="text-2xl font-extrabold tracking-[-0.02em]">
          {t.deleteTitle}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-ink/70">{t.deleteBody}</p>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded-full bg-ink/10 px-5 py-2.5 font-semibold transition-colors hover:bg-ink/20 disabled:opacity-40"
          >
            {t.deleteCancel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={confirm}
            className="rounded-full bg-red-600 px-5 py-2.5 font-semibold text-white transition-colors hover:bg-red-500 disabled:opacity-40"
          >
            {t.deleteConfirm}
          </button>
        </div>
      </div>
    </div>
  );
}
