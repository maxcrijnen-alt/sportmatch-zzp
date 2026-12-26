# Automatische regressiecontrole

`.github/workflows/ci.yml` draait op iedere pull request en iedere push naar
`main`. Er zijn geen repository-secrets nodig. Node 24 sluit aan bij het
bestaande Vercel-project; `.nvmrc` is de gedeelde major-versie. De workflow
installeert met `npm ci` uit `package-lock.json`.

De check **Lint, types, database and full E2E** moet volledig groen zijn:

1. ESLint en TypeScript, inclusief door Next gegenereerde route-types.
2. Alle migrations in bestandsvolgorde, seed en SQL-smoketests in een nieuwe
   PostgreSQL 17.6-container. Deze heeft geen netwerk of gepubliceerde poort.
3. Een afzonderlijke lokale Supabase-stack met een unieke projectnaam en een
   tijdelijke kopie van config, migrations en seed.
4. Een productiebuild tegen uitsluitend die lokale stack.
5. De volledige Playwright-suite, met `RUN_DEMO_E2E=true`, één worker, nul
   retries en alle desktop-/mobielprojecten uit de configuratie.

Ontbrekende dependencies, migratiefouten, `.only`, mislukte tests en iedere
overgeslagen of flaky test geven een foutstatus. De resultaatcontrole vereist
ook dat de demo-suite daadwerkelijk is opgenomen. Tests kunnen dus niet groen
worden door de demo ongemerkt uit te schakelen.

## Lokaal uitvoeren

Vereisten: Node 24 met npm, Bash, een lokale Docker-engine en Supabase CLI
**2.121.0**. Linux of WSL met Docker werkt hetzelfde als de GitHub-runner.

```bash
npm ci
npm run lint
npm run typecheck
npm run test:db
npx --no-install playwright install --with-deps chromium
npm run test:regression
```

`test:regression` start de tijdelijke stack, wacht op de API en seed, bouwt de
app en voert alle browsertests uit. Poorten 3000, 54321, 54322 en de overige
ingeschakelde lokale Supabase-poorten moeten vrij zijn. Een actieve ontwikkelstack
wordt niet gereset. Er wordt geen remote project gekoppeld en `.env.example`
of productieconfiguratie wordt niet naar de teststack gekopieerd. De app krijgt
de lokale testvariabelen rechtstreeks vanuit `supabase status`.

De app en browser gebruiken `http://localhost:3000`: Next canonicaliseert
loopback-IP's naar `localhost` in auth-redirects. Zo blijven sessiecookies bij
tokenuitwisseling op dezelfde host. Supabase zelf blijft uitsluitend lokaal.

De scripts verwijderen hun containers en volumes bij succes en fouten via
een exit-trap. GitHub heeft daarnaast een `always()`-cleanupstap en gooit na de
job de volledige runner weg. De losse SQL-run raakt geen bestaande lokale
databases of rollen. Oude migrations worden uitsluitend in deze nieuwe
testdatabases afgespeeld; productie volgt `MIGRATIONS.md`.

Alleen publieke tests uitvoeren kan met `npm run build` en `npm run test:e2e`
zonder Supabase-variabelen. Daarbij worden de suites die lokale Auth/demo nodig
hebben expliciet overgeslagen. Dat is geen volledige regressieverificatie.
Playwright weigert externe app- en Supabase-URLs; CI weigert bovendien een run
zonder ingeschakelde demo-E2E.

## Dekking en diagnose

| Controle | Suite |
| --- | --- |
| Wachtwoordcontrole, inloggen, uitloggen, afgeschermde route | `auth.spec.ts` |
| Veilige auth-redirects, URL-normalisatie en geneste encoding; interne query/fragment behouden | `auth-redirect.spec.ts` |
| Echte OTP-uitwisseling, e-mailbevestiging, tokenhergebruik, wachtwoordherstel en sessiebehoud | `auth-confirm.spec.ts` |
| Meldingsmail na een reactie, link naar de juiste opdracht, herkansing zonder dubbele mail, chatprivacy en uitzetten (nagebootste Resend) | `notification-email.spec.ts` (desktop/mobiel) |
| Wachtrijrechten, voorkeuren per gebruiker, adres uit Auth, demo-uitsluiting en verlopen mail | `supabase/tests/notification_email_test.sql` |
| Twee gelijktijdige demo's, opnieuw starten zonder datalek of verlies in andere sessie | `flows.spec.ts` |
| Sportschool/instructeur, kandidaten, agenda, vestigingsfilter, beschikbaarheid | `flows.spec.ts` |
| Lessenblokken, herhaling, sjablonen, poule opslaan/verwijderen, bulkbevestiging, mobiele navigatie | `flows.spec.ts` |
| RLS, organisatie- en demo-isolatie, VOG, uitnodiging/chat/notificatie, bevestiging, reviews en business gates | `supabase/tests/smoke_test.sql` |
| Kandidatenzoektocht: volledige set (>100 sportkoppelingen), totalen, paginering zonder duplicaten, filters, sorteringen met onbekend achteraan, beschikbaarheidsstatussen, autorisatie, demo-isolatie, privacy en pariteit met VOG/toegang/conflict/statistieken, `job_suggestions` en `invite_instructor`, ook voor reeksen en afgelopen opdrachten | `supabase/tests/candidate_discovery_test.sql` |
| Kandidatenoverzicht: zoeken, filters, sorteren, pagineren, ongeldige parameters, uitnodigen, terugnavigeren | `candidate-discovery.spec.ts` (desktop/mobiel, lokale Supabase), `candidate-filters.spec.ts` |
| Publieke pagina's op desktop/mobiel en Amsterdamse tijd | `public.spec.ts`, `timezone.spec.ts` |
| Verbinden met één knop, volgorde, naar en uit de poule, alleen de poule krijgt een uitnodiging, onzichtbaar voor de instructeur | `connections.spec.ts` (desktop/mobiel, lokale Supabase) |
| Connectie en poule: herhaalbare acties, oude RPC, afscherming per sportschool, instructeur en demo | `supabase/tests/connections_and_pool_test.sql` |
| Gedeelde opdrachtstatus, dekking per les, herhalingsurgentie en onderhandelen | `job-workflow.spec.ts` |
| Geen geneste interactieve navigatie, één tabstop en Enter | `link-semantics.spec.ts` (desktop/mobiel) |
| Lijst/week met aanmeldknop, eigen status op elke pagina, reviewfilters, korte bio en geen horizontale scroll | `overview.spec.ts` (desktop/mobiel, lokale Supabase) |
| Segmentstatus, herhaling, vestigingsurgentie, tegenvoorstel en lege contactvelden | `hardening.spec.ts` (desktop/mobiel, lokale Supabase) |
| Directe tegenvoorstel-/selectie-RPC's en VOG-datum in meerdere sessionzones | `supabase/tests/functional_hardening_test.sql` |
| Reviewkenmerken: maximaal drie, rolgebonden, geen dubbele of onbekende codes, dubbelblinde vrijgave (ook lessenblokken met meerdere instructeurs), demo-isolatie, één `submit_review`-signatuur | `supabase/tests/review_attributes_test.sql` |
| Reviewformulier met kenmerken, gemanipuleerde verzoeken, melding naast review en kenmerklabels op alle reviewpagina's | `review-attributes.spec.ts` (desktop/mobiel, lokale Supabase) |

Iedere GitHub-run toont de fasen afzonderlijk. Het artifact
`sportmatch-test-results-*` bewaart zeven dagen het HTML-/JSON-rapport, de
SQL-smoketestuitvoer en bij falen screenshots en traces. Het joboverzicht noemt
geslaagd, gefaald, overgeslagen en flaky afzonderlijk. De rapporten bevatten
uitsluitend tijdelijke testaccounts en lokale sessies; de stack en sleutels
bestaan na cleanup niet meer. Deel geen productie-auth-state of `.env`-bestanden
als artifact.

Een lokaal HTML-rapport is te openen met:

```bash
npx --no-install playwright show-report
```

Maak na merge deze check verplicht in de branch protection/ruleset voor `main`
als merges ook technisch op een groene CI-status moeten wachten. De workflow
zelf verandert geen repositoryregels en bevat geen deploy- of remote
migrationstap; de bestaande Vercel Git-integratie blijft verantwoordelijk voor
deployments.
