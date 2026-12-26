# Auth-mail voor de externe pilot

Bijgewerkt 26 december 2026. **Niet geactiveerd in productie.** De
productie-instellingen zijn op die datum niet opnieuw bekeken; de vaststellingen
hieronder over dashboard en domeinen dateren van 16 oktober 2026.

SportMatch verstuurt twee soorten mail, die apart worden ingesteld:

| Soort | Verzonden door | Instellen in |
| --- | --- | --- |
| Accountbevestiging en wachtwoordherstel | Supabase Auth via SMTP | Supabase Dashboard |
| Meldingen over boekingen, berichten en herinneringen | De app via de Resend-API | Vercel, zie [Meldingsmails](#meldingsmails-van-de-app) |

Beide gebruiken hetzelfde Resend-account en domein.

## Keuze en huidige toegang

Resend via de bestaande Supabase Auth SMTP-configuratie. Geen SDK, Edge Function,
tweede mailsysteem of nieuwe Supabase/Vercel-projecten nodig.
De gekoppelde Vercel-configuratie heeft uitsluitend vercel.app-domeinen.
Dat is geen eigen afzenderdomein waarop SportMatch SPF/DKIM kan publiceren.
De eigenaar meldt geen toegang tot een mailprovider te hebben.
Eigen SMTP staat in het bestaande Supabase-dashboard uit.

Benodigd van eigenaar: een eigen domein (of expliciete toestemming voor aankoop),
DNS-beheertoegang en een eigen Resend-account. Geen domein gekocht, DNS gewijzigd,
account aangemaakt, voorwaarden geaccepteerd of betaald plan gestart.

## Exacte handmatige inrichting

1. Maak zelf een gratis [Resend-account](https://resend.com/signup), met MFA.
   Kies het Transactional Free-plan; geen betaalde opties/overages activeren.
2. Open [Domains](https://resend.com/domains), voeg een eigen verzendsubdomein toe:
   bijvoorbeeld auth.JOUW-DOMEIN. Kies een Europese regio als die beschikbaar is.
   Maak geen claim op een domein van een andere organisatie.
3. Exporteer de door **jouw** Resend-domein gegenereerde DNS-records.
   De DKIM-sleutel en regiogebonden MX-target zijn pas na deze stap bekend.
   Deze waarden zijn niet te berekenen zonder het account/domein; onderstaande
   labels zijn instructies, geen uitvoerbare/fictieve DNS-records.

| Doel | Type | Exact te gebruiken naam/waarde |
| --- | --- | --- |
| DKIM | TXT | Naam en volledige p=... sleutel letterlijk uit Resend Domains |
| SPF voor bounce/Return-Path | TXT | Resend-hostnaam en SPF-waarde letterlijk uit Domains; publiceer geen tweede SPF-record op dezelfde host |
| Bounce-aflevering | MX | Door Resend getoonde host, regiogebonden target en prioriteit |
| DMARC voor het verzendsubdomein | TXT | _dmarc.auth.JOUW-DOMEIN; begin met v=DMARC1; p=none en controleer alignment; voeg alleen een rua-adres toe dat je beheert |

Pas DNS pas na expliciete toestemming van de eigenaar aan. Laat bestaande
website-/inboxrecords ongemoeid. Sommige DNS-beheerders vullen het hoofddomein
zelf aan: voorkom een dubbele suffix. Zet proxying op DNS-only indien relevant.
Klik Verify in Resend tot SPF en DKIM Verified zijn; controleer DMARC bij de
ontvangen mail. Schakel open-/clicktracking uit voor Auth-mails.

4. Maak in Resend een sleutel met alleen Sending access voor het geverifieerde
   domein. Bewaar deze in een wachtwoordmanager; geen sleutels in chat, Git,
   terminalscreenshots of rapporten.
5. Vul uitsluitend in [Supabase → Authentication → Email → SMTP Settings](https://supabase.com/dashboard/project/fdlhhkwemjbctsmgwgvt/auth/smtp):

| Instelling | Waarde |
| --- | --- |
| Enable custom SMTP | Aan |
| Sender email | Bijvoorbeeld no-reply@auth.JOUW-DOMEIN; moet bij Verified domain horen |
| Sender name | SportMatch |
| Host | smtp.resend.com |
| Port | 465 |
| Username | resend |
| Password | Jouw Resend Sending access API key, uitsluitend in dit wachtwoordveld |

Sla op en herlaad ter controle zonder het wachtwoord zichtbaar te maken.
SMTP-poort/gebruikersnaam volgen de officiële Resend Supabase-handleiding.

6. Onder Authentication → Email → Templates:
   - Confirm signup: onderwerp **Bevestig je SportMatch-account**;
     inhoud letterlijk uit supabase/templates/confirmation.html.
   - Reset password: onderwerp **Herstel je SportMatch-wachtwoord**;
     inhoud letterlijk uit supabase/templates/recovery.html.
   - Gebruik TokenHash via /link-openen, geen ConfirmationURL die de SSR-sessie
     in een URL-fragment terugstuurt. Plaats de templates pas nadat de release met
     /link-openen live staat. Oudere links via /auth/confirm blijven werken.
   - Laat verplichte e-mailbevestiging voorlopig **uit**.
7. URL Configuration:
   - Site URL: https://sportmatch-zzp.vercel.app
   - Redirect allowlist uitsluitend eigen benodigde URLs. De Auth-flows in deze
     repo gebruiken /auth/confirm?next=/onboarding en
     /auth/confirm?next=/wachtwoord-herstellen.
   - Geen wildcard voor willekeurige *.vercel.app-projecten.
   - Gebruik localhost alleen met de geïsoleerde lokale Supabase-configuratie.
     Preview-apps niet aan productie-Auth hangen om echte accounts te testen.

## Misbruik en afleverlimieten

- Supabase Auth blijft de server-side rate limiter; geen vluchtige
  geheugenlimiter in serverless processen als schijnbeveiliging.
- Productie: begin met 60 seconden tussen mails per adres en de standaard
  30 Auth-mails/uur na custom SMTP. Controleer de actuele dashboardwaarden.
  Verhoog alleen na gemeten pilotgebruik; geen onbeperkte verzending.
- Resend Free heeft volgens de actuele documentatie 100 mails/dag; houd beide
  limieten in de gaten. SMTP-capaciteit en Supabase-plan zijn aparte limieten.
- Wachtwoordherstel toont hetzelfde antwoord voor bekende/onbekende adressen.
  Bevestigde duplicaatregistraties krijgen dezelfde vervolginstructie als nieuwe.
  Geen e-mailadressen, tokens of wachtwoorden loggen.
- CAPTCHA is nog niet geconfigureerd. Voor brede open registratie eerst
  Turnstile/hCaptcha met eigen account/keys toevoegen en de server-side
  captchaToken-verificatie testen. Een kleine pilot is geen botbeveiliging voor
  een publieke registratie-URL.
- Mailscanners openen links vooraf. /link-openen toont daarom eerst een knop;
  pas die klik verbruikt de eenmalige link. Test toch de echte mailclients van
  de pilot en laat tracking uit.
- Geannuleerde/ongeldige/gebruikte links openen geen nieuwe sessie.
  Een fout op /login?fout=link-verlopen is zichtbaar. Bestaande sessies blijven
  door de huidige Auth-flow behouden.

## Meldingsmails van de app

Bij een melding die iemand snel moet zien (reactie, uitnodiging, tegenvoorstel,
bevestiging, annulering, vervanging, no-show, beoordeling, herinnering, verlopen
document of chatbericht) zet een databasetrigger een rij in
`notification_emails`. De app verstuurt die direct na de actie.

- Een mislukte mail houdt de boeking niet tegen. De volgende actie van een
  willekeurige gebruiker of het dagelijkse onderhoud probeert het opnieuw, met
  steeds langere tussenpozen, tot 24 uur na de melding.
- Bij te veel verzoeken per seconde wacht de verzending even en gaat dan door.
  Bij een bereikt quotum of een geweigerde sleutel stopt de ronde.
- Iedere melding heeft een vaste sleutel, die Resend 24 uur onthoudt. Een
  herhaalde poging levert zo geen tweede mail op.
- Het adres komt uit Supabase Auth, niet uit het zelf aanpasbare profiel.
- Demo-accounts krijgen nooit mail. Al gelezen meldingen worden overgeslagen.
- Een gesprek geeft hooguit één mail per uur zolang de vorige melding ongelezen
  is, zonder de tekst van het bericht.
- Gebruikers zetten de mails uit bij Instellingen. Die knop verschijnt pas als
  de verzending is ingesteld.

Activeren, na akkoord van de eigenaar en in deze volgorde:

1. Voer migration `20261226170000_notification_emails.sql` uit volgens
   [MIGRATIONS.md](MIGRATIONS.md). Bestaande meldingen worden niet nagemaild.
2. Zet **Confirm email** in Supabase aan, na de acceptatie hieronder. Doe dit
   altijd vóór stap 4: zonder bevestiging kan iemand zich aanmelden met het
   adres van een ander, die dan mail krijgt. Accounts van vóór dat moment staan
   in Auth ook als bevestigd. Controleer die apart met de eigenaar.
3. Maak een tweede Resend-sleutel met alleen Sending access.
4. Zet in Vercel (alleen Production): `EMAIL_PROVIDER=resend`,
   `RESEND_API_KEY`, `EMAIL_FROM` (bijvoorbeeld
   `SportMatch <meldingen@auth.JOUW-DOMEIN>`) en `NEXT_PUBLIC_APP_URL`.
   Ontbreekt er één, dan verstuurt de app niets. Meldingen van de laatste
   24 uur vóór activering kunnen direct alsnog worden gemaild.
5. Deploy opnieuw en test met eigen testaccounts.

Terugzetten: `EMAIL_PROVIDER=log` en opnieuw deployen stopt alle meldingsmails.
Meldingen in de app blijven werken.

Limiet: Resend Free staat 100 mails per dag toe. Reken voorzichtig: Auth-mails
en meldingsmails lopen via hetzelfde account. Is de limiet bereikt, dan wachten
meldingsmails, maar mislukt wachtwoordherstel. Stap over vóór het dagverbruik
in de buurt komt.

## Verplichte externe acceptatie vóór bevestiging inschakelen

Gebruik alleen nieuwe, door de eigenaar beheerde testmailboxen.
Geen bestaande productieaccounts resetten of ongevraagd mailen.
Leg per test vast: tijd, type, afleverresultaat/spam, SPF/DKIM/DMARC pass/fail,
browser/device en resultaat. Bewaar geen token-URL, headers met persoonsgegevens
of mailboxinhoud in publieke GitHub-issues.

1. Uitrol van PR #65 en gecontroleerde migration; huidige productie-SHA vastleggen.
2. Met bevestiging nog uit: herstelmail naar een gecontroleerd bevestigd account;
   werkelijke ontvangst en wijziging/herinloggen testen op desktop en mobiel.
3. Voor signup-bevestiging: gecontroleerd vrijgavemoment met eigenaar. Controleer
   eerst aantallen bestaande bevestigde/onbevestigde accounts; geen bulkmutatie.
   Bevestiging aanzetten kan nieuwe registratie tijdelijk blokkeren bij fouten.
4. Schakel Confirm email pas in als SMTP, beide templates, URL-instellingen en
   de geteste bevestigingsfeedback live staan. Registreer twee aangewezen nieuwe
   accounts (sportschool/instructeur), ontvang echte mails en volg links ook
   zonder registratiecookie op mobiel.
5. Verifieer vóór bevestiging: geen login, onboarding of database-toegang.
   Na bevestiging: juiste rol, onboarding, normale trial en login.
6. Test hergebruik/ongeldige links, bestaande-account-login, demo en entitlement.
   Een echt verlopen link vereist gecontroleerd wachten of een aangewezen
   stagingaccount; verander nooit productie-tokenvelden om een test te forceren.
7. Bij mailfalen: stop nieuwe pilotregistraties en los SMTP/template op.
   Laat bestaande rechten/sessies ongemoeid. Geen algemene bulkconfirm en geen
   automatisch uitschakelen van bevestiging als workaround.

Een externe mailtest is pas geslaagd na daadwerkelijke ontvangst bij de
aangewezen mailbox. Mailpit en admin.generateLink zijn hiervoor geen vervanging.

## Bronnen

- [Resend met Supabase SMTP](https://resend.com/docs/send-with-supabase-smtp)
- [Resend-domeinen en eigendom](https://resend.com/docs/dashboard/domains/introduction)
- [Resend-limieten](https://resend.com/docs/knowledge-base/account-quotas-and-limits)
- [Resend: dubbele verzending voorkomen](https://resend.com/docs/dashboard/emails/idempotency-keys)
- [DNS-records beheren](https://resend.com/docs/dashboard/domains/manage-domains)
- [Supabase SMTP, limieten en misbruik](https://supabase.com/docs/guides/auth/auth-smtp)
- [Auth-rate limits](https://supabase.com/docs/guides/auth/rate-limits)
- [Emailtemplates, scanners en tracking](https://supabase.com/docs/guides/auth/auth-email-templates)
