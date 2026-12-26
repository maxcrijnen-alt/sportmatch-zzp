-- Functionele smoketest van de kernflows, uitgevoerd als 'authenticated'.
\set ON_ERROR_STOP on

-- Testgebruikers aanmaken (triggert handle_new_user)
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000001', 'instructeur@test.nl',
   '{"role": "instructor", "full_name": "Iris Instructeur"}'),
  ('00000000-0000-0000-0000-000000000002', 'sportschool@test.nl',
   '{"role": "organization", "full_name": "Otto Organisatie"}'),
  ('00000000-0000-0000-0000-000000000003', 'vervanger@test.nl',
   '{"role": "instructor", "full_name": "Vera Vervanger"}'),
  ('00000000-0000-0000-0000-000000000009', 'admin@test.nl',
   '{"role": "instructor", "full_name": "Adam Admin"}');

-- admin-rol kan alleen via service_role/SQL worden gezet (zelfregistratie blokkeert dit)
update public.profiles set role = 'admin'
  where id = '00000000-0000-0000-0000-000000000009';

do $$
begin
  if (select count(*) from public.profiles where id in (
    '00000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000002',
    '00000000-0000-0000-0000-000000000003',
    '00000000-0000-0000-0000-000000000009'
  )) <> 4 then
    raise exception 'FAIL: profielen niet automatisch aangemaakt';
  end if;
  if (select role from public.profiles where id = '00000000-0000-0000-0000-000000000001') <> 'instructor' then
    raise exception 'FAIL: instructeursrol niet gezet';
  end if;
end $$;

-- ===== Instructeur vult profiel in (als authenticated) =====
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
select set_config('request.jwt.claim.email', 'instructeur@test.nl', false);

update public.profiles
set phone = '0612345678',
    city_id = (select id from public.cities where name = 'Utrecht')
where id = auth.uid();

insert into public.instructor_profiles
  (user_id, years_experience, hourly_rate_cents, travel_distance_km, work_experience)
values (auth.uid(), 5, 4500, 30, 'Vijf jaar groepslessen');

insert into public.instructor_statuses values (auth.uid(), 'zzp');
insert into public.instructor_sports
  select auth.uid(), id from public.sports where slug in ('fitness', 'spinning');
insert into public.instructor_lesson_types (user_id, lesson_type_id)
  select auth.uid(), lt.id
  from public.lesson_types lt
  join public.sports s on s.id = lt.sport_id
  where s.slug = 'spinning' and lt.name = 'Spinning';

do $$
begin
  if not exists (
    select 1
    from public.instructor_lesson_types ilt
    join public.lesson_types lt on lt.id = ilt.lesson_type_id
    where ilt.user_id = auth.uid() and lt.name = 'Spinning'
  ) then
    raise exception 'FAIL: lesvormspecialisatie is niet opgeslagen';
  end if;
end $$;

-- Vervanger heeft ook een instructeursprofiel nodig
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', false);
select set_config('request.jwt.claim.email', 'vervanger@test.nl', false);
insert into public.instructor_profiles (user_id) values (auth.uid());

reset role;
-- Definitief reageren, bevestigen en vervangen vereist een goedgekeurde VOG.
insert into public.document_uploads
  (user_id, doc_type, storage_path, original_filename, status, expires_at)
values
  ('00000000-0000-0000-0000-000000000001', 'vog',
   'tests/instructeur-vog.pdf', 'instructeur-vog.pdf', 'approved', current_date + 365),
  ('00000000-0000-0000-0000-000000000003', 'vog',
   'tests/vervanger-vog.pdf', 'vervanger-vog.pdf', 'approved', current_date + 365);

do $$
begin
  -- trigger moet proefabonnementen hebben aangemaakt
  if (select count(*) from public.subscriptions
      where instructor_id in (
        '00000000-0000-0000-0000-000000000001',
        '00000000-0000-0000-0000-000000000003'
      )) <> 2 then
    raise exception 'FAIL: instructeurstrial niet aangemaakt';
  end if;
  if not public.instructor_has_access('00000000-0000-0000-0000-000000000001') then
    raise exception 'FAIL: trial geeft geen toegang';
  end if;
end $$;

-- ===== Organisatie richt zich in =====
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);
select set_config('request.jwt.claim.email', 'sportschool@test.nl', false);

insert into public.organizations (id, name, org_type, created_by, contact_name, contact_email, contact_phone)
values ('10000000-0000-0000-0000-000000000001', 'FitZone Utrecht', 'gym', auth.uid(),
        'Otto Organisatie', 'contact@fitzone.nl', '0301234567');

insert into public.organization_members (organization_id, user_id, member_role)
values ('10000000-0000-0000-0000-000000000001', auth.uid(), 'owner');

insert into public.organization_locations (id, organization_id, name, city_id)
values ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
        'FitZone Centrum', (select id from public.cities where name = 'Utrecht'));

-- Opdracht plaatsen (vereist actieve vestigingstoegang → trial via trigger)
insert into public.jobs
  (id, organization_id, location_id, created_by, job_type, sport_id, title,
   description, starts_on, start_time, end_time, pay_type, pay_hourly_rate_cents)
values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
   '20000000-0000-0000-0000-000000000001', auth.uid(), 'urgent_substitute',
   (select id from public.sports where slug = 'spinning'),
   'Spoed: spinning les vanavond', 'Inval nodig voor de avondles.',
   current_date + 1, '19:00', '20:00', 'hourly', 5000);

-- This fixture explicitly permits the counteroffer exercised below.
update public.jobs set pay_is_negotiable = true
where id = '30000000-0000-0000-0000-000000000001';

-- ===== Instructeur ziet match en reageert =====
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
select set_config('request.jwt.claim.email', 'instructeur@test.nl', false);

do $$
declare
  m record;
begin
  select * into m from public.open_job_matches()
  where job_id = '30000000-0000-0000-0000-000000000001';
  if m.job_id is null then
    raise exception 'FAIL: match niet gevonden';
  end if;
  if not m.sport_match then
    raise exception 'FAIL: sport_match moet true zijn';
  end if;
  if m.distance_km > 1 then
    raise exception 'FAIL: afstand Utrecht-Utrecht moet ~0 zijn, is %', m.distance_km;
  end if;
  if m.match_score < 60 then
    raise exception 'FAIL: verwacht hoge matchscore, is %', m.match_score;
  end if;
end $$;

-- Een verlopen VOG blokkeert reageren server-side, ook bij directe RPC-aanroep.
reset role;
update public.document_uploads
set expires_at = current_date - 1
where user_id = '00000000-0000-0000-0000-000000000001' and doc_type = 'vog';
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
select set_config('request.jwt.claim.email', 'instructeur@test.nl', false);
do $$
begin
  begin
    perform public.apply_to_job(
      '30000000-0000-0000-0000-000000000001', 'Mag niet lukken', ''
    );
    raise exception 'FAIL: reageren met verlopen VOG had geblokkeerd moeten zijn';
  exception
    when others then
      if sqlerrm like 'FAIL:%' then raise; end if;
  end;
end $$;
reset role;
update public.document_uploads
set expires_at = current_date + 365
where user_id = '00000000-0000-0000-0000-000000000001' and doc_type = 'vog';
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
select set_config('request.jwt.claim.email', 'instructeur@test.nl', false);

select public.apply_to_job('30000000-0000-0000-0000-000000000001',
  'Ik kan vanavond invallen!', 'Hele avond beschikbaar');

-- Tegenvoorstel door instructeur
do $$
declare
  v_app uuid;
  v_offer uuid;
begin
  select id into v_app from public.job_applications
  where job_id = '30000000-0000-0000-0000-000000000001' and instructor_id = auth.uid();
  v_offer := public.create_counteroffer(v_app, 'hourly', 5500, 'Spoedtarief');
end $$;

-- ===== Organisatie accepteert tegenvoorstel en kiest kandidaat =====
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);
select set_config('request.jwt.claim.email', 'sportschool@test.nl', false);

do $$
declare
  v_offer uuid;
  v_app uuid;
begin
  select co.id into v_offer
  from public.job_counteroffers co
  join public.job_applications a on a.id = co.application_id
  where a.job_id = '30000000-0000-0000-0000-000000000001'
  order by co.created_at desc limit 1;
  perform public.respond_counteroffer(v_offer, true);

  select id into v_app from public.job_applications
  where job_id = '30000000-0000-0000-0000-000000000001';
  perform public.select_candidate(v_app, '{"tarief": "55 euro per uur"}'::jsonb);
end $$;

-- Contactgegevens mogen NOG NIET zichtbaar zijn (niet bevestigd)
do $$
begin
  if exists (
    select 1 from public.get_job_contact_details('30000000-0000-0000-0000-000000000001')
  ) then
    raise exception 'FAIL: contactgegevens zichtbaar vóór bevestiging';
  end if;
end $$;

-- ===== Instructeur bevestigt =====
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
select set_config('request.jwt.claim.email', 'instructeur@test.nl', false);

select public.confirm_job('30000000-0000-0000-0000-000000000001');

do $$
declare
  v_contact record;
begin
  if (select status from public.jobs where id = '30000000-0000-0000-0000-000000000001') <> 'confirmed' then
    raise exception 'FAIL: opdracht niet bevestigd';
  end if;

  select * into v_contact
  from public.get_job_contact_details('30000000-0000-0000-0000-000000000001');
  if v_contact.email is distinct from 'contact@fitzone.nl' then
    raise exception 'FAIL: contactgegevens organisatie niet zichtbaar na bevestiging';
  end if;
end $$;

-- Chatbericht sturen
do $$
declare
  v_chat uuid;
begin
  select id into v_chat from public.chats
  where job_id = '30000000-0000-0000-0000-000000000001';
  perform public.send_chat_message(v_chat, 'Tot vanavond!');
end $$;

-- Vervanger voorstellen en goedkeuren
select public.propose_replacement('30000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000003', 'Ziek geworden');

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);
select set_config('request.jwt.claim.email', 'sportschool@test.nl', false);

do $$
declare
  v_rep uuid;
begin
  select id into v_rep from public.replacements
  where job_id = '30000000-0000-0000-0000-000000000001'
  order by created_at desc limit 1;
  perform public.decide_replacement(v_rep, true);

  if (select instructor_id from public.job_confirmations
      where job_id = '30000000-0000-0000-0000-000000000001')
     <> '00000000-0000-0000-0000-000000000003' then
    raise exception 'FAIL: vervanger niet doorgevoerd in bevestiging';
  end if;
end $$;

-- Opdracht afronden en beoordelen
select public.complete_job('30000000-0000-0000-0000-000000000001');
select public.submit_review('30000000-0000-0000-0000-000000000001', 5);

-- Review nog niet vrijgegeven (tegenpartij moet ook beoordelen)
do $$
begin
  if exists (
    select 1 from public.reviews
    where job_id = '30000000-0000-0000-0000-000000000001' and released_at is not null
  ) then
    raise exception 'FAIL: review te vroeg vrijgegeven';
  end if;
end $$;

-- Maak een tweede open opdracht om de verplichte reviewblokkade als echte
-- commerciële RPC te testen. De organisatie heeft haar review al afgerond.
insert into public.jobs
  (id, organization_id, location_id, created_by, job_type, sport_id, title,
   starts_on, start_time, end_time, pay_type, pay_hourly_rate_cents)
values
  ('30000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001',
   '20000000-0000-0000-0000-000000000001', auth.uid(), 'one_time',
   (select id from public.sports where slug = 'fitness'),
   'Reviewblokkade test', current_date + 10, '12:00', '13:00', 'hourly', 4500);

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', false);
select set_config('request.jwt.claim.email', 'vervanger@test.nl', false);
do $$
begin
  if not public.has_pending_review(auth.uid()) then
    raise exception 'FAIL: vervanger hoort een openstaande review te hebben';
  end if;
  begin
    perform public.apply_to_job(
      '30000000-0000-0000-0000-000000000004', 'Eerst review afronden', ''
    );
    raise exception 'FAIL: openstaande review had reageren moeten blokkeren';
  exception
    when others then
      if sqlerrm like 'FAIL:%' then raise; end if;
  end;
end $$;

select public.submit_review('30000000-0000-0000-0000-000000000001', 4);

do $$
begin
  if public.has_pending_review(auth.uid()) then
    raise exception 'FAIL: reviewblokkade bleef actief na beoordeling';
  end if;
end $$;

select public.apply_to_job(
  '30000000-0000-0000-0000-000000000004', 'Review afgerond, nu beschikbaar', ''
);

-- Klachten blijven aparte, private objecten naast reviews.
insert into public.complaints (job_id, reported_by, category, details)
values (
  '30000000-0000-0000-0000-000000000001', auth.uid(), 'conduct',
  'De samenwerking moet door SportMatch afzonderlijk worden beoordeeld.'
);

do $$
begin
  if (select count(*) from public.reviews
      where job_id = '30000000-0000-0000-0000-000000000001'
        and released_at is not null) <> 2 then
    raise exception 'FAIL: reviews niet vrijgegeven na beide beoordelingen';
  end if;
end $$;

-- ===== Billing gate: verlopen abonnement blokkeert reageren =====
reset role;
update public.subscriptions
set status = 'expired'
where instructor_id = '00000000-0000-0000-0000-000000000001';

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);
select set_config('request.jwt.claim.email', 'sportschool@test.nl', false);

insert into public.jobs
  (id, organization_id, location_id, created_by, job_type, sport_id, title,
   starts_on, start_time, end_time, pay_type, pay_amount_cents)
values
  ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001',
   '20000000-0000-0000-0000-000000000001', auth.uid(), 'one_time',
   (select id from public.sports where slug = 'fitness'),
   'Zaterdagochtend fitness', current_date + 7, '09:00', '10:00', 'fixed', 7500);

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
select set_config('request.jwt.claim.email', 'instructeur@test.nl', false);

do $$
begin
  begin
    perform public.apply_to_job('30000000-0000-0000-0000-000000000002', 'Ik wil wel!');
    raise exception 'FAIL: reageren had geblokkeerd moeten zijn zonder actief abonnement';
  exception
    when others then
      if sqlerrm like 'FAIL:%' then raise; end if;
      -- verwachte blokkade
  end;
end $$;

-- Een regulier account kan geen betaalbewijs simuleren. Herstel uitsluitend
-- deze geïsoleerde fixture via de bestaande gecontroleerde adminroute.
do $$
declare
  v_sub uuid;
begin
  select id into v_sub from public.subscriptions where instructor_id = auth.uid();
  begin
    perform public.mock_activate_subscription(v_sub);
    raise exception 'FAIL: een regulier account kon een mockbetaling uitvoeren';
  exception when insufficient_privilege then null;
  end;
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000009', false);
select public.admin_set_subscription_status(
  (select id from public.subscriptions where instructor_id = '00000000-0000-0000-0000-000000000001'), 'active'
);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);

select public.apply_to_job('30000000-0000-0000-0000-000000000002', 'Ik wil wel!');

-- ===== Lessenblokken: aansluitend, gedeeltelijk, volledig en dubbelbezetting =====
reset role;
insert into public.jobs
  (id, organization_id, location_id, created_by, job_type, sport_id, title,
   starts_on, start_time, end_time, pay_type, pay_hourly_rate_cents,
   partial_block_allowed)
values
  ('30000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000001',
   '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002',
   'temporary', (select id from public.sports where slug = 'kickboksen'),
   'Drie aansluitende kickbokslessen', current_date + 20, '18:00', '21:00',
   'hourly', 4000, true),
  ('30000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000001',
   '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002',
   'temporary', (select id from public.sports where slug = 'kickboksen'),
   'Volledig avondblok', current_date + 21, '18:00', '20:00',
   'fixed', null, false);

update public.jobs set pay_amount_cents = 10000
where id = '30000000-0000-0000-0000-000000000006';

insert into public.job_segments (id, job_id, position, start_time, end_time, custom_lesson_type)
values
  ('50000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000005', 1, '18:00', '19:00', 'Beginners'),
  ('50000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000005', 2, '19:00', '20:00', 'Gevorderden'),
  ('50000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000005', 3, '20:00', '21:00', 'Techniek'),
  ('50000000-0000-0000-0000-000000000004', '30000000-0000-0000-0000-000000000006', 1, '18:00', '19:00', 'Beginners'),
  ('50000000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000006', 2, '19:00', '20:00', 'Gevorderden');

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
select set_config('request.jwt.claim.email', 'instructeur@test.nl', false);
do $$
begin
  begin
    perform public.apply_to_job(
      '30000000-0000-0000-0000-000000000005', 'Niet aansluitend', '',
      array[
        '50000000-0000-0000-0000-000000000001',
        '50000000-0000-0000-0000-000000000003'
      ]::uuid[]
    );
    raise exception 'FAIL: niet-aansluitende blokselectie had moeten mislukken';
  exception
    when others then
      if sqlerrm like 'FAIL:%' then raise; end if;
  end;
end $$;

select public.apply_to_job(
  '30000000-0000-0000-0000-000000000005', 'Ik neem de eerste twee lessen', '',
  array[
    '50000000-0000-0000-0000-000000000001',
    '50000000-0000-0000-0000-000000000002'
  ]::uuid[]
);

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);
select set_config('request.jwt.claim.email', 'sportschool@test.nl', false);
do $$
declare v_app uuid;
begin
  select id into v_app from public.job_applications
  where job_id = '30000000-0000-0000-0000-000000000005'
    and instructor_id = '00000000-0000-0000-0000-000000000001';
  if public.select_candidate_segments(
    v_app,
    array[
      '50000000-0000-0000-0000-000000000001',
      '50000000-0000-0000-0000-000000000002'
    ]::uuid[],
    '{"tarief": "40 euro per uur"}'::jsonb
  ) <> 2 then
    raise exception 'FAIL: gedeeltelijke blokselectie is niet opgeslagen';
  end if;
end $$;

-- De actieve unieke index voorkomt toewijzing van hetzelfde lesonderdeel aan
-- een tweede instructeur, ook buiten de normale RPC om.
reset role;
do $$
declare v_other_app uuid;
begin
  insert into public.job_applications (job_id, instructor_id, message)
  values (
    '30000000-0000-0000-0000-000000000005',
    '00000000-0000-0000-0000-000000000003', 'Tweede kandidaat'
  ) returning id into v_other_app;
  begin
    insert into public.job_segment_confirmations (
      job_id, segment_id, application_id, instructor_id, organization_agreed_by
    ) values (
      '30000000-0000-0000-0000-000000000005',
      '50000000-0000-0000-0000-000000000001', v_other_app,
      '00000000-0000-0000-0000-000000000003',
      '00000000-0000-0000-0000-000000000002'
    );
    raise exception 'FAIL: dubbel bezet segment had moeten mislukken';
  exception
    when unique_violation then null;
  end;
end $$;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
select set_config('request.jwt.claim.email', 'instructeur@test.nl', false);
do $$
begin
  if public.confirm_job_segments('30000000-0000-0000-0000-000000000005') <> 2 then
    raise exception 'FAIL: gedeeltelijke blokbevestiging telde niet twee lessen';
  end if;
  if (select status from public.jobs where id = '30000000-0000-0000-0000-000000000005') <> 'open' then
    raise exception 'FAIL: blok met onbezet segment moet open blijven';
  end if;
end $$;

select public.cancel_confirmed_job(
  '30000000-0000-0000-0000-000000000005', 'Onverwachte verhindering'
);
do $$
begin
  if not exists (
    select 1 from public.cancellations
    where job_id = '30000000-0000-0000-0000-000000000005'
      and compensation_pct = 150
      and compensation_amount_cents = 12000
      and cardinality(segment_ids) = 2
  ) then
    raise exception 'FAIL: gedeeltelijke blokannulering is onjuist berekend';
  end if;
end $$;

-- Een volledig blok accepteert geen gedeeltelijke reactie.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', false);
select set_config('request.jwt.claim.email', 'vervanger@test.nl', false);
do $$
begin
  begin
    perform public.apply_to_job(
      '30000000-0000-0000-0000-000000000006', 'Slechts één les', '',
      array['50000000-0000-0000-0000-000000000004']::uuid[]
    );
    raise exception 'FAIL: gedeeltelijke reactie op volledig blok had moeten mislukken';
  exception
    when others then
      if sqlerrm like 'FAIL:%' then raise; end if;
  end;
end $$;

select public.apply_to_job(
  '30000000-0000-0000-0000-000000000006', 'Ik neem het hele blok', '',
  array[
    '50000000-0000-0000-0000-000000000004',
    '50000000-0000-0000-0000-000000000005'
  ]::uuid[]
);

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);
select set_config('request.jwt.claim.email', 'sportschool@test.nl', false);
do $$
declare v_app uuid;
begin
  select id into v_app from public.job_applications
  where job_id = '30000000-0000-0000-0000-000000000006'
    and instructor_id = '00000000-0000-0000-0000-000000000003';
  perform public.select_candidate_segments(
    v_app,
    array[
      '50000000-0000-0000-0000-000000000004',
      '50000000-0000-0000-0000-000000000005'
    ]::uuid[]
  );
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', false);
select set_config('request.jwt.claim.email', 'vervanger@test.nl', false);
select public.confirm_job_segments('30000000-0000-0000-0000-000000000006');
do $$
begin
  if (select status from public.jobs where id = '30000000-0000-0000-0000-000000000006') <> 'confirmed' then
    raise exception 'FAIL: volledig bevestigd blok is niet definitief';
  end if;
end $$;

-- ===== RLS-isolatie: vreemde gebruiker ziet geen chats/documenten =====
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', false);
select set_config('request.jwt.claim.email', 'vervanger@test.nl', false);

do $$
begin
  -- Vervanger is deelnemer van zijn eigen chat maar niet van andermans notificatievoorraad
  if exists (
    select 1 from public.notifications
    where user_id <> auth.uid()
  ) then
    raise exception 'FAIL: notificaties van anderen zichtbaar';
  end if;
end $$;

-- ===== Annuleringsregeling: percentage bij korte termijn =====
reset role;
-- zet een bevestigde opdracht neer die over 1 uur begint; ook rond middernacht
-- geldig: datum van het begin, en een einde uiterlijk om 24:00
insert into public.jobs
  (id, organization_id, location_id, created_by, job_type, sport_id, title,
   starts_on, start_time, end_time, pay_type, pay_amount_cents, status)
values
  ('30000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001',
   '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002',
   'one_time', (select id from public.sports where slug = 'fitness'),
   'Les over een uur',
   ((now() at time zone 'Europe/Amsterdam') + interval '1 hour')::date,
   ((now() at time zone 'Europe/Amsterdam') + interval '1 hour')::time,
   case when extract(hour from (now() at time zone 'Europe/Amsterdam') + interval '1 hour') = 23
        then time '24:00'
        else ((now() at time zone 'Europe/Amsterdam') + interval '2 hours')::time end,
   'fixed', 6000, 'confirmed');

insert into public.job_confirmations
  (job_id, instructor_id, organization_agreed_at, instructor_agreed_at, confirmed_at)
values
  ('30000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001',
   now(), now(), now());

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
select set_config('request.jwt.claim.email', 'instructeur@test.nl', false);

select public.cancel_confirmed_job(
  '30000000-0000-0000-0000-000000000003', 'Acute ziekte', true,
  'private/tests/noodsituatie.pdf'
);

do $$
declare
  v_pct integer;
  v_amount integer;
begin
  select compensation_pct, compensation_amount_cents into v_pct, v_amount
  from public.cancellations
  where job_id = '30000000-0000-0000-0000-000000000003';
  if v_pct <> 150 then
    raise exception 'FAIL: verwacht 150%% annuleringsregistratie, kreeg %', v_pct;
  end if;
  if v_amount <> 9000 then
    raise exception 'FAIL: verwacht 9000 cent vergoeding, kreeg %', v_amount;
  end if;
  if (select force_majeure_status from public.cancellations
      where job_id = '30000000-0000-0000-0000-000000000003') <> 'pending_review' then
    raise exception 'FAIL: overmachtsverzoek staat niet open voor adminbeoordeling';
  end if;
end $$;

-- Admin kan aantoonbare overmacht beoordelen zonder automatische betaling.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000009', false);
select set_config('request.jwt.claim.email', 'admin@test.nl', false);
do $$
declare v_cancellation uuid;
begin
  select id into v_cancellation from public.cancellations
  where job_id = '30000000-0000-0000-0000-000000000003';
  perform public.admin_review_force_majeure(
    v_cancellation, true, 'Bewijs gecontroleerd en overmacht goedgekeurd.'
  );
  if exists (
    select 1 from public.cancellations
    where id = v_cancellation
      and (force_majeure_status <> 'approved' or compensation_amount_cents <> 0)
  ) then
    raise exception 'FAIL: goedgekeurde overmacht is niet correct verwerkt';
  end if;
end $$;

-- ===== Private poule: RLS, idempotentie en bestaande uitnodigingsflow =====
reset role;
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000004', 'poule-geldig@test.nl',
   '{"role":"instructor","full_name":"Gina Geldig"}'),
  ('00000000-0000-0000-0000-000000000005', 'poule-uitgenodigd@test.nl',
   '{"role":"instructor","full_name":"Udo Uitgenodigd"}'),
  ('00000000-0000-0000-0000-000000000006', 'poule-geen-vog@test.nl',
   '{"role":"instructor","full_name":"Vera Zonder Vog"}'),
  ('00000000-0000-0000-0000-000000000007', 'andere-school@test.nl',
   '{"role":"organization","full_name":"Andere School"}');

insert into public.instructor_profiles (user_id) values
  ('00000000-0000-0000-0000-000000000004'),
  ('00000000-0000-0000-0000-000000000005'),
  ('00000000-0000-0000-0000-000000000006');

insert into public.document_uploads
  (user_id, doc_type, storage_path, original_filename, status, expires_at)
values
  ('00000000-0000-0000-0000-000000000004', 'vog',
   'tests/poule-geldig.pdf', 'poule-geldig.pdf', 'approved', current_date + 365),
  ('00000000-0000-0000-0000-000000000005', 'vog',
   'tests/poule-uitgenodigd.pdf', 'poule-uitgenodigd.pdf', 'approved', current_date + 365);

insert into public.organizations
  (id, name, org_type, created_by, contact_name, contact_email, contact_phone)
values
  ('10000000-0000-0000-0000-000000000002', 'Andere School', 'gym',
   '00000000-0000-0000-0000-000000000007',
   'Andere School', 'ander@test.nl', '0301234568');
insert into public.organization_members (organization_id, user_id, member_role)
values ('10000000-0000-0000-0000-000000000002',
        '00000000-0000-0000-0000-000000000007', 'owner');
insert into public.organization_locations (id, organization_id, name, city_id)
values ('20000000-0000-0000-0000-000000000002',
        '10000000-0000-0000-0000-000000000002', 'Andere vestiging',
        (select id from public.cities where name = 'Utrecht'));

insert into public.jobs
  (id, organization_id, location_id, created_by, job_type, sport_id, title,
   starts_on, start_time, end_time, pay_type, pay_amount_cents)
values
  ('30000000-0000-0000-0000-000000000007',
   '10000000-0000-0000-0000-000000000001',
   '20000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-000000000002', 'one_time',
   (select id from public.sports where slug = 'fitness'),
   'Poule uitnodiging', current_date + 30, '10:00', '11:00', 'fixed', 7500),
  ('30000000-0000-0000-0000-000000000008',
   '10000000-0000-0000-0000-000000000002',
   '20000000-0000-0000-0000-000000000002',
   '00000000-0000-0000-0000-000000000007', 'one_time',
   (select id from public.sports where slug = 'fitness'),
   'Andere opdracht', current_date + 30, '12:00', '13:00', 'fixed', 7500);

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);
select set_config('request.jwt.claim.email', 'sportschool@test.nl', false);

select public.set_instructor_connection(
  '10000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000004', true
);
select public.set_instructor_connection(
  '10000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000004', true
);
do $$
begin
  if (select count(*) from public.organization_instructor_connections
      where organization_id = '10000000-0000-0000-0000-000000000001'
        and instructor_id = '00000000-0000-0000-0000-000000000004') <> 1 then
    raise exception 'FAIL: dubbele connectie of niet opgeslagen';
  end if;
  if exists (
    select 1 from public.notifications
    where user_id = '00000000-0000-0000-0000-000000000004'
  ) or exists (
    select 1 from public.chats
    where instructor_id = '00000000-0000-0000-0000-000000000004'
  ) then
    raise exception 'FAIL: connectie stuurde melding of maakte chat';
  end if;
end $$;

select public.set_instructor_connection(
  '10000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000004', false
);
select public.set_instructor_connection(
  '10000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000004', false
);
do $$
begin
  if exists (select 1 from public.organization_instructor_connections
             where instructor_id = '00000000-0000-0000-0000-000000000004') then
    raise exception 'FAIL: verwijderen uit poule is niet idempotent';
  end if;
end $$;

select public.set_instructor_connection(
  '10000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000004', true
);
select public.set_instructor_connection(
  '10000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000005', true
);
select public.set_instructor_connection(
  '10000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000006', true
);
do $$
begin
  begin
    perform public.set_instructor_connection(
      '10000000-0000-0000-0000-000000000001',
      '00000000-0000-0000-0000-000000000007', true
    );
    raise exception 'FAIL: niet-instructeur kon aan poule worden toegevoegd';
  exception when others then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;
end $$;

-- Een andere sportschool mag de rijen niet lezen of verwijderen.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000007', false);
select set_config('request.jwt.claim.email', 'andere-school@test.nl', false);
do $$
declare v_deleted integer;
begin
  if exists (select 1 from public.organization_instructor_connections) then
    raise exception 'FAIL: andere organisatie ziet private poule';
  end if;
  delete from public.organization_instructor_connections
  where organization_id = '10000000-0000-0000-0000-000000000001';
  get diagnostics v_deleted = row_count;
  if v_deleted <> 0 then
    raise exception 'FAIL: andere organisatie kan poule verwijderen';
  end if;
  begin
    insert into public.organization_instructor_connections
      (organization_id, instructor_id, created_by)
    values ('10000000-0000-0000-0000-000000000001',
            '00000000-0000-0000-0000-000000000004', auth.uid());
    raise exception 'FAIL: andere organisatie kon direct aan poule toevoegen';
  exception when others then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;
  begin
    perform public.set_instructor_connection(
      '10000000-0000-0000-0000-000000000001',
      '00000000-0000-0000-0000-000000000004', false
    );
    raise exception 'FAIL: vreemde organisatie kon poule muteren';
  exception when others then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;
end $$;

-- Ook de opgeslagen instructeur zelf ziet niets en kan de tabel niet muteren.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000004', false);
select set_config('request.jwt.claim.email', 'poule-geldig@test.nl', false);
do $$
declare v_deleted integer;
begin
  if exists (select 1 from public.organization_instructor_connections) then
    raise exception 'FAIL: instructeur ziet eigen connectie';
  end if;
  delete from public.organization_instructor_connections
  where instructor_id = auth.uid();
  get diagnostics v_deleted = row_count;
  if v_deleted <> 0 then
    raise exception 'FAIL: instructeur kon connectie verwijderen';
  end if;
  begin
    insert into public.organization_instructor_connections
      (organization_id, instructor_id, created_by)
    values ('10000000-0000-0000-0000-000000000001', auth.uid(), auth.uid());
    raise exception 'FAIL: instructeur kon connectie toevoegen';
  exception when others then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;
  begin
    perform public.set_instructor_connection(
      '10000000-0000-0000-0000-000000000001', auth.uid(), false
    );
    raise exception 'FAIL: instructeur kon connectie-RPC gebruiken';
  exception when others then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;
end $$;

-- De individuele RPC blijft werken; de bulk-RPC slaat die uitnodiging over.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);
select set_config('request.jwt.claim.email', 'sportschool@test.nl', false);
select public.invite_instructor(
  '30000000-0000-0000-0000-000000000007',
  '00000000-0000-0000-0000-000000000005', ''
);
do $$
declare v_result record;
begin
  select * into v_result from public.invite_connected_instructors(
    '30000000-0000-0000-0000-000000000007'
  );
  if v_result.invited_count <> 1 or v_result.skipped_count <> 2 then
    raise exception 'FAIL: bulk uitnodiging telde succes/skips verkeerd: %, %',
      v_result.invited_count, v_result.skipped_count;
  end if;
  if (select count(*) from public.job_invitations
      where job_id = '30000000-0000-0000-0000-000000000007') <> 2 then
    raise exception 'FAIL: bulk nodigde dubbel of te weinig uit';
  end if;
  if not exists (
    select 1 from public.job_invitations
    where job_id = '30000000-0000-0000-0000-000000000007'
      and instructor_id = '00000000-0000-0000-0000-000000000004'
  ) or exists (
    select 1 from public.job_invitations
    where job_id = '30000000-0000-0000-0000-000000000007'
      and instructor_id = '00000000-0000-0000-0000-000000000006'
  ) then
    raise exception 'FAIL: VOG-gate of uitnodiging is onjuist';
  end if;
  if not exists (
      select 1 from public.chats
      where job_id = '30000000-0000-0000-0000-000000000007'
        and instructor_id = '00000000-0000-0000-0000-000000000004'
    )
    or not exists (
      select 1 from public.chat_messages m
      join public.chats c on c.id = m.chat_id
      where c.job_id = '30000000-0000-0000-0000-000000000007'
        and c.instructor_id = '00000000-0000-0000-0000-000000000004'
        and m.system_event = 'invitation_sent'
    ) then
    raise exception 'FAIL: bestaande notificatie/chat/system-message-flow ontbreekt';
  end if;

  select * into v_result from public.invite_connected_instructors(
    '30000000-0000-0000-0000-000000000007'
  );
  if v_result.invited_count <> 0 or v_result.skipped_count <> 3 then
    raise exception 'FAIL: herhaalde bulk-uitnodiging gaf dubbele uitnodiging';
  end if;

  begin
    perform public.invite_connected_instructors(
      '30000000-0000-0000-0000-000000000008'
    );
    raise exception 'FAIL: vreemde opdracht kon poule uitnodigen';
  exception when others then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;
  begin
    perform public.invite_connected_instructors(
      '30000000-0000-0000-0000-000000000001'
    );
    raise exception 'FAIL: niet-open opdracht kon poule uitnodigen';
  exception when others then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;
end $$;

-- Een organisatiebrede blokkade moet als fout terugkomen en mag niet als
-- "overgeslagen" worden verstopt.
reset role;
update public.subscriptions
set status = 'cancelled',
    trial_ends_at = now() - interval '1 day',
    current_period_end = now() - interval '1 day',
    grace_until = null
where location_id = '20000000-0000-0000-0000-000000000001';

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);
select set_config('request.jwt.claim.email', 'sportschool@test.nl', false);
do $bulk$
begin
  begin
    perform public.invite_connected_instructors(
      '30000000-0000-0000-0000-000000000007'
    );
    raise exception 'FAIL: inactief vestigingsabonnement werd door bulkuitnodiging genegeerd';
  exception when others then
    if sqlerrm like 'FAIL:%' then raise; end if;
    if sqlerrm <> 'Het abonnement voor deze vestiging is niet actief.' then
      raise exception 'FAIL: verkeerde bulkfout bij inactief abonnement: %', sqlerrm;
    end if;
  end;
end $bulk$;

reset role;
update public.subscriptions
set status = 'trial',
    trial_ends_at = now() + interval '30 days',
    current_period_end = null,
    grace_until = null
where location_id = '20000000-0000-0000-0000-000000000001';

-- De instructeur ziet alleen de normale uitnodiging, precies één keer.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000004', false);
select set_config('request.jwt.claim.email', 'poule-geldig@test.nl', false);
do $$
begin
  if (select count(*) from public.notifications
      where user_id = auth.uid()
        and notification_type = 'invitation_received') <> 1 then
    raise exception 'FAIL: bulk gaf geen of dubbele uitnodigingsmelding';
  end if;
end $$;

-- Elke demo heeft eigen organisatie en eigen instructeur. Verwijderen van die
-- organisatie ruimt de connecties via de bestaande cascade op.
reset role;
insert into public.demo_sessions (id) values
  ('d0000000-0000-0000-0000-000000000001'),
  ('d0000000-0000-0000-0000-000000000002');
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000008', 'demo-a-org@test.nl',
   '{"role":"organization","full_name":"Demo A School"}'),
  ('00000000-0000-0000-0000-00000000000a', 'demo-a-instructeur@test.nl',
   '{"role":"instructor","full_name":"Demo A Instructeur"}'),
  ('00000000-0000-0000-0000-00000000000b', 'demo-b-org@test.nl',
   '{"role":"organization","full_name":"Demo B School"}'),
  ('00000000-0000-0000-0000-00000000000c', 'demo-b-instructeur@test.nl',
   '{"role":"instructor","full_name":"Demo B Instructeur"}');
update public.profiles set demo_session_id = 'd0000000-0000-0000-0000-000000000001'
where id in ('00000000-0000-0000-0000-000000000008',
             '00000000-0000-0000-0000-00000000000a');
update public.profiles set demo_session_id = 'd0000000-0000-0000-0000-000000000002'
where id in ('00000000-0000-0000-0000-00000000000b',
             '00000000-0000-0000-0000-00000000000c');
insert into public.instructor_profiles (user_id) values
  ('00000000-0000-0000-0000-00000000000a'),
  ('00000000-0000-0000-0000-00000000000c');
insert into public.organizations
  (id, name, org_type, created_by, contact_name, contact_email, contact_phone,
   demo_session_id)
values
  ('10000000-0000-0000-0000-00000000000a', 'Demo A', 'gym',
   '00000000-0000-0000-0000-000000000008',
   'Demo A', 'demo-a@test.nl', '0301234567',
   'd0000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-00000000000b', 'Demo B', 'gym',
   '00000000-0000-0000-0000-00000000000b',
   'Demo B', 'demo-b@test.nl', '0301234568',
   'd0000000-0000-0000-0000-000000000002');
insert into public.organization_members (organization_id, user_id, member_role)
values
  ('10000000-0000-0000-0000-00000000000a',
   '00000000-0000-0000-0000-000000000008', 'owner'),
  ('10000000-0000-0000-0000-00000000000b',
   '00000000-0000-0000-0000-00000000000b', 'owner');

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000008', false);
select set_config('request.jwt.claim.email', 'demo-a-org@test.nl', false);
select public.set_instructor_connection(
  '10000000-0000-0000-0000-00000000000a',
  '00000000-0000-0000-0000-00000000000a', true
);
do $$
begin
  if (select count(*) from public.organization_instructor_connections
      where organization_id = '10000000-0000-0000-0000-00000000000a') <> 1 then
    raise exception 'FAIL: demo A kon eigen poule niet vullen';
  end if;
  begin
    perform public.set_instructor_connection(
      '10000000-0000-0000-0000-00000000000a',
      '00000000-0000-0000-0000-00000000000c', true
    );
    raise exception 'FAIL: demo A kon instructeur uit demo B opslaan';
  exception when others then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
select set_config('request.jwt.claim.email', 'demo-b-org@test.nl', false);
do $$
begin
  if exists (select 1 from public.organization_instructor_connections) then
    raise exception 'FAIL: demo B ziet de poule van demo A';
  end if;
end $$;
reset role;
delete from public.organizations
where id = '10000000-0000-0000-0000-00000000000a';
do $$
begin
  if exists (select 1 from public.organization_instructor_connections
             where organization_id = '10000000-0000-0000-0000-00000000000a') then
    raise exception 'FAIL: demo cleanup liet connecties achter';
  end if;
end $$;

-- Interne SECURITY DEFINER-helpers en muterende RPC's zijn niet voor anon.
reset role;
do $$
begin
  if has_function_privilege('anon', 'public.internal_notify(uuid,text,text,text,text)', 'EXECUTE') then
    raise exception 'FAIL: anon kan interne notificatiehelper uitvoeren';
  end if;
  if has_function_privilege('anon', 'public.apply_to_job(uuid,text,text,uuid[])', 'EXECUTE') then
    raise exception 'FAIL: anon kan apply_to_job uitvoeren';
  end if;
  if not has_function_privilege('authenticated', 'public.apply_to_job(uuid,text,text,uuid[])', 'EXECUTE') then
    raise exception 'FAIL: authenticated mist execute op apply_to_job';
  end if;
  if has_function_privilege('anon', 'public.set_instructor_connection(uuid,uuid,boolean)', 'EXECUTE')
    or has_function_privilege('anon', 'public.invite_connected_instructors(uuid,text)', 'EXECUTE') then
    raise exception 'FAIL: anon kan private poule-RPC uitvoeren';
  end if;
  if not has_function_privilege('authenticated', 'public.set_instructor_connection(uuid,uuid,boolean)', 'EXECUTE')
    or not has_function_privilege('authenticated', 'public.invite_connected_instructors(uuid,text)', 'EXECUTE') then
    raise exception 'FAIL: authenticated mist private poule-RPC';
  end if;
  if has_table_privilege('anon', 'public.organization_instructor_connections', 'SELECT')
    or has_table_privilege('anon', 'public.organization_instructor_connections', 'INSERT')
    or has_table_privilege('anon', 'public.organization_instructor_connections', 'DELETE') then
    raise exception 'FAIL: anon heeft toegang tot private poule';
  end if;
  if (select prosecdef from pg_proc
      where oid = 'public.set_instructor_connection(uuid,uuid,boolean)'::regprocedure)
    or (select prosecdef from pg_proc
      where oid = 'public.invite_connected_instructors(uuid,text)'::regprocedure) then
    raise exception 'FAIL: private poule-RPC is geen SECURITY INVOKER';
  end if;
end $$;

-- Regressie: publieke SECURITY DEFINER-functies mogen niet rechtstreeks door
-- anon worden uitgevoerd en moeten een vastgezette, lege search_path hebben.
reset role;
do $rpc_audit$
begin
  if exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prosecdef
      and has_function_privilege('anon', p.oid, 'EXECUTE')
  ) then
    raise exception 'FAIL: publieke SECURITY DEFINER-RPC toegankelijk voor anon';
  end if;
  if exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prosecdef
      and not (coalesce(p.proconfig, ARRAY[]::text[]) @> ARRAY['search_path=""'])
  ) then
    raise exception 'FAIL: SECURITY DEFINER zonder vastgezette lege search_path';
  end if;
end $rpc_audit$;

-- Een gewone instructeur mag niet via de rechtstreeks uitvoerbare admin-RPC's
-- gegevens zien of betalingsstatussen aanpassen.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
do $rpc_audit$
begin
  if exists (select 1 from public.admin_list_profiles()) then
    raise exception 'FAIL: niet-admin ziet profielen via admin-RPC';
  end if;
  -- Profile updates mogen geen self-promotion naar de adminrol toelaten.
  begin
    update public.profiles
    set role = 'admin'
    where id = '00000000-0000-0000-0000-00000000000a';
  exception when insufficient_privilege then
    null; -- RLS hoort de verboden UPDATE te weigeren.
  end;
  if exists (
    select 1 from public.profiles
    where id = '00000000-0000-0000-0000-00000000000a'
      and role = 'admin'
  ) then
    raise exception 'FAIL: instructeur kan zichzelf tot admin promoveren';
  end if;
  begin
    perform public.admin_set_subscription_status(
      '00000000-0000-0000-0000-000000000001', 'active', null
    );
    raise exception 'FAIL: niet-admin mag abonnementsstatus aanpassen';
  exception when others then
    if sqlerrm like 'FAIL:%' then raise; end if;
    if sqlerrm not like '%Alleen admins%' then
      raise exception 'FAIL: admin-RPC weigerde om onverwachte reden: %', sqlerrm;
    end if;
  end;
end $rpc_audit$;

reset role;
-- Direct status RPCs disclose only the caller's review status and the intended
-- organization candidate eligibility. Workflow tests above still exercise VOG,
-- mandatory reviews, invitations, confirmations and instructor replacements.
create function pg_temp.expect_status_denied(rpc text, target uuid)
returns void language plpgsql security invoker set search_path='' as $$
begin
  execute format('select public.%I($1)',rpc) using target;
  raise exception 'FAIL: % disclosed unauthorized status',rpc;
exception when insufficient_privilege then null;
end;
$$;
grant execute on function pg_temp.expect_status_denied(text,uuid) to authenticated;
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
do $$ begin
  if not public.has_valid_vog(auth.uid()) then raise exception 'FAIL: own VOG check changed'; end if;
  perform public.has_pending_review(auth.uid());
end $$;
select pg_temp.expect_status_denied('has_valid_vog','00000000-0000-0000-0000-000000000003');
select pg_temp.expect_status_denied('has_pending_review','00000000-0000-0000-0000-000000000003');
select pg_temp.expect_status_denied('has_valid_vog','00000000-0000-0000-0000-00000000000c');

select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
do $$ begin
  if not public.has_valid_vog('00000000-0000-0000-0000-000000000003') then
    raise exception 'FAIL: organization lost candidate VOG eligibility';
  end if;
  perform public.has_pending_review(auth.uid());
end $$;
select pg_temp.expect_status_denied('has_pending_review','00000000-0000-0000-0000-000000000003');
select pg_temp.expect_status_denied('has_valid_vog','00000000-0000-0000-0000-00000000000c');
select pg_temp.expect_status_denied('has_valid_vog',null);

select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false);
do $$ begin
  if public.has_valid_vog('00000000-0000-0000-0000-00000000000c') then
    raise exception 'FAIL: missing demo VOG became valid';
  end if;
end $$;
select pg_temp.expect_status_denied('has_valid_vog','00000000-0000-0000-0000-00000000000a');
select pg_temp.expect_status_denied('has_valid_vog','00000000-0000-0000-0000-000000000001');
select pg_temp.expect_status_denied('has_pending_review','00000000-0000-0000-0000-00000000000c');
reset role;
update public.organization_members set state='removed'
where user_id='00000000-0000-0000-0000-00000000000b';
set role authenticated;
select pg_temp.expect_status_denied('has_valid_vog','00000000-0000-0000-0000-00000000000c');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000009',false);
do $$ begin
  if not public.has_valid_vog('00000000-0000-0000-0000-000000000003') then
    raise exception 'FAIL: admin lost document eligibility check';
  end if;
  perform public.has_pending_review('00000000-0000-0000-0000-000000000003');
end $$;
select set_config('request.jwt.claim.sub','',false);
select pg_temp.expect_status_denied('has_valid_vog','00000000-0000-0000-0000-000000000003');
select pg_temp.expect_status_denied('has_pending_review','00000000-0000-0000-0000-000000000003');
reset role;
do $$ begin
  if has_function_privilege('authenticated','private.has_valid_vog(uuid)','execute')
    or has_function_privilege('authenticated','private.has_pending_review(uuid)','execute')
    or has_function_privilege('anon','private.has_valid_vog(uuid)','execute')
    or has_function_privilege('anon','private.has_pending_review(uuid)','execute') then
    raise exception 'FAIL: internal status check callable directly';
  end if;
end $$;
-- Authorization must reject before unrelated job status/document gates. Capture
-- real fixture IDs as postgres so an RLS-hidden NULL cannot make this test pass.
insert into public.document_uploads
  (user_id,doc_type,storage_path,original_filename,status,expires_at)
values ('00000000-0000-0000-0000-00000000000c','vog',
        'tests/demo-b-vog.pdf','demo-b-vog.pdf','approved',current_date+365);
create temp table rpc_targets as
select (select id from public.job_applications
        where job_id='30000000-0000-0000-0000-000000000006' limit 1) as application,
       (select id from public.chats
        where job_id='30000000-0000-0000-0000-000000000006' limit 1) as chat;
grant select on rpc_targets to authenticated;
do $$ begin
  if exists (select 1 from rpc_targets where application is null or chat is null) then
    raise exception 'FAIL: missing workflow authorization fixtures';
  end if;
end $$;
create function pg_temp.expect_rpc_denied(statement text, expected_message text)
returns void language plpgsql security invoker set search_path='' as $$
begin
  execute statement;
  raise exception 'FAIL: unauthorized workflow mutation succeeded';
exception when others then
  if sqlerrm <> expected_message then
    raise exception 'FAIL: expected authorization refusal %, got %',expected_message,sqlerrm;
  end if;
end;
$$;
grant execute on function pg_temp.expect_rpc_denied(text,text) to authenticated;
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000007',false);
do $$ begin
  if public.demo_scope_matches(null) is distinct from true
    or public.demo_scope_matches('d0000000-0000-0000-0000-000000000002') is distinct from false then
    raise exception 'FAIL: production scope comparison is not strict boolean';
  end if;
end $$;
select pg_temp.expect_rpc_denied(
  $$select public.invite_instructor('30000000-0000-0000-0000-000000000007','00000000-0000-0000-0000-000000000004')$$,
  'Opdracht niet gevonden of geen toegang.');
select pg_temp.expect_rpc_denied(
  $$select public.complete_job('30000000-0000-0000-0000-000000000006')$$,
  'Geen toegang tot deze opdracht.');
select pg_temp.expect_rpc_denied(format('select public.select_candidate(%L::uuid)',application),
  'Geen toegang tot deze opdracht.') from rpc_targets;
select pg_temp.expect_rpc_denied(format('select public.send_chat_message(%L::uuid,%L)',chat,'Unauthorized'),
  'Je bent geen deelnemer van deze chat.') from rpc_targets;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',false);
select pg_temp.expect_rpc_denied(
  $$select public.confirm_job('30000000-0000-0000-0000-000000000001')$$,
  'Er staat geen bevestiging voor jou klaar bij deze opdracht.');
select pg_temp.expect_rpc_denied(
  $$select public.propose_replacement('30000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000003')$$,
  'Alleen de bevestigde instructeur kan een vervanger voorstellen.');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000c',false);
do $$ begin
  if public.demo_scope_matches(null) is distinct from false
    or public.demo_scope_matches('d0000000-0000-0000-0000-000000000001') is distinct from false
    or public.demo_scope_matches('d0000000-0000-0000-0000-000000000002') is distinct from true then
    raise exception 'FAIL: demo scope comparison is not strict boolean';
  end if;
end $$;
select pg_temp.expect_rpc_denied(
  $$select public.apply_to_job('30000000-0000-0000-0000-000000000007')$$,
  'Deze opdracht staat niet (meer) open voor reacties.');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false);
select pg_temp.expect_rpc_denied(
  $$select public.invite_instructor('30000000-0000-0000-0000-000000000007','00000000-0000-0000-0000-00000000000c')$$,
  'Opdracht niet gevonden of geen toegang.');
select pg_temp.expect_rpc_denied(format('select public.send_chat_message(%L::uuid,%L)',chat,'Cross-demo'),
  'Je bent geen deelnemer van deze chat.') from rpc_targets;
reset role;
select 'ALLE SMOKETESTS GESLAAGD' as resultaat;
