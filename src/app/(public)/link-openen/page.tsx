import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { openAuthLinkAction } from "@/lib/auth/link-actions";

export const metadata: Metadata = {
  title: "Link openen",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

const content = {
  email: {
    title: "Bevestig je e-mailadres",
    description: "Daarna kun je je profiel afronden.",
    button: "E-mailadres bevestigen",
  },
  recovery: {
    title: "Wachtwoord herstellen",
    description: "Ga verder om een nieuw wachtwoord te kiezen.",
    button: "Nieuw wachtwoord kiezen",
  },
};

/**
 * Tussenstap voor links uit Auth-mails. Mailscanners openen links vooraf; een
 * GET mag de eenmalige link daarom niet verbruiken.
 */
export default async function LinkOpenenPage({ searchParams }: {
  searchParams: Promise<{ token_hash?: string | string[]; type?: string | string[] }>;
}) {
  const { token_hash: tokenHash, type } = await searchParams;

  if (typeof tokenHash !== "string" || !tokenHash || (type !== "email" && type !== "recovery")) {
    redirect("/login?fout=link-verlopen");
  }

  const { title, description, button } = content[type];

  return (
    <div className="mx-auto flex w-full max-w-md flex-col px-4 py-12 sm:py-20">
      <Card className="shadow-raised">
        <CardHeader>
          <h1 className="text-xl font-semibold">{title}</h1>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent>
          <form action={openAuthLinkAction}>
            <input name="token_hash" type="hidden" value={tokenHash} />
            <input name="type" type="hidden" value={type} />
            <Button className="w-full" type="submit">{button}</Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
