# Veilige migration-baseline

## Stand op 12 december 2026

De externe migratiehistorie bevat de 15 versies van main tot en met
`20261112110906`. Onderstaande eenmalige baseline is historisch. Voer die
procedure niet opnieuw uit op een project met een gevulde historie.

De pilotbranch voegt `20261212201900_pilot_workflow.sql` achteraan toe. Deze
versie is alleen geïsoleerd uitgevoerd. Controleer vóór uitrol de historie,
afwijkende historische vestigingskoppelingen (`jobs_location_organization_fk`),
bestaande boekingsoverlap, herstelbare back-ups en de uitvoerrechten in staging.
Test met gewone accounts. De app gebruikt nieuwe RPC’s voor suggesties en eigen
notities. Oude clients die de notitiekolom direct lezen of schrijven kunnen
een rechtenfout krijgen. Plan daarom app en database samen met een getest
herstelpad dat de privékolom afgeschermd houdt. Geen automatische terugzetting
van rechten. Vraag afzonderlijk akkoord voor de externe migratie en de release.

`20261226153000_serialize_job_closing.sql` volgt daarna. Deze versie vervangt
alleen `stop_job_search`, `complete_job` en `cancel_confirmed_job`, zodat ze de
opdracht vergrendelen. Rechten en appcontract blijven gelijk. De app hoeft
hiervoor niet gelijktijdig te worden uitgerold.

`20261226170000_notification_emails.sql` voegt twee tabellen, een trigger op
`notifications` en een serverfunctie toe. Gebruikers mogen van een melding
voortaan alleen `read_at` wijzigen; de app gebruikte al niets anders. App en migration mogen los van elkaar worden uitgerold zolang
`EMAIL_PROVIDER` niet op `resend` staat; zet die pas om als beide live zijn.

Daarna volgen de reviewkenmerken en de kandidatenzoektocht (PR 74 en 75). Hun
migrations hadden een novemberdatum en zijn vóór de eerste uitrol hernummerd,
zodat ze na de al uitgevoerde versies komen:

1. `20261226180000_review_attributes.sql` voegt `reviews.attributes` toe en
   vervangt `submit_review` door een versie met een optionele vijfde parameter.
   Aanroepen zonder kenmerken blijven werken.
2. `20261226181000_candidate_discovery.sql` voegt alleen
   `search_organization_candidates` en een index toe.
3. `20261226182000_candidate_applicant_summaries.sql` voegt alleen
   `organization_applicant_summaries` en een interne helper toe.

Voer ze in deze volgorde uit vóór de app. De vorige app blijft op het nieuwe
schema werken, dus bij een probleem is terugzetten van de app voldoende. Maak
de migrations niet ongedaan: dat zou gekozen kenmerken wissen. Vraag vooraf
afzonderlijk akkoord.

`20261226190000_instructor_bio.sql` volgt daarna. Deze versie voegt
`instructor_profiles.bio` toe (maximaal 280 tekens, standaard leeg) en maakt
`get_instructor_private_profile` en `get_instructor_candidate_profile` opnieuw
aan met die ene extra kolom. Doelgroep en rechten blijven gelijk; op de kolom
zelf is geen leesrecht. Voer hem uit vóór de app: zonder deze kolom mislukken
het opslaan van het instructeursprofiel en het starten van een demo. De vorige
app blijft op het nieuwe schema werken. Vraag vooraf afzonderlijk akkoord.

`20261226200000_connections_and_pool.sql` volgt daarna en maakt van connectie
en poule twee stappen. `organization_instructor_connections` krijgt de kolom
`in_pool`; alle bestaande rijen blijven in de poule. Nieuw is
`change_instructor_connection`. `search_organization_candidates` en
`organization_applicant_summaries` worden opnieuw aangemaakt met de extra kolom
`is_connected`; doelgroep en rechten blijven gelijk. Voer hem uit vóór de app:
zonder deze versie werken de knoppen en het filter Connecties niet. De vorige
app blijft op het nieuwe schema werken, maar behandelt opslaan als toevoegen
aan de poule en verwijderen als verbreken. Vraag vooraf afzonderlijk akkoord.

## Historische uitgangssituatie

Het bestaande Supabase-project `fdlhhkwemjbctsmgwgvt` bevat het schema uit
`0001` tot en met `0004`, maar had bij de audit geen rijen in de migration
history. De oude bestanden opnieuw uitvoeren is niet veilig: ze bevatten
`create type` en `create table` zonder herstelpad.

## Eenmalige baselineprocedure

1. Maak vóór de wijziging een databaseback-up en gebruik uitsluitend het
   bestaande project.
2. Vergelijk live eerst tabellen, enums, functies, policies, storage-buckets en
   de Realtime-publicatie met `0001_schema.sql` tot en met
   `0004_realtime.sql`. Los afwijkingen bewust op; markeer niets blind.
3. Link de CLI aan projectref `fdlhhkwemjbctsmgwgvt`.
4. Registreer de vier reeds aanwezige versies zonder SQL opnieuw uit te voeren:

   ```bash
   supabase migration repair 0001 --status applied
   supabase migration repair 0002 --status applied
   supabase migration repair 0003 --status applied
   supabase migration repair 0004 --status applied
   ```

5. Controleer met `supabase migration list` dat lokaal en remote gelijk staan.
6. Laat vervolgens uitsluitend migrations met een latere timestamp uitvoeren,
   eerst in een preview/stagingdatabase en daarna in productie.

De migration `20260919171944_harden_function_and_contact_access.sql` zet de
functie-allowlist en contactprivacy recht. De daaropvolgende productmigration
is additief en verwijdert geen productiedata. `0004_realtime.sql` wordt in de
productmigration veilig herbevestigd omdat de live publicatie bij de audit nog
geen `chat_messages` en `notifications` bevatte, terwijl de chatclient Realtime
daadwerkelijk gebruikt.

Voer `migration repair` nooit uit als de live vergelijking aantoont dat een
oude migration niet volledig aanwezig is. Maak dan eerst een expliciete,
additieve herstelmigration.
