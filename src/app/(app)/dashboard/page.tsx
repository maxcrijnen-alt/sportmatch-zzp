import { cn } from "@/lib/utils";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CalendarCheck,
  CalendarDays,
  ChevronRight,
  Clock3,
  Inbox,
  Mail,
  Plus,
  Send,
  ShieldCheck,
  X,
} from "lucide-react";
import { DashboardTodoList } from "@/components/dashboard/dashboard-todo-list";
import { FocusCard } from "@/components/dashboard/focus-card";
import { JobStatusIndicator } from "@/components/jobs/job-status-indicator";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { DateBadge } from "@/components/ui/date-badge";
import {
  Page,
  PageHeader,
  Panel,
  PanelEmpty,
  PanelHeader,
  PanelList,
} from "@/components/ui/page";
import { StatTile } from "@/components/ui/stat-tile";
import { getSessionProfile } from "@/lib/auth/session";
import {
  amsterdamDateTimeToInstant,
} from "@/lib/datetime/amsterdam";
import { nextUrgentLesson, hasRemainingLesson, type RecurringSchedule } from "@/lib/jobs/schedule";
import { deriveJobWorkflow } from "@/lib/jobs/workflow";
import { fetchJobConfirmations } from "@/lib/jobs/workflow-query";
import { sportMatchAgendaProvider } from "@/lib/agenda/sportmatch-provider";
import { jobStatusIndicatorLabels } from "@/components/jobs/job-status-indicator";
import { subscriptionGrantsAccess } from "@/lib/billing/access";
import { getOrgContext } from "@/lib/org/context";
import { resolveLocationFilter } from "@/lib/org/location-filter";
import { formatShortDate, formatTime } from "@/lib/labels";
import { createClient } from "@/lib/supabase/server";
import type { JobStatus, Subscription } from "@/types/database";

export const metadata: Metadata = {
  title: "Dashboard",
};

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ location?: string }>;
}) {
  const profile = await getSessionProfile();
  const supabase = await createClient();

  if (!profile || !supabase) {
    redirect("/login");
  }

  if (!profile.onboarding_completed && profile.role !== "admin") {
    redirect("/onboarding");
  }

  if (profile.role === "admin") {
    redirect("/admin");
  }

  if (profile.role === "organization") {
    const orgContext = await getOrgContext();

    if (!orgContext) {
      redirect("/onboarding");
    }

    const params = await searchParams;
    const selectedLocationId = await resolveLocationFilter(
      orgContext.locations,
      params.location,
    );
    const locationIds = selectedLocationId
      ? [selectedLocationId]
      : orgContext.locations.map((location) => location.id);

    let jobsQuery = supabase
      .from("jobs")
      .select(
        `id, status, title, starts_on, start_time, end_time,
        segments:job_segments(id, start_time, end_time),
        recurrence:job_recurrence_rules(interval_weeks, ends_on, occurrence_count)`,
      )
      .eq("organization_id", orgContext.organization.id)
      .in("status", ["open", "confirmed"]);
    let applicationsQuery = supabase
      .from("job_applications")
      .select("id, job_id, job:jobs!inner(organization_id, location_id)")
      .eq("job.organization_id", orgContext.organization.id)
      .eq("job.status", "open")
      .eq("status", "pending");

    if (selectedLocationId) {
      jobsQuery = jobsQuery.eq("location_id", selectedLocationId);
      applicationsQuery = applicationsQuery.eq(
        "job.location_id",
        selectedLocationId,
      );
    }

    const [jobsResult, subsResult, applicationsResult, pendingReviewResult] =
      await Promise.all([
        jobsQuery,
        locationIds.length > 0
          ? supabase.from("subscriptions").select("*").in("location_id", locationIds)
          : Promise.resolve({ data: [] as Subscription[] }),
        applicationsQuery,
        supabase.rpc("has_pending_review", { target_user: profile.id }),
      ]);

    const subscriptions = (subsResult.data as Subscription[] | null) ?? [];
    const hasInactiveLocation = subscriptions.some(
      (subscription) => !subscriptionGrantsAccess(subscription),
    );
    const now = new Date();
    const openJobs =
      ((jobsResult.data as unknown as
        | {
            id: string;
            status: JobStatus;
            title: string;
            starts_on: string;
            start_time: string;
            end_time: string;
            segments: { id: string; start_time: string; end_time: string }[];
            recurrence: {
              interval_weeks: number;
              ends_on: string | null;
              occurrence_count: number | null;
            } | null;
          }[]
        | null) ?? []).filter((job) => hasRemainingLesson(job, now));
    const openJobIds = openJobs.map((job) => job.id);
    const activeIds = new Set(openJobIds);
    const pendingApplications =
      ((applicationsResult.data as { id: string; job_id: string }[] | null) ?? [])
        .filter((row) => activeIds.has(row.job_id));

    const pendingByJob = new Map<string, number>();
    for (const application of pendingApplications) {
      pendingByJob.set(
        application.job_id,
        (pendingByJob.get(application.job_id) ?? 0) + 1,
      );
    }
    const { wholeByJob, segmentsByJob } =
      await fetchJobConfirmations(openJobIds);
    const workflowInputs = openJobs.map((job) => ({
      ...job,
      segments: job.segments ?? [],
      confirmations: wholeByJob.get(job.id) ?? [],
      segmentConfirmations: segmentsByJob.get(job.id) ?? [],
      pendingApplicationCount: pendingByJob.get(job.id) ?? 0,
    }));
    const workflowByJob = new Map(
      workflowInputs.map((job) => [job.id, deriveJobWorkflow(job)]),
    );
    const openJobCount = workflowInputs.filter(
      (job) => !workflowByJob.get(job.id)!.fullyCovered,
    ).length;
    const pendingApplicationCount = pendingApplications.length;
    const pendingConfirmationCount = [...workflowByJob.values()].filter(
      (item) => item.hasPendingConfirmation,
    ).length;
    const hasPendingReview = pendingReviewResult.data === true;
    const searchingJobCount = [...workflowByJob.values()].filter(
      (item) =>
        item.state === "searching" ||
        (item.state === "partially_confirmed" && !item.hasPendingConfirmation),
    ).length;
    const urgentJobs = workflowInputs
      .flatMap((job) => {
        const lesson = nextUrgentLesson(job, now);
        return lesson
          ? [{ ...job, starts_on: lesson.date, start_time: lesson.startTime }]
          : [];
      })
      .sort((left, right) =>
        `${left.starts_on}T${left.start_time}`.localeCompare(
          `${right.starts_on}T${right.start_time}`,
        ),
      );

    const todoItems = [
      ...(hasPendingReview
        ? [
            {
              title: "Review achterlaten",
              href: "/organisatie/reviews?view=given",
            },
          ]
        : []),
      ...(pendingApplicationCount > 0
        ? [
            {
              title: "Reacties beoordelen",
              count: pendingApplicationCount,
              href: "/organisatie/kandidaten",
            },
          ]
        : []),
      ...(searchingJobCount > 0
        ? [
            {
              title: "Instructeur zoeken",
              count: searchingJobCount,
              href: "/organisatie/opdrachten?status=zoeken",
            },
          ]
        : []),
      ...(hasInactiveLocation
        ? [
            {
              title: "Abonnement vestiging controleren",
              href: "/abonnement",
            },
          ]
        : []),
    ];

    const primaryAction =
      pendingConfirmationCount > 0
        ? {
            title: `${pendingConfirmationCount} ${
              pendingConfirmationCount === 1 ? "opdracht wacht" : "opdrachten wachten"
            } op bevestiging`,
            href: "/organisatie/opdrachten?status=actie",
            cta: "Bekijken",
          }
        : pendingApplicationCount > 0
          ? {
              title: `${pendingApplicationCount} nieuwe ${
                pendingApplicationCount === 1 ? "reactie" : "reacties"
              }`,
              href: "/organisatie/kandidaten",
              cta: "Bekijk kandidaten",
            }
          : searchingJobCount > 0
            ? {
                title: `${searchingJobCount} ${
                  searchingJobCount === 1 ? "opdracht" : "opdrachten"
                } zonder instructeur`,
                href: "/organisatie/opdrachten?status=zoeken",
                cta: "Bekijken",
              }
            : {
                title: openJobCount > 0 ? "Alles is opgevolgd" : "Er staat niets open",
                href: openJobCount > 0 ? "/agenda" : "/organisatie/opdrachten/nieuw",
                cta: openJobCount > 0 ? "Bekijk agenda" : "Nieuwe opdracht",
              };

    return (
      <Page>
        <PageHeader
          actions={
            <Link
              href="/organisatie/opdrachten/nieuw"
              className={cn(buttonVariants({}), "w-full sm:w-auto")}
            >
              <Plus className="h-4 w-4" />
              Nieuwe opdracht
            </Link>
          }
          title={orgContext.organization.name}
        />

        {hasInactiveLocation ? (
          <Alert variant="warning">
            <AlertTitle>Niet alle vestigingen hebben actieve toegang</AlertTitle>
            <AlertDescription>
              Daar kun je niets plaatsen of bevestigen.{" "}
              <Link className="font-medium underline" href="/abonnement">
                Bekijk abonnementen
              </Link>
            </AlertDescription>
          </Alert>
        ) : null}

        <FocusCard
        cta={primaryAction.cta}
        href={primaryAction.href}
        title={primaryAction.title}
      />

        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          <StatTile
            href="/organisatie/opdrachten?status=zoeken"
            icon={X}
            label="Nog niemand"
            tone={searchingJobCount > 0 ? "danger" : "default"}
            value={searchingJobCount}
          />
          <StatTile
            href="/organisatie/kandidaten"
            icon={Inbox}
            label="Reacties"
            tone={pendingApplicationCount > 0 ? "warning" : "default"}
            value={pendingApplicationCount}
          />
          <StatTile
            href="/organisatie/opdrachten?status=actie"
            icon={Clock3}
            label="Wacht op bevestiging"
            tone={pendingConfirmationCount > 0 ? "warning" : "default"}
            value={pendingConfirmationCount}
          />
        </div>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <Panel>
            <PanelHeader
              count={urgentJobs.length}
              actions={
                <Link
                  className={buttonVariants({ size: "sm", variant: "ghost" })}
                  href="/agenda"
                >
                  <CalendarDays className="h-3.5 w-3.5" />
                  Agenda
                </Link>
              }
              description="Binnen 7 dagen"
              icon={AlertTriangle}
              iconClassName="bg-destructive-soft text-destructive"
              title="Urgentie"
            />

            {urgentJobs.length > 0 ? (
              <PanelList>
                {urgentJobs.slice(0, 5).map((job) => {
                  const workflowState = workflowByJob.get(job.id)!.state;
                  const workflowLabel = jobStatusIndicatorLabels[workflowState];

                  return (
                    <Link
                      className="group flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-subtle sm:px-5"
                      href={`/organisatie/opdrachten/${job.id}`}
                      key={job.id}
                    >
                      <DateBadge date={job.starts_on} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium group-hover:text-primary">
                          {job.title}
                        </p>
                        <p className="text-[13px] tabular-nums text-muted-foreground">
                          {formatTime(job.start_time)}
                        </p>
                      </div>
                      <span className="flex shrink-0 items-center gap-2">
                        <span
                          aria-hidden="true"
                          className="hidden text-[13px] font-medium text-muted-foreground sm:inline"
                        >
                          {workflowLabel}
                        </span>
                        <JobStatusIndicator
                          showLabel={false}
                          size="sm"
                          state={workflowState}
                        />
                      </span>
                    </Link>
                  );
                })}
                {urgentJobs.length > 5 ? (
                  <Link
                    className="flex items-center gap-1 px-4 py-3 text-sm font-medium text-primary hover:bg-subtle sm:px-5"
                    href="/organisatie/opdrachten"
                  >
                    Alle urgente opdrachten
                    <ChevronRight className="h-4 w-4" />
                  </Link>
                ) : null}
              </PanelList>
            ) : (
              <PanelEmpty>Alles is ingevuld.</PanelEmpty>
            )}
          </Panel>

          <DashboardTodoList items={todoItems} />
        </div>
      </Page>
    );
  }

  // Instructeur
  const planning = `job_id, job:jobs!inner(status,starts_on,end_time,
    recurrence:job_recurrence_rules(interval_weeks,ends_on,occurrence_count))`;
  const [
    subscriptionResult,
    applicationsResult,
    invitationsResult,
    pendingConfirmationsResult,
    pendingSegmentConfirmationsResult,
    confirmedEvents,
    vogResult,
    validVogResult,
    instructorProfileResult,
    pendingReviewResult,
  ] = await Promise.all([
    supabase
      .from("subscriptions")
      .select("*")
      .eq("instructor_id", profile.id)
      .maybeSingle(),
    supabase
      .from("job_applications")
      .select(planning)
      .eq("job.status", "open")
      .eq("instructor_id", profile.id)
      .eq("status", "pending"),
    supabase
      .from("job_invitations")
      .select(planning)
      .eq("job.status", "open")
      .eq("instructor_id", profile.id)
      .eq("status", "pending"),
    supabase
      .from("job_confirmations")
      .select(planning)
      .eq("job.status", "open")
      .eq("instructor_id", profile.id)
      .not("organization_agreed_at", "is", null)
      .is("instructor_agreed_at", null)
      .is("confirmed_at", null),
    supabase
      .from("job_segment_confirmations")
      .select(planning)
      .eq("job.status", "open")
      .eq("instructor_id", profile.id)
      .not("organization_agreed_at", "is", null)
      .is("instructor_agreed_at", null)
      .is("confirmed_at", null)
      .is("cancelled_at", null),
    sportMatchAgendaProvider.listEvents({
      role: "instructor",
      userId: profile.id,
    }),
    supabase
      .from("document_uploads")
      .select("status, expires_at, created_at")
      .eq("user_id", profile.id)
      .eq("doc_type", "vog")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase.rpc("has_valid_vog", { target_user: profile.id }),
    supabase
      .from("instructor_profiles")
      .select(
        "hourly_rate_cents, travel_distance_km, work_experience, years_experience",
      )
      .eq("user_id", profile.id)
      .maybeSingle(),
    supabase.rpc("has_pending_review", { target_user: profile.id }),
  ]);

  const subscription = subscriptionResult.data as Subscription | null;
  const hasAccess = subscriptionGrantsAccess(subscription);
  const now = new Date();
  function activeJobs(rows: unknown) {
    type Row = { job_id: string; job: (RecurringSchedule & { end_time: string }) | null };
    return ((rows as Row[] | null) ?? [])
      .filter(({ job }) => job && hasRemainingLesson(job, now))
      .map(({ job_id }) => job_id);
  }
  const pendingApplications = new Set(activeJobs(applicationsResult.data));
  const pendingApplicationCount = pendingApplications.size;
  const pendingInvitationCount = activeJobs(invitationsResult.data)
    .filter((id) => !pendingApplications.has(id)).length;

  const pendingConfirmationJobIds = new Set([
    ...activeJobs(pendingConfirmationsResult.data),
    ...activeJobs(pendingSegmentConfirmationsResult.data),
  ]);
  const pendingConfirmationCount = pendingConfirmationJobIds.size;
  const firstPendingConfirmationJobId =
    Array.from(pendingConfirmationJobIds)[0] ?? null;

  const nextEvent = confirmedEvents.find(
    (event) =>
      event.state === "confirmed" &&
      (amsterdamDateTimeToInstant(event.date, event.endTime)?.getTime() ?? 0) >
        now.getTime(),
  );
  const nextConfirmedJob = nextEvent
    ? {
        id: nextEvent.jobId,
        title: nextEvent.title,
        starts_on: nextEvent.date,
        start_time: nextEvent.startTime,
      }
    : null;

  const latestVog = vogResult.data as
    | { status: string; expires_at: string | null; created_at: string }
    | null;
  const vogValid = validVogResult.data === true;

  const instructorDetails = instructorProfileResult.data as
    | {
        hourly_rate_cents: number | null;
        travel_distance_km: number | null;
        work_experience: string | null;
        years_experience: number | null;
      }
    | null;

  const profileNeedsAttention =
    !profile.phone ||
    (!profile.city_id && !profile.custom_city) ||
    !instructorDetails?.hourly_rate_cents ||
    !instructorDetails?.travel_distance_km ||
    !instructorDetails?.work_experience;
  const hasPendingReview = pendingReviewResult.data === true;

  const todoItems = [
    ...(hasPendingReview
      ? [
          {
            title: "Review achterlaten",
            href: "/reviews?view=given",
          },
        ]
      : []),
    ...(pendingInvitationCount > 0
      ? [
          {
            title: "Uitnodiging beantwoorden",
            count: pendingInvitationCount,
            href: "/mijn-reacties",
          },
        ]
      : []),
    ...(pendingConfirmationCount > 0
      ? [
          {
            title: "Opdracht bevestigen",
            count: pendingConfirmationCount,
            href: firstPendingConfirmationJobId
              ? `/opdrachten/${firstPendingConfirmationJobId}`
              : "/mijn-reacties",
          },
        ]
      : []),
    ...(!vogValid
      ? [
          {
            title:
              latestVog?.status === "pending"
                ? "VOG wacht op controle"
                : "VOG inleveren",
            href: "/documenten",
          },
        ]
      : []),
    ...(profileNeedsAttention
      ? [
          {
            title: "Profiel aanvullen",
            href: "/profiel",
          },
        ]
      : []),
  ];

  const primaryAction =
    pendingInvitationCount > 0
      ? {
          title:
            pendingInvitationCount === 1
              ? "Een sportschool nodigt je uit"
              : `${pendingInvitationCount} sportscholen nodigen je uit`,
          href: "/mijn-reacties",
          cta: "Bekijken",
        }
      : pendingConfirmationCount > 0
        ? {
            title: "Een sportschool heeft jou gekozen",
            href: firstPendingConfirmationJobId
              ? `/opdrachten/${firstPendingConfirmationJobId}`
              : "/mijn-reacties",
            cta: "Bevestigen",
          }
        : !vogValid
          ? {
              title:
                latestVog?.status === "pending"
                  ? "Je VOG wacht op controle"
                  : "Lever je VOG in om te reageren",
              href: "/documenten",
              cta: "Bekijk documenten",
            }
          : profileNeedsAttention
            ? {
                title: "Je profiel is nog niet compleet",
                href: "/profiel",
                cta: "Aanvullen",
              }
            : pendingApplicationCount > 0
              ? {
                  title: `${pendingApplicationCount} ${
                    pendingApplicationCount === 1 ? "reactie" : "reacties"
                  } in behandeling`,
                  href: "/mijn-reacties",
                  cta: "Mijn reacties",
                }
              : nextConfirmedJob
                ? {
                    title: `Volgende klus: ${formatShortDate(
                      nextConfirmedJob.starts_on,
                    )}, ${formatTime(nextConfirmedJob.start_time)}`,
                    href: `/opdrachten/${nextConfirmedJob.id}`,
                    cta: "Bekijk opdracht",
                  }
                : {
                    title: "Bekijk passende opdrachten",
                    href: "/opdrachten",
                    cta: "Opdrachten bekijken",
                  };

  const vogStatus = vogValid
    ? { label: "Goedgekeurd", variant: "success" as const }
    : latestVog?.status === "pending"
      ? { label: "Wacht op controle", variant: "warning" as const }
      : { label: "Geen geldige VOG", variant: "destructive" as const };

  return (
    <Page>
      <PageHeader title={`Hoi ${profile.full_name.split(" ")[0]}!`} />

      {!hasAccess ? (
        <Alert variant="warning">
          <AlertTitle>Je abonnement is niet actief</AlertTitle>
          <AlertDescription>
            Je kunt opdrachten bekijken, maar niet reageren of chatten.{" "}
            <Link className="font-medium underline" href="/abonnement">
              Bekijk je abonnement
            </Link>
          </AlertDescription>
        </Alert>
      ) : null}

      <FocusCard
        cta={primaryAction.cta}
        href={primaryAction.href}
        title={primaryAction.title}
      />

      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <StatTile
          href="/mijn-reacties"
          icon={Mail}
          label="Uitnodigingen"
          tone={pendingInvitationCount > 0 ? "primary" : "default"}
          value={pendingInvitationCount}
        />
        <StatTile
          href="/mijn-reacties"
          icon={Send}
          label="Open reacties"
          value={pendingApplicationCount}
        />
        <StatTile
          href={
            firstPendingConfirmationJobId
              ? `/opdrachten/${firstPendingConfirmationJobId}`
              : "/mijn-reacties"
          }
          icon={Clock3}
          label="Bevestigen"
          tone={pendingConfirmationCount > 0 ? "warning" : "default"}
          value={pendingConfirmationCount}
        />
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <DashboardTodoList items={todoItems} />

        <div className="space-y-6">
          <Panel>
            <PanelHeader
              actions={
                <Link
                  className={buttonVariants({ size: "sm", variant: "ghost" })}
                  href="/agenda"
                >
                  <CalendarDays className="h-3.5 w-3.5" />
                  Agenda
                </Link>
              }
              icon={CalendarCheck}
              iconClassName="bg-primary-soft text-primary"
              title="Volgende klus"
            />
            {nextConfirmedJob ? (
              <Link
                className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-subtle sm:px-5"
                href={`/opdrachten/${nextConfirmedJob.id}`}
              >
                <DateBadge date={nextConfirmedJob.starts_on} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium group-hover:text-primary">
                    {nextConfirmedJob.title}
                  </p>
                  <p className="text-[13px] tabular-nums text-muted-foreground">
                    {formatTime(nextConfirmedJob.start_time)}
                  </p>
                </div>
                <JobStatusIndicator showLabel={false} size="sm" state="confirmed" />
              </Link>
            ) : (
              <div className="flex items-center justify-between gap-3 px-4 py-4 sm:px-5">
                <p className="text-sm text-muted-foreground">Nog niets gepland.</p>
                <Link
                  className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
                  href="/opdrachten"
                >
                  Bekijk opdrachten
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            )}
          </Panel>

          <Panel>
            <PanelHeader
              icon={ShieldCheck}
              iconClassName={
                vogValid
                  ? "bg-primary-soft text-primary"
                  : "bg-warning-soft text-warning"
              }
              title="Profiel & VOG"
            />
            <PanelList>
              <Link
                className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-subtle sm:px-5"
                href="/documenten"
              >
                <span className="text-sm font-medium">VOG</span>
                <span className="flex items-center gap-2">
                  <Badge variant={vogStatus.variant}>{vogStatus.label}</Badge>
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                </span>
              </Link>
              <Link
                className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-subtle sm:px-5"
                href="/profiel"
              >
                <span className="text-sm font-medium">Profiel</span>
                <span className="flex items-center gap-2">
                  <Badge variant={profileNeedsAttention ? "warning" : "success"}>
                    {profileNeedsAttention ? "Aanvullen" : "Compleet"}
                  </Badge>
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                </span>
              </Link>
            </PanelList>
          </Panel>
        </div>
      </div>
    </Page>
  );
}
