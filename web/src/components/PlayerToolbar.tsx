import { motion } from "motion/react";
import { useI18n } from "../i18n/index";
import type { Stats } from "../stats";
import { WORLDS, type World } from "../slides/world";

const WORLD_LABEL: Record<World, string> = { notifications: "Notifications", wrapped: "Wrapped", passport: "Passport" };

function downloadStats(stats: Stats): void {
  const blob = new Blob([JSON.stringify(stats, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "stats.json";
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Small toolbar outside the Remotion composition (safe shell, motion allowed).
 * Theme switching mirrors the player's own switcher (also available on its
 * start/finish overlay) so themes stay reachable while slides play.
 */
export function PlayerToolbar({
  stats,
  showDelete,
  onDeleteRequest,
  world,
  onWorldChange,
}: {
  stats: Stats;
  showDelete?: boolean;
  onDeleteRequest?: () => void;
  world?: World;
  onWorldChange?: (w: World) => void;
}) {
  const { t } = useI18n();
  const btn =
    "rounded-full bg-ink/70 px-3.5 py-2 text-[13px] font-semibold whitespace-nowrap text-paper backdrop-blur-sm transition-colors hover:bg-ink/90";

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      className="fixed right-3 bottom-3 z-40 flex max-w-[calc(100vw-1.5rem)] flex-wrap items-center justify-end gap-2 max-sm:flex-nowrap max-sm:overflow-x-auto"
      aria-label={t.themeLabel}
    >
      {world && onWorldChange && (
        <div className="hidden rounded-full bg-ink/70 p-1 backdrop-blur-sm sm:flex" role="radiogroup" aria-label={t.themeLabel}>
          {WORLDS.map((w) => (
            <button
              key={w}
              type="button"
              role="radio"
              aria-checked={world === w}
              onClick={() => onWorldChange(w)}
              className={`rounded-full px-3 py-1.5 text-[13px] font-semibold transition-colors ${
                world === w ? "bg-paper text-ink" : "text-paper-dim hover:text-paper"
              }`}
            >
              {WORLD_LABEL[w]}
            </button>
          ))}
        </div>
      )}
      {/* Later phases: PNG stills + video export. Slots stay visible but disabled. */}
      <button type="button" disabled aria-disabled="true" title={t.downloadPngSoon} className={`${btn} hidden cursor-not-allowed opacity-50 lg:block`}>
        {t.downloadPngSoon}
      </button>
      <button type="button" disabled aria-disabled="true" title={t.exportVideoSoon} className={`${btn} hidden cursor-not-allowed opacity-50 lg:block`}>
        {t.exportVideoSoon}
      </button>
      <button type="button" onClick={() => downloadStats(stats)} className={btn}>
        {t.downloadStats}
      </button>
      {showDelete && onDeleteRequest && (
        <button type="button" onClick={onDeleteRequest} className={`${btn} text-red-200 hover:bg-red-900/70`}>
          {t.deleteMyData}
        </button>
      )}
      <a href="#/" className={btn}>
        {t.home}
      </a>
    </motion.div>
  );
}
