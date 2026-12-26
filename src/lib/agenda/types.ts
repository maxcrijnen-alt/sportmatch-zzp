import type { JobStatus, UserRole } from "@/types/database";

export type AgendaEventState =
  | "scheduled"
  | "time_changed"
  | "replacement_needed"
  | "searching"
  | "action_required"
  | "planned"
  | "confirmed"
  | "partially_confirmed"
  | "completed"
  | "closed"
  | "cancelled";

export interface AgendaEvent {
  id: string;
  jobId: string | null;
  lessonId?: string;
  sourceLabel?: string;
  scheduleChanged?: boolean;
  ended?: boolean;
  timeChanged?: boolean;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  state: AgendaEventState;
  jobStatus: JobStatus | null;
  sportName: string;
  payLabel: string;
  locationId: string;
  locationName: string;
  organizationName: string;
  instructorName: string;
  rosterInstructorName?: string;
  detailHref: string;
  /** Soort opdracht als die niet eenmalig is, zodat een reeks geen losse les lijkt. */
  jobTypeLabel?: string;
  /** Directe actie naast de detaillink, bijvoorbeeld aanmelden. */
  action?: { href: string; label: string };
}

export interface AgendaQueryContext {
  role: Extract<UserRole, "instructor" | "organization">;
  userId: string;
  organizationId?: string;
  locationId?: string | null;
  includeOpenPlanning?: boolean;
}

export interface AgendaProvider {
  readonly id: string;
  listEvents(context: AgendaQueryContext): Promise<AgendaEvent[]>;
}

/**
 * Gereserveerde providernamen voor toekomstige koppelingen. Er zijn bewust
 * geen endpoints of adapters gekoppeld totdat de officiële API-contracten en
 * autorisatiegegevens voor Gymly of SportBit beschikbaar zijn.
 */
export type FutureAgendaProviderId = "logifit" | "gymly" | "sportbit";
