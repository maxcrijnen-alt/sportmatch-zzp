import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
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
import { getEmailConfig } from "@/lib/email/send";
import { setEmailNotificationsAction } from "@/lib/notifications/actions";
import { createClient } from "@/lib/supabase/server";
import { BRAND } from "@/lib/branding";

export const metadata: Metadata = {
  title: "Instellingen",
};

export default async function InstellingenPage() {
  const profile = await getSessionProfile();

  if (!profile) {
    redirect("/login");
  }

  // Beloof geen e-mail zolang de maildienst niet is ingesteld.
  const emailAvailable = getEmailConfig() !== null;
  const supabase = await createClient();
  const { data: preference } = emailAvailable && supabase
    ? await supabase.from("notification_preferences")
        .select("email_enabled").eq("user_id", profile.id).maybeSingle()
    : { data: null };
  const emailEnabled = preference?.email_enabled !== false;

  return (
    <Page width="narrow">
      <PageHeader title="Instellingen" />

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Account & meldingen</CardTitle>
        </CardHeader>
        <CardContent className="space-y-0 pt-0">
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border py-3 first:border-t-0 first:pt-0">
            <div>
              <p className="text-sm font-medium">Notificaties</p>
              <p className="text-xs text-muted-foreground">
                Updates over reacties, uitnodigingen, bevestigingen en berichten.
              </p>
            </div>
            <Link
              href="/meldingen"
              className={buttonVariants({ size: "sm", variant: "outline" })}
            >Open meldingen</Link>
          </div>
          {emailAvailable ? (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border py-3">
              <div>
                <p className="text-sm font-medium">E-mail bij meldingen</p>
                <p className="text-xs text-muted-foreground">
                  {emailEnabled
                    ? "Aan. Je krijgt een e-mail bij belangrijke meldingen."
                    : "Uit. Je ziet meldingen alleen in SportMatch."}
                </p>
              </div>
              <form action={setEmailNotificationsAction.bind(null, !emailEnabled)}>
                <Button size="sm" type="submit" variant="outline">
                  {emailEnabled ? "E-mail uitzetten" : "E-mail aanzetten"}
                </Button>
              </form>
            </div>
          ) : null}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border py-3">
            <div>
              <p className="text-sm font-medium">Abonnement</p>
              <p className="text-xs text-muted-foreground">
                Bekijk of wijzig je abonnement en proefperiode.
              </p>
            </div>
            <Link
              href="/abonnement"
              className={buttonVariants({ size: "sm", variant: "outline" })}
            >Open abonnement</Link>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Agenda-integraties</CardTitle>
          <CardDescription>
            Beheer je SportMatch-agenda en kalenderexport.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-0 pt-0">
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border py-3 first:border-t-0 first:pt-0">
            <div>
              <p className="text-sm font-medium">SportMatch agenda</p>
              <p className="text-xs text-muted-foreground">Openstaande, te beoordelen en bevestigde lessen op één plek.</p>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="success">Actief</Badge>
              <Link
                href="/agenda"
                className={buttonVariants({ size: "sm", variant: "outline" })}
              >Openen</Link>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border py-3 first:border-t-0 first:pt-0">
            <div>
              <p className="text-sm font-medium">Externe kalender / ICS</p>
              <p className="text-xs text-muted-foreground">Exporteer je huidige agenda naar een kalenderapp.</p>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="accent">Beschikbaar</Badge>
              <a className={buttonVariants({ size: "sm", variant: "outline" })} href="/agenda/export">ICS downloaden</a>
            </div>
          </div>
          {[
            ["LogiFit", "Nog niet gekoppeld"],
            ["Gymly", "Nog niet gekoppeld"],
            ["SportBit", "Nog niet gekoppeld"],
          ].map(([provider, status]) => (
            <div className="flex items-center justify-between gap-3 border-t border-border py-3" key={provider}>
              <p className="text-sm font-medium">{provider}</p>
              <Badge variant="muted">{status}</Badge>
            </div>
          ))}
          {profile.role === "organization" ? <Link className={buttonVariants({ size: "sm", variant: "outline" })} href="/agenda/koppelingen">Roosterbronnen beheren</Link> : null}
        </CardContent>
      </Card>

      <Alert className="py-3">
        <AlertTitle className="text-sm">Verantwoord gebruik</AlertTitle>
        <AlertDescription className="text-xs leading-5">
          {BRAND.name} faciliteert matching en communicatie. Je blijft zelf
          verantwoordelijk voor contracten, belastingen, verzekeringen en
          naleving van wet- en regelgeving.
        </AlertDescription>
      </Alert>
    </Page>
  );
}
