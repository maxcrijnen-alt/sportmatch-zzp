import { cn } from "@/lib/utils";
import Link from "next/link";
import { ArrowRight, Sparkles } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

/** De belangrijkste eerstvolgende actie, bovenaan het dashboard. */
function FocusCard({
  title,
  href,
  cta,
}: {
  title: string;
  href: string;
  cta: string;
}) {
  return (
    <section
      aria-label="Wat vraagt aandacht?"
      className="relative overflow-hidden rounded-xl border border-primary/20 bg-card shadow-card"
    >
      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-primary" />
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 pl-5 sm:pl-6">
        <div className="flex min-w-0 flex-1 basis-44 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
            <Sparkles className="h-4 w-4" />
          </span>
          <h2 className="min-w-0 text-[15px] font-semibold leading-snug tracking-tight sm:text-base">
            {title}
          </h2>
        </div>
        <Link className={cn(buttonVariants(), "max-sm:flex-1")} href={href}>
          {cta}
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </section>
  );
}

export { FocusCard };
