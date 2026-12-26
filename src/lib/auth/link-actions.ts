"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

const destinations = {
  email: "/onboarding",
  recovery: "/wachtwoord-herstellen",
} as const;

/** Verbruikt de eenmalige maillink pas na een klik van de gebruiker. */
export async function openAuthLinkAction(formData: FormData): Promise<void> {
  const tokenHash = formData.get("token_hash");
  const type = formData.get("type");
  const supabase = await createClient();

  if (
    supabase && typeof tokenHash === "string" && tokenHash &&
    (type === "email" || type === "recovery")
  ) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) redirect(destinations[type]);
  }

  redirect("/login?fout=link-verlopen");
}
