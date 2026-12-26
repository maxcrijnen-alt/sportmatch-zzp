import { hasRemainingLesson, type RecurringSchedule } from "@/lib/jobs/schedule";
import { RespondInvitationForm } from "@/components/jobs/respond-invitation-form";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarCheck, Inbox, Mail, Send } from "lucide-react";
import { JobStatusIndicator } from "@/components/jobs/job-status-indicator";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Page,
  PageHeader,
  Panel,
  PanelHeader,
  PanelList,
} from "@/components/ui/page";
import { getSessionProfile } from "@/lib/auth/session";
import {
  formatShortDate,
  formatTime,
} from "@/lib/labels";
import { withdrawApplicationAction } from "@/lib/jobs/actions";
import { deriveInstructorState } from "@/lib/jobs/instructor-state";
import { createClient } from "@/lib/supabase/server";
import type { AgendaEventState } from "@/lib/agenda/types";
import type {
  Job,
  JobApplication,
  JobInvitation,
} from "@/types/database";

export const metadata: Metadata = {
  title: "Mijn reacties",
};

interface JobSummary
  extends Pick<
    Job,
    "id" | "title" | "starts_on" | "start_time" | "end_time" | "job_type" | "status"
  > {
  recurrence: RecurringSchedule["recurrence"];
  location: { city: { name: string } | null } | null;
}

interface AgreementRow {
  id: string;
  job_id: string;
  confirmed_at: string | null;
  job: JobSummary | null;
}

const JOB_SUMMARY_SELECT = `
  id, title, starts_on, start_time, end_time, job_type, status,
  recurrence:job_recurrence_rules(interval_weeks,ends_on,occurrence_count),
  location:organization_locations (city:cities (name))
`;

/** Eén opdracht met de status als duidelijk vakje ervoor. */
function ResponseRow({
  job,
  jobId,
  status,
  children,
}: {
  job: JobSummary | null;
  jobId: string;
  status?: { state: AgendaEventState; label?: string };
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 sm:px-5">
      <div className="min-w-0 flex-1 basis-52">
        <Link
          className="text-sm font-semibold text-foreground hover:text-primary"
          href={`/opdrachten/${jobId}`}
        >
          {job?.title ?? "Opdracht"}
        </Link>
        {job ? (
          <p className="text-[13px] text-muted-foreground">
            {[
              formatShortDate(job.starts_on),
              `${formatTime(job.start_time)}–${formatTime(job.end_time)}`,
              job.location?.city?.name,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {status ? <JobStatusIndicator label={status.label} state={status.state} /> : null}
        {children}
      </div>
    </div>
  );
}

export default async function MijnReactiesPage() {
  const profile = await getSessionProfile();
  const supabase = await createClient();

  if (!profile || !supabase) {
    redirect("/login");
  }

  const [
    applicationsResult,
    invitationsResult,
    confirmationsResult,
    segmentConfirmationsResult,
  ] = await Promise.all([
    supabase
      .from("job_applications")
      .select(`*, job:jobs (${JOB_SUMMARY_SELECT})`)
      .eq("instructor_id", profile.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("job_invitations")
      .select(`*, job:jobs (${JOB_SUMMARY_SELECT})`)
      .eq("instructor_id", profile.id)
      .eq("status", "pending"),
    supabase
      .from("job_confirmations")
      .select(`*, job:jobs (${JOB_SUMMARY_SELECT})`)
      .eq("instructor_id", profile.id),
    supabase
      .from("job_segment_confirmations")
      .select(`id, job_id, confirmed_at, job:jobs (${JOB_SUMMARY_SELECT})`)
      .eq("instructor_id", profile.id)
      .is("cancelled_at", null),
  ]);

  const applications =
    (applicationsResult.data as unknown as (JobApplication & {
      job: JobSummary | null;
    })[]) ?? [];
  const invitations =
    ((invitationsResult.data as unknown as (JobInvitation & {
      job: JobSummary | null;
    })[]) ?? []).filter(({ job }) =>
      job?.status === "open" && hasRemainingLesson(job, new Date()) &&
      !applications.some((application) => application.job_id === job.id),
    );
  const agreements = [
    ...((confirmationsResult.data as unknown as AgreementRow[] | null) ?? []),
    ...((segmentConfirmationsResult.data as unknown as AgreementRow[] | null) ?? []),
  ];
  // Eén rij per opdracht, ook als er meerdere lessen bevestigd zijn.
  const confirmations = Array.from(
    new Map(
      agreements
        .filter((agreement) => agreement.confirmed_at)
        .map((agreement) => [agreement.job_id, agreement]),
    ).values(),
  );
  const confirmedJobIds = new Set(confirmations.map(({ job_id }) => job_id));
  const selectedJobIds = new Set(
    agreements.filter(({ confirmed_at }) => !confirmed_at).map(({ job_id }) => job_id),
  );
  // Bevestigde opdrachten staan al in de lijst erboven. Een reactie die nog
  // loopt (bijvoorbeeld op een tweede les) blijft hier in te trekken.
  const openApplications = applications.filter(
    ({ job_id, status }) => status === "pending" || !confirmedJobIds.has(job_id),
  );

  return (
    <Page width="medium">
      <PageHeader title="Mijn reacties" />

      {invitations.length > 0 ? (
        <Panel className="border-primary/30 ring-1 ring-primary/10">
          <PanelHeader
            count={invitations.length}
            icon={Mail}
            iconClassName="bg-primary-soft text-primary"
            title="Uitnodigingen"
          />
          <PanelList>
            {invitations.map((invitation) => (
              <ResponseRow
                job={invitation.job}
                jobId={invitation.job_id}
                key={invitation.id}
              >
                <RespondInvitationForm id={invitation.id} />
              </ResponseRow>
            ))}
          </PanelList>
        </Panel>
      ) : null}

      {confirmations.length > 0 ? (
        <Panel>
          <PanelHeader
            count={confirmations.length}
            icon={CalendarCheck}
            iconClassName="bg-primary-soft text-primary"
            title="Bevestigd"
          />
          <PanelList>
            {confirmations.map((confirmation) => (
              <ResponseRow
                job={confirmation.job}
                jobId={confirmation.job_id}
                key={confirmation.id}
                status={deriveInstructorState({
                  jobStatus: confirmation.job?.status ?? "confirmed",
                  confirmed: true,
                })}
              />
            ))}
          </PanelList>
        </Panel>
      ) : null}

      {openApplications.length > 0 || confirmations.length === 0 ? (
        <Panel>
          <PanelHeader count={openApplications.length} icon={Send} title="Reacties" />
          {openApplications.length === 0 ? (
            <EmptyState
              action={
                <Link
                  href="/opdrachten"
                  className={buttonVariants({ variant: "outline" })}
                >
                  Opdrachten bekijken
                </Link>
              }
              className="py-8"
              icon={Inbox}
              title="Nog geen reacties"
            />
          ) : (
            <PanelList>
              {openApplications.map((application) => (
                <ResponseRow
                  job={application.job}
                  jobId={application.job_id}
                  key={application.id}
                  status={deriveInstructorState({
                    jobStatus: application.job?.status ?? "open",
                    applicationStatus: application.status,
                    selected: selectedJobIds.has(application.job_id),
                  })}
                >
                  {application.status === "pending" ? (
                    <form action={withdrawApplicationAction.bind(null, application.id)}>
                      <Button size="sm" type="submit" variant="ghost">
                        Intrekken
                      </Button>
                    </form>
                  ) : null}
                </ResponseRow>
              ))}
            </PanelList>
          )}
        </Panel>
      ) : null}
    </Page>
  );
}
