import Link from "next/link";
import * as React from "react";
import { cn } from "@/lib/utils";

/** Rij met filterlinks; schuift op smalle schermen horizontaal. */
function FilterChips({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <nav
      aria-label={label}
      className={cn(
        "relative -mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0",
        className,
      )}
    >
      {children}
    </nav>
  );
}

function FilterChip({
  href,
  active,
  muted = false,
  children,
  ...props
}: {
  href: string;
  active: boolean;
  /** Rustiger weergeven, bijvoorbeeld zonder resultaten. */
  muted?: boolean;
  children: React.ReactNode;
  "aria-label"?: string;
}) {
  return (
    <Link
      aria-current={active ? "page" : undefined}
      className={cn(
        "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
        active
          ? "border-primary/30 bg-primary-soft text-primary-soft-foreground"
          : "border-border bg-card text-muted-foreground hover:text-foreground",
        muted && !active && "opacity-60",
      )}
      href={href}
      scroll={false}
      {...props}
    >
      {children}
    </Link>
  );
}

export { FilterChip, FilterChips };
