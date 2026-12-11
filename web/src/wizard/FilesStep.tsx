import { useRef, useState, type DragEvent } from "react";
import type { Platform, PlatformStatus } from "../engine/types";
import { hasSteamTransaction } from "../engine/steamSniff";
import { guideHref, markGuideOrigin } from "../guide/route";
import { fill, useI18n } from "../i18n/index";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Progress } from "../components/ui/progress";
import { Textarea } from "../components/ui/textarea";
import { platformById } from "../components/platforms";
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
      <div aria-live="polite" className="text-sm text-muted-foreground">
        {state.runtime === "loading" && (
          <>
            <p>{t.filesRuntimeLoading}</p>
            <Progress value={(state.runtimeProgress?.fraction ?? 0) * 100} className="mt-2 h-1.5" aria-label={t.filesRuntimeLoading} />
          </>
        )}
        {state.runtime === "ready" && (
          <p className="flex items-center gap-2 font-medium text-emerald-300">
            <span aria-hidden className="size-2 rounded-full bg-emerald-400" />
            {t.filesRuntimeReady}
          </p>
        )}
        {state.runtimeError && (
          <p className="flex flex-wrap items-center gap-3 text-red-300">
            {t.filesRuntimeError}
            <Button type="button" variant="outline" size="sm" onClick={onRetryRuntime}>
              {t.retry}
            </Button>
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
        className={`rounded-3xl border-2 border-dashed p-8 text-center transition-all ${
          dragging ? "scale-[1.01] border-primary bg-primary/10 shadow-lg shadow-accent/10" : "border-border bg-background/40 hover:border-primary/50"
        }`}
      >
        <p className="font-poster text-xl font-extrabold sm:text-2xl">{t.filesDropTitle}</p>
        <p className="mx-auto mt-2 max-w-[52ch] text-sm leading-relaxed text-muted-foreground">{t.filesDropBody}</p>
        <Button type="button" size="lg" onClick={() => inputRef.current?.click()} className="mt-5 shadow-md shadow-accent/25">
          {t.filesBrowse}
        </Button>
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

      <p className="text-sm text-muted-foreground sm:hidden">{t.mobileNote}</p>

      {scanError && (
        <p role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl bg-red-500/15 p-4 text-sm text-red-200">
          {t.scanError} {scanError}
          <button type="button" onClick={onRetryScan} className="rounded-full bg-muted px-3 py-1 text-foreground hover:bg-secondary">
            {t.retry}
          </button>
        </p>
      )}

      <section aria-label={t.filesSelected}>
        <h3 className="font-semibold text-muted-foreground">{t.filesSelected}</h3>
        {state.files.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">{t.filesNone}</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-1.5 text-sm">
            {state.files.map((f, i) => (
              <li key={`${f.name}-${i}`} className="flex items-center gap-2 rounded-xl border border-border bg-background/40 px-3 py-2">
                <span className="min-w-0 flex-1 truncate">
                  {f.name} <span className="text-muted-foreground">({Math.round(f.size / 1024)} KB)</span>
                </span>
                <button
                  type="button"
                  onClick={() => onRemoveFile(i)}
                  aria-label={fill(t.removeFile, { name: f.name })}
                  title={fill(t.removeFile, { name: f.name })}
                  className="shrink-0 rounded-full px-2 py-0.5 font-bold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <span aria-hidden="true">×</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label={t.detectedTitle}>
        <h3 className="font-semibold text-muted-foreground">{t.detectedTitle}</h3>
        <ul className="mt-3 flex flex-col gap-3">
          {PLATFORM_META.map((p) => {
            const scanned = state.scan?.platforms[p.id];
            return (
              <li key={p.id} className="rounded-2xl border border-border bg-background/40 p-4 transition-colors hover:border-primary/40">
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2.5 font-semibold">
                    <span aria-hidden className="grid size-8 place-items-center rounded-lg" style={{ background: `${p.color}22`, color: p.color }}>
                      <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden="true">
                        <path d={platformById(p.id).icon.path} />
                      </svg>
                    </span>
                    {p.label}
                  </span>
                  <Badge variant={scanned?.status === "ready" ? "secondary" : "outline"} className={scanned?.status === "ready" ? "bg-emerald-400/15 text-emerald-200" : ""}>
                    {scanned ? statusText(scanned.status) : t.statusUnknown}
                  </Badge>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t[p.helpKey]}</p>
                <a
                  href={guideHref(p.id)}
                  onClick={() => markGuideOrigin("wizard")}
                  aria-label={`${t.howDoIGetThis} — ${p.label}`}
                  className="mt-2 inline-block text-sm font-semibold text-primary underline underline-offset-4"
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
          className="mt-3 inline-block text-sm font-semibold text-primary underline underline-offset-4"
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
          <p className="mt-1 text-sm text-muted-foreground">{t.encryptedBody}</p>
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
          <p className="mt-1 text-sm text-muted-foreground">{t.unrecognizedBody}</p>
          <ul className="mt-2 list-disc pl-5 text-sm">
            {state.scan.unrecognized.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        </section>
      )}

      <section className="rounded-2xl border border-border bg-background/40 p-4">
        <h3 className="font-semibold">{t.steamPasteTitle}</h3>
        <p className="mt-1 text-sm text-muted-foreground">{t.steamPasteBody}</p>
        <Textarea
          value={state.steamText}
          onChange={(e) => {
            setSteamNotRecognized(false);
            dispatch({ type: "SET_STEAM_TEXT", text: e.target.value });
          }}
          aria-invalid={steamNotRecognized || undefined}
          aria-describedby={steamNotRecognized ? "steam-paste-error" : undefined}
          placeholder={t.steamPastePlaceholder}
          rows={5}
          className="mt-3"
        />
        <Button type="button" variant="secondary" onClick={useSteamText} disabled={state.steamText.trim().length === 0} className="mt-3">
          {t.steamPasteButton}
        </Button>
        {steamNotRecognized && (
          <p id="steam-paste-error" role="alert" className="mt-3 text-sm font-semibold text-amber-300">
            {t.steamPasteNotRecognized}
          </p>
        )}
      </section>
    </div>
  );
}
