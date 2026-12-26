import { RespondInvitationForm } from "@/components/jobs/respond-invitation-form";
import { nextLessonDate } from "@/lib/jobs/schedule";
import { canNegotiateJob } from "@/lib/jobs/negotiation";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  Building2,
  CalendarDays,
  ChevronRight,
  Clock,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Star,
  Users,
  Wallet,
} from "lucide-react";
import { ApplyForm } from "@/components/jobs/apply-form";
import { CancelForm } from "@/components/jobs/cancel-form";
import { ConfirmJobForm } from "@/components/jobs/confirm-job-form";
import { CounterofferForm } from "@/components/jobs/counteroffer-form";
import { JobFacts } from "@/components/jobs/job-facts";
import { ProblemReportForm } from "@/components/jobs/problem-report-form";
import { ReplacementForm } from "@/components/jobs/replacement-form";
import { ReviewForm } from "@/components/jobs/review-form";
import { ReviewAttributeList } from "@/components/reviews/review-attributes";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
  jobStatusLabels,
  jobTypeLabels,
} from "@/lib/labels";
import {
  respondCounterofferAction,
} from "@/lib/jobs/actions";
import { describePay, fetchJobWithRelations } from "@/lib/jobs/queries";
import { createClient } from "@/lib/supabase/server";
import type {
  Cancellation,
  JobApplication,
  JobConfirmation,
  JobCounteroffer,
  JobInvitation,
  JobSegment,
  Review,
} from "@/types/database";

export const metadata: Metadata = {
  title: "Opdracht",
};

interface ContactDetails {
  full_name: string;
  email: string;
  phone: string;
}

export default async function OpdrachtDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const profile = await getSessionProfile();
  const supabase = await createClient();

  if (!profile || !supabase) {
    redirect("/login");
  }

  if (profile.role === "organization") {
    const { id } = await params;
    redirect(`/organisatie/opdrachten/${id}`);
  }

  const { id } = await params;
  const job = await fetchJobWithRelations(id);

  if (!job) {
    notFound();
  }

  const [
    applicationResult,
    invitationResult,
    confirmationResult,
    requirementsResult,
    myQualificationsResult,
    contactResult,
    reviewsResult,
    organizationReviewsResult,
    myReviewResult,
    validVogResult,
    pendingReviewResult,
    segmentsResult,
    segmentConfirmationsResult,
    cancellationResult,
  ] = await Promise.all([
    supabase
      .from("job_applications")
      .select("*")
      .eq("job_id", job.id)
      .eq("instructor_id", profile.id)
      .maybeSingle(),
    supabase
      .from("job_invitations")
      .select("*")
      .eq("job_id", job.id)
      .eq("instructor_id", profile.id)
      .maybeSingle(),
    supabase.from("job_confirmations").select("*").eq("job_id", job.id).maybeSingle(),
    supabase
      .from("job_requirements")
      .select("qualification_id, qualification:qualifications(name)")
      .eq("job_id", job.id),
    supabase
      .from("instructor_qualifications")
      .select("qualification_id")
      .eq("user_id", profile.id),
    supabase.rpc("get_job_contact_details", { p_job: job.id }),
    supabase
      .from("reviews")
      .select("*")
      .eq("job_id", job.id)
      .not("released_at", "is", null),
    job.organization?.id
      ? supabase
          .from("reviews")
          .select("rating, job:jobs!inner(organization_id)")
          .eq("job.organization_id", job.organization.id)
          .eq("side", "instructor")
          .not("released_at", "is", null)
      : Promise.resolve({ data: [] }),
    supabase
      .from("reviews")
      .select("id")
      .eq("job_id", job.id)
      .eq("reviewer_id", profile.id)
      .maybeSingle(),
    supabase.rpc("has_valid_vog", { target_user: profile.id }),
    supabase.rpc("has_pending_review", { target_user: profile.id }),
    supabase
      .from("job_segments")
      .select("*, lesson_type:lesson_types(name)")
      .eq("job_id", job.id)
      .order("position"),
    supabase
      .from("job_segment_confirmations")
      .select("id, segment_id, confirmed_at, organization_agreed_at, cancelled_at")
      .eq("job_id", job.id)
      .eq("instructor_id", profile.id),
    supabase
      .from("cancellations")
      .select("*")
      .eq("job_id", job.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const application = applicationResult.data as JobApplication | null;
  const invitation = invitationResult.data as JobInvitation | null;
  const confirmation = confirmationResult.data as JobConfirmation | null;
  const releasedReviews = (reviewsResult.data as Review[] | null) ?? [];
  const organizationReviews =
    (organizationReviewsResult.data as { rating: number }[] | null) ?? [];
  const organizationReviewAverage =
    organizationReviews.length > 0
      ? (
          organizationReviews.reduce((sum, review) => sum + review.rating, 0) /
          organizationReviews.length
        ).toFixed(1)
      : null;
  const hasReviewed = Boolean(myReviewResult.data);
  const hasValidVog = validVogResult.data === true;
  const nextDate = nextLessonDate(job, new Date());
  const accepting = job.status === "open" && !!nextDate;
  const hasPendingReview = pendingReviewResult.data === true;
  const segments =
    (segmentsResult.data as (JobSegment & {
      lesson_type: { name: string } | null;
    })[] | null) ?? [];
  const segmentConfirmations =
    (segmentConfirmationsResult.data as {
      id: string;
      segment_id: string;
      confirmed_at: string | null;
      organization_agreed_at: string;
      cancelled_at: string | null;
    }[] | null) ?? [];
  const activeSegmentConfirmations = segmentConfirmations.filter(
    (item) => !item.cancelled_at,
  );
  const cancellation = cancellationResult.data as Cancellation | null;
  const contact =
    ((contactResult.data as ContactDetails[] | null) ?? [])[0] ?? null;

  const myQualificationIds = new Set(
    (myQualificationsResult.data ?? []).map((row) => row.qualification_id as string),
  );
  const requirements =
    (requirementsResult.data as
      | { qualification_id: string; qualification: { name: string } | null }[]
      | null) ?? [];

  const isSelected =
    (confirmation?.instructor_id === profile.id &&
      confirmation.organization_agreed_at &&
      !confirmation.confirmed_at) ||
    activeSegmentConfirmations.some((item) => !item.confirmed_at);
  const isConfirmedForMe =
    (confirmation?.instructor_id === profile.id && confirmation.confirmed_at) ||
    activeSegmentConfirmations.some((item) => item.confirmed_at);

  let counteroffers: JobCounteroffer[] = [];
  if (application) {
    const { data } = await supabase
      .from("job_counteroffers")
      .select("*")
      .eq("application_id", application.id)
      .order("created_at", { ascending: false });
    counteroffers = (data as JobCounteroffer[] | null) ?? [];
  }

  // Kandidaten die voor vervanging in aanmerking komen.
  let replacementCandidates: { id: string; name: string }[] = [];
  if (isConfirmedForMe && job.status === "confirmed") {
    const { data } = await supabase
      .from("profiles")
      .select("id, full_name, instructor_profiles!inner(user_id)")
      .neq("id", profile.id)
      .limit(50);
    replacementCandidates =
      (data ?? []).map((row) => ({
        id: row.id as string,
        name: (row.full_name as string) || "Onbekend",
      })) ?? [];
  }

  const { data: chat } = await supabase
    .from("chats")
    .select("id")
    .eq("job_id", job.id)
    .eq("instructor_id", profile.id)
    .maybeSingle();

  return (
    <Page width="narrow">
      <PageHeader
        back={{ href: "/opdrachten", label: "Opdrachten" }}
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
            <Badge variant="muted">{jobStatusLabels[job.status]}</Badge>
          </>
        }
        title={job.title}
      />

      {job.organization ? (
        <Link
          className="group flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 shadow-card transition-colors hover:border-border-strong"
          href={`/organisaties/${job.organization.id}/reviews`}
        >
          <span className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
              <Building2 className="h-4 w-4" />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold group-hover:text-primary">
                {job.organization.name}
              </span>
              {organizationReviewAverage ? (
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                  <span className="font-medium text-foreground">
                    {organizationReviewAverage}
                  </span>
                  ({organizationReviews.length})
                </span>
              ) : (
                <span className="text-xs text-muted-foreground">Nog geen reviews</span>
              )}
            </span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
        </Link>
      ) : null}

      <JobFacts
        items={[
          {
            icon: MapPin,
            label: "Locatie",
            value: `${job.location?.name ?? "—"} · ${job.location?.city?.name ?? ""}`,
          },
          { icon: CalendarDays, label: job.recurrence && nextDate ? "Volgende les" : "Datum", value: formatDate(nextDate ?? job.starts_on) },
          {
            icon: Clock,
            label: "Tijd",
            value: (
              <>
                {formatTime(job.start_time)}–{formatTime(job.end_time)}
                {job.expected_participants ? (
                  <span className="mt-0.5 flex items-center gap-1 text-xs font-normal text-muted-foreground">
                    <Users className="h-3 w-3" />~{job.expected_participants}{" "}
                    deelnemers
                  </span>
                ) : null}
              </>
            ),
          },
          { icon: Wallet, label: "Vergoeding", value: describePay(job) },
        ]}
      />

      <Card>
        <CardHeader className="pb-3">
          <CardTitle>Over deze opdracht</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 pt-0 text-sm">
          <p className="whitespace-pre-line leading-6 text-foreground/85">
            {job.description}
          </p>
          {job.recurrence_note ? (
            <p>
              <span className="font-medium">Terugkerend:</span>{" "}
              {job.recurrence_note}
            </p>
          ) : null}
          {job.required_level ? (
            <p>
              <span className="font-medium">Niveau:</span> {job.required_level}
            </p>
          ) : null}
          {requirements.length > 0 ? (
            <div>
              <p className="mb-2 font-medium">Gevraagde diploma&apos;s</p>
              <div className="flex flex-wrap gap-2">
                {requirements.map((requirement) => (
                  <Badge
                    key={requirement.qualification_id}
                    variant={
                      myQualificationIds.has(requirement.qualification_id)
                        ? "success"
                        : "warning"
                    }
                  >
                    {requirement.qualification?.name}
                    {myQualificationIds.has(requirement.qualification_id)
                      ? " ✓"
                      : " — ontbreekt bij jou"}
                  </Badge>
                ))}
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {job.status === "confirmed" || job.status === "completed" || isConfirmedForMe ? (
        <ProblemReportForm jobId={job.id} />
      ) : null}

      {cancellation ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Annuleringsregistratie</CardTitle>
            <CardDescription>
              {cancellation.force_majeure_claimed
                ? cancellation.force_majeure_status === "pending_review"
                  ? "Het overmachtsverzoek wordt door SportMatch beoordeeld."
                  : cancellation.force_majeure_status === "approved"
                    ? "Overmacht is goedgekeurd; de vergoeding is aangepast."
                    : "Het overmachtsverzoek is afgewezen."
                : "De normale annuleringsregeling is geregistreerd."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 pt-0 text-sm">
            <p>{cancellation.reason}</p>
            <p className="font-medium">
              Vergoeding:{" "}
              {formatEuro(cancellation.compensation_amount_cents ?? 0)}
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

      {job.job_type === "permanent" ? (
        <Alert>
          <AlertTitle>Vaste vacature</AlertTitle>
          <AlertDescription>
            Het platform faciliteert de sollicitatie en het contact. De formele
            arbeidsovereenkomst sluit je rechtstreeks met de werkgever.
          </AlertDescription>
        </Alert>
      ) : null}

      {/* Uitnodiging */}
      {job.status === "open" && !accepting ? (
        <Alert><AlertDescription>Deze opdracht is afgelopen. Je kunt niet meer reageren.</AlertDescription></Alert>
      ) : null}
      {accepting && !application && invitation?.status === "pending" && hasValidVog && !hasPendingReview ? (
        <Card className="border-primary">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Je bent uitgenodigd!</CardTitle>
            <CardDescription>
              {invitation.message || "De organisatie nodigt je uit voor deze opdracht."}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex gap-2 pt-0">
            <RespondInvitationForm id={invitation.id} />
          </CardContent>
        </Card>
      ) : null}

      {!hasValidVog ? (
        <Alert variant="warning">
          <AlertTitle>Goedgekeurde VOG nodig</AlertTitle>
          <AlertDescription>
            Je kunt opdrachten bekijken, maar pas reageren of een uitnodiging
            accepteren nadat SportMatch je geldige VOG heeft goedgekeurd. {" "}
            <Link className="font-medium underline" href="/documenten">Open Documenten</Link>.
          </AlertDescription>
        </Alert>
      ) : null}

      {hasPendingReview ? (
        <Alert variant="warning">
          <AlertTitle>Je hebt nog een beoordeling openstaan</AlertTitle>
          <AlertDescription>
            Rond eerst je verplichte beoordeling af. Je kunt intussen deze
            opdracht en je berichten blijven bekijken. {" "}
            <Link className="font-medium underline" href="/reviews">Naar beoordelingen</Link>.
          </AlertDescription>
        </Alert>
      ) : null}

      {/* Bevestiging gevraagd */}
      {accepting && isSelected ? (
        <Card className="border-primary">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">De organisatie heeft jou gekozen 🎉</CardTitle>
            <CardDescription>
              Controleer de samenvatting en bevestig om de opdracht definitief te
              maken.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 pt-0">
            <div className="rounded-lg bg-muted p-3 text-sm">
              <p className="font-medium">Samenvatting van de afspraak</p>
              <ul className="mt-2 space-y-1 text-muted-foreground">
                <li>Opdracht: {job.title}</li>
                <li>
                  {job.recurrence ? "Volgende les" : "Datum"}: {formatDate(nextDate ?? job.starts_on)},{" "}
                  {formatTime(job.start_time)}–{formatTime(job.end_time)}
                </li>
                <li>
                  Locatie: {job.location?.name}, {job.location?.city?.name}
                </li>
                <li>Vergoeding: {describePay(job)}</li>
                {activeSegmentConfirmations.length > 0 ? (
                  <li>
                    Gekozen lessen:{" "}
                    {activeSegmentConfirmations
                      .map((item) => {
                        const segment = segments.find(
                          (candidate) => candidate.id === item.segment_id,
                        );
                        return segment
                          ? `${formatTime(segment.start_time)}–${formatTime(segment.end_time)}`
                          : null;
                      })
                      .filter(Boolean)
                      .join(", ")}
                  </li>
                ) : null}
                {typeof confirmation?.terms === "object" &&
                confirmation?.terms !== null &&
                "note" in confirmation.terms &&
                confirmation.terms.note ? (
                  <li>Afspraken: {String(confirmation.terms.note)}</li>
                ) : null}
              </ul>
              <p className="mt-2 text-xs text-muted-foreground">
                Na bevestiging geldt de annuleringsregeling en worden
                contactgegevens zichtbaar voor beide partijen.
              </p>
            </div>
            <ConfirmJobForm jobId={job.id} />
          </CardContent>
        </Card>
      ) : null}

      {/* Bevestigd: contact + acties */}
      {isConfirmedForMe ? (
        <Card className="border-primary">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Opdracht bevestigd</CardTitle>
            <CardDescription>
              Contactgegevens van de organisatie zijn nu zichtbaar.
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
            {chat ? (
              <Link
                href={`/berichten/${chat.id}`}
                className={buttonVariants({ size: "sm", variant: "outline" })}
              >
                <MessageSquare className="h-3.5 w-3.5" /> Naar de chat
              </Link>
            ) : null}
            {job.status === "confirmed" ||
            (job.status === "open" && activeSegmentConfirmations.some((item) => item.confirmed_at)) ? (
              <div className="space-y-3 border-t border-border pt-3">
                {segments.length === 0 ? (
                  <div>
                    <p className="mb-2 text-sm font-medium">
                      Kun je onverwacht niet? Stel een vervanger voor
                    </p>
                    <ReplacementForm
                      candidates={replacementCandidates}
                      jobId={job.id}
                    />
                  </div>
                ) : null}
                <CancelForm jobId={job.id} />
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {/* Review na afronding */}
      {job.status === "completed" && isConfirmedForMe && !hasReviewed ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Beoordeel de organisatie</CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <ReviewForm jobId={job.id} side="instructor" />
          </CardContent>
        </Card>
      ) : null}

      {releasedReviews.length > 0 ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Beoordelingen</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 pt-0 text-sm">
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

      {/* Reageren */}
      {accepting && !application && !isSelected && hasValidVog && !hasPendingReview ? (
        <Card id="aanmelden">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Reageren op deze opdracht</CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <ApplyForm
              jobId={job.id}
              partialAllowed={job.partial_block_allowed}
              segments={segments.map((segment) => ({
                id: segment.id,
                label: segment.custom_lesson_type || segment.lesson_type?.name || "Les",
                startTime: segment.start_time,
                endTime: segment.end_time,
              }))}
            />
          </CardContent>
        </Card>
      ) : null}

      {/* Mijn reactie + tegenvoorstellen */}
      {application ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Jouw reactie</CardTitle>
            <CardDescription>
              Status: {applicationStatusLabels[application.status]}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 pt-0">
            {application.message ? (
              <p className="text-sm text-muted-foreground">
                “{application.message}”
              </p>
            ) : null}

            {counteroffers.length > 0 ? (
              <div className="space-y-0">
                <p className="pb-2 text-sm font-medium">Tegenvoorstellen</p>
                {counteroffers.map((offer) => (
                  <div
                    className="flex flex-wrap items-center justify-between gap-2 border-t border-border py-2.5 text-sm first:border-t-0"
                    key={offer.id}
                  >
                    <div>
                      <p className="font-medium">
                        {formatEuro(offer.amount_cents)}{" "}
                        {offer.pay_type === "hourly" ? "per uur" : "vast"}
                        <span className="ml-2 text-xs text-muted-foreground">
                          door{" "}
                          {offer.side === "instructor" ? "jou" : "de organisatie"}{" "}
                          ·{" "}
                          {offer.status === "pending"
                            ? "in afwachting"
                            : offer.status === "accepted"
                              ? "geaccepteerd"
                              : "afgewezen"}
                        </span>
                      </p>
                      {offer.message ? (
                        <p className="text-muted-foreground">{offer.message}</p>
                      ) : null}
                    </div>
                    {offer.status === "pending" && offer.side === "organization" &&
                    canNegotiateJob(
                      job,
                      application,
                      confirmation?.application_id === application.id ||
                        activeSegmentConfirmations.length > 0,
                    ) ? (
                      <div className="flex gap-2">
                        <form
                          action={respondCounterofferAction.bind(
                            null,
                            offer.id,
                            true,
                            `/opdrachten/${job.id}`,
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
                            `/opdrachten/${job.id}`,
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
              </div>
            ) : null}

            {profile.role === "instructor" &&
            canNegotiateJob(
              job,
              application,
              confirmation?.application_id === application.id ||
                activeSegmentConfirmations.length > 0,
            ) ? (
              <div className="border-t border-border pt-3">
                <p className="mb-2 text-sm font-medium">Tegenvoorstel doen</p>
                <CounterofferForm applicationId={application.id} />
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
    </Page>
  );
}
