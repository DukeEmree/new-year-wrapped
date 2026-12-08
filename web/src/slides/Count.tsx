import type { CSSProperties, FC } from "react";
import { formatNumber, useProgress } from "./utils";
import { useEnter } from "./world";

/** Animated counter: exponential ease-out from block entrance with tabular numerals */
export const Count: FC<{ value: number; delay?: number; duration?: number; className?: string; style?: CSSProperties }> = ({
  value,
  delay = 4,
  duration = 45,
  className,
  style,
}) => {
  const p = useProgress(useEnter() + delay, duration);
  return (
    <span className={className} style={{ fontVariantNumeric: "tabular-nums", ...style }}>
      {formatNumber(Math.round(value * p))}
    </span>
  );
};

