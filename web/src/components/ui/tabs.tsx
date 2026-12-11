import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * shadcn-style Tabs (accessible tablist/tab/tabpanel with arrow-key support),
 * implemented without Radix so the landing chunk stays lean.
 */
const TabsCtx = React.createContext<{ value: string; setValue: (v: string) => void; baseId: string }>({ value: "", setValue: () => {}, baseId: "tabs" });

function Tabs({
  value,
  defaultValue,
  onValueChange,
  className,
  children,
  ...props
}: React.ComponentProps<"div"> & { value?: string; defaultValue?: string; onValueChange?: (v: string) => void }) {
  const [internal, setInternal] = React.useState(defaultValue ?? "");
  const current = value ?? internal;
  const setValue = React.useCallback(
    (v: string) => {
      if (value === undefined) setInternal(v);
      onValueChange?.(v);
    },
    [value, onValueChange],
  );
  // Per-instance id base so trigger/panel ids never collide across Tabs groups.
  const baseId = React.useId().replace(/:/g, "");
  const ctx = React.useMemo(() => ({ value: current, setValue, baseId }), [current, setValue, baseId]);
  return (
    <TabsCtx.Provider value={ctx}>
      <div data-slot="tabs" className={cn("flex flex-col gap-4", className)} {...props}>
        {children}
      </div>
    </TabsCtx.Provider>
  );
}

function TabsList({ className, children, ...props }: React.ComponentProps<"div">) {
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const tabs = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]'));
    const idx = tabs.indexOf(document.activeElement as HTMLElement);
    if (idx < 0) return;
    e.preventDefault();
    const next = tabs[(idx + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length];
    next?.focus();
    next?.click();
  };
  return (
    <div
      data-slot="tabs-list"
      role="tablist"
      onKeyDown={onKeyDown}
      className={cn("inline-flex w-fit max-w-full flex-wrap items-center justify-center gap-1 rounded-full border border-border bg-card/70 p-1 backdrop-blur", className)}
      {...props}
    >
      {children}
    </div>
  );
}

function TabsTrigger({ className, value, children, ...props }: React.ComponentProps<"button"> & { value: string }) {
  const ctx = React.useContext(TabsCtx);
  const active = ctx.value === value;
  return (
    <button
      data-slot="tabs-trigger"
      type="button"
      role="tab"
      id={`${ctx.baseId}-tab-${value}`}
      aria-selected={active}
      aria-controls={`${ctx.baseId}-panel-${value}`}
      tabIndex={active ? 0 : -1}
      onClick={() => ctx.setValue(value)}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold whitespace-nowrap text-muted-foreground transition-all outline-none focus-visible:ring-2 focus-visible:ring-ring hover:text-foreground",
        active && "bg-primary text-primary-foreground shadow-sm hover:text-primary-foreground",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

function TabsContent({ className, value, children, ...props }: React.ComponentProps<"div"> & { value: string }) {
  const ctx = React.useContext(TabsCtx);
  if (ctx.value !== value) return null;
  return (
    <div data-slot="tabs-content" role="tabpanel" id={`${ctx.baseId}-panel-${value}`} aria-labelledby={`${ctx.baseId}-tab-${value}`} tabIndex={0} className={cn("flex-1 outline-none", className)} {...props}>
      {children}
    </div>
  );
}

export { Tabs, TabsList, TabsTrigger, TabsContent };
