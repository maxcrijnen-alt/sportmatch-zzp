import type { Metadata } from "next";
import Link from "next/link";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { BRAND } from "@/lib/branding";

export const metadata: Metadata = {
  title: "Hoe het werkt",
};

const organizationSteps = [
  "Voeg je vestigingen toe.",
  "Plaats een opdracht: inval, losse les, reeks of vacature.",
  "Vergelijk reacties of nodig zelf instructeurs uit.",
  "Kies een kandidaat. De opdracht is definitief zodra die akkoord geeft.",
  "Beoordeel elkaar na afloop.",
];

const instructorSteps = [
  "Vul je profiel, tarief en reisafstand in.",
  "Upload je VOG en diploma's voor badges.",
  "Reageer met “Ik ben beschikbaar” of doe een tegenvoorstel.",
  "Chat over de details en bevestig.",
  "Beoordeel elkaar na afloop.",
];

export default function HoeHetWerktPage() {
  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-12">
      <h1 className="text-3xl font-semibold tracking-tight">Hoe het werkt</h1>
      <p className="mt-3 text-muted-foreground">
        De opdracht en de betaling regelen jullie rechtstreeks met elkaar.
      </p>

      <div className="mt-8 grid gap-4 md:grid-cols-2">
        {[
          { title: "Voor sportorganisaties", steps: organizationSteps },
          { title: "Voor instructeurs", steps: instructorSteps },
        ].map((route) => (
          <section
            className="rounded-xl border border-border bg-card p-5 shadow-card"
            key={route.title}
          >
            <h2 className="text-lg font-semibold">{route.title}</h2>
            <ol className="mt-4 space-y-3">
              {route.steps.map((step, index) => (
                <li className="flex gap-3" key={step}>
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                    {index + 1}
                  </span>
                  <span className="text-sm leading-6">{step}</span>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>

      <h2 className="mt-10 text-xl font-semibold">Spoed, annulering en vervanging</h2>
      <div className="mt-4 space-y-3 text-sm leading-6 text-muted-foreground">
        <p>
          <strong className="text-foreground">Spoed.</strong> De organisatie
          bepaalt wat spoed is. Die opdrachten vallen extra op.
        </p>
        <p>
          <strong className="text-foreground">Vervanging.</strong> Kan een
          instructeur toch niet? Dan mag die een vervanger voorstellen. De
          organisatie keurt die eerst goed.
        </p>
        <p>
          <strong className="text-foreground">Annuleren.</strong> Zonder
          goedgekeurde vervanger of overmacht geldt voor beide partijen een
          vergoeding van 150% van het afgesproken bedrag. Overmacht vraagt
          afgeschermd bewijs en wordt door een beheerder beoordeeld. De
          verrekening loopt niet via {BRAND.name}.
        </p>
      </div>

      <Alert className="mt-10" variant="info">
        <AlertTitle>Belangrijk</AlertTitle>
        <AlertDescription>
          {BRAND.name} geeft geen juridisch of fiscaal advies. Jullie blijven
          zelf verantwoordelijk voor contractvorm, belastingen, verzekeringen,
          diploma-eisen en naleving van wet- en regelgeving.
        </AlertDescription>
      </Alert>

      <div className="mt-10 flex flex-wrap gap-3">
        <Link
          href="/registreren"
          className={buttonVariants({ size: "lg" })}
        >Gratis account maken</Link>
        <Link
          href="/faq"
          className={buttonVariants({ size: "lg", variant: "outline" })}
        >
          Veelgestelde vragen
        </Link>
      </div>
    </div>
  );
}
