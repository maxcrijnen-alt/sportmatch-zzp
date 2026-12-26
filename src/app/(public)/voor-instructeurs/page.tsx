import { cn } from "@/lib/utils";
import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  CalendarCheck,
  Euro,
  MapPin,
  Search,
  ShieldCheck,
  Star,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { BRAND } from "@/lib/branding";

export const metadata: Metadata = {
  title: "Voor instructeurs",
};

const startSteps = [
  { icon: BadgeCheck, title: "Vul je profiel in" },
  { icon: Search, title: "Zoek passende opdrachten" },
  { icon: CalendarCheck, title: "Reageer en bevestig" },
];

const benefits = [
  {
    icon: MapPin,
    title: "Binnen je reisafstand",
    text: "Je ziet eerst wat dichtbij en passend is.",
  },
  {
    icon: Euro,
    title: "Geen commissie",
    text: "De sportschool betaalt je rechtstreeks.",
  },
  {
    icon: ShieldCheck,
    title: "Badges voor vertrouwen",
    text: "Toon je gecontroleerde diploma's en VOG.",
  },
  {
    icon: Star,
    title: "Bouw je reputatie op",
    text: "Elke afgeronde klus levert een review op.",
  },
];

export default function VoorInstructeursPage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:py-16">
      <section className="grid gap-8 lg:grid-cols-[1fr_0.9fr] lg:items-center">
        <div className="space-y-5">
          <Badge className="w-fit" variant="accent">
            Voor zzp-instructeurs en sportprofessionals
          </Badge>
          <h1 className="max-w-3xl text-3xl font-semibold tracking-tight sm:text-5xl">
            Vind opdrachten die passen bij je sport, agenda en reisafstand.
          </h1>
          <p className="max-w-2xl text-lg leading-8 text-muted-foreground">
            Spoed-inval, losse lessen of een vaste reeks. Jij kiest waarop je reageert.
          </p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Link
              href="/registreren?rol=instructeur"
              className={cn(buttonVariants({ size: "lg" }), "w-full sm:w-auto")}
            >
              Maak je gratis profiel
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/demo"
              className={cn(buttonVariants({ size: "lg", variant: "outline" }), "w-full sm:w-auto")}
            >
              Bekijk demo als instructeur
            </Link>
          </div>
          <p className="text-sm text-muted-foreground">
            30 dagen gratis. Daarna € 5 per maand excl. btw, maandelijks
            opzegbaar.
          </p>
        </div>

        <ol className="space-y-3 rounded-xl border border-primary/20 bg-primary-soft p-5">
          {startSteps.map((step, index) => (
            <li
              className="flex items-center gap-4 rounded-lg border border-border bg-card p-4"
              key={step.title}
            >
              <step.icon className="h-6 w-6 shrink-0 text-primary" />
              <span className="font-semibold">{step.title}</span>
              <span className="ml-auto text-sm text-muted-foreground">{index + 1}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-12 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {benefits.map((benefit) => (
          <div
            className="rounded-xl border border-border bg-card p-4 shadow-card sm:p-5"
            key={benefit.title}
          >
            <benefit.icon className="mb-3 h-6 w-6 text-primary" />
            <h2 className="font-semibold leading-snug">{benefit.title}</h2>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              {benefit.text}
            </p>
          </div>
        ))}
      </section>

      <Alert className="mt-12" variant="info">
        <AlertTitle>Zzp&apos;er? Dit regel je zelf</AlertTitle>
        <AlertDescription>
          KvK-inschrijving, btw en belasting, verzekering en de beoordeling van
          de arbeidsrelatie. {BRAND.name} geeft geen juridisch of fiscaal advies.
        </AlertDescription>
      </Alert>
    </div>
  );
}
