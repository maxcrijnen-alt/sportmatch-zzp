import type { AgendaEvent, AgendaEventState } from "@/lib/agenda/types";
import type { ApplicationStatus, JobStatus } from "@/types/database";

/** Dezelfde statussen, verwoord vanuit de instructeur. */
export const instructorStateLabels: Partial<Record<AgendaEventState, string>> = {
  searching: "Open",
  action_required: "In behandeling",
  planned: "Bevestig nu",
};

/**
 * Afspraken van de instructeur per opdracht. Eén bevestigde les telt voor de
 * hele opdracht, ook als andere lessen in hetzelfde blok nog open zijn.
 */
export function ownAgreements(
  events: readonly Pick<AgendaEvent, "jobId" | "state">[],
  jobId: string,
): { selected: boolean; confirmed: boolean } {
  const states = events
    .filter((event) => event.jobId === jobId)
    .map((event) => event.state);
  return {
    // Gekozen door de sportschool, maar nog niet zelf bevestigd.
    selected: states.includes("planned"),
    confirmed: states.includes("confirmed"),
  };
}

/**
 * Status van een opdracht voor één instructeur. Zegt alleen iets over de eigen
 * reactie; of anderen hebben gereageerd is voor instructeurs niet zichtbaar.
 */
export function deriveInstructorState({
  jobStatus,
  applicationStatus,
  selected = false,
  confirmed = false,
}: {
  jobStatus: JobStatus;
  applicationStatus?: ApplicationStatus | null;
  /** De sportschool koos deze instructeur; de eigen bevestiging ontbreekt. */
  selected?: boolean;
  confirmed?: boolean;
}): { state: AgendaEventState; label?: string } {
  const jobEnded =
    jobStatus === "cancelled" ||
    jobStatus === "completed" ||
    jobStatus === "closed";

  if (confirmed) return { state: jobEnded ? jobStatus : "confirmed" };
  if (applicationStatus === "withdrawn") {
    return { state: "cancelled", label: "Ingetrokken" };
  }
  if (applicationStatus === "rejected") {
    return { state: "cancelled", label: "Afgewezen" };
  }
  if (jobEnded) return { state: jobStatus };
  // De opdracht is met iemand anders bevestigd.
  if (jobStatus === "confirmed") return { state: "closed" };

  const state = selected
    ? "planned"
    : applicationStatus
      ? "action_required"
      : "searching";
  return { state, label: instructorStateLabels[state] };
}
