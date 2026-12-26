import type { AgendaEvent } from "@/lib/agenda/types";
import { deriveInstructorState } from "@/lib/jobs/instructor-state";
import { describePay, type JobWithRelations } from "@/lib/jobs/queries";
import { remainingLessonDates } from "@/lib/jobs/schedule";
import { notableJobTypeLabel } from "@/lib/labels";
import type { ApplicationStatus } from "@/types/database";

/**
 * Open opdrachten voor het weekoverzicht van de instructeur: één blok per dag
 * waarop de les nog niet voorbij is, met een aanmeldknop zolang er nog geen
 * eigen reactie is. Afgesloten reacties staan bij "Mijn reacties".
 */
export function openJobAgendaEvents(
  jobs: JobWithRelations[],
  applicationStatusByJob: ReadonlyMap<string, ApplicationStatus>,
  now: Date,
): AgendaEvent[] {
  return jobs.flatMap((job) => {
    const applicationStatus = applicationStatusByJob.get(job.id);
    if (applicationStatus === "rejected" || applicationStatus === "withdrawn") {
      return [];
    }
    const { state } = deriveInstructorState({
      jobStatus: job.status,
      applicationStatus,
    });
    const detailHref = `/opdrachten/${job.id}`;

    return remainingLessonDates(job, now).map((date) => ({
      id: `open-${job.id}-${date}`,
      jobId: job.id,
      title: job.title,
      date,
      startTime: job.start_time,
      endTime: job.end_time,
      state,
      jobStatus: job.status,
      jobTypeLabel: notableJobTypeLabel(job.job_type),
      sportName: job.sport?.name ?? "Sportles",
      payLabel: describePay(job),
      locationId: job.location_id,
      locationName: job.location?.city?.name ?? job.location?.name ?? "Onbekend",
      organizationName: job.organization?.name ?? "Sportschool",
      instructorName: "",
      detailHref,
      action: applicationStatus
        ? undefined
        : { href: `${detailHref}#aanmelden`, label: "Aanmelden" },
    }));
  });
}
