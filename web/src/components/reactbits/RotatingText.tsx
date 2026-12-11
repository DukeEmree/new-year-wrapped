import { useEffect, useState } from "react";
import { useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

export type RotatingWord = { text: string; color: string };

/**
 * React Bits-style rotating word: cycles through words in their own colors.
 * Static (first word) when the user prefers reduced motion.
 */
export function RotatingText({
  words,
  intervalMs = 2200,
  className,
}: {
  words: RotatingWord[];
  intervalMs?: number;
  className?: string;
}) {
  const reduceMotion = useReducedMotion();
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (reduceMotion || words.length < 2) return;
    const id = window.setInterval(() => setIndex((i) => (i + 1) % words.length), intervalMs);
    return () => window.clearInterval(id);
  }, [reduceMotion, words.length, intervalMs]);

  const word = words[index] ?? words[0];
  if (!word) return null;
  return (
    <span
      className={cn("inline-block font-bold transition-opacity duration-300", className)}
      style={{ color: word.color }}
      aria-hidden={false}
    >
      {word.text}
    </span>
  );
}
