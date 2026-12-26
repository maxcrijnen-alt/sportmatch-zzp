import { cn } from "@/lib/utils";
import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Building2,
  CalendarCheck,
  ClipboardList,
  Filter,
  Timer,
  UserCheck,
  Users,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Voor sportscholen en organisaties",
};

const startSteps = [
  { icon: Building2, title: "Maak je organisatie aan" },
  { icon: ClipboardList, title: "Plaats een opdracht" },
  { icon: CalendarCheck, title: "Vergelijk en bevestig" },
];

const benefits = [
  {
    icon: Timer,
    title: "Snel inval geregeld",
    text: "Een open plek staat direct online.",
  },
  {
    icon: Filter,
    title: "Makkelijk vergelijken",
    text: "Afstand, ervaring, badges en reviews naast elkaar.",
  },
  {
    icon: Users,
    title: "Al je vestigingen",
    text: "Eén overzicht voor al je roosters.",
  },
  {
    icon: UserCheck,
    title: "Je eigen poule",
    text: "Bewaar instructeurs die goed bij je passen.",
  },
];

const audiences = [
  "Sportscholen",
  "Boutique gyms",
  "Yogastudio's",
  "Sportverenigingen",
  "Zwembaden",
  "Gemeenten",
  "Hotels en vakantieparken",
  "Evenementen",
];

export default function VoorSportscholenPage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:py-16">
      <section className="grid gap-8 lg:grid-cols-[1fr_0.9fr] lg:items-center">
        <div className="space-y-5">
          <Badge className="w-fit" variant="accent">
            Voor sportscholen en sportorganisaties
          </Badge>
          <h1 className="max-w-3xl text-3xl font-semibold tracking-tight sm:text-5xl">
            Vul je rooster sneller met beschikbare instructeurs.
          </h1>
          <p className="max-w-2xl text-lg leading-8 text-muted-foreground">
            Plaats een opdracht, vergelijk reacties en bevestig. Klaar.
          </p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Link
              href="/registreren?rol=organisatie"
              className={cn(buttonVariants({ size: "lg" }), "w-full sm:w-auto")}
            >
              Start als sportschool
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/demo"
              className={cn(buttonVariants({ size: "lg", variant: "outline" }), "w-full sm:w-auto")}
            >
              Bekijk demo als sportschool
            </Link>
          </div>
          <p className="text-sm text-muted-foreground">
            30 dagen gratis. Daarna € 5 per vestiging per maand excl. btw,
            maandelijks opzegbaar.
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

      <section className="mt-10">
        <h2 className="text-base font-semibold">Geschikt voor</h2>
        <div className="mt-4 flex flex-wrap gap-2">
          {audiences.map((audience) => (
            <span
              className="rounded-full border border-border bg-muted px-3 py-1 text-sm"
              key={audience}
            >
              {audience}
            </span>
          ))}
        </div>
      </section>

      <Alert className="mt-12" variant="info">
        <AlertTitle>Jullie blijven zelf verantwoordelijk</AlertTitle>
        <AlertDescription>
          Documentcontrole is ondersteunend en geen garantie. Jullie beoordelen
          zelf geschiktheid, contractvorm, arbeidsrelatie en naleving van wet- en
          regelgeving.
        </AlertDescription>
      </Alert>
    </div>
  );
}
