import { cn } from "@/lib/utils";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  CalendarClock,
  CheckCircle2,
  Clock3,
  MapPin,
  MessageSquare,
  Search,
  ShieldCheck,
  Star,
  Timer,
  Users,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { RoleIcon } from "@/components/brand/role-icon";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BRAND } from "@/lib/branding";
import { getPublicSportschoolPartners } from "@/lib/public-partners";

const exampleJobs = [
  {
    title: "Spoed-inval spinning",
    meta: "Vanavond 19:00 · Utrecht",
    details: "Les van 45 minuten voor 18 deelnemers. Ervaring met groepslessen gewenst.",
    pay: "Tarief in overleg",
  },
  {
    title: "Terugkerende yoga-ochtend",
    meta: "Elke dinsdag · Den Haag",
    details: "Rustige hatha-les voor beginners. Vervanging voor 6 weken.",
    pay: "Vast tarief afgesproken",
  },
  {
    title: "Tijdelijke fitnesscoach",
    meta: "3 dagen per week · Rotterdam",
    details: "Begeleiding op de vloer, intakegesprekken en trainingsschema's.",
    pay: "In overleg",
  },
];

const steps = [
  {
    icon: Users,
    title: "Maak je profiel",
    text: "Sportscholen voegen vestigingen toe. Instructeurs vullen specialisaties, reisafstand, diploma's en beschikbaarheid in.",
  },
  {
    icon: CalendarClock,
    title: "Plaats of vind werk",
    text: "Plaats een opdracht of bekijk passende lessen, invaldiensten en tijdelijke functies in je regio.",
  },
  {
    icon: MessageSquare,
    title: "Stem veilig af",
    text: "Chat via het platform, vergelijk kandidaten, reageer met een voorstel en leg afspraken duidelijk vast.",
  },
  {
    icon: Star,
    title: "Bevestig en beoordeel",
    text: "Na digitale bevestiging worden contactgegevens gedeeld. Na afloop bouwen beide partijen aan betrouwbare reviews.",
  },
];

const schoolBenefits = [
  "Plaats spoed-inval, losse lessen, reeksen of vacatures vanaf één plek.",
  "Zie snel wie past op afstand, specialisatie, ervaring en beoordeling.",
  "Beheer meerdere vestigingen vanuit één centraal overzicht.",
  "Deel contactgegevens pas nadat de opdracht door beide partijen is bevestigd.",
];

const instructorBenefits = [
  "Vind opdrachten die passen bij jouw sport, agenda en maximale reisafstand.",
  "Reageer op een opdracht of doe een tegenvoorstel als het tarief onderhandelbaar is.",
  "Toon gecontroleerde diploma's, VOG, EHBO/BHV en verzekering als badges.",
  "Bouw reviews op zonder commissie over je afgesproken opdrachtvergoeding.",
];

const trustItems = [
  {
    icon: ShieldCheck,
    title: "Documentcontrole",
    text: "Diploma's, VOG, EHBO/BHV en verzekeringen kunnen handmatig worden gecontroleerd en als badges zichtbaar worden.",
  },
  {
    icon: BadgeCheck,
    title: "Duidelijke bevestiging",
    text: "Een opdracht is pas definitief wanneer beide partijen digitaal akkoord zijn met de samenvatting van de afspraken.",
  },
  {
    icon: Star,
    title: "Reviews na afloop",
    text: "Beoordelingen worden pas zichtbaar nadat beide partijen hebben beoordeeld. Dat houdt feedback eerlijker.",
  },
];

const faqs = [
  {
    q: "Voor wie is SportMatch?",
    a: "Voor sportscholen, studio's en sportorganisaties die instructeurs zoeken, en voor instructeurs die losse opdrachten, invalwerk, terugkerende lessen of tijdelijke functies willen vinden.",
  },
  {
    q: "Hoe start ik als sportschool?",
    a: "Maak een organisatieaccount aan, voeg je vestiging(en) toe en plaats je eerste opdracht. Daarna kun je kandidaten vergelijken, chatten en digitaal bevestigen.",
  },
  {
    q: "Hoe start ik als instructeur?",
    a: "Maak een instructeursprofiel, vul je sporten, regio, beschikbaarheid en documenten in en reageer op passende opdrachten.",
  },
  {
    q: "Loopt betaling via SportMatch?",
    a: "Nee. De opdrachtvergoeding spreek je samen af en wordt rechtstreeks tussen sportschool en instructeur betaald. Het platform rekent geen commissie over die vergoeding.",
  },
  {
    q: "Waar vind ik de actuele tarieven?",
    a: "Je kunt SportMatch 30 dagen gratis proberen. Bekijk de tarievenpagina voor de actuele abonnementen en voorwaarden.",
  },
];

export default function HomePage() {
  const sportschoolPartners = getPublicSportschoolPartners();

  return (
    <>
      {/* Hero */}
      <section className="bg-secondary text-secondary-foreground">
        <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 py-14 sm:py-20 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
          <div className="space-y-6">
            <Badge className="w-fit" variant="accent">
              30 dagen gratis proberen
            </Badge>
            <div className="space-y-4">
              <h1 className="max-w-3xl text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">
                De snelle match tussen sportschool en sportinstructeur.
              </h1>
              <p className="max-w-2xl text-lg leading-8 text-secondary-foreground/80">
                {BRAND.name} helpt sportorganisaties om lessen gevuld te krijgen
                en instructeurs om passende opdrachten te vinden: spoed-inval,
                losse lessen, terugkerende reeksen, tijdelijke functies en
                vacatures.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <Link
                href="/registreren?rol=organisatie"
                className={cn(buttonVariants({ size: "lg" }), "w-full sm:w-auto")}
              >
                Start als sportschool
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/registreren?rol=instructeur"
                className={cn(buttonVariants({ size: "lg", variant: "outline" }), "w-full border-white/20 bg-white/5 text-white shadow-none hover:border-white/40 hover:bg-white/10 sm:w-auto")}
              >
                Start als instructeur
              </Link>
              <Link
                href="/demo"
                className={cn(buttonVariants({ size: "lg", variant: "ghost" }), "w-full text-white/80 hover:bg-white/10 hover:text-white sm:w-auto")}
              >
                Bekijk eerst demo
              </Link>
            </div>
            <div className="grid gap-3 text-sm text-secondary-foreground/75 sm:grid-cols-3">
              <p className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                Geen commissie op opdrachtvergoeding
              </p>
              <p className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                Documentbadges en reviews
              </p>
              <p className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                Chat en digitale bevestiging
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-secondary-foreground/15 bg-background p-4 text-foreground shadow-xl sm:p-5">
            <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
              <div>
                <p className="text-sm font-semibold">Voorbeeldopdrachten</p>
                <p className="text-sm text-muted-foreground">
                  Dit kan vandaag op je bord staan
                </p>
              </div>
              <Badge variant="muted">Actuele voorbeelden</Badge>
            </div>
            <div className="mt-4 space-y-3">
              {exampleJobs.map((job) => (
                <div
                  className="rounded-md border border-border bg-card p-4"
                  key={job.title}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <h2 className="text-base font-semibold leading-tight">
                        {job.title}
                      </h2>
                      <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                        <MapPin className="h-3.5 w-3.5" />
                        {job.meta}
                      </p>
                    </div>
                    <span className="w-fit rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-foreground">
                      {job.pay}
                    </span>
                  </div>
                  <p className="mt-3 text-sm text-muted-foreground">
                    {job.details}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {sportschoolPartners.length > 0 ? (
        <section
          aria-labelledby="sportschool-partners"
          className="border-b border-border bg-background"
        >
          <div className="mx-auto w-full max-w-6xl px-4 py-10">
            <h2
              className="text-center text-sm font-semibold uppercase tracking-[0.18em] text-muted-foreground"
              id="sportschool-partners"
            >
              Aangesloten sportscholen
            </h2>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-4 sm:gap-8">
              {sportschoolPartners.map((partner) => (
                <a
                  aria-label={`Bezoek de website van ${partner.name}`}
                  className="flex min-h-20 min-w-44 items-center justify-center rounded-lg border border-border bg-card px-5 py-3 transition-colors hover:border-primary"
                  href={partner.site}
                  key={partner.name}
                  rel="noreferrer"
                  target="_blank"
                >
                  <Image
                    alt={partner.name}
                    className="h-10 w-auto max-w-36 object-contain"
                    height={48}
                    src={partner.logo}
                    width={160}
                  />
                </a>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {/* Voor wie */}
      <section className="mx-auto w-full max-w-6xl px-4 py-14 sm:py-16">
        <div className="grid gap-6 lg:grid-cols-3 lg:items-start">
          <div className="lg:pr-6">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              Eén platform voor twee kanten van hetzelfde rooster
            </h2>
            <p className="mt-3 text-muted-foreground">
              Minder zoeken, minder losse berichten en sneller duidelijkheid
              over wie waar wanneer les kan geven.
            </p>
          </div>
          <Card className="h-full">
            <CardHeader>
              <RoleIcon className="h-11 w-11" iconClassName="h-6 w-6" role="organization" />
              <CardTitle className="text-xl">Voor sportscholen</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-muted-foreground">
              <p>
                Vul gaten in je rooster, vind vervanging bij ziekte en bouw een
                flexibele poule van betrouwbare instructeurs op.
              </p>
              <Link
                href="/voor-sportscholen"
                className={cn(buttonVariants({ variant: "outline" }), "mt-2")}
              >
                Bekijk sportschool-route
              </Link>
            </CardContent>
          </Card>
          <Card className="h-full">
            <CardHeader>
              <RoleIcon className="h-11 w-11" iconClassName="h-6 w-6" role="instructor" />
              <CardTitle className="text-xl">Voor instructeurs</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-muted-foreground">
              <p>
                Vind opdrachten die passen bij jouw sport, agenda, tarief en
                reisafstand, zonder commissie over je opdrachtvergoeding.
              </p>
              <Link
                href="/voor-instructeurs"
                className={cn(buttonVariants({ variant: "outline" }), "mt-2")}
              >
                Bekijk instructeur-route
              </Link>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Concrete voorbeelden */}
      <section className="bg-muted/50">
        <div className="mx-auto w-full max-w-6xl px-4 py-14 sm:py-16">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              Concrete opdrachten waarvoor je SportMatch gebruikt
            </h2>
            <p className="mt-3 text-muted-foreground">
              Niet alleen voor nood. Ook handig voor terugkerende lessen,
              tijdelijke drukte en vaste vacatures.
            </p>
          </div>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {exampleJobs.map((job) => (
              <Card key={job.title}>
                <CardHeader>
                  <CardTitle className="text-lg">{job.title}</CardTitle>
                  <p className="text-sm text-muted-foreground">{job.meta}</p>
                </CardHeader>
                <CardContent className="space-y-4 text-sm text-muted-foreground">
                  <p>{job.details}</p>
                  <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
                    <span className="font-medium text-foreground">{job.pay}</span>
                    <span className="text-xs">Voorbeeld</span>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Sportscholen en instructeurs */}
      <section className="mx-auto grid w-full max-w-6xl gap-8 px-4 py-14 sm:py-16 lg:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-6 shadow-card sm:p-8">
          <Timer className="h-8 w-8 text-primary" />
          <h2 className="mt-4 text-2xl font-semibold tracking-tight">
            Sportschool: plaats je opdracht en vergelijk reacties
          </h2>
          <p className="mt-3 text-muted-foreground">
            Zet je invalvraag of roosterplek duidelijk neer en laat instructeurs
            reageren met beschikbaarheid, tarief en eventuele opmerkingen.
          </p>
          <div className="mt-6 space-y-3">
            {schoolBenefits.map((benefit) => (
              <p className="flex gap-3 text-sm" key={benefit}>
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <span>{benefit}</span>
              </p>
            ))}
          </div>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Link
              href="/registreren?rol=organisatie"
              className={cn(buttonVariants(), "w-full sm:w-auto")}
            >Start als sportschool</Link>
            <Link
              href="/voor-sportscholen"
              className={cn(buttonVariants({ variant: "outline" }), "w-full sm:w-auto")}
            >
              Meer voor sportscholen
            </Link>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card p-6 shadow-card sm:p-8">
          <Search className="h-8 w-8 text-primary" />
          <h2 className="mt-4 text-2xl font-semibold tracking-tight">
            Instructeur: vind werk dat bij je past
          </h2>
          <p className="mt-3 text-muted-foreground">
            Maak zichtbaar waar je goed in bent, welke documenten gecontroleerd
            zijn en op welke opdrachten je wilt reageren.
          </p>
          <div className="mt-6 space-y-3">
            {instructorBenefits.map((benefit) => (
              <p className="flex gap-3 text-sm" key={benefit}>
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <span>{benefit}</span>
              </p>
            ))}
          </div>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Link
              href="/registreren?rol=instructeur"
              className={cn(buttonVariants(), "w-full sm:w-auto")}
            >Start als instructeur</Link>
            <Link
              href="/voor-instructeurs"
              className={cn(buttonVariants({ variant: "outline" }), "w-full sm:w-auto")}
            >
              Meer voor instructeurs
            </Link>
          </div>
        </div>
      </section>

      {/* Hoe het werkt */}
      <section className="bg-secondary text-secondary-foreground">
        <div className="mx-auto w-full max-w-6xl px-4 py-14 sm:py-16">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                Zo werkt het in vier stappen
              </h2>
              <p className="mt-3 max-w-2xl text-secondary-foreground/75">
                Van eerste profiel tot bevestigde opdracht. Contactgegevens
                blijven verborgen tot beide partijen akkoord zijn.
              </p>
            </div>
            <Link
              href="/hoe-het-werkt"
              className={cn(buttonVariants({ variant: "outline" }), "w-full border-secondary-foreground/30 bg-transparent text-secondary-foreground hover:bg-secondary-foreground/10 sm:w-auto")}
            >
              Bekijk alle stappen
            </Link>
          </div>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((step, index) => (
              <div
                className="rounded-lg border border-secondary-foreground/15 bg-secondary-foreground/[0.03] p-5"
                key={step.title}
              >
                <div className="mb-5 flex items-center justify-between gap-3">
                  <step.icon className="h-7 w-7 text-accent" />
                  <span className="text-sm text-secondary-foreground/50">
                    0{index + 1}
                  </span>
                </div>
                <h3 className="font-semibold">{step.title}</h3>
                <p className="mt-2 text-sm leading-6 text-secondary-foreground/70">
                  {step.text}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Vertrouwen */}
      <section className="mx-auto w-full max-w-6xl px-4 py-14 sm:py-16">
        <div className="grid gap-8 lg:grid-cols-[0.8fr_1.2fr] lg:items-start">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              Vertrouwen en veiligheid zonder valse beloftes
            </h2>
            <p className="mt-3 text-muted-foreground">
              Het platform helpt met controle, afspraken en reviews. De
              juridische en fiscale verantwoordelijkheid blijft bij de partijen
              zelf.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            {trustItems.map((item) => (
              <div key={item.title}>
                <item.icon className="mb-3 h-8 w-8 text-primary" />
                <h3 className="mb-2 font-semibold">{item.title}</h3>
                <p className="text-sm leading-6 text-muted-foreground">
                  {item.text}
                </p>
              </div>
            ))}
          </div>
        </div>

        <Alert className="mt-10" variant="info">
          <AlertTitle>Belangrijk om te weten</AlertTitle>
          <AlertDescription>
            {BRAND.name} is een matchingplatform en geen juridisch of fiscaal
            adviseur. De betaling voor de opdracht zelf verloopt rechtstreeks
            tussen organisatie en instructeur. Documentcontrole is ondersteunend
            en geen absolute garantie. Gebruikers blijven zelf verantwoordelijk
            voor contracten, belastingen, verzekeringen en naleving van wet- en
            regelgeving.
          </AlertDescription>
        </Alert>
      </section>

      {/* Gratis proberen */}
      <section className="bg-muted/50">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-14 sm:py-16 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <Badge className="mb-4 w-fit" variant="accent">
              30 dagen gratis
            </Badge>
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              Ontdek of SportMatch bij je past
            </h2>
            <p className="mt-3 max-w-2xl text-muted-foreground">
              Probeer alle belangrijke functies 30 dagen gratis. Bekijk de
              tarievenpagina wanneer je meer wilt weten over de abonnementen.
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row lg:shrink-0">
            <Link
              href="/registreren"
              className={cn(buttonVariants({ size: "lg" }), "w-full sm:w-auto")}
            >
              Start gratis
            </Link>
            <Link
              href="/tarieven"
              className={cn(buttonVariants({ size: "lg", variant: "outline" }), "w-full sm:w-auto")}
            >
              Bekijk tarieven
            </Link>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="mx-auto w-full max-w-4xl px-4 py-14 sm:py-16">
        <div className="text-center">
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Veelgestelde vragen
          </h2>
          <p className="mt-3 text-muted-foreground">
            De belangrijkste vragen voordat je start.
          </p>
        </div>
        <div className="mt-8 space-y-3">
          {faqs.map((faq) => (
            <details
              className="group rounded-lg border border-border bg-card"
              key={faq.q}
            >
              <summary className="cursor-pointer list-none px-5 py-4 font-medium marker:hidden [&::-webkit-details-marker]:hidden">
                {faq.q}
              </summary>
              <p className="border-t border-border px-5 py-4 text-sm leading-6 text-muted-foreground">
                {faq.a}
              </p>
            </details>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="bg-secondary text-secondary-foreground">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center gap-5 px-4 py-14 text-center sm:py-16">
          <Clock3 className="h-9 w-9" />
          <h2 className="max-w-2xl text-2xl font-bold sm:text-3xl">
            Maak vandaag je profiel aan en probeer SportMatch 30 dagen gratis.
          </h2>
          <p className="max-w-2xl text-secondary-foreground/85">
            Kies je rol, vul de basis in en start met plaatsen of reageren zodra
            je profiel klaar is. Eerst rondkijken kan ook met de demo.
          </p>
          <div className="flex w-full flex-col justify-center gap-3 sm:w-auto sm:flex-row sm:flex-wrap">
            <Link
              href="/registreren?rol=organisatie"
              className={cn(buttonVariants({ size: "lg" }), "w-full sm:w-auto")}
            >
              Ik zoek instructeurs
            </Link>
            <Link
              href="/registreren?rol=instructeur"
              className={cn(buttonVariants({ size: "lg", variant: "outline" }), "w-full border-white/20 bg-white/5 text-white shadow-none hover:border-white/40 hover:bg-white/10 sm:w-auto")}
            >
              Ik zoek opdrachten
            </Link>
            <Link
              href="/demo"
              className={cn(buttonVariants({ size: "lg", variant: "ghost" }), "w-full text-white/80 hover:bg-white/10 hover:text-white sm:w-auto")}
            >
              Eerst demo bekijken
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
