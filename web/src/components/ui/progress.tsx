import * as React from "react";
import { cn } from "@/lib/utils";
import { clampProgressValue } from "./progress-utils";

/** shadcn-style progress bar (plain div — no extra Radix weight on the landing chunk). `value` is a percentage 0–100. */
function Progress({
  className,
  value = 0,
  indicatorClassName,
  ...props
}: React.ComponentProps<"div"> & { value?: number; indicatorClassName?: string }) {
  const widthPct = clampProgressValue(value);
  return (
    <div
      data-slot="progress"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={widthPct}
      className={cn("relative h-2.5 w-full overflow-hidden rounded-full bg-muted", className)}
      {...props}
    >
      <div
        data-slot="progress-indicator"
        className={cn("h-full rounded-full bg-primary transition-[width] duration-300", indicatorClassName)}
        style={{ width: `${widthPct}%` }}
      />
    </div>
  );
}

export { Progress };
