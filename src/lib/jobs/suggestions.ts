export interface JobSuggestion {
  user_id: string;
  available: boolean | null;
  qualified: boolean | null;
  nearby: boolean | null;
  rate_fits: boolean | null;
  worked_together: boolean;
  reliability: number | null;
}

/** Alleen wat we echt weten; ontbrekende gegevens blijven weg, behalve de
 * beschikbaarheid, want die bepaalt of uitnodigen zin heeft. */
export function suggestionReasons(candidate: JobSuggestion) {
  const reason = (value: boolean | null, yes: string, no: string) =>
    value === null ? [] : [value ? yes : no];

  return [
    candidate.available === null
      ? "Beschikbaarheid onbekend"
      : candidate.available
        ? "Beschikbaar volgens rooster"
        : "Controleer beschikbaarheid",
    ...reason(candidate.qualified, "Diploma’s kloppen", "Mist een diploma"),
    ...reason(candidate.nearby, "Binnen reisafstand", "Buiten reisafstand"),
    ...reason(candidate.rate_fits, "Uurtarief past", "Hoger uurtarief"),
    ...(candidate.reliability === null
      ? []
      : [`Betrouwbaarheid ${candidate.reliability}%`]),
    ...(candidate.worked_together ? ["Eerder samengewerkt"] : []),
  ];
}
