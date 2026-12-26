import { cn } from "@/lib/utils";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  CalendarClock,
  CheckCircle2,
  MapPin,
  MessageSquare,
  ShieldCheck,
  Star,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { RoleIcon } from "@/components/brand/role-icon";
import { buttonVariants } from "@/components/ui/button";
import { BRAND } from "@/lib/branding";
import { getPublicSportschoolPartners } from "@/lib/public-partners";

const exampleJobs = [
  {
    title: "Spoed-inval spinning",
    meta: "Vanavond 19:00 · Utrecht",
    pay: "Tarief in overleg",
  },
  {
    title: "Yoga-ochtend, 6 weken",
    meta: "Elke dinsdag · Den Haag",
    pay: "Vast tarief",
  },
  {
    title: "Tijdelijke fitnesscoach",
    meta: "3 dagen per week · Rotterdam",
    pay: "In overleg",
  },
];

const roles = [
  {
    role: "organization",
    title: "Sportschool",
    benefits: [
      "Inval, lessen en vacatures op één plek",
      "Kandidaten vergelijken op afstand en reviews",
      "Al je vestigingen in één overzicht",
    ],
    start: { href: "/registreren?rol=organisatie", label: "Start als sportschool" },
    more: { href: "/voor-sportscholen", label: "Meer voor sportscholen" },
  },
  {
    role: "instructor",
    title: "Instructeur",
    benefits: [
      "Opdrachten bij jouw sport en reisafstand",
      "Je eigen tarief, zonder commissie",
      "Zichtbare badges en reviews",
    ],
    start: { href: "/registreren?rol=instructeur", label: "Start als instructeur" },
    more: { href: "/voor-instructeurs", label: "Meer voor instructeurs" },
  },
] as const;

const steps = [
  { icon: Users, title: "Maak je profiel" },
  { icon: CalendarClock, title: "Plaats of vind werk" },
  { icon: MessageSquare, title: "Stem af via chat" },
  { icon: Star, title: "Bevestig en beoordeel" },
];

const trustItems = [
  {
    icon: ShieldCheck,
    title: "Gecontroleerde documenten",
    text: "Diploma's en VOG worden handmatig bekeken.",
  },
  {
    icon: BadgeCheck,
    title: "Pas definitief na twee keer akkoord",
    text: "Daarna zien jullie elkaars contactgegevens.",
  },
  {
    icon: Star,
    title: "Eerlijke reviews",
    text: "Zichtbaar zodra jullie allebei hebben beoordeeld.",
  },
];

const faqs = [
  {
    q: "Hoe start ik als sportschool?",
    a: "Maak een account, voeg je vestiging toe en plaats je eerste opdracht.",
  },
  {
    q: "Hoe start ik als instructeur?",
    a: "Vul je profiel in, upload je VOG en reageer op passende opdrachten.",
  },
  {
    q: "Loopt betaling via SportMatch?",
    a: "Nee. Je spreekt de vergoeding samen af en die wordt rechtstreeks betaald, zonder commissie.",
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
                Van spoed-inval tot vaste lessen: in een paar stappen geregeld.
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
            <p className="flex items-center gap-2 text-sm text-secondary-foreground/75">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-accent" />
              Geen commissie op je opdracht
            </p>
          </div>

          <div className="rounded-lg border border-secondary-foreground/15 bg-background p-4 text-foreground shadow-xl sm:p-5">
            <p className="text-sm font-semibold">Voorbeelden</p>
            <div className="mt-3 space-y-3">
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
      <section className="mx-auto grid w-full max-w-6xl gap-4 px-4 py-14 sm:gap-6 sm:py-16 lg:grid-cols-2">
        {roles.map((item) => (
          <div
            className="flex flex-col rounded-xl border border-border bg-card p-6 shadow-card sm:p-8"
            key={item.role}
          >
            <div className="flex items-center gap-3">
              <RoleIcon className="h-11 w-11" iconClassName="h-6 w-6" role={item.role} />
              <h2 className="text-2xl font-semibold tracking-tight">{item.title}</h2>
            </div>
            <ul className="mt-6 space-y-3">
              {item.benefits.map((benefit) => (
                <li className="flex gap-3 text-sm" key={benefit}>
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  {benefit}
                </li>
              ))}
            </ul>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row lg:mt-auto lg:pt-6">
              <Link
                href={item.start.href}
                className={cn(buttonVariants(), "w-full sm:w-auto")}
              >
                {item.start.label}
              </Link>
              <Link
                href={item.more.href}
                className={cn(buttonVariants({ variant: "outline" }), "w-full sm:w-auto")}
              >
                {item.more.label}
              </Link>
            </div>
          </div>
        ))}
      </section>

      {/* Hoe het werkt */}
      <section className="bg-secondary text-secondary-foreground">
        <div className="mx-auto w-full max-w-6xl px-4 py-14 sm:py-16">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              Zo werkt het
            </h2>
            <Link
              href="/hoe-het-werkt"
              className={cn(buttonVariants({ variant: "outline" }), "w-full border-secondary-foreground/30 bg-transparent text-secondary-foreground hover:bg-secondary-foreground/10 sm:w-auto")}
            >
              Bekijk alle stappen
            </Link>
          </div>
          <div className="mt-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {steps.map((step, index) => (
              <div
                className="rounded-lg border border-secondary-foreground/15 bg-secondary-foreground/[0.03] p-4 sm:p-5"
                key={step.title}
              >
                <div className="mb-5 flex items-center justify-between gap-3">
                  <step.icon className="h-7 w-7 text-accent" />
                  <span className="text-sm text-secondary-foreground/50">
                    0{index + 1}
                  </span>
                </div>
                <h3 className="font-semibold">{step.title}</h3>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Vertrouwen */}
      <section className="mx-auto w-full max-w-6xl px-4 py-14 sm:py-16">
        <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          Veilig en duidelijk
        </h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          {trustItems.map((item) => (
            <div
              className="flex gap-4 rounded-xl border border-border bg-card p-5 shadow-card sm:block"
              key={item.title}
            >
              <item.icon className="h-7 w-7 shrink-0 text-primary sm:mb-3" />
              <div>
                <h3 className="font-semibold leading-snug">{item.title}</h3>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">
                  {item.text}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section className="mx-auto w-full max-w-4xl px-4 pb-14 sm:pb-16">
        <h2 className="text-center text-2xl font-semibold tracking-tight sm:text-3xl">
          Veelgestelde vragen
        </h2>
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
        <p className="mt-8 text-center text-xs leading-5 text-muted-foreground">
          {BRAND.name} is een matchingplatform en geen juridisch of fiscaal
          adviseur. Betaling, contracten, belastingen en verzekeringen regelen
          jullie rechtstreeks. Documentcontrole is ondersteunend en geen garantie.
        </p>
      </section>

      {/* CTA */}
      <section className="bg-secondary text-secondary-foreground">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center gap-6 px-4 py-14 text-center sm:py-16">
          <h2 className="max-w-2xl text-2xl font-bold sm:text-3xl">
            Probeer {BRAND.name} 30 dagen gratis
          </h2>
          <div className="flex w-full flex-col justify-center gap-3 sm:w-auto sm:flex-row sm:flex-wrap">
            <Link
              href="/registreren"
              className={cn(buttonVariants({ size: "lg" }), "w-full sm:w-auto")}
            >
              Start gratis
            </Link>
            <Link
              href="/tarieven"
              className={cn(buttonVariants({ size: "lg", variant: "outline" }), "w-full border-white/20 bg-white/5 text-white shadow-none hover:border-white/40 hover:bg-white/10 sm:w-auto")}
            >
              Bekijk tarieven
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
