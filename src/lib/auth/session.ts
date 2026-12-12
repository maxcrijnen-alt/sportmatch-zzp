import { isAuthSessionMissingError } from "@supabase/supabase-js";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/types/database";

// Alleen ontbrekende of afgewezen sessies leiden naar /login. Een storing bij
// Auth of PostgREST mag geen geldige gebruiker als uitgelogd behandelen.
export const getSessionProfile = cache(async (): Promise<Profile | null> => {
  const supabase = await createClient();
  if (!supabase) return null;

  const { data: { user }, error } = await supabase.auth.getUser();
  if (error) {
    if (isAuthSessionMissingError(error) || error.status === 401 ||
        error.status === 403 || error.code === "refresh_token_not_found" ||
        error.code === "refresh_token_already_used") return null;
    throw new Error("De sessiecontrole is tijdelijk niet beschikbaar.");
  }
  if (!user) return null;

  // De RPC levert uitsluitend de eigen rij. Herhaal alleen deze veilige
  // leesactie bij transportproblemen of een tijdelijke fout van de dienst.
  const readProfile = () => supabase.rpc("get_my_profile").maybeSingle();
  let result = await readProfile();
  if (result.status === 0 || result.status >= 500) {
    result = await readProfile();
  }
  if (result.status === 401) return null;
  const profile = result.data as Profile | null;
  if (result.error || !profile || profile.id !== user.id) {
    throw new Error("Het eigen profiel kon niet worden gecontroleerd.");
  }
  return profile;
});
