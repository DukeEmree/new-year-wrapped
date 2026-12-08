import { useEffect, useState } from "react";
import { fontsReady } from "./fonts";
import { StoryPlayer } from "./player/StoryPlayer";
import { playableSlides } from "./slides/registry";
import { loadStats, type Stats } from "./stats";

type State = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; stats: Stats };

export default function App() {
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    Promise.all([loadStats(`${import.meta.env.BASE_URL}stats.json`), fontsReady])
      .then(([stats]) => setState({ kind: "ready", stats }))
      .catch((e: unknown) => setState({ kind: "error", message: e instanceof Error ? e.message : String(e) }));
  }, []);

  if (state.kind === "ready") {
    const slides = playableSlides(state.stats);
    if (slides.length > 0) return <StoryPlayer stats={state.stats} slides={slides} />;
  }

  return (
    <main className="grid h-dvh place-items-center bg-ink p-8">
      <div className="max-w-[38ch]">
        {state.kind === "loading" && <p className="text-2xl font-semibold text-paper-dim">Loading…</p>}
        {state.kind === "error" && (
          <>
            <p className="text-3xl font-bold">Could not open your Wrapped.</p>
            <p className="mt-3 text-sm leading-relaxed text-paper-dim">{state.message}</p>
          </>
        )}
        {state.kind === "ready" && (
          <p className="text-sm leading-relaxed text-paper-dim">
            No slides have data in stats.json yet. Run <code>bun run demo</code> for a quick preview, or place your exports in <code>data/</code> and run{" "}
            <code>bun run stats</code>.
          </p>
        )}
      </div>
    </main>
  );
}
