import * as React from "react";
import { cn } from "@/lib/utils";

/** React Bits-style spotlight card: a soft radial glow follows the cursor. */
function SpotlightCard({ className, children, ...props }: React.ComponentProps<"div">) {
  const ref = React.useRef<HTMLDivElement>(null);
  const onMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty("--spot-x", `${e.clientX - rect.left}px`);
    el.style.setProperty("--spot-y", `${e.clientY - rect.top}px`);
  };
  return (
    <div ref={ref} onMouseMove={onMove} className={cn("site-spotlight", className)} {...props}>
      {children}
    </div>
  );
}

export { SpotlightCard };
