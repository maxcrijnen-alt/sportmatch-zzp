import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  Briefcase,
  CalendarDays,
  ChevronRight,
  List,
  MapPin,
  Plus,
  Users,
} from "lucide-react";
import { AgendaView } from "@/components/agenda/agenda-view";
import { deriveJobWorkflow } from "@/lib/jobs/workflow";
import { fetchJobConfirmations } from "@/lib/jobs/workflow-query";
import { jobStatusIndicatorLabels } from "@/components/jobs/job-status-indicator";
import { JobStatusIndicator } from "@/components/jobs/job-status-indicator";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Page, PageHeader } from "@/components/ui/page";
import { firstUpcomingDate } from "@/lib/agenda/start-date";
import { sportMatchAgendaProvider } from "@/lib/agenda/sportmatch-provider";
import { getSessionProfile } from "@/lib/auth/session";
import { formatShortDate, formatTime } from "@/lib/labels";
import { getOrgContext } from "@/lib/org/context";
import { resolveLocationFilter } from "@/lib/org/location-filter";
import { createClient } from "@/lib/supabase/server";
import { FilterChip, FilterChips } from "@/components/ui/filter-chips";
import { TabLinks } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import type { Job } from "@/types/database";

export const metadata: Metadata = {
  title: "Opdrachten beheren",
};

interface JobRow extends Job {
  sport: { name: string } | null;
  location: { name: string } | null;
  applications: { count: number }[];
  segments: { id: string }[];
}

export default async function OrganisatieOpdrachtenPage({
  searchParams,
}: {
  searchParams: Promise<{ location?: string; status?: string; toon?: string }>;
}) {
  const profile = await getSessionProfile();
  const orgContext = await getOrgContext();
  const supabase = await createClient();

  if (!profile || !supabase) {
    redirect("/login");
  }

  if (!orgContext) {
    redirect("/dashboard");
  }

  const params = await searchParams;
  const showWeek = params.toon === "week";
  const selectedLocationId = await resolveLocationFilter(
    orgContext.locations,
    params.location,
  );
  let query = supabase
    .from("jobs")
    .select(
      `*,
      sport:sports (name),
      location:organization_locations (name),
      applications:job_applications (count),
      segments:job_segments (id)`,
    )
    .eq("organization_id", orgContext.organization.id)
    .order("created_at", { ascending: false });

  query = query.eq("applications.status", "pending");

  if (selectedLocationId) {
    query = query.eq("location_id", selectedLocationId);
  }

  const [{ data, error }, agendaEvents] = await Promise.all([
    query,
    showWeek
      ? sportMatchAgendaProvider.listEvents({
          role: "organization",
          userId: profile.id,
          organizationId: orgContext.organization.id,
          locationId: selectedLocationId,
          includeOpenPlanning: true,
        })
      : [],
  ]);
  const agendaExportHref = selectedLocationId
    ? `/agenda/export?location=${encodeURIComponent(selectedLocationId)}`
    : "/agenda/export";

  if (error) {
    console.error("Opdrachtenoverzicht kon niet worden geladen", error.message);
  }

  const baseJobs = (data as unknown as JobRow[] | null) ?? [];
  const jobIds = baseJobs.map((job) => job.id);
  const { wholeByJob, segmentsByJob } = await fetchJobConfirmations(jobIds);
  const workflowByJob = new Map(
    baseJobs.map((job) => [
      job.id,
      deriveJobWorkflow({
        status: job.status,
        segments: job.segments ?? [],
        confirmations: wholeByJob.get(job.id) ?? [],
        segmentConfirmations: segmentsByJob.get(job.id) ?? [],
        pendingApplicationCount: job.applications?.[0]?.count ?? 0,
      }),
    ]),
  );

  const priority = (job: JobRow) => {
    const applicationCount = job.applications?.[0]?.count ?? 0;

    if (
      job.status === "open" &&
      workflowByJob.get(job.id)?.hasPendingConfirmation
    )
      return 0;
    if (job.status === "open" && applicationCount > 0) return 1;
    if (job.status === "open") return 2;
    if (job.status === "confirmed") return 3;
    if (job.status === "completed") return 4;
    if (job.status === "closed") return 5;
    return 6;
  };

  const jobs = [...baseJobs].sort((left, right) => {
    const priorityDifference = priority(left) - priority(right);
    if (priorityDifference !== 0) return priorityDifference;

    const dateDifference = left.starts_on.localeCompare(right.starts_on);
    return priority(left) >= 4 ? -dateDifference : dateDifference;
  });

  const workflowState = (job: JobRow) => workflowByJob.get(job.id)!.state;
  const statusFilters = [
    { key: "alle", label: "Alle", match: () => true },
    {
      key: "actie",
      label: "Actie nodig",
      state: "planned",
      match: (job: JobRow) =>
        ["action_required", "planned", "partially_confirmed"].includes(workflowState(job)),
    },
    {
      key: "zoeken",
      label: "Nog niemand",
      state: "searching",
      match: (job: JobRow) => workflowState(job) === "searching",
    },
    {
      key: "bevestigd",
      label: "Bevestigd",
      state: "confirmed",
      match: (job: JobRow) => workflowState(job) === "confirmed",
    },
    {
      key: "afgerond",
      label: "Afgerond & gesloten",
      match: (job: JobRow) =>
        ["completed", "closed", "cancelled"].includes(workflowState(job)),
    },
  ] as const;
  const activeStatus =
    statusFilters.find((item) => item.key === params.status) ?? statusFilters[0];
  const visibleJobs = jobs.filter(activeStatus.match);
  const overviewHref = ({ status, week }: { status?: string; week?: boolean }) => {
    const query = new URLSearchParams();
    if (selectedLocationId) query.set("location", selectedLocationId);
    if (status && status !== "alle") query.set("status", status);
    if (week) query.set("toon", "week");
    const value = query.toString();
    return `/organisatie/opdrachten${value ? `?${value}` : ""}`;
  };
  const stateLabels = jobStatusIndicatorLabels;
  const stateTextClasses = {
    searching: "text-foreground",
    action_required: "text-foreground",
    planned: "text-foreground",
    confirmed: "text-foreground",
    partially_confirmed: "text-foreground",
    closed: "text-muted-foreground",
    completed: "text-muted-foreground",
    cancelled: "text-muted-foreground",
  } as const;

  return (
    <Page>
      <PageHeader
        actions={
          <Link
            href="/organisatie/opdrachten/nieuw"
            className={cn(buttonVariants({}), "w-full sm:w-auto")}
          >
            <Plus className="h-4 w-4" /> Nieuwe opdracht
          </Link>
        }
        title="Opdrachten"
      />

      <TabLinks
        items={[
          {
            href: overviewHref({ status: activeStatus.key }),
            label: "Lijst",
            icon: List,
            count: jobs.length,
            active: !showWeek,
          },
          {
            href: overviewHref({ status: activeStatus.key, week: true }),
            label: "Week",
            icon: CalendarDays,
            active: showWeek,
          },
        ]}
        label="Weergave van opdrachten"
      />

      {showWeek ? (
        <AgendaView
          defaultView="week"
          events={agendaEvents}
          exportHref={agendaExportHref}
          startDate={firstUpcomingDate(agendaEvents, new Date())}
          role="organization"
        />
      ) : (
        <section aria-label="Opdrachtenlijst" className="space-y-3">
          {jobs.length > 0 ? (
            <FilterChips label="Filter op status">
              {statusFilters.map((item) => {
                const count = jobs.filter(item.match).length;
                return (
                  <FilterChip
                    active={item.key === activeStatus.key}
                    href={overviewHref({ status: item.key })}
                    key={item.key}
                    muted={count === 0}
                  >
                    {"state" in item ? (
                      <span aria-hidden="true">
                        <JobStatusIndicator showLabel={false} size="xs" state={item.state} />
                      </span>
                    ) : null}
                    {item.label}
                    <span className="tabular-nums">{count}</span>
                  </FilterChip>
                );
              })}
            </FilterChips>
          ) : null}

          {jobs.length === 0 ? (
            <Card>
              <EmptyState
                action={
                  <Link
                    href="/organisatie/opdrachten/nieuw"
                    className={buttonVariants({})}
                  >
                    Eerste opdracht plaatsen
                  </Link>
                }
                icon={Briefcase}
                title="Plaats je eerste opdracht"
              />
            </Card>
          ) : (
            <Card className="overflow-hidden">
              <div
                aria-hidden="true"
                className="hidden grid-cols-[minmax(0,1fr)_10rem_10rem_8.5rem_1.25rem] gap-4 border-b border-border bg-subtle py-2.5 pl-16 pr-5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground md:grid"
              >
                <span>Opdracht</span>
                <span>Datum</span>
                <span>Vestiging</span>
                <span>Reacties</span>
                <span />
              </div>
              {visibleJobs.length === 0 ? (
                <p className="px-4 py-6 text-sm text-muted-foreground sm:px-5">
                  Geen opdrachten met deze status.
                </p>
              ) : null}
              <ul className="divide-y divide-border">
                {visibleJobs.map((job) => {
                  const state = workflowState(job);
                  const applicationCount = job.applications?.[0]?.count ?? 0;

                  return (
                    <li
                      className="group relative flex items-start gap-3 px-4 py-3.5 transition-colors hover:bg-subtle sm:px-5 md:items-center"
                      key={job.id}
                    >
                      <JobStatusIndicator showLabel={false} state={state} />
                      <div className="grid min-w-0 flex-1 gap-x-4 gap-y-1 md:grid-cols-[minmax(0,1fr)_10rem_10rem_8.5rem] md:items-center">
                        <div className="min-w-0">
                          <Link
                            className="block truncate text-sm font-semibold text-foreground after:absolute after:inset-0 after:content-[''] focus-visible:outline-none group-hover:text-primary"
                            href={`/organisatie/opdrachten/${job.id}`}
                          >
                            {job.title}
                          </Link>
                          <p className="mt-0.5 truncate text-[13px] text-muted-foreground">
                            <span
                              aria-hidden="true"
                              className={cn(
                                "font-medium",
                                state ? stateTextClasses[state] : "text-muted-foreground",
                              )}
                            >
                              {state ? stateLabels[state] : "Gesloten"}
                            </span>
                            {job.sport?.name &&
                            !job.title.toLowerCase().includes(job.sport.name.toLowerCase())
                              ? ` · ${job.sport.name}`
                              : ""}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted-foreground md:block">
                          <p className="inline-flex items-center gap-1.5 text-foreground md:flex">
                            <CalendarDays className="h-3.5 w-3.5 text-muted-foreground md:hidden" />
                            {formatShortDate(job.starts_on)}
                          </p>
                          <p className="tabular-nums">
                            {formatTime(job.start_time)}–{formatTime(job.end_time)}
                          </p>
                          <p className="inline-flex items-center gap-1.5 md:hidden">
                            <MapPin className="h-3.5 w-3.5" />
                            {job.location?.name}
                          </p>
                        </div>
                        <p className="hidden truncate text-[13px] text-foreground md:block">
                          {job.location?.name}
                        </p>
                        <div className="relative z-10 empty:hidden max-md:has-[>a]:pt-1">
                          {applicationCount > 0 && job.status === "open" ? (
                            <Link
                              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-status-pending/25 bg-orange-50 px-2.5 text-[13px] font-semibold text-orange-700 transition-colors hover:border-status-pending/50 hover:bg-orange-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                              href={`/organisatie/kandidaten?job=${job.id}${selectedLocationId ? `&location=${selectedLocationId}` : ""}`}
                            >
                              <Users className="h-3.5 w-3.5" />
                              {applicationCount} {applicationCount === 1 ? "reactie" : "reacties"}
                            </Link>
                          ) : (
                            <span className="hidden text-[13px] text-muted-foreground md:inline">
                              —
                            </span>
                          )}
                        </div>
                      </div>
                      <ChevronRight
                        aria-hidden="true"
                        className="mt-0.5 hidden h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground sm:block md:mt-0"
                      />
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}
        </section>
      )}
    </Page>
  );
}
