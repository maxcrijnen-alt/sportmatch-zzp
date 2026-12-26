import { dateInAmsterdam } from "@/lib/datetime/amsterdam";
import type { AgendaEvent } from "@/lib/agenda/types";

/** Eerste dag vanaf vandaag waarop iets staat, zodat een weekoverzicht nooit
 * onnodig leeg opent (bijvoorbeeld in het weekend). */
export function firstUpcomingDate(
  events: readonly Pick<AgendaEvent, "date">[],
  now: Date,
): string | undefined {
  const today = dateInAmsterdam(now);
  return events
    .map((event) => event.date)
    .filter((date) => date >= today)
    .sort()[0];
}
