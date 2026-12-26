export interface JobSuggestion {
  user_id: string;
  available: boolean | null;
  qualified: boolean | null;
  nearby: boolean | null;
  rate_fits: boolean | null;
  worked_together: boolean;
  reliability: number | null;
}

export function suggestionReasons(candidate: JobSuggestion) {
  return [
    candidate.available === null
      ? "Beschikbaarheid onbekend"
      : candidate.available
        ? "Beschikbaar volgens rooster"
        : "Controleer beschikbaarheid",
    candidate.qualified === null
      ? "Geen diploma-eisen"
      : candidate.qualified
        ? "Gevraagde diploma’s opgegeven"
        : "Diploma’s niet allemaal opgegeven",
    candidate.nearby === null
      ? "Reisafstand onbekend"
      : candidate.nearby
        ? "Binnen reisafstand"
        : "Buiten reisafstand",
    candidate.rate_fits === null
      ? "Uurtarief niet vergelijkbaar"
      : candidate.rate_fits
        ? "Uurtarief past"
        : "Hoger uurtarief",
    candidate.reliability === null
      ? "Nog geen betrouwbaarheidsscore"
      : `Betrouwbaarheid ${candidate.reliability}%`,
    ...(candidate.worked_together ? ["Eerder samengewerkt"] : []),
  ];
}
