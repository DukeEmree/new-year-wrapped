import { useRef, useState, type DragEvent } from "react";
import type { Platform, PlatformStatus } from "../engine/types";
import { hasSteamTransaction } from "../engine/steamSniff";
import { guideHref, markGuideOrigin } from "../guide/route";
import { fill, useI18n } from "../i18n/index";
import { createPastedSteamFile } from "./files";
import type { WizardAction, WizardState } from "./reducer";

const PLATFORM_META: { id: Platform; label: string; color: string; helpKey: "helpWhatsApp" | "helpInstagram" | "helpReddit" | "helpGoogle" | "helpSteam" | "helpGithub" }[] = [
  { id: "whatsapp", label: "WhatsApp", color: "#25d366", helpKey: "helpWhatsApp" },
  { id: "instagram", label: "Instagram", color: "#e1306c", helpKey: "helpInstagram" },
  { id: "reddit", label: "Reddit", color: "#ff5700", helpKey: "helpReddit" },
  { id: "google", label: "Google / YouTube", color: "#ff3b30", helpKey: "helpGoogle" },
  { id: "steam", label: "Steam", color: "#5ab4f0", helpKey: "helpSteam" },
  { id: "github", label: "GitHub", color: "#a78bfa", helpKey: "helpGithub" },
];

export function FilesStep({
  state,
  dispatch,
  onFiles,
  onRemoveFile,
  onRetryRuntime,
  scanError,
  onRetryScan,
}: {
  state: WizardState;
  dispatch: React.Dispatch<WizardAction>;
  onFiles: (files: File[]) => void;
  onRemoveFile: (index: number) => void;
  onRetryRuntime: () => void;
  scanError: string | null;
  onRetryScan: () => void;
}) {
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const dropped = Array.from(e.dataTransfer.files).filter((f) => /\.(zip|txt|tar\.gz|tgz|tar)$/i.test(f.name));
    if (dropped.length) onFiles(dropped);
  };

  const statusText = (s: PlatformStatus) => (s === "ready" ? t.statusReady : s === "partial" ? t.statusPartial : t.statusMissing);

  const [steamNotRecognized, setSteamNotRecognized] = useState(false);
  const useSteamText = () => {
    const text = state.steamText.trim();
    if (!text) return;
    // Only text the Steam builder can read a purchase from is accepted, so a
    // wrong page (or a random paste) is caught here instead of at build time.
    if (!hasSteamTransaction(text)) {
      setSteamNotRecognized(true);
      return;
    }
    setSteamNotRecognized(false);
    // Marked pasted file: pressing this again replaces the previous paste
    // instead of adding a second Steam txt (see wizard/files.ts).
    onFiles([createPastedSteamFile(text)]);
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Runtime (Pyodide in the real engine) loads in the background. */}
      <div aria-live="polite" className="text-sm text-paper-dim">
        {state.runtime === "loading" && (
          <>
            <p>{t.filesRuntimeLoading}</p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-paper/15">
              <div
                className="h-full bg-accent transition-[width] duration-300"
                style={{ width: `${Math.round((state.runtimeProgress?.fraction ?? 0) * 100)}%` }}
              />
            </div>
          </>
        )}
        {state.runtime === "ready" && <p className="text-emerald-300">{t.filesRuntimeReady}</p>}
        {state.runtimeError && (
          <p className="flex flex-wrap items-center gap-3 text-red-300">
            {t.filesRuntimeError}
            <button type="button" onClick={onRetryRuntime} className="rounded-full bg-paper/10 px-3 py-1 text-paper hover:bg-paper/20">
              {t.retry}
            </button>
          </p>
        )}
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`rounded-3xl border-2 border-dashed p-8 text-center transition-colors ${
          dragging ? "border-accent bg-accent/10" : "border-paper/25 bg-paper/5"
        }`}
      >
        <p className="text-xl font-bold">{t.filesDropTitle}</p>
        <p className="mx-auto mt-2 max-w-[52ch] text-sm leading-relaxed text-paper-dim">{t.filesDropBody}</p>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="mt-5 rounded-full bg-accent px-6 py-3 font-semibold text-ink transition-transform hover:scale-[1.03] active:scale-[0.98]"
        >
          {t.filesBrowse}
        </button>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".zip,.txt,.tar.gz,.tgz,.tar"
          className="hidden"
          aria-label={t.filesBrowse}
          onChange={(e) => {
            const picked = Array.from(e.target.files ?? []);
            if (picked.length) onFiles(picked);
            e.target.value = "";
          }}
        />
      </div>

      <p className="text-sm text-paper-dim sm:hidden">{t.mobileNote}</p>

      {scanError && (
        <p role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl bg-red-500/15 p-4 text-sm text-red-200">
          {t.scanError} {scanError}
          <button type="button" onClick={onRetryScan} className="rounded-full bg-paper/10 px-3 py-1 text-paper hover:bg-paper/20">
            {t.retry}
          </button>
        </p>
      )}

      <section aria-label={t.filesSelected}>
        <h3 className="font-semibold text-paper-dim">{t.filesSelected}</h3>
        {state.files.length === 0 ? (
          <p className="mt-2 text-sm text-paper-dim">{t.filesNone}</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-1.5 text-sm">
            {state.files.map((f, i) => (
              <li key={`${f.name}-${i}`} className="flex items-center gap-2 rounded-xl bg-paper/5 px-3 py-2">
                <span className="min-w-0 flex-1 truncate">
                  {f.name} <span className="text-paper-dim">({Math.round(f.size / 1024)} KB)</span>
                </span>
                <button
                  type="button"
                  onClick={() => onRemoveFile(i)}
                  aria-label={fill(t.removeFile, { name: f.name })}
                  title={fill(t.removeFile, { name: f.name })}
                  className="shrink-0 rounded-full px-2 py-0.5 font-bold text-paper-dim transition-colors hover:bg-paper/15 hover:text-paper"
                >
                  <span aria-hidden="true">×</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label={t.detectedTitle}>
        <h3 className="font-semibold text-paper-dim">{t.detectedTitle}</h3>
        <ul className="mt-3 flex flex-col gap-3">
          {PLATFORM_META.map((p) => {
            const scanned = state.scan?.platforms[p.id];
            return (
              <li key={p.id} className="rounded-2xl bg-paper/5 p-4">
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2 font-semibold">
                    <span aria-hidden className="size-2.5 rounded-full" style={{ background: p.color }} />
                    {p.label}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      scanned?.status === "ready" ? "bg-emerald-400/20 text-emerald-200" : "bg-paper/10 text-paper-dim"
                    }`}
                  >
                    {scanned ? statusText(scanned.status) : t.statusUnknown}
                  </span>
                </div>
                <p className="mt-1.5 text-sm leading-relaxed text-paper-dim">{t[p.helpKey]}</p>
                <a
                  href={guideHref(p.id)}
                  onClick={() => markGuideOrigin("wizard")}
                  aria-label={`${t.howDoIGetThis} — ${p.label}`}
                  className="mt-2 inline-block text-sm font-semibold text-accent underline underline-offset-4"
                >
                  {t.howDoIGetThis} →
                </a>
              </li>
            );
          })}
        </ul>
        <a
          href={guideHref()}
          onClick={() => markGuideOrigin("wizard")}
          className="mt-3 inline-block text-sm font-semibold text-accent underline underline-offset-4"
        >
          {t.guideLink}
        </a>
      </section>

      {state.scan?.notes && state.scan.notes.length > 0 && (
        <section aria-label={t.githubReplacedNote} className="rounded-2xl bg-amber-400/10 p-4">
          <ul className="mt-1 flex flex-col gap-1 text-sm text-amber-100">
            {state.scan.notes.map((note, i) => (
              <li key={`${note.code}-${note.name}-${note.previous}-${i}`}>
                {fill(t.githubReplacedNote, { name: note.name, previous: note.previous })}
              </li>
            ))}
          </ul>
        </section>
      )}

      {state.scan?.rejected && state.scan.rejected.length > 0 && (
        <section aria-label={t.encryptedTitle} className="rounded-2xl bg-red-500/10 p-4">
          <h3 className="font-semibold text-red-200">{t.encryptedTitle}</h3>
          <p className="mt-1 text-sm text-paper-dim">{t.encryptedBody}</p>
          <ul className="mt-2 list-disc pl-5 text-sm">
            {state.scan.rejected.map((r) => (
              <li key={`${r.name}-${r.reason}`}>{r.name}</li>
            ))}
          </ul>
        </section>
      )}

      {state.scan && state.scan.unrecognized.length > 0 && (
        <section aria-label={t.unrecognizedTitle} className="rounded-2xl bg-amber-400/10 p-4">
          <h3 className="font-semibold text-amber-200">{t.unrecognizedTitle}</h3>
          <p className="mt-1 text-sm text-paper-dim">{t.unrecognizedBody}</p>
          <ul className="mt-2 list-disc pl-5 text-sm">
            {state.scan.unrecognized.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        </section>
      )}

      <section className="rounded-2xl bg-paper/5 p-4">
        <h3 className="font-semibold">{t.steamPasteTitle}</h3>
        <p className="mt-1 text-sm text-paper-dim">{t.steamPasteBody}</p>
        <textarea
          value={state.steamText}
          onChange={(e) => {
            setSteamNotRecognized(false);
            dispatch({ type: "SET_STEAM_TEXT", text: e.target.value });
          }}
          aria-invalid={steamNotRecognized || undefined}
          aria-describedby={steamNotRecognized ? "steam-paste-error" : undefined}
          placeholder={t.steamPastePlaceholder}
          rows={5}
          className="mt-3 w-full rounded-xl border border-paper/20 bg-ink p-3 text-sm placeholder:text-paper-dim/60"
        />
        <button
          type="button"
          onClick={useSteamText}
          disabled={state.steamText.trim().length === 0}
          className="mt-3 rounded-full bg-paper/10 px-5 py-2.5 text-sm font-semibold transition-colors hover:bg-paper/20 disabled:opacity-40"
        >
          {t.steamPasteButton}
        </button>
        {steamNotRecognized && (
          <p id="steam-paste-error" role="alert" className="mt-3 text-sm font-semibold text-amber-300">
            {t.steamPasteNotRecognized}
          </p>
        )}
      </section>
    </div>
  );
}
