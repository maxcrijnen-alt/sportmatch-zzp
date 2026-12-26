"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSessionProfile } from "@/lib/auth/session";
import { getOrgContext } from "@/lib/org/context";
import { createClient } from "@/lib/supabase/server";

export interface ConnectionActionState {
  connected: boolean;
  inPool: boolean;
  error: string | null;
}

const connectionSchema = z.object({
  instructorId: z.string().uuid(),
  action: z.enum(["connect", "disconnect", "pool", "unpool"]),
});

/**
 * Connectie of poule wijzigen. De actie noemt het gewenste resultaat, zodat
 * dubbel tikken of een verouderd tabblad niets anders terugdraait.
 */
export async function changeInstructorConnectionAction(
  previous: ConnectionActionState,
  formData: FormData,
): Promise<ConnectionActionState> {
  const parsed = connectionSchema.safeParse({
    instructorId: formData.get("instructorId"),
    action: formData.get("action"),
  });
  if (!parsed.success) {
    return { ...previous, error: "Deze instructeur kon niet worden opgeslagen." };
  }

  const profile = await getSessionProfile();
  const orgContext = await getOrgContext();
  const supabase = await createClient();
  if (profile?.role !== "organization" || !orgContext || !supabase) {
    return { ...previous, error: "Geen toegang tot deze connecties." };
  }

  const { data, error } = await supabase
    .rpc("change_instructor_connection", {
      p_organization: orgContext.organization.id,
      p_instructor: parsed.data.instructorId,
      p_action: parsed.data.action,
    })
    .returns<{ is_connected: boolean; in_pool: boolean }[]>()
    .single();
  if (error || !data) {
    return { ...previous, error: "Opslaan is niet gelukt. Probeer het opnieuw." };
  }

  revalidatePath("/organisatie/kandidaten");
  revalidatePath(`/organisatie/kandidaten/${parsed.data.instructorId}`);
  revalidatePath("/organisatie/opdrachten/[id]", "page");
  return { connected: data.is_connected, inPool: data.in_pool, error: null };
}
