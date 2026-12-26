import { cn } from "@/lib/utils";
import Link from "next/link";
import {
  AlertTriangle,
  Building2,
  CalendarDays,
  Clock,
  MapPin,
  Zap,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DateBadge } from "@/components/ui/date-badge";
import { JobStatusIndicator } from "@/components/jobs/job-status-indicator";
import type { AgendaEventState } from "@/lib/agenda/types";
import { formatShortDate, formatTime, notableJobTypeLabel } from "@/lib/labels";
import { describePay, type JobWithRelations } from "@/lib/jobs/queries";
import type { OpenJobMatch } from "@/types/database";

export function JobCard({
  job,
  date = job.starts_on,
  match,
  href,
  actionHref,
  actionLabel,
  status,
}: {
  job: JobWithRelations;
  date?: string;
  match?: OpenJobMatch;
  href: string;
  actionHref?: string;
  actionLabel?: string;
  /** Status van de eigen reactie, als die er is. */
  status?: { state: AgendaEventState; label?: string };
}) {
  const isUrgent = job.job_type === "urgent_substitute";
  const typeLabel = notableJobTypeLabel(job.job_type);
  const hasWarnings =
    match &&
    (match.within_travel_distance === false ||
      match.missing_qualifications.length > 0);
  // Alleen wat de titel nog niet zegt.
  const title = job.title.toLowerCase();
  const lessonLabel = [job.sport?.name, job.custom_lesson_type || job.lesson_type?.name]
    .filter((name) => name && !title.includes(name.toLowerCase()))
    .filter((name, index, names) => names.indexOf(name) === index)
    .join(" · ");
  const applied = Boolean(status);

  return (
    <Card className="group relative transition-[border-color,box-shadow] hover:border-border-strong hover:shadow-raised">
      <div className="flex gap-4 p-4">
        <DateBadge className="hidden sm:flex" date={date} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {status ? (
              <JobStatusIndicator label={status.label} size="sm" state={status.state} />
            ) : null}
            {typeLabel ? (
              <Badge variant={isUrgent ? "destructive" : "secondary"}>
                {isUrgent ? <Zap className="h-3 w-3" /> : null}
                {typeLabel}
              </Badge>
            ) : null}
            {lessonLabel ? <Badge variant="default">{lessonLabel}</Badge> : null}
            {match?.match_score != null ? (
              <Badge variant="accent">Match {Math.round(match.match_score)}%</Badge>
            ) : null}
          </div>
          <h3 className="mt-1.5 text-[15px] font-semibold leading-snug">
            <Link
              className="after:absolute after:inset-0 after:rounded-xl after:content-[''] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring/40 group-hover:text-primary"
              href={href}
            >
              {job.title}
            </Link>
          </h3>
          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 sm:hidden">
              <CalendarDays className="h-3.5 w-3.5" />
              {formatShortDate(date)}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5" />
              <span className="tabular-nums">
                {formatTime(job.start_time)}–{formatTime(job.end_time)}
              </span>
              {job.segments?.length > 1 ? ` · ${job.segments.length} lessen` : ""}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5" />
              {job.location?.city?.name ?? "Onbekend"}
              {match
                ? match.distance_km != null
                  ? ` · ${match.distance_km} km`
                  : " · Afstand onbekend"
                : ""}
            </span>
            <span className="inline-flex min-w-0 max-w-full items-center gap-1.5">
              <Building2 className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                {job.organization?.name ?? "Sportschool"}
              </span>
            </span>
          </div>
          {hasWarnings ? (
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-warning-soft px-2 py-1 text-xs font-medium text-amber-800">
              <AlertTriangle className="h-3.5 w-3.5" />
              {match?.within_travel_distance === false
                ? "Buiten je reisafstand"
                : "Gevraagd diploma ontbreekt"}
            </p>
          ) : null}
        </div>
        <div className="hidden shrink-0 flex-col items-end justify-between gap-3 text-right sm:flex">
          <p className="text-[15px] font-semibold text-foreground">{describePay(job)}</p>
          {actionHref && actionLabel ? (
            <Link
              href={actionHref}
              className={cn(buttonVariants({ size: "sm", variant: applied ? "outline" : "default" }), "relative z-10")}
            >
              {actionLabel}
            </Link>
          ) : null}
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-border bg-subtle px-4 py-3 sm:hidden">
        <p className="text-sm font-semibold text-foreground">{describePay(job)}</p>
        {actionHref && actionLabel ? (
          <Link
            href={actionHref}
            className={cn(buttonVariants({ size: "sm", variant: applied ? "outline" : "default" }), "relative z-10")}
          >
            {actionLabel}
          </Link>
        ) : null}
      </div>
    </Card>
  );
}
