import { expect, test } from "@playwright/test";
import { verifiedProfile } from "@/lib/auth/verified-profile";

const unavailable = { status: 503, error: "unavailable", data: null };
const verified = { status: 200, error: null, data: { id: "own" } };

test("profiel herstelt na één tijdelijke storing", async () => {
  let calls = 0;
  const result = await verifiedProfile("own", async () => ++calls === 1 ? unavailable : verified);
  expect(result).toEqual(verified.data);
  expect(calls).toBe(2);
});

test("aanhoudende storing geeft geen loginredirect of profiel uit de cache", async () => {
  let calls = 0;
  await expect(verifiedProfile("own", async () => {
    calls++;
    return unavailable;
  })).rejects.toThrow("eigen profiel");
  expect(calls).toBe(2);
});

test("een afgewezen sessie geeft geen toegang, ook niet via een ander profiel", async () => {
  expect(await verifiedProfile("own", async () => ({ ...unavailable, status: 401 }))).toBeNull();
  await expect(verifiedProfile("other", async () => verified)).rejects.toThrow("eigen profiel");
  await expect(verifiedProfile("own", async () => ({ ...verified, data: null }))).rejects.toThrow("eigen profiel");
});
