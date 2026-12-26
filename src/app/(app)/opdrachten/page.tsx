import { nextLessonDate } from "@/lib/jobs/schedule";
import { cn } from "@/lib/utils";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  CalendarDays,
  ChevronDown,
  List,
  SearchX,
  SlidersHorizontal,
} from "lucide-react";
import { AgendaView } from "@/components/agenda/agenda-view";
import { JobCard } from "@/components/jobs/job-card";
import { CountBadge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Page, PageHeader } from "@/components/ui/page";
import { Select } from "@/components/ui/select";
import { TabLinks } from "@/components/ui/tabs";
import { openJobAgendaEvents } from "@/lib/agenda/open-jobs";
import { firstUpcomingDate } from "@/lib/agenda/start-date";
import { sportMatchAgendaProvider } from "@/lib/agenda/sportmatch-provider";
import { getSessionProfile } from "@/lib/auth/session";
import { deriveInstructorState } from "@/lib/jobs/instructor-state";
import { jobTypeLabels } from "@/lib/labels";
import { fetchOpenJobsWithMatches } from "@/lib/jobs/queries";
import { createClient } from "@/lib/supabase/server";
import type { ApplicationStatus, JobType, Sport } from "@/types/database";

export const metadata: Metadata = {
  title: "Opdrachten",
};

interface Filters {
  sport?: string;
  type?: string;
  maxkm?: string;
  datum?: string;
  minbedrag?: string;
  weergave?: string;
  toon?: string;
}

export default async function OpdrachtenPage({
  searchParams,
}: {
  searchParams: Promise<Filters>;
}) {
  const profile = await getSessionProfile();
  const supabase = await createClient();

  if (!profile || !supabase) {
    redirect("/login");
  }

  const filters = await searchParams;
  const showAll = filters.weergave === "alles";
  const showWeek = filters.toon === "week";
  const activeFilterCount = [
    filters.sport,
    filters.type,
    filters.maxkm,
    filters.datum,
    filters.minbedrag,
  ].filter(Boolean).length;
  const overviewHref = (changes: Partial<Filters>) => {
    const query = new URLSearchParams();
    for (const [name, value] of Object.entries({ ...filters, ...changes })) {
      if (typeof value === "string" && value) query.set(name, value);
    }
    const value = query.toString();
    return `/opdrachten${value ? `?${value}` : ""}`;
  };
  const clearFiltersHref = overviewHref({
    sport: "",
    type: "",
    maxkm: "",
    datum: "",
    minbedrag: "",
  });

  const [{ jobs, matches }, sportsResult, applicationsResult, agendaEvents] =
    await Promise.all([
      fetchOpenJobsWithMatches(),
      supabase.from("sports").select("*").eq("is_active", true).order("name"),
      supabase
        .from("job_applications")
        .select("job_id, status")
        .eq("instructor_id", profile.id),
      profile.role === "instructor"
        ? sportMatchAgendaProvider.listEvents({
            role: "instructor",
            userId: profile.id,
          })
        : Promise.resolve([]),
    ]);

  const sports = (sportsResult.data as Sport[] | null) ?? [];
  const applicationStatusByJob = new Map(
    (
      (applicationsResult.data as
        | { job_id: string; status: ApplicationStatus }[]
        | null) ?? []
    ).map((application) => [application.job_id, application.status]),
  );
  // Gekozen door de sportschool, maar nog niet zelf bevestigd.
  const selectedJobIds = new Set(
    agendaEvents
      .filter((event) => event.state === "planned")
      .map((event) => event.jobId),
  );
  const ownJobIds = new Set(agendaEvents.map((event) => event.jobId));

  const now = new Date();
  const filtered = jobs
    .filter((job) => {
      const match = matches.get(job.id);

      if (!showAll && match?.within_travel_distance === false) {
        return false;
      }
      if (filters.sport && job.sport_id !== filters.sport) {
        return false;
      }
      if (filters.type && job.job_type !== filters.type) {
        return false;
      }
      if (filters.datum && !nextLessonDate(job, now, filters.datum)) {
        return false;
      }
      if (filters.maxkm && match?.distance_km != null) {
        if (match.distance_km > Number(filters.maxkm)) {
          return false;
        }
      }
      if (filters.minbedrag) {
        const minCents = Number(filters.minbedrag) * 100;
        const best = Math.max(
          job.pay_amount_cents ?? 0,
          job.pay_hourly_rate_cents ?? 0,
        );
        if (best < minCents) {
          return false;
        }
      }
      return true;
    })
    .sort((a, b) => {
      // spoed eerst, daarna matchscore
      const urgencyDiff =
        Number(b.job_type === "urgent_substitute") -
        Number(a.job_type === "urgent_substitute");
      if (urgencyDiff !== 0) {
        return urgencyDiff;
      }
      return (
        (matches.get(b.id)?.match_score ?? 0) -
        (matches.get(a.id)?.match_score ?? 0)
      );
    });

  const openEvents = showWeek
    ? openJobAgendaEvents(
        filtered.filter((job) => !ownJobIds.has(job.id)),
        applicationStatusByJob,
        now,
      )
    : [];
  const weekEvents = [...agendaEvents, ...openEvents];

  return (
    <Page>
      <PageHeader title="Opdrachten" />

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <TabLinks
            items={[
              {
                href: overviewHref({ weergave: "" }),
                label: "Passend",
                active: !showAll,
              },
              {
                href: overviewHref({ weergave: "alles" }),
                label: "Alle",
                active: showAll,
              },
            ]}
            label="Welke opdrachten"
          />
          <TabLinks
            items={[
              {
                href: overviewHref({ toon: "" }),
                label: "Lijst",
                icon: List,
                active: !showWeek,
              },
              {
                href: overviewHref({ toon: "week" }),
                label: "Week",
                icon: CalendarDays,
                active: showWeek,
              },
            ]}
            label="Weergave van opdrachten"
          />
        </div>

        <details
          className="group rounded-xl border border-border bg-card shadow-card"
          open={activeFilterCount > 0}
        >
          <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 [&::-webkit-details-marker]:hidden">
            <SlidersHorizontal className="h-4 w-4 text-muted-foreground" />
            Filters
            {activeFilterCount > 0 ? <CountBadge>{activeFilterCount}</CountBadge> : null}
            <ChevronDown className="ml-auto h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" />
          </summary>
        <form
          className="grid grid-cols-2 gap-3 border-t border-border p-4 sm:grid-cols-3 lg:grid-cols-[repeat(5,minmax(0,1fr))_auto] lg:items-end"
          method="get"
        >
          {showAll ? <input name="weergave" type="hidden" value="alles" /> : null}
          {showWeek ? <input name="toon" type="hidden" value="week" /> : null}
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground" htmlFor="sport">
              Sport
            </Label>
            <Select defaultValue={filters.sport ?? ""} id="sport" name="sport">
              <option value="">Alle sporten</option>
              {sports.map((sport) => (
                <option key={sport.id} value={sport.id}>
                  {sport.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground" htmlFor="type">
              Soort
            </Label>
            <Select defaultValue={filters.type ?? ""} id="type" name="type">
              <option value="">Alle soorten</option>
              {(Object.entries(jobTypeLabels) as [JobType, string][]).map(
                ([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ),
              )}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground" htmlFor="datum">
              Datum
            </Label>
            <Input
              defaultValue={filters.datum ?? ""}
              id="datum"
              name="datum"
              type="date"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground" htmlFor="maxkm">
              Max. afstand
            </Label>
            <Input
              defaultValue={filters.maxkm ?? ""}
              id="maxkm"
              min={1}
              name="maxkm"
              placeholder="25 km"
              type="number"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground" htmlFor="minbedrag">
              Min. €
            </Label>
            <Input
              defaultValue={filters.minbedrag ?? ""}
              id="minbedrag"
              min={0}
              name="minbedrag"
              placeholder="40"
              type="number"
            />
          </div>
          <Button className="w-full max-sm:self-end sm:col-span-3 lg:col-span-1 lg:w-auto" type="submit" variant="secondary">
            <SlidersHorizontal className="h-4 w-4" />
            Filteren
          </Button>
        </form>
          {activeFilterCount > 0 ? (
            <Link
              className="block px-4 pb-3 text-[13px] font-medium text-primary hover:underline"
              href={clearFiltersHref}
            >
              Filters wissen
            </Link>
          ) : null}
        </details>
      </div>

      {showWeek ? (
        <AgendaView
          defaultView="week"
          events={weekEvents}
          startDate={firstUpcomingDate(openEvents, now) ?? firstUpcomingDate(weekEvents, now)}
          role="instructor"
        />
      ) : filtered.length === 0 ? (
        <Card>
          <EmptyState
            action={
              <>
                <Link
                  href="/profiel"
                  className={cn(buttonVariants({ variant: "outline" }), "w-full sm:w-auto")}
                >
                  Profiel aanpassen
                </Link>
                {activeFilterCount > 0 ? (
                  <Link
                    href={clearFiltersHref}
                    className={cn(buttonVariants({ variant: "outline" }), "w-full sm:w-auto")}
                  >
                    Filters wissen
                  </Link>
                ) : null}
                {!showAll ? (
                  <Link
                    href={overviewHref({ weergave: "alles" })}
                    className={cn(buttonVariants(), "w-full sm:w-auto")}
                  >
                    Alle opdrachten bekijken
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                ) : null}
              </>
            }
            icon={SearchX}
            title="Geen opdrachten gevonden"
          />
        </Card>
      ) : (
        <section aria-label={`${filtered.length} opdrachten`} className="space-y-3">
          {filtered.map((job) => {
            const applicationStatus = applicationStatusByJob.get(job.id);
            return (
              <JobCard
                actionHref={
                  applicationStatus
                    ? `/opdrachten/${job.id}`
                    : `/opdrachten/${job.id}#aanmelden`
                }
                actionLabel={applicationStatus ? "Bekijken" : "Aanmelden"}
                date={nextLessonDate(job, now, filters.datum)}
                href={`/opdrachten/${job.id}`}
                job={job}
                key={job.id}
                match={matches.get(job.id)}
                status={
                  applicationStatus
                    ? deriveInstructorState({
                        jobStatus: job.status,
                        applicationStatus,
                        selected: selectedJobIds.has(job.id),
                      })
                    : undefined
                }
              />
            );
          })}
        </section>
      )}
    </Page>
  );
}
