import { suggestionReasons, type JobSuggestion } from "@/lib/jobs/suggestions";
import { nextLessonDate } from "@/lib/jobs/schedule";
import { deriveJobWorkflow } from "@/lib/jobs/workflow";
import { JobStatusIndicator } from "@/components/jobs/job-status-indicator";
import { canNegotiateJob } from "@/lib/jobs/negotiation";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  CalendarDays,
  Clock,
  Inbox,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Star,
  Wallet,
} from "lucide-react";
import { CancelForm } from "@/components/jobs/cancel-form";
import { CounterofferForm } from "@/components/jobs/counteroffer-form";
import { JobFacts } from "@/components/jobs/job-facts";
import { InviteForm } from "@/components/jobs/invite-form";
import { PoolInviteForm } from "@/components/jobs/pool-invite-form";
import { NoShowForm } from "@/components/jobs/no-show-form";
import { ProblemReportForm } from "@/components/jobs/problem-report-form";
import { ReviewForm } from "@/components/jobs/review-form";
import { ReviewAttributeList } from "@/components/reviews/review-attributes";
import { SelectCandidateForm } from "@/components/jobs/select-candidate-form";
import { StopSearchForm } from "@/components/jobs/stop-search-form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Page, PageHeader } from "@/components/ui/page";
import { getSessionProfile } from "@/lib/auth/session";
import {
  applicationStatusLabels,
  formatDate,
  formatEuro,
  formatTime,
  jobTypeLabels,
} from "@/lib/labels";
import {
  completeJobAction,
  decideReplacementAction,
  respondCounterofferAction,
  saveJobAsTemplateAction,
} from "@/lib/jobs/actions";
import { describePay, fetchJobWithRelations } from "@/lib/jobs/queries";
import { getOrgContext } from "@/lib/org/context";
import { createClient } from "@/lib/supabase/server";
import type {
  Cancellation,
  InstructorPublicStats,
  JobApplication,
  JobConfirmation,
  JobCounteroffer,
  Replacement,
  Review,
} from "@/types/database";

export const metadata: Metadata = {
  title: "Opdracht beheren",
};

interface CandidateProfile {
  id: string;
  full_name: string;
  avatar_url: string | null;
  city: { name: string } | null;
}

interface ApplicationWithProfile extends JobApplication {
  instructor: CandidateProfile | null;
}

interface ContactDetails {
  full_name: string;
  email: string;
  phone: string;
}

export default async function OrganisatieOpdrachtDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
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

  const { id } = await params;
  const job = await fetchJobWithRelations(id);

  if (!job || job.organization_id !== orgContext.organization.id) {
    notFound();
  }

  const nextDate = nextLessonDate(job, new Date());
  const accepting = job.status === "open" && !!nextDate;
  const [
    applicationsResult,
    confirmationResult,
    replacementsResult,
    reviewsResult,
    myReviewResult,
    contactResult,
    suggestionsResult,
    applicationSegmentsResult,
    cancellationResult,
    segmentConfirmationsResult,
    connectionsResult,
    invitationsResult,
  ] = await Promise.all([
    supabase
      .from("job_applications")
      .select("*")
      .eq("job_id", job.id)
      .order("created_at"),
    supabase.from("job_confirmations").select("*").eq("job_id", job.id).maybeSingle(),
    supabase
      .from("replacements")
      .select("*")
      .eq("job_id", job.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("reviews")
      .select("*")
      .eq("job_id", job.id)
      .not("released_at", "is", null),
    supabase
      .from("reviews")
      .select("id, reviewee_id")
      .eq("job_id", job.id)
      .eq("reviewer_id", profile.id),
    supabase.rpc("get_job_contact_details", { p_job: job.id }),
    accepting
      ? supabase.rpc("job_suggestions", { p_job: job.id })
      : Promise.resolve({ data: [], error: null }),
    supabase
      .from("job_application_segments")
      .select("application_id, segment_id"),
    supabase
      .from("cancellations")
      .select("*")
      .eq("job_id", job.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("job_segment_confirmations")
      .select(
        "id, segment_id, application_id, instructor_id, confirmed_at, organization_agreed_at, cancelled_at",
      )
      .eq("job_id", job.id),
    accepting
      ? supabase
          .from("organization_instructor_connections")
          .select("id", { count: "exact", head: true })
          .eq("organization_id", orgContext.organization.id)
      : Promise.resolve({ data: [], count: 0 }),
    accepting
      ? supabase.from("job_invitations")
          .select("id", { count: "exact", head: true })
          .eq("job_id", job.id).eq("status", "pending")
      : Promise.resolve({ count: 0 }),
  ]);

  const poolCount = connectionsResult.count ?? 0;
  const rawApplications =
    (applicationsResult.data as JobApplication[] | null) ?? [];
  const cancellations =
    (cancellationResult.data as Cancellation[] | null) ?? [];
  const matches = (suggestionsResult.data ?? []) as JobSuggestion[];
  const segmentConfirmations =
    (segmentConfirmationsResult.data as
      | {
          id: string;
          segment_id: string;
          application_id: string;
          instructor_id: string;
          confirmed_at: string | null;
          organization_agreed_at: string;
          cancelled_at: string | null;
        }[]
      | null) ?? [];

  // Profielen van kandidaten en suggesties in één query ophalen
  const profileIds = Array.from(
    new Set([
      ...rawApplications.map((application) => application.instructor_id),
      ...matches.map((match) => match.user_id),
      ...segmentConfirmations.map((confirmation) => confirmation.instructor_id),
      ...cancellations.flatMap((cancellation) =>
        cancellation.instructor_id ? [cancellation.instructor_id] : [],
      ),
    ]),
  );

  const profilesById = new Map<string, CandidateProfile>();
  if (profileIds.length > 0) {
    const { data: candidateProfiles } = await supabase
      .from("profiles")
      .select("id, full_name, avatar_url, city:cities (name)")
      .in("id", profileIds);
    for (const candidate of (candidateProfiles as unknown as CandidateProfile[]) ??
      []) {
      profilesById.set(candidate.id, candidate);
    }
  }

  const applications: ApplicationWithProfile[] = rawApplications.map(
    (application) => ({
      ...application,
      instructor: profilesById.get(application.instructor_id) ?? null,
    }),
  );
  const segmentIdsByApplication = new Map<string, string[]>();
  for (const row of (applicationSegmentsResult.data as {
    application_id: string;
    segment_id: string;
  }[] | null) ?? []) {
    const ids = segmentIdsByApplication.get(row.application_id) ?? [];
    ids.push(row.segment_id);
    segmentIdsByApplication.set(row.application_id, ids);
  }
  const confirmation = confirmationResult.data as JobConfirmation | null;
  const replacements = (replacementsResult.data as Replacement[] | null) ?? [];
  const releasedReviews = (reviewsResult.data as Review[] | null) ?? [];
  const myReviews =
    (myReviewResult.data as { id: string; reviewee_id: string }[] | null) ?? [];
  const hasReviewed = myReviews.length > 0;
  const reviewedInstructorIds = new Set(
    myReviews.map((review) => review.reviewee_id),
  );
  const contacts = (contactResult.data as ContactDetails[] | null) ?? [];
  const contact = contacts[0] ?? null;
  const cancellation = cancellations[0] ?? null;
  const totalCancellationAmount = cancellations.reduce(
    (total, item) => total + (item.compensation_amount_cents ?? 0),
    0,
  );
  const activeSegmentConfirmations = segmentConfirmations.filter(
    (item) => !item.cancelled_at,
  );
  const confirmedSegmentInstructorIds = Array.from(
    new Set(
      activeSegmentConfirmations
        .filter((item) => item.confirmed_at)
        .map((item) => item.instructor_id),
    ),
  );
  const occupiedSegmentIds = new Set(
    activeSegmentConfirmations.map((item) => item.segment_id),
  );

  // Statistieken zijn informatief: ook een instructeur zonder eerdere klus
  // blijft zichtbaar en krijgt expliciet het label "Eerste klus".
  const statsEntries = await Promise.all(
    applications.map(async ({ instructor_id: instructorId }) => {
      const { data } = await supabase.rpc("instructor_public_stats", {
        target: instructorId,
      });
      return [
        instructorId,
        ((data as InstructorPublicStats[] | null) ?? [])[0] ?? null,
      ] as const;
    }),
  );
  const statsByInstructor = new Map(statsEntries);

  // Tegenvoorstellen per reactie
  const applicationIds = applications.map((application) => application.id);
  let counteroffers: JobCounteroffer[] = [];
  if (applicationIds.length > 0) {
    const { data } = await supabase
      .from("job_counteroffers")
      .select("*")
      .in("application_id", applicationIds)
      .order("created_at", { ascending: false });
    counteroffers = (data as JobCounteroffer[] | null) ?? [];
  }

  const suggestions = matches.flatMap((match) => {
    const candidate = profilesById.get(match.user_id);
    return candidate ? [{ ...match, profile: candidate }] : [];
  });

  const workflow = deriveJobWorkflow({
    status: job.status,
    segments: job.segments,
    confirmations: confirmation ? [confirmation] : [],
    segmentConfirmations,
    pendingApplicationCount: applications.filter(
      (item) => item.status === "pending",
    ).length,
  });

  const confirmedApplication = applications.find(
    (application) => application.id === confirmation?.application_id,
  );

  return (
    <Page>
      <PageHeader
        back={{ href: "/organisatie/opdrachten", label: "Opdrachten" }}
        meta={
          <>
            <Badge
              variant={
                job.job_type === "urgent_substitute" ? "destructive" : "secondary"
              }
            >
              {jobTypeLabels[job.job_type]}
            </Badge>
            {(() => {
              const lessonLabel =
                job.custom_lesson_type ||
                job.lesson_type?.name ||
                "Lesvorm niet opgegeven";
              return job.sport ? (
                <Badge variant="default">
                  {job.sport.name}
                  {lessonLabel.toLowerCase() !== job.sport.name.toLowerCase()
                    ? ` · ${lessonLabel}`
                    : ""}
                </Badge>
              ) : (
                <Badge variant="outline">{lessonLabel}</Badge>
              );
            })()}
            <JobStatusIndicator size="sm" state={workflow.state} />
          </>
        }
        title={job.title}
      />

      <JobFacts
        items={[
          { icon: MapPin, label: "Vestiging", value: job.location?.name ?? "—" },
          { icon: CalendarDays, label: job.recurrence && nextDate ? "Volgende les" : "Datum", value: formatDate(nextDate ?? job.starts_on) },
          {
            icon: Clock,
            label: "Tijd",
            value: `${formatTime(job.start_time)}–${formatTime(job.end_time)}`,
          },
          { icon: Wallet, label: "Vergoeding", value: describePay(job) },
        ]}
      />

      <div className="flex flex-wrap items-start gap-2 empty:hidden">
        {/* Statusacties */}
        {job.status === "open" ? (
          <div className="flex flex-wrap gap-2">
            {accepting ? (
              <a className={buttonVariants({ size: "sm" })} href="#uitnodigen">
                Instructeurs uitnodigen
              </a>
            ) : (
              <p className="text-sm text-muted-foreground">De laatste les is afgelopen. Sluit de zoekopdracht.</p>
            )}
            <StopSearchForm jobId={job.id} />
            <Link
              href={`/organisatie/opdrachten/nieuw?duplicate=${job.id}`}
              className={buttonVariants({ size: "sm", variant: "outline" })}
            >
              Opdracht dupliceren
            </Link>
            <form action={saveJobAsTemplateAction.bind(null, job.id)}>
              <Button size="sm" type="submit" variant="outline">Opslaan als sjabloon</Button>
            </form>
          </div>
        ) : null}

        {job.status === "confirmed" ||
        job.status === "completed" ||
        confirmedSegmentInstructorIds.length > 0 ? (
          <ProblemReportForm jobId={job.id} />
        ) : null}
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-6">
          {/* Bevestigde instructeur */}
          {confirmation?.confirmed_at ? (
            <Card className="border-primary">
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Bevestigde instructeur</CardTitle>
                <CardDescription>
                  {confirmedApplication?.instructor?.full_name ??
                    "De opdracht is bevestigd."}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 pt-0">
                {contact && (contact.full_name?.trim() || contact.email?.trim() || contact.phone?.trim()) ? (
                  <div className="space-y-1 text-sm">
                    {contact.full_name?.trim() ? <p className="font-medium">{contact.full_name}</p> : null}
                    {contact.email?.trim() ? (
                      <p className="flex items-center gap-2 text-muted-foreground">
                        <Mail className="h-3.5 w-3.5" /> {contact.email}
                      </p>
                    ) : null}
                    {contact.phone?.trim() ? (
                      <p className="flex items-center gap-2 text-muted-foreground">
                        <Phone className="h-3.5 w-3.5" /> {contact.phone}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {job.status === "confirmed" ? (
                  <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                    <form action={completeJobAction.bind(null, job.id)}>
                      <Button size="sm" type="submit">
                        Opdracht afronden
                      </Button>
                    </form>
                    <NoShowForm jobId={job.id} />
                    <CancelForm jobId={job.id} />
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ) : null}

          {activeSegmentConfirmations.length > 0 ? (
            <Card className="border-primary">
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Toewijzing lessenblok</CardTitle>
                <CardDescription>
                  {confirmedSegmentInstructorIds.length > 0
                    ? `${confirmedSegmentInstructorIds.length} instructeur${confirmedSegmentInstructorIds.length === 1 ? "" : "s"} definitief ingepland.`
                    : "De gekozen instructeur(s) moeten de lesonderdelen nog bevestigen."}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 pt-0">
                <div className="space-y-2 text-sm">
                  {activeSegmentConfirmations.map((segmentConfirmation) => {
                    const segment = job.segments.find(
                      (item) => item.id === segmentConfirmation.segment_id,
                    );
                    const instructor = profilesById.get(
                      segmentConfirmation.instructor_id,
                    );
                    return (
                      <div
                        className="flex flex-wrap items-center justify-between gap-2 border-t border-border py-2.5 first:border-t-0 first:pt-0"
                        key={segmentConfirmation.id}
                      >
                        <span>
                          {segment
                            ? `${formatTime(segment.start_time)}–${formatTime(segment.end_time)}`
                            : "Lesonderdeel"}{" "}
                          · {instructor?.full_name ?? "Instructeur"}
                        </span>
                        <Badge
                          variant={
                            segmentConfirmation.confirmed_at ? "success" : "warning"
                          }
                        >
                          {segmentConfirmation.confirmed_at
                            ? "Bevestigd"
                            : "Wacht op bevestiging"}
                        </Badge>
                      </div>
                    );
                  })}
                </div>

                {contacts.length > 0 ? (
                  <div className="grid gap-3 border-t border-border pt-3 sm:grid-cols-2">
                    {contacts.map((item) => (
                      <div className="text-sm" key={`${item.email}-${item.phone}`}>
                        {item.full_name?.trim() ? <p className="font-medium">{item.full_name}</p> : null}
                        {item.email?.trim() ? (
                          <p className="text-muted-foreground">{item.email}</p>
                        ) : null}
                        {item.phone?.trim() ? (
                          <p className="text-muted-foreground">{item.phone}</p>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ) : null}

                {job.status === "confirmed" || confirmedSegmentInstructorIds.length > 0 ? (
                  <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                    {job.status === "confirmed" ? (
                      <form action={completeJobAction.bind(null, job.id)}>
                        <Button size="sm" type="submit">
                          Lessenblok afronden
                        </Button>
                      </form>
                    ) : null}
                    <CancelForm jobId={job.id} />
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ) : null}

          {/* Vervangingsvoorstellen */}
          {replacements.length > 0 ? (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Vervangingsvoorstellen</CardTitle>
                <CardDescription>
                  Jij bepaalt of een vervanger geschikt is.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-0 pt-0">
                {replacements.map((replacement) => (
                  <div
                    className="flex flex-wrap items-center justify-between gap-3 border-t border-border py-3 text-sm first:border-t-0 first:pt-0"
                    key={replacement.id}
                  >
                    <div>
                      <p className="font-medium">
                        Vervanger voorgesteld
                        <Badge className="ml-2" variant={
                          replacement.status === "approved"
                            ? "success"
                            : replacement.status === "rejected"
                              ? "destructive"
                              : "secondary"
                        }>
                          {replacement.status === "proposed"
                            ? "Te beoordelen"
                            : replacement.status === "approved"
                              ? "Goedgekeurd"
                              : "Afgewezen"}
                        </Badge>
                      </p>
                      {replacement.reason ? (
                        <p className="text-muted-foreground">
                          Reden: {replacement.reason}
                        </p>
                      ) : null}
                    </div>
                    {replacement.status === "proposed" ? (
                      <div className="flex gap-2">
                        <form
                          action={decideReplacementAction.bind(
                            null,
                            replacement.id,
                            true,
                            job.id,
                          )}
                        >
                          <Button size="sm" type="submit">
                            Goedkeuren
                          </Button>
                        </form>
                        <form
                          action={decideReplacementAction.bind(
                            null,
                            replacement.id,
                            false,
                            job.id,
                          )}
                        >
                          <Button size="sm" type="submit" variant="outline">
                            Afwijzen
                          </Button>
                        </form>
                      </div>
                    ) : null}
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}

          {/* Review */}
          {job.status === "completed" && confirmation && !hasReviewed ? (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Beoordeel de instructeur</CardTitle>
              </CardHeader>
              <CardContent className="pt-0">
                <ReviewForm jobId={job.id} side="organization" />
              </CardContent>
            </Card>
          ) : null}

          {job.status === "completed" && confirmedSegmentInstructorIds.length > 0 ? (
            <div className="space-y-4">
              {confirmedSegmentInstructorIds
                .filter((instructorId) => !reviewedInstructorIds.has(instructorId))
                .map((instructorId) => (
                  <Card key={instructorId}>
                    <CardHeader>
                      <CardTitle>
                        Beoordeel{" "}
                        {profilesById.get(instructorId)?.full_name ?? "de instructeur"}
                      </CardTitle>
                      <CardDescription>
                        Ieder bevestigd lid van het lessenblok krijgt een eigen,
                        dubbelblinde beoordeling.
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <ReviewForm
                        jobId={job.id}
                        revieweeId={instructorId}
                        side="organization"
                      />
                    </CardContent>
                  </Card>
                ))}
            </div>
          ) : null}

          {releasedReviews.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle>Beoordelingen</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                {releasedReviews.map((review) => (
                  <div className="space-y-1" key={review.id}>
                    <p>
                      {"★".repeat(review.rating)}
                      {"☆".repeat(5 - review.rating)}{" "}
                      <span className="text-muted-foreground">
                        door{" "}
                        {review.side === "instructor" ? "instructeur" : "organisatie"}
                      </span>
                    </p>
                    <ReviewAttributeList attributes={review.attributes} />
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}

          {/* Kandidaten */}
          <Card>
            <CardHeader className="flex-row items-center justify-between gap-3 border-b border-border py-3.5">
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-50 text-status-pending">
                  <Inbox className="h-4 w-4" />
                </span>
                <div>
                  <CardTitle>Kandidaten</CardTitle>
                  <CardDescription className="text-xs leading-5">Reacties op deze opdracht.</CardDescription>
                </div>
              </div>
              <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-md bg-muted px-1.5 text-xs font-semibold tabular-nums text-muted-foreground">
                {applications.length}
              </span>
            </CardHeader>
            <CardContent className="space-y-0 py-0">
              {applications.length === 0 ? (
                <p className="py-5 text-sm text-muted-foreground">
                  Nog geen reacties. Nodig hieronder zelf instructeurs uit.
                </p>
              ) : (
                applications.map((application) => {
                  const stats = statsByInstructor.get(application.instructor_id);
                  const offers = counteroffers.filter(
                    (offer) => offer.application_id === application.id,
                  );
                  const selectableSegmentIds = (
                    segmentIdsByApplication.get(application.id) ?? []
                  ).filter((segmentId) => !occupiedSegmentIds.has(segmentId));

                  return (
                    <div
                      className="space-y-3 border-t border-border py-4 first:border-t-0"
                      key={application.id}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <Link
                            className="shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            href={`/organisatie/kandidaten/${application.instructor_id}?job=${job.id}`}
                          >
                            <Avatar
                              name={application.instructor?.full_name ?? "?"}
                              src={application.instructor?.avatar_url}
                            />
                          </Link>
                          <div className="min-w-0">
                            <Link
                              className="block truncate font-semibold hover:text-primary"
                              href={`/organisatie/kandidaten/${application.instructor_id}?job=${job.id}`}
                            >
                              {application.instructor?.full_name}
                            </Link>
                            <p className="text-xs text-muted-foreground">
                              {application.instructor?.city?.name ?? "Onbekende plaats"}
                              {" · "}
                              {applicationStatusLabels[application.status]}
                            </p>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-1.5 text-xs">
                          {stats?.avg_rating != null ? (
                            <Link
                              aria-label={`Reviews van ${application.instructor?.full_name ?? "instructeur"}`}
                              className="rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                              href={`/organisatie/kandidaten/${application.instructor_id}?job=${job.id}#reviews`}
                            >
                              <Badge variant="outline">
                              <Star className="h-3 w-3 fill-amber-400 text-amber-400" />{" "}
                              {stats.avg_rating}
                            </Badge>
                            </Link>
                          ) : (
                            <Badge variant="muted">Eerste klus</Badge>
                          )}
                          {stats ? (
                            <>
                              <Badge variant="muted">
                                {stats.completed_count} afgerond
                              </Badge>
                              {stats.no_show_count > 0 ? (
                                <Badge variant="warning">
                                  {stats.no_show_count} no-show
                                </Badge>
                              ) : null}
                              {stats.reliability_score != null ? (
                                <Badge variant="outline">
                                  Betrouwbaarheid {stats.reliability_score}%
                                </Badge>
                              ) : null}
                            </>
                          ) : null}
                        </div>
                      </div>

                      {application.message ? (
                        <p className="rounded-lg bg-subtle px-3 py-2 text-sm leading-6 text-foreground/85">
                          “{application.message}”
                        </p>
                      ) : null}
                      {application.availability_note ? (
                        <p className="text-xs text-muted-foreground">
                          Beschikbaarheid: {application.availability_note}
                        </p>
                      ) : null}

                      {offers.length > 0 ? (
                        <div className="space-y-2">
                          {offers.map((offer) => (
                            <div
                              className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted p-2.5 text-sm"
                              key={offer.id}
                            >
                              <span>
                                Tegenvoorstel: {formatEuro(offer.amount_cents)}{" "}
                                {offer.pay_type === "hourly" ? "per uur" : "vast"}{" "}
                                (
                                {offer.status === "pending"
                                  ? "in afwachting"
                                  : offer.status === "accepted"
                                    ? "geaccepteerd"
                                    : "afgewezen"}
                                )
                              </span>
                              {offer.status === "pending" &&
                              offer.side === "instructor" &&
                              canNegotiateJob(
                                job,
                                application,
                                confirmation?.application_id ===
                                  application.id ||
                                  activeSegmentConfirmations.some(
                                    (item) =>
                                      item.application_id === application.id,
                                  ),
                              ) ? (
                                <span className="flex gap-2">
                                  <form
                                    action={respondCounterofferAction.bind(
                                      null,
                                      offer.id,
                                      true,
                                      `/organisatie/opdrachten/${job.id}`,
                                    )}
                                  >
                                    <Button size="sm" type="submit">
                                      Accepteren
                                    </Button>
                                  </form>
                                  <form
                                    action={respondCounterofferAction.bind(
                                      null,
                                      offer.id,
                                      false,
                                      `/organisatie/opdrachten/${job.id}`,
                                    )}
                                  >
                                    <Button size="sm" type="submit" variant="outline">
                                      Afwijzen
                                    </Button>
                                  </form>
                                </span>
                              ) : null}
                            </div>
                          ))}
                        </div>
                      ) : null}

                      {accepting &&
                      application.status === "pending" &&
                      (job.segments.length === 0 || selectableSegmentIds.length > 0) ? (
                        <div className="flex flex-wrap gap-2 border-t border-border pt-2.5">
                          <SelectCandidateForm
                            applicationId={application.id}
                            candidateName={
                              application.instructor?.full_name ?? "deze kandidaat"
                            }
                            jobId={job.id}
                            segmentIds={selectableSegmentIds}
                          />
                          {canNegotiateJob(
                            job,
                            application,
                            confirmation?.application_id === application.id ||
                              activeSegmentConfirmations.some(
                                (item) =>
                                  item.application_id === application.id,
                              ),
                          ) ? (
                            <details>
                            <summary className="cursor-pointer text-sm text-primary">
                              Tegenvoorstel doen
                            </summary>
                            <div className="mt-2">
                              <CounterofferForm applicationId={application.id} />
                            </div>
                          </details>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>

          {/* Uitnodigen */}
          {accepting ? (
            <Card id="uitnodigen" className="scroll-mt-24">
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <CardTitle className="text-base">Instructeurs uitnodigen</CardTitle>
                    <CardDescription>
                      Instructeurs met {job.sport?.name ?? "deze sport"} als
                      specialisatie en een geldige VOG. De volgorde weegt vooral
                      beschikbaarheid en diploma’s. Onbekende gegevens tellen neutraal.
                      Een uitnodiging legt nog geen les vast.
                    </CardDescription>
                  </div>
                  {poolCount > 0 ? (
                    <PoolInviteForm count={poolCount} jobId={job.id} />
                  ) : null}
                </div>
              </CardHeader>
              <CardContent className="pt-0">
                <p role="status" aria-label="Openstaande uitnodigingen" className="mb-2 text-sm text-muted-foreground">
                  {invitationsResult.count === null
                    ? "Aantal openstaande uitnodigingen tijdelijk onbekend."
                    : `Openstaande uitnodigingen · ${invitationsResult.count}`}
                </p>
                {suggestionsResult.error ? (
                  <p role="alert">Suggesties konden niet worden geladen. Vernieuw de pagina.</p>
                ) : suggestions.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Geen extra suggesties gevonden.
                  </p>
                ) : (
                  <ul className="divide-y divide-border">
                    {suggestions.map((suggestion) => (
                      <li
                        className="flex flex-wrap items-center justify-between gap-3 py-4"
                        key={suggestion.user_id}
                      >
                        <div className="flex min-w-0 flex-1 items-start gap-3 basis-64">
                          <Avatar
                            name={suggestion.profile.full_name}
                            size="sm"
                            src={suggestion.profile.avatar_url}
                          />
                          <div className="min-w-0">
                            <Link
                              className="break-words text-sm font-medium hover:underline"
                              href={`/organisatie/kandidaten/${suggestion.user_id}`}
                            >
                              {suggestion.profile.full_name}
                            </Link>
                            <p className="mt-1 text-[13px] leading-5 text-muted-foreground">
                              {suggestionReasons(suggestion).join(" · ")}
                            </p>
                          </div>
                        </div>
                        <InviteForm
                          instructorId={suggestion.user_id}
                          jobId={job.id}
                          name={suggestion.profile.full_name}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          ) : null}
        </div>

        <aside className="space-y-6">
          {job.segments.length > 0 ? (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Lessenblok</CardTitle>
                <CardDescription>
                  {job.segments.length} aaneengesloten lessen binnen deze opdracht.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 pt-0">
                {job.segments.map((segment) => (
                  <div
                    className="flex flex-wrap items-center justify-between gap-2 border-t border-border py-2.5 first:border-t-0 first:pt-0"
                    key={segment.id}
                  >
                    <span className="font-medium">
                      {segment.custom_lesson_type ||
                        segment.lesson_type?.name ||
                        "Lesvorm niet opgegeven"}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {formatTime(segment.start_time)}–{formatTime(segment.end_time)}
                    </span>
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}

          {cancellation ? (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Annuleringsregistratie</CardTitle>
                <CardDescription>
                  {cancellation.force_majeure_claimed
                    ? cancellation.force_majeure_status === "pending_review"
                      ? "Het overmachtsverzoek wacht op beoordeling door SportMatch."
                      : cancellation.force_majeure_status === "approved"
                        ? "Overmacht is goedgekeurd; de vergoeding is aangepast."
                        : "Het overmachtsverzoek is afgewezen."
                    : "De normale annuleringsregeling is geregistreerd."}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-0 pt-0 text-sm">
                {cancellations.map((item) => (
                  <div
                    className="border-t border-border py-3 first:border-t-0 first:pt-0"
                    key={item.id}
                  >
                    <p className="font-medium">
                      {item.instructor_id
                        ? (profilesById.get(item.instructor_id)?.full_name ?? "Instructeur")
                        : "Opdracht"}
                      {item.segment_ids.length > 0
                        ? ` · ${item.segment_ids.length} lesonderdeel${item.segment_ids.length === 1 ? "" : "en"}`
                        : ""}
                    </p>
                    <p className="text-muted-foreground">{item.reason}</p>
                    <p>{formatEuro(item.compensation_amount_cents ?? 0)}</p>
                  </div>
                ))}
                <p className="font-medium">
                  Totale geregistreerde vergoeding:{" "}
                  {formatEuro(totalCancellationAmount)}
                  {cancellation.force_majeure_status !== "approved"
                    ? " (150% van de afgesproken dienst)"
                    : ""}
                </p>
                <p className="text-muted-foreground">
                  Dit is een registratie; SportMatch voert nog geen automatische betaling uit.
                </p>
              </CardContent>
            </Card>
          ) : null}

          {/* Chats voor deze opdracht */}
          <Alert>
            <MessageSquare />
            <AlertDescription>
              Alle gesprekken met kandidaten vind je onder{" "}
              <Link className="font-medium text-primary hover:underline" href="/berichten">
                Berichten
              </Link>
              .
            </AlertDescription>
          </Alert>
        </aside>
      </div>
    </Page>
  );
}
