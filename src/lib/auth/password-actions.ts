"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { getSessionProfile } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export interface PasswordActionState {
  error: string | null;
  success: string | null;
}

export async function requestPasswordResetAction(
  _previous: PasswordActionState,
  formData: FormData,
): Promise<PasswordActionState> {
  const supabase = await createClient();

  if (!supabase) {
    return { error: "Supabase is niet geconfigureerd.", success: null };
  }

  const email = z.string().email().safeParse(formData.get("email"));

  if (!email.success) {
    return { error: "Vul een geldig e-mailadres in.", success: null };
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

  const { error } = await supabase.auth.resetPasswordForEmail(email.data, {
    redirectTo: `${appUrl}/auth/confirm?next=/wachtwoord-herstellen`,
  });

  if (error) {
    // Zonder deze regel blijft een kapotte mailkoppeling onopgemerkt.
    console.error(`[auth-mail] herstelmail mislukt: ${error.status ?? 0} ${error.code ?? "onbekend"}`);
    // Auth is onbereikbaar: dat geldt voor ieder adres en verraadt dus niets.
    if (!error.status) {
      return {
        error: "Een herstellink aanvragen lukt nu niet. Probeer het over een paar minuten opnieuw.",
        success: null,
      };
    }
  }

  // Een fout per adres (limiet of maildienst) komt alleen voor bij bekende
  // accounts. Altijd hetzelfde antwoord, ook bij onbekende adressen (privacy).
  return {
    error: null,
    success:
      "Als dit e-mailadres bekend is, hebben we een herstellink gestuurd. Check ook je spamfolder. Niets ontvangen? Vraag na een minuut een nieuwe link aan.",
  };
}

const newPasswordSchema = z
  .object({
    password: z.string().min(8, "Wachtwoord moet minimaal 8 tekens zijn."),
    confirm: z.string(),
  })
  .refine((value) => value.password === value.confirm, {
    message: "De wachtwoorden komen niet overeen.",
    path: ["confirm"],
  });

export async function updatePasswordAction(
  _previous: PasswordActionState,
  formData: FormData,
): Promise<PasswordActionState> {
  const profile = await getSessionProfile();
  const supabase = await createClient();

  if (!profile || !supabase) {
    return {
      error: "De herstellink is verlopen. Vraag een nieuwe aan.",
      success: null,
    };
  }

  const parsed = newPasswordSchema.safeParse({
    password: formData.get("password"),
    confirm: formData.get("confirm"),
  });

  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Ongeldige invoer.",
      success: null,
    };
  }

  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password,
  });

  if (error?.code === "same_password") {
    return {
      error: "Dit is je huidige wachtwoord. Kies een ander wachtwoord.",
      success: null,
    };
  }

  if (error?.code === "weak_password") {
    return {
      error: "Dit wachtwoord is te makkelijk te raden. Kies een sterker wachtwoord.",
      success: null,
    };
  }

  if (error) {
    return {
      error: "Wachtwoord wijzigen is niet gelukt. Probeer het opnieuw.",
      success: null,
    };
  }

  redirect("/dashboard");
}
