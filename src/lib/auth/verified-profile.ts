import type { Profile } from "@/types/database";

interface ProfileResponse {
  status: number;
  error: unknown;
  data: unknown;
}

// Alleen de eigen, idempotente leesactie mag één keer herhaald worden.
// Geen cache of lokale sessieclaims als vervanging voor een geverifieerd profiel.
export async function verifiedProfile(
  userId: string,
  readProfile: () => PromiseLike<ProfileResponse>,
): Promise<Profile | null> {
  let result = await readProfile();
  if (result.status === 0 || result.status >= 500) {
    result = await readProfile();
  }
  if (result.status === 401) return null;
  const profile = result.data as Profile | null;
  if (result.error || !profile || profile.id !== userId) {
    throw new Error("Het eigen profiel kon niet worden gecontroleerd.");
  }
  return profile;
}
