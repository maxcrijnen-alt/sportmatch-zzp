# SportMatch · 12 december 2026

**NO-GO voor een externe pilot.** Interne acceptatie met synthetische gegevens
kan doorgaan. Eerst zijn aantoonbare mailaflevering en herstel, een test
van de uitgerolde sessies, een herstelproef en expliciete vrijgave nodig.

## Controle en grenzen

- GitHub main en de gecontroleerde productiebuild op Vercel verwezen beide
  naar `94317ad6b531a8b7b1be089debe3d06212cc49e4`. De release bevat de
  instructeursprivacyfix van #70 en het rooster. #74 en #75 blijven apart.
- Alleen metadata van de externe database bekeken. Alle 15 migratieversies
  van main waren geregistreerd. De 47 tabellen in public hadden RLS aan.
  Van de publieke SECURITY DEFINER-functies waren er 37 uitvoerbaar voor
  authenticated en geen voor anon. Directe kolomrechten voor geboortedatum,
  KvK en btw ontbraken. Een migratielijst en RLS-vlag bewijzen op zichzelf
  geen volledige schema- of autorisatiegelijkheid.
- Productie gaf vanuit de testomgeving HTTP 403 op netwerkniveau. Geen
  productieaccount, live demo of gebruikersrij gebruikt. Browseronderzoek,
  foutinjectie, mail en parallelle schrijfacties gebruikten uitsluitend lokale
  fixtures. De toedracht van de gemelde live redirects blijft open.
- De beoordeling omvat rollen, beleid, migraties, functies, app-routes en
  kritieke reizen. Geen certificering van elke knop, browser, beheerhandeling,
  Storage-configuratie of mogelijke beleidscombinatie.

## Bevindingen en prioriteit

| Ernst | Bevinding | Stand in deze branch |
| --- | --- | --- |
| Blokkerend | Externe accountbevestiging, herstel en ontvangst zijn niet bewezen. De eerdere SMTP-inventarisatie dateert van oktober. | Lokaal Auth en Mailpit gebruiken. Externe proef blijft open. |
| Hoog | Een geldige sessie ging bij een gesimuleerde 503 van het eigen profiel naar login. Normale navigatie liet dit niet zien. | Eén nieuwe leespoging bij transport- of serverfout, daarna herstelbaar foutscherm. Alleen een geverifieerd eigen profiel geeft toegang. Demo wisselt de lokale sessie. |
| Hoog | De gedeelde beschikbaarheidsquery kon ook vrije notities lezen. | Kolomrechten ingeperkt. Eigen notities via afgeschermde functies. Tests voor eigenaar, andere instructeur en organisatie. |
| Hoog | Losse opdrachtlocks dekten gelijktijdige boekingen bij twee vestigingen en overlap op latere herhalingen onvoldoende af. | Lock per instructeur en hercontrole van resterende momenten, inclusief lesblokken en aansluitende tijden. |
| Hoog | Rechtstreekse status- en voorwaardewijzigingen konden de workflow doorkruisen. Verlopen reacties en herhaalde uitnodigingen vroegen extra controle. | Guards op opdrachten en bijbehorende tabellen. Vergrendeling bij uitnodigen en beantwoorden. Test op één melding. Een andere demosessie komt niet in aanmerking. |
| Hoog | Het mobiele instructeursdashboard stak bij 412 px buiten beeld. Een actie kon onder de navigatie vallen. | Grid en afbreking aangepast. Regressie op breedte en navigatie. |
| Middel | Na verschuiven van een les kon de agenda een verkeerde tijd als ingevuld voorstellen. | Gepubliceerde afspraak blijft op de oude tijd. De verplaatste bronles vraagt om controle en kan geen tweede opdracht publiceren. |
| Middel | Verlopen lessen bleven in de zoek- en spoedflow staan. De begindatum van een reeks kon al voorbij zijn. | Eerstvolgend relevant moment in Amsterdam, inclusief een nog lopende les. |
| Middel | Uitnodigen gaf te weinig houvast bij geschiktheid. | Directe actie vanaf de opdracht, uitlegbare selectie en aantal openstaande uitnodigingen. |
| Middel | De schoolselectie was gevoelig voor hoge SQL-plankosten. | JIT alleen binnen twee functies uitgeschakeld. Bij een lokale kleine proef daalde de duur van circa 4,9 s naar 27 ms. Geen capaciteitsgarantie. |
| Laag | Ontbrekende paginakop bij wachtwoord vergeten, horizontale uitloop en te stellige uitleg op de openbare site. | Kop, tekst en smalle weergave aangepast. |

## Matching en lesrooster

Bij een open opdracht telt eerst toegang tot de organisatie en de vestiging.
Kandidaten moeten binnen dezelfde gegevenscontext vallen, de sport aanbieden,
over toegang en een geldige VOG beschikken en vrij zijn van bevestigde overlap
en bestaande reacties of uitnodigingen. De database rangschikt vóór de limiet
van zes. Dit is de suggestielijst van de school. Het zoekmodel van de
instructeur blijft apart.

Beschikbaarheid over alle resterende momenten weegt ±30, opgegeven diploma’s
±20, afstand binnen de reisvoorkeur ±10, passend uurtarief ±8 en afgeronde
samenwerking +5. Betrouwbaarheid telt alleen bij historie, als afwijking van
70 gedeeld door 10. Ontbrekende signalen scoren nul. Geen review is geen
minpunt. Afstand is een schatting. Diploma’s zijn profielgegevens en geen
bewijs van controle. Een uitzondering op een datum gaat voor een weekregel.
Een voorkeur is geen boeking. Voor een lesblok is de suggestie conservatief
over het hele tijdvak. Controleer deels beschikbare kandidaten handmatig.

Dag, week, maand, lijst, ICS, handmatige invoer, voorbeeldsync en de bestaande
atomaire lespublicatie blijven in gebruik. Zie [provideronderzoek](AGENDA_INTEGRATIONS.md).
Geen nieuw officieel contract voor zowel lesmomenten als docenttoewijzing
geverifieerd. De leverancierssites waren hier niet opnieuw raadpleegbaar.
Voor Gymly, LogiFit en SportBit Manager blijven documentatie, leesrechten per
vestiging, testomgeving, stabiele les-ID’s, mutaties, tijdzone, limieten en
afspraken over persoonsgegevens nodig. Geen externe koppeling aangezet.

## Reproduceerbare controles

Gebruik de lokale omgeving uit [TESTING.md](TESTING.md). Voer `npm run lint`,
`npm run typecheck`, `npm run build` en `npm run test:db` uit. Laat de
[CI van de pull request](https://github.com/maxcrijnen-alt/sportmatch-zzp/pull/76/checks)
de volledige Playwright-suite met geïsoleerde Supabase draaien. De databaseproef
bouwt een lege container op vanaf de eerste migratie.

- De navigatietest volgt beide rollen naar onder meer berichten, statistieken,
  organisatie, reviews, abonnement en documenten, met herladen, tweede tabblad
  en uitloggen. Een losse lokale foutproef onderbrak uitsluitend het ophalen
  van het eigen profiel. Beide rollen bleven na de fix op berichten en konden
  na herstel verder zonder opnieuw in te loggen.
- De API-proef gebruikt gewone gebruikersrechten na het aanmaken van fixtures.
  Twaalf gelijktijdige uitnodigingen geven één uitnodiging en één melding.
  Acht antwoorden leveren één acceptatie. Van twee overlappende bevestigingen
  bij verschillende vestigingen slaagt er één. Controleer ook wijziging van de
  herhaling na selectie.
- De lokale browsercontrole besloeg 37 routebezoeken per schermformaat.
  Zonder herstelsessie is de redirect van de herstelpagina naar login bedoeld.
  De aparte recoverytest hoort de geldige mailroute te volgen.
- Zie ook de [migratievolgorde](MIGRATIONS.md). Alleen de nieuwe migratie
  `20261212201900` ontbreekt ten opzichte van deze branch op de gecontroleerde
  omgeving. Er is geen externe migratie of release uitgevoerd.

## Acceptatie vóór het uitnodigen van deelnemers

- [ ] **Techniek** · Herhaal beide rollen op een afgeschermde stagingomgeving met
  dezelfde cookie-, domein- en proxyinstellingen. Test verversing na verloop,
  tabbladen, terugknop, uitloggen, beide mailflows en de gemelde routes.
  Koppel problemen via verzoek-ID aan Auth en API-status zonder tokens te loggen.
- [ ] **Beheerder** · Bevestig extern domein, TLS, afzender en SMTP, SPF, DKIM,
  DMARC, Site URL, redirectlijst en bevestigingsplicht. Test met eigen
  testmailboxen bij verschillende providers, inclusief verlopen en hergebruikte
  links, bounces en reset. Zie [maildraaiboek](AUTH_EMAIL_SETUP.md).
- [ ] **Beveiliging** · Verifieer in staging adminrechten, intrekking van
  lidmaatschap, documentcontrole, private buckets, korte geldigheid van
  downloadlinks, cross-tenant weigeringen en opruiming van verlopen demo’s.
  Verifieer verdeelde rate limiting voor demo, login, reset en uitnodigingen.
- [ ] **Product** · Beslis of vroeg afronden van toekomstige lessen toegestaan
  blijft. Test herstel na onderbroken publicatie van gewone opdrachten met
  meerdere schrijfstappen. Controleer grote roosters op paginering, combinaties
  van lesblokken en vervanging. Laat de testrondes ook op echte iOS- en
  Android-apparaten uitvoeren.
- [ ] **Eigenaar** · Kies pilotomvang, proefperiode, toegang en eventuele betaling.
  Verifieer bij betaalde toegang een testbetaling, herlevering van webhooks,
  opzegging en mislukte incasso. Geen tarief, contract of betaald plan gewijzigd.
- [ ] **Privacy en juridisch** · Laat grondslagen, informatieplicht,
  verwerkersafspraken, voorwaarden, bewaartermijnen voor VOG en documenten,
  export, verwijderverzoeken en toegang door beheerders beoordelen.
- [ ] **Beheer** · Test terugzetten van database én Storage afzonderlijk.
  Leg aanvaardbaar gegevensverlies en hersteltijd vast. Controleer historische
  vestigingskoppelingen en conflicten vóór de nieuwe migratie.
- [ ] **Operatie** · Wijs een incidentverantwoordelijke en vervanger aan.
  Test meldingen bij Auth-fouten, afwijkende redirects, dubbele boekingen,
  mislukte mail en hoge latentie. Leg stopprocedure, contactkanaal en
  datalekprocedure vast. Stop toelating bij onbedoelde gegevensdeling,
  dubbele bevestiging of onbereikbaar accountherstel.
- [ ] **Expliciet akkoord** · Afzonderlijke besluiten voor externe configuratie
  en kosten, migratie, merge, release en uiteindelijk de pilotstart.
