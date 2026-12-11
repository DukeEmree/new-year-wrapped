import { useEffect, useRef, useState } from "react";
import { useI18n } from "../i18n/index";
import { attemptDelete } from "./deleteConfirm";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";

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
  const [failed, setFailed] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);

  const wasOpenRef = useRef(false);
  useEffect(() => {
    const openedNow = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!open) return;
    /* oxlint-disable-next-line react/set-state-in-effect -- only a fresh opening clears the previous attempt's error (not busy flips) */
    if (openedNow) setFailed(false);
    cancelRef.current?.focus();
  }, [open]);

  const confirm = async () => {
    setBusy(true);
    setFailed(false);
    try {
      // attemptDelete never throws: on failure the dialog stays open with an
      // inline error and a retry, instead of leaking an unhandled rejection.
      const ok = await attemptDelete(onConfirm);
      if (ok) {
        onClose();
      } else {
        setFailed(true);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
    >
      <DialogContent showCloseButton={false} className="max-w-md" aria-labelledby="delete-title">
        <DialogHeader>
          <DialogTitle id="delete-title" className="font-poster text-2xl font-extrabold tracking-tight">
            {t.deleteTitle}
          </DialogTitle>
          <DialogDescription className="text-left text-sm leading-relaxed">{t.deleteBody}</DialogDescription>
        </DialogHeader>
        {failed && (
          <p role="alert" className="rounded-2xl border border-red-400/30 bg-red-500/15 px-4 py-3 text-sm font-semibold text-red-200">
            {t.deleteError}
          </p>
        )}
        <DialogFooter>
          <Button ref={cancelRef} type="button" variant="secondary" disabled={busy} onClick={onClose}>
            {t.deleteCancel}
          </Button>
          <Button type="button" variant="destructive" disabled={busy} onClick={confirm}>
            {t.deleteConfirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
