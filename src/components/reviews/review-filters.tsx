import { ArrowDownUp, Star } from "lucide-react";
import { FilterChip, FilterChips } from "@/components/ui/filter-chips";
import type { ReviewSort } from "@/lib/reviews/filter";

const sortOptions: { value: ReviewSort; label: string }[] = [
  { value: "recent", label: "Nieuwste" },
  { value: "oldest", label: "Oudste" },
  { value: "highest", label: "Hoogste" },
  { value: "lowest", label: "Laagste" },
];

/** Filter op sterren en volgorde. Elke keuze is een link, dus direct toegepast. */
function ReviewFilters({
  basePath,
  stars,
  sort,
  params = {},
  hash = "",
}: {
  basePath: string;
  stars: number | null;
  sort: ReviewSort;
  /** Overige queryparameters die behouden moeten blijven. */
  params?: Record<string, string | undefined>;
  hash?: string;
}) {
  const href = (next: { stars?: number | null; sort?: ReviewSort }) => {
    const query = new URLSearchParams();
    for (const [name, value] of Object.entries(params)) {
      if (value) query.set(name, value);
    }
    const nextStars = next.stars === undefined ? stars : next.stars;
    const nextSort = next.sort ?? sort;
    if (nextStars) query.set("stars", String(nextStars));
    if (nextSort !== "recent") query.set("sort", nextSort);
    const value = query.toString();
    return `${basePath}${value ? `?${value}` : ""}${hash}`;
  };

  return (
    <div className="space-y-1.5">
      <FilterChips label="Filter op sterren">
        <FilterChip active={stars === null} href={href({ stars: null })}>
          Alle
        </FilterChip>
        {[5, 4, 3, 2, 1].map((value) => (
          <FilterChip
            active={stars === value}
            aria-label={`${value} ${value === 1 ? "ster" : "sterren"}`}
            href={href({ stars: value })}
            key={value}
          >
            <span className="tabular-nums">{value}</span>
            <Star className="h-3.5 w-3.5 fill-warning text-warning" />
          </FilterChip>
        ))}
      </FilterChips>
      <div className="flex items-center gap-2">
        <ArrowDownUp
          aria-hidden="true"
          className="hidden h-3.5 w-3.5 shrink-0 text-muted-foreground sm:block"
        />
        <FilterChips className="min-w-0 max-sm:flex-1" label="Volgorde">
          {sortOptions.map((option) => (
            <FilterChip
              active={sort === option.value}
              href={href({ sort: option.value })}
              key={option.value}
            >
              {option.label}
            </FilterChip>
          ))}
        </FilterChips>
      </div>
    </div>
  );
}

export { ReviewFilters };
