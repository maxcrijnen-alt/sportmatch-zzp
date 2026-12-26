-- Connections and the pool become two steps.
--
-- Until now one row in organization_instructor_connections meant "in the
-- pool". From now on a row is a connection: the instructor is listed first in
-- the default candidate order. in_pool says whether the connection also
-- receives the invitations sent to the pool.
--
-- Both stay one-sided and private: only members of the organization can read
-- them, and nothing is sent to the instructor.
--
-- The default is true on purpose. Every existing row keeps its place in the
-- pool, and the app version that is live before this release (which only knows
-- set_instructor_connection) keeps working unchanged.
alter table public.organization_instructor_connections
  add column in_pool boolean not null default true;

-- Only this column can be updated; organization, instructor and creator are fixed.
grant update (in_pool) on public.organization_instructor_connections to authenticated;

create policy "organisatie wijzigt eigen private poule"
  on public.organization_instructor_connections
  for update to authenticated
  using (
    exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'organization'
    )
    and private.is_org_member(organization_id)
    and private.organization_in_demo_scope(organization_id)
    and private.profile_in_demo_scope(instructor_id)
  )
  with check (
    exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'organization'
    )
    and private.is_org_member(organization_id)
    and private.organization_in_demo_scope(organization_id)
    and private.profile_in_demo_scope(instructor_id)
  );

-- ---------------------------------------------------------------------------
-- change_instructor_connection
--
--   connect      make a connection; a pool member stays in the pool
--   pool         put someone in the pool (and connect if needed)
--   unpool       take someone out of the pool, keep the connection
--   disconnect   remove the connection, and with it the pool membership
--
-- Every action can be repeated safely: a double tap or a stale tab never
-- undoes something else. Returns the state after the action.
-- ---------------------------------------------------------------------------
create function public.change_instructor_connection(
  p_organization uuid,
  p_instructor uuid,
  p_action text
)
returns table (is_connected boolean, in_pool boolean)
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if auth.uid() is null
    or p_organization is null
    or p_instructor is null
    or not exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'organization'
    )
    or not private.is_org_member(p_organization)
    or not private.organization_in_demo_scope(p_organization)
  then
    raise exception 'Geen toegang tot deze organisatie.';
  end if;

  if p_action is null or p_action not in ('connect', 'pool', 'unpool', 'disconnect') then
    raise exception 'Onbekende actie.';
  end if;

  if not exists (
    select 1
    from public.instructor_profiles ip
    join public.profiles p on p.id = ip.user_id
    where ip.user_id = p_instructor
      and p.role = 'instructor'
      and private.profile_in_demo_scope(ip.user_id)
  ) then
    raise exception 'Instructeur niet gevonden.';
  end if;

  if p_action = 'connect' then
    insert into public.organization_instructor_connections
      (organization_id, instructor_id, created_by, in_pool)
    values (p_organization, p_instructor, auth.uid(), false)
    on conflict (organization_id, instructor_id) do nothing;
  elsif p_action = 'pool' then
    insert into public.organization_instructor_connections as c
      (organization_id, instructor_id, created_by, in_pool)
    values (p_organization, p_instructor, auth.uid(), true)
    on conflict (organization_id, instructor_id) do update set in_pool = true;
  elsif p_action = 'unpool' then
    update public.organization_instructor_connections c
    set in_pool = false
    where c.organization_id = p_organization
      and c.instructor_id = p_instructor;
  else
    delete from public.organization_instructor_connections c
    where c.organization_id = p_organization
      and c.instructor_id = p_instructor;
  end if;

  return query
  select c.instructor_id is not null, coalesce(c.in_pool, false)
  from (select 1) one
  left join public.organization_instructor_connections c
    on c.organization_id = p_organization
    and c.instructor_id = p_instructor;
end;
$$;

revoke all on function public.change_instructor_connection(uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.change_instructor_connection(uuid, uuid, text)
  to authenticated;

-- Same signature and meaning as before (in or out of the pool), for the app
-- version that is live until this release and for a rollback to it.
create or replace function public.set_instructor_connection(
  p_organization uuid,
  p_instructor uuid,
  p_connected boolean
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_connected is null then
    raise exception 'Geen toegang tot deze organisatie.';
  end if;
  perform public.change_instructor_connection(
    p_organization, p_instructor,
    case when p_connected then 'pool' else 'disconnect' end
  );
  return p_connected;
end;
$$;

-- Unchanged except that only connections in the pool are invited.
create or replace function public.invite_connected_instructors(
  p_job uuid,
  p_message text default ''
)
returns table (invited_count integer, skipped_count integer)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_job public.jobs;
  v_instructor uuid;
begin
  if auth.uid() is null or not exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'organization'
  ) then
    raise exception 'Geen toegang tot deze opdracht.';
  end if;

  select * into v_job from public.jobs where id = p_job;
  if v_job.id is null
    or not private.is_org_member(v_job.organization_id)
    or not private.organization_in_demo_scope(v_job.organization_id)
    or not public.demo_scope_matches(v_job.demo_session_id)
  then
    raise exception 'Opdracht niet gevonden of geen toegang.';
  end if;
  if v_job.status <> 'open' then
    raise exception 'Alleen open opdrachten kunnen uitnodigingen versturen.';
  end if;

  invited_count := 0;
  skipped_count := 0;

  -- Organisatiebrede blokkades horen als echte fout terug te komen. Als deze
  -- checks alleen binnen invite_instructor zouden falen, zou de bulkloop ze
  -- ten onrechte als een overgeslagen instructeur kunnen tellen.
  if public.has_pending_review(auth.uid()) then
    raise exception 'Je hebt nog een beoordeling openstaan. Rond die eerst af.';
  end if;
  if not private.location_has_access(v_job.location_id) then
    raise exception 'Het abonnement voor deze vestiging is niet actief.';
  end if;

  for v_instructor in
    select c.instructor_id
    from public.organization_instructor_connections c
    where c.organization_id = v_job.organization_id
      and c.in_pool
    order by c.created_at, c.id
  loop
    if exists (
      select 1 from public.job_invitations i
      where i.job_id = p_job and i.instructor_id = v_instructor
    ) or exists (
      select 1 from public.job_applications a
      where a.job_id = p_job and a.instructor_id = v_instructor
    ) or exists (
      select 1 from public.job_confirmations c
      where c.job_id = p_job and c.instructor_id = v_instructor
    ) or exists (
      select 1 from public.job_segment_confirmations c
      where c.job_id = p_job and c.instructor_id = v_instructor
    ) then
      skipped_count := skipped_count + 1;
      continue;
    end if;

    if not public.has_valid_vog(v_instructor) then
      skipped_count := skipped_count + 1;
      continue;
    end if;

    begin
      perform public.invite_instructor(p_job, v_instructor, coalesce(p_message, ''));
      invited_count := invited_count + 1;
    exception
      when unique_violation then
        -- Een gelijktijdig aangemaakte uitnodiging telt als veilig overgeslagen.
        skipped_count := skipped_count + 1;
    end;
  end loop;

  return next;
end;
$$;

-- ---------------------------------------------------------------------------
-- search_organization_candidates: extra result column is_connected, relation
-- 'connected', and connections first in the default order ('match'). Audience,
-- candidate set, privacy and every other rule are those of 20261226181000. A
-- new result column requires recreating the function.
-- ---------------------------------------------------------------------------
drop function public.search_organization_candidates(
  uuid, uuid, uuid, text, uuid, uuid, text, numeric, integer, integer, text,
  integer, boolean, boolean, text, integer, integer
);
create function public.search_organization_candidates(
  p_organization uuid,
  p_location uuid default null,
  p_job uuid default null,
  p_query text default null,
  p_sport uuid default null,
  p_lesson_type uuid default null,
  p_availability text default null,
  p_min_rating numeric default null,
  p_min_experience integer default null,
  p_max_distance integer default null,
  p_relation text default null,
  p_min_reliability integer default null,
  p_include_unrated boolean default false,
  p_only_matching boolean default false,
  p_sort text default 'match',
  p_limit integer default 20,
  p_offset integer default 0
)
returns table (
  user_id uuid,
  full_name text,
  avatar_url text,
  city_name text,
  years_experience integer,
  sport_ids uuid[],
  lesson_type_ids uuid[],
  has_valid_vog boolean,
  avg_rating numeric,
  review_count bigint,
  completed_count bigint,
  reliability_score numeric,
  in_pool boolean,
  is_connected boolean,
  worked_before boolean,
  pending_application_job_id uuid,
  invited_pending boolean,
  action_job_id uuid,
  applied_to_action_job boolean,
  invited_to_action_job boolean,
  match_job_id uuid,
  match_score integer,
  availability text,
  can_invite boolean,
  distance_km numeric,
  total_count bigint,
  page_offset integer
)
language plpgsql
stable
security definer
set search_path = ''
set jit = off
set enable_nestloop = off
as $$
#variable_conflict use_column
declare
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_sort text := coalesce(p_sort, 'match');
  v_query text := nullif(btrim(coalesce(p_query, '')), '');
  v_pattern text;
  v_job_location uuid;
  v_demo_session uuid;
  v_pending_review boolean;
  v_today date := (now() at time zone 'Europe/Amsterdam')::date;
begin
  if auth.uid() is null
     or not exists (
       select 1 from public.profiles me
       where me.id = auth.uid() and me.role = 'organization'
     )
     or not private.is_org_member(p_organization)
     or not private.organization_in_demo_scope(p_organization) then
    raise exception using errcode = '42501',
      message = 'Geen toegang tot de kandidaten van deze organisatie.';
  end if;

  if p_location is not null and not exists (
    select 1 from public.organization_locations l
    where l.id = p_location and l.organization_id = p_organization
  ) then
    raise exception using errcode = '42501',
      message = 'Vestiging niet gevonden of geen toegang.';
  end if;

  if p_job is not null then
    select j.location_id into v_job_location
    from public.jobs j
    where j.id = p_job
      and j.organization_id = p_organization
      and j.status = 'open'
      and (p_location is null or j.location_id = p_location);
    if v_job_location is null then
      raise exception using errcode = '42501',
        message = 'Opdracht niet gevonden of geen toegang.';
    end if;
  end if;

  if v_sort not in ('match', 'rating', 'reliability', 'experience', 'distance') then
    raise exception using errcode = '22023', message = 'Onbekende sortering.';
  end if;
  if p_availability is not null
     and p_availability not in ('available', 'unknown', 'unavailable') then
    raise exception using errcode = '22023', message = 'Onbekende beschikbaarheid.';
  end if;
  if p_availability is not null and p_job is null then
    raise exception using errcode = '22023',
      message = 'Kies een opdracht om op beschikbaarheid te filteren.';
  end if;
  if p_relation is not null
     and p_relation not in ('connected', 'pool', 'worked', 'applied', 'invited') then
    raise exception using errcode = '22023', message = 'Onbekende relatie.';
  end if;
  if (p_min_rating is not null and (p_min_rating < 1 or p_min_rating > 5))
     or (p_min_experience is not null and (p_min_experience < 0 or p_min_experience > 60))
     or (p_max_distance is not null and (p_max_distance < 1 or p_max_distance > 250))
     or (p_min_reliability is not null and (p_min_reliability < 0 or p_min_reliability > 100))
     or char_length(coalesce(v_query, '')) > 100 then
    raise exception using errcode = '22023', message = 'Ongeldige filterwaarde.';
  end if;

  if v_query is not null then
    v_pattern := '%' || replace(replace(replace(v_query, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  -- The caller has the organization role, so demo_scope_matches reduces to
  -- comparing against the caller's own demo session (NULL for production).
  v_demo_session := public.current_demo_session_id();

  -- Blocks every invitation by this caller, like invite_instructor.
  v_pending_review := private.has_pending_review(auth.uid());

  -- CTEs are MATERIALIZED on purpose: each is evaluated exactly once, also
  -- when row estimates are poor. The planner has no statistics on them, so
  -- nested loops are discouraged (function setting) in favour of hash joins.
  return query
  with
  org_locations as materialized (
    select l.id, c.lat, c.lng
    from public.organization_locations l
    left join public.cities c on c.id = l.city_id
    where l.organization_id = p_organization
  ),
  -- Distance reference: the selected job, else the selected location, else
  -- the nearest location of the organization.
  reference_points as materialized (
    select ol.lat, ol.lng
    from org_locations ol
    where ol.lat is not null and ol.lng is not null
      and case
        when v_job_location is not null then ol.id = v_job_location
        when p_location is not null then ol.id = p_location
        else true
      end
  ),
  open_jobs as materialized (
    select j.id, j.sport_id, j.lesson_type_id, j.starts_on, j.start_time, j.end_time,
           extract(dow from j.starts_on)::smallint as weekday,
           ol.lat, ol.lng,
           private.location_has_access(j.location_id) as location_active,
           coalesce((
             select array_agg(distinct r.qualification_id)
             from public.job_requirements r
             where r.job_id = j.id
           ), '{}'::uuid[]) as requirements
    from public.jobs j
    join org_locations ol on ol.id = j.location_id
    where j.organization_id = p_organization
      and j.status = 'open'
      and (p_job is null or j.id = p_job)
      and (p_location is null or j.location_id = p_location)
  ),
  -- Every remaining lesson; a series always keeps the weekday of starts_on.
  target_dates as materialized (
    select oj.id as job_id, d.on_date
    from open_jobs oj
    cross join lateral private.remaining_dates(oj.id, oj.end_time) d
  ),
  target_jobs as materialized (
    select oj.*, td.dates
    from open_jobs oj
    join (
      select t.job_id, array_agg(t.on_date) as dates from target_dates t group by t.job_id
    ) td on td.job_id = oj.id
  ),
  scoped_org_jobs as materialized (
    select j.id, j.status
    from public.jobs j
    where j.organization_id = p_organization
      and (p_location is null or j.location_id = p_location)
  ),
  -- Pool members are connections too; (organization, instructor) is unique.
  connections as materialized (
    select c.instructor_id as uid, c.in_pool
    from public.organization_instructor_connections c
    where c.organization_id = p_organization
  ),
  worked as materialized (
    select jc.instructor_id as uid
    from public.job_confirmations jc
    join scoped_org_jobs j on j.id = jc.job_id and j.status = 'completed'
    where jc.confirmed_at is not null
    union
    select sc.instructor_id
    from public.job_segment_confirmations sc
    join scoped_org_jobs j on j.id = sc.job_id and j.status = 'completed'
    where sc.confirmed_at is not null and sc.cancelled_at is null
  ),
  pending_applications as materialized (
    select distinct on (a.instructor_id) a.instructor_id as uid, a.job_id
    from public.job_applications a
    join scoped_org_jobs j on j.id = a.job_id
    where a.status = 'pending'
      and (p_job is null or a.job_id = p_job)
    order by a.instructor_id, a.created_at desc, a.job_id
  ),
  pending_invitations as materialized (
    select distinct i.instructor_id as uid
    from public.job_invitations i
    join scoped_org_jobs j on j.id = i.job_id and j.status = 'open'
    where i.status = 'pending'
      and (p_job is null or i.job_id = p_job)
  ),
  -- Mirrors private.has_valid_vog (scope is applied in `instructors`).
  vog_users as materialized (
    select distinct d.user_id as uid
    from public.document_uploads d
    where d.doc_type = 'vog'
      and d.status = 'approved'
      and (d.expires_at is null or d.expires_at >= v_today)
  ),
  -- Mirrors public.instructor_has_access.
  access_users as materialized (
    select s.instructor_id as uid
    from public.subscriptions s
    where s.instructor_id is not null and public.subscription_grants_access(s)
  ),
  -- Mirrors public.instructor_public_stats.
  confirmed_jobs as materialized (
    select jc.instructor_id as uid, jc.job_id
    from public.job_confirmations jc
    where jc.confirmed_at is not null
    union
    select sc.instructor_id, sc.job_id
    from public.job_segment_confirmations sc
    where sc.confirmed_at is not null and sc.cancelled_at is null
  ),
  job_stats as materialized (
    select cj.uid,
           count(*) as confirmed,
           count(*) filter (where j.status = 'completed') as completed
    from confirmed_jobs cj
    left join public.jobs j on j.id = cj.job_id
    group by cj.uid
  ),
  cancellation_stats as materialized (
    select ca.cancelled_by as uid, count(*) as n
    from public.cancellations ca
    where ca.side = 'instructor'
    group by ca.cancelled_by
  ),
  no_show_stats as materialized (
    select ns.instructor_id as uid, count(*) as n
    from public.no_show_records ns
    group by ns.instructor_id
  ),
  review_stats as materialized (
    select r.reviewee_id as uid,
           avg(r.rating)::numeric(3, 2) as avg_rating,
           count(*) as n
    from public.reviews r
    where r.released_at is not null
    group by r.reviewee_id
  ),
  sport_links as materialized (
    select s.user_id as uid, array_agg(s.sport_id order by s.sport_id) as ids
    from public.instructor_sports s
    group by s.user_id
  ),
  lesson_links as materialized (
    select t.user_id as uid, array_agg(t.lesson_type_id order by t.lesson_type_id) as ids
    from public.instructor_lesson_types t
    group by t.user_id
  ),
  qualification_links as materialized (
    select q.user_id as uid, array_agg(q.qualification_id) as ids
    from public.instructor_qualifications q
    group by q.user_id
  ),
  ruled_users as materialized (
    select distinct r.user_id as uid from public.availability_rules r
  ),
  -- Every in-scope instructor exactly once.
  base as materialized (
    select p.id as uid,
           p.full_name as name,
           p.avatar_url as avatar,
           p.onboarding_completed,
           coalesce(nullif(btrim(p.custom_city), ''), city.name) as city,
           city.lat, city.lng,
           ip.years_experience as years,
           ip.travel_distance_km as travel_km,
           ip.work_experience,
           ip.hourly_rate_cents,
           (vog.uid is not null) as vog,
           (access.uid is not null) as has_access,
           (conn.uid is not null) as is_connected,
           coalesce(conn.in_pool, false) as is_pool,
           (worked.uid is not null) as is_worked,
           pa.job_id as pending_job,
           (pi.uid is not null) as is_invited,
           coalesce(rs.n, 0) as reviews,
           rs.avg_rating as rating,
           coalesce(js.completed, 0) as completed,
           case
             when coalesce(js.confirmed, 0) = 0 then null
             else round(
               greatest(0, least(100,
                 (js.completed::numeric / js.confirmed) * 55
                 + coalesce(rs.avg_rating / 5, 0.7) * 45
                 - coalesce(nss.n, 0) * 15
                 - coalesce(cs.n, 0) * 5
               )), 0)
           end as reliability,
           coalesce(sl.ids, '{}'::uuid[]) as sports,
           coalesce(ll.ids, '{}'::uuid[]) as lesson_types,
           coalesce(ql.ids, '{}'::uuid[]) as qualifications,
           (ru.uid is not null) as has_rules
    from public.profiles p
    join public.instructor_profiles ip on ip.user_id = p.id
    left join public.cities city on city.id = p.city_id
    left join vog_users vog on vog.uid = p.id
    left join access_users access on access.uid = p.id
    left join connections conn on conn.uid = p.id
    left join worked on worked.uid = p.id
    left join pending_applications pa on pa.uid = p.id
    left join pending_invitations pi on pi.uid = p.id
    left join job_stats js on js.uid = p.id
    left join cancellation_stats cs on cs.uid = p.id
    left join no_show_stats nss on nss.uid = p.id
    left join review_stats rs on rs.uid = p.id
    left join sport_links sl on sl.uid = p.id
    left join lesson_links ll on ll.uid = p.id
    left join qualification_links ql on ql.uid = p.id
    left join ruled_users ru on ru.uid = p.id
    where p.role = 'instructor'
      and p.demo_session_id is not distinct from v_demo_session
  ),
  universe as materialized (
    select b.*
    from base b
    where (b.vog and b.has_access) or b.is_connected or b.is_worked or b.pending_job is not null or b.is_invited
  ),
  -- Mirrors public.instructor_has_schedule_conflict(user, job, start, end)
  -- for every open target job, including every lesson of recurring bookings.
  bookings as materialized (
    select jc.instructor_id as uid, j.id as job_id, j.starts_on, j.start_time, j.end_time
    from public.job_confirmations jc
    join public.jobs j on j.id = jc.job_id and j.status = 'confirmed'
    where jc.confirmed_at is not null
    union all
    select sc.instructor_id, j.id, j.starts_on, seg.start_time, seg.end_time
    from public.job_segment_confirmations sc
    join public.job_segments seg on seg.id = sc.segment_id
    join public.jobs j on j.id = sc.job_id and j.status in ('open', 'confirmed', 'closed')
    where sc.confirmed_at is not null and sc.cancelled_at is null
  ),
  booked_dates as materialized (
    select b.job_id, array_agg(d.on_date) as dates
    from (
      select distinct job_id from bookings
      where starts_on <= (select max(on_date) from target_dates)
    ) b
    cross join lateral private.job_dates(b.job_id) d
    group by b.job_id
  ),
  busy as materialized (
    select distinct b.uid, tj.id as job_id
    from target_jobs tj
    join bookings b
      on b.job_id <> tj.id
     and b.start_time < tj.end_time
     and b.end_time > tj.start_time
    join booked_dates bd on bd.job_id = b.job_id and bd.dates && tj.dates
  ),
  exceptions as materialized (
    select e.user_id as uid, td.job_id,
           bool_or(not e.is_available) as absent,
           count(*) filter (where e.is_available) as present
    from target_dates td
    join public.availability_exceptions e on e.on_date = td.on_date
    group by e.user_id, td.job_id
  ),
  -- Every candidate against every open target job.
  job_fit as materialized (
    select u.uid, tj.id as job_id, tj.starts_on,
           (
             tj.sport_id = any (u.sports)
             and (
               tj.lesson_type_id is null
               or cardinality(u.lesson_types) = 0
               or tj.lesson_type_id = any (u.lesson_types)
             )
             and tj.requirements <@ u.qualifications
           ) as eligible,
           (tj.lesson_type_id is not null and tj.lesson_type_id = any (u.lesson_types)) as has_lesson,
           cardinality(tj.requirements) as requirement_count,
           case
             when u.lat is null or u.lng is null or tj.lat is null or tj.lng is null then null
             else round(public.distance_km(u.lat, u.lng, tj.lat, tj.lng)::numeric, 1)
           end as km,
           case
             when not u.has_access then 'unavailable'
             when e.absent then 'unavailable'
             when b.uid is not null then 'unavailable'
             when e.present = cardinality(tj.dates) then 'available'
             when u.has_rules and exists (
               select 1 from public.availability_rules r
               where r.user_id = u.uid
                 and r.weekday = tj.weekday
                 and r.start_time <= tj.start_time
                 and r.end_time >= tj.end_time
             ) then 'available'
             when u.has_rules then 'unavailable'
             else 'unknown'
           end as availability,
           (u.vog and u.has_access and b.uid is null
             and tj.location_active and not v_pending_review) as invitable
    from universe u
    cross join target_jobs tj
    left join exceptions e on e.uid = u.uid and e.job_id = tj.id
    left join busy b on b.uid = u.uid and b.job_id = tj.id
  ),
  -- Pre-existing hard criteria (sport, lesson type when the instructor lists
  -- any, required qualifications, travel radius when the distance is known,
  -- not unavailable) and the pre-existing score. Unknown distance and
  -- availability score neutrally; instructors without reviews get a fixed
  -- neutral review component instead of zero.
  best as materialized (
    select distinct on (f.uid) f.uid, f.job_id, f.availability, f.invitable,
           round(
             25
             + case when f.has_lesson then 15 else 8 end
             + case when f.requirement_count > 0 then 15 else 8 end
             + case
                 when f.km is null then 6
                 else greatest(0, 15 - (f.km / u.travel_km) * 15)
               end
             + least(u.years, 10)
             + (case when u.onboarding_completed then 4 else 0 end)
             + (case when u.avatar is not null then 2 else 0 end)
             + (case when char_length(btrim(u.work_experience)) >= 40 then 2 else 0 end)
             + (case when u.hourly_rate_cents is not null then 2 else 0 end)
             + case when f.availability = 'available' then 8 else 4 end
             + case
                 when u.reviews = 0 then 8
                 else least(10, (u.rating / 5) * 10)
               end
           )::integer as score
    from job_fit f
    join universe u on u.uid = f.uid
    where f.eligible
      and (f.km is null or f.km <= u.travel_km)
      and f.availability <> 'unavailable'
    order by f.uid, f.invitable desc, score desc, f.starts_on, f.job_id
  ),
  evaluated as materialized (
    select u.*,
           dist.km as distance,
           best.job_id as best_job,
           best.score as best_score,
           case when p_job is not null then selected.availability
                else best.availability end as availability_status,
           coalesce(case when p_job is not null then selected.invitable
                         else best.invitable end, false) as invitable,
           coalesce(p_job, best.job_id) as action_job
    from universe u
    left join lateral (
      select min(round(public.distance_km(u.lat, u.lng, rp.lat, rp.lng)::numeric, 1)) as km
      from reference_points rp
      where u.lat is not null and u.lng is not null
    ) dist on true
    left join best on best.uid = u.uid
    left join job_fit selected
      on p_job is not null and selected.uid = u.uid and selected.job_id = p_job
  ),
  filtered as (
    select s.*
    from evaluated s
    where (v_pattern is null or s.name ilike v_pattern)
      and (p_sport is null or p_sport = any (s.sports))
      and (p_lesson_type is null or p_lesson_type = any (s.lesson_types))
      and (p_availability is null or s.availability_status = p_availability)
      and (
        p_min_rating is null
        or (s.reviews > 0 and s.rating >= p_min_rating)
        or (p_include_unrated and s.reviews = 0)
      )
      and (p_min_experience is null or s.years >= p_min_experience)
      and (p_max_distance is null or (s.distance is not null and s.distance <= p_max_distance))
      and (
        p_relation is null
        or (p_relation = 'connected' and s.is_connected)
        or (p_relation = 'pool' and s.is_pool)
        or (p_relation = 'worked' and s.is_worked)
        or (p_relation = 'applied' and s.pending_job is not null)
        or (p_relation = 'invited' and s.is_invited)
      )
      and (
        p_min_reliability is null
        or s.reliability >= p_min_reliability
        or (p_include_unrated and s.reliability is null)
      )
      and (not coalesce(p_only_matching, false) or s.best_job is not null)
  ),
  -- Deterministic total order. The default order starts with the connections;
  -- an explicitly chosen order is followed as is. Then the chosen key (unknown values last, never as
  -- zero), then name, then id as the unique tie-breaker for stable paging.
  ranked as (
    select f.*,
           row_number() over (
             order by
               case when v_sort = 'match' then f.is_connected end desc,
               case when v_sort = 'match' then f.best_score end desc nulls last,
               case when v_sort = 'match' then (f.reviews = 0) end desc,
               case when v_sort = 'rating' then f.rating end desc nulls last,
               case when v_sort = 'rating' then f.reviews end desc,
               case when v_sort = 'reliability' then f.reliability end desc nulls last,
               case when v_sort = 'experience' then f.years end desc,
               case when v_sort = 'distance' then f.distance end asc nulls last,
               lower(f.name) asc,
               f.uid asc
           ) as rank_position,
           count(*) over () as total
    from filtered f
  ),
  paged as (
    select r.*,
           least(v_offset, greatest(((r.total - 1) / v_limit) * v_limit, 0))::integer
             as effective_offset
    from ranked r
  )
  select pg.uid, pg.name, pg.avatar, pg.city, pg.years,
         pg.sports, pg.lesson_types, pg.vog,
         pg.rating, pg.reviews::bigint, pg.completed::bigint, pg.reliability,
         pg.is_pool, pg.is_connected, pg.is_worked, pg.pending_job, pg.is_invited,
         pg.action_job,
         own.applied, own.invited,
         pg.best_job, pg.best_score, pg.availability_status,
         pg.invitable and not own.applied and not own.invited, pg.distance,
         pg.total::bigint, pg.effective_offset
  from paged pg
  cross join lateral (
    select exists (
             select 1 from public.job_applications a
             where a.job_id = pg.action_job and a.instructor_id = pg.uid
           ) as applied,
           exists (
             select 1 from public.job_invitations i
             where i.job_id = pg.action_job and i.instructor_id = pg.uid
           ) as invited
  ) own
  where pg.rank_position > pg.effective_offset
    and pg.rank_position <= pg.effective_offset + v_limit
  order by pg.rank_position;
end;
$$;

revoke all on function public.search_organization_candidates(
  uuid, uuid, uuid, text, uuid, uuid, text, numeric, integer, integer, text,
  integer, boolean, boolean, text, integer, integer
) from public, anon;
grant execute on function public.search_organization_candidates(
  uuid, uuid, uuid, text, uuid, uuid, text, numeric, integer, integer, text,
  integer, boolean, boolean, text, integer, integer
) to authenticated;

-- organization_applicant_summaries: extra result column is_connected, further
-- identical to 20261226182000.
drop function public.organization_applicant_summaries(uuid, uuid[]);
create function public.organization_applicant_summaries(
  p_organization uuid,
  p_instructors uuid[]
)
returns table (
  user_id uuid,
  full_name text,
  avatar_url text,
  avg_rating numeric,
  review_count bigint,
  completed_count bigint,
  reliability_score numeric,
  in_pool boolean,
  is_connected boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_demo_session uuid;
begin
  if auth.uid() is null
     or not exists (
       select 1 from public.profiles me
       where me.id = auth.uid() and me.role = 'organization'
     )
     or not private.is_org_member(p_organization)
     or not private.organization_in_demo_scope(p_organization) then
    raise exception using errcode = '42501',
      message = 'Geen toegang tot de kandidaten van deze organisatie.';
  end if;

  if p_instructors is null or coalesce(cardinality(p_instructors), 0) > 100 then
    raise exception using errcode = '22023',
      message = 'Vraag samenvattingen op voor maximaal 100 instructeurs tegelijk.';
  end if;

  -- Organization role: demo_scope_matches reduces to the caller's session.
  v_demo_session := public.current_demo_session_id();

  return query
  with requested as materialized (
    select distinct id as uid from unnest(p_instructors) as id where id is not null
  ),
  applicants as materialized (
    select p.id as uid, p.full_name as name, p.avatar_url as avatar
    from requested r
    join public.profiles p on p.id = r.uid
    where p.role = 'instructor'
      and p.demo_session_id is not distinct from v_demo_session
      and exists (
        select 1
        from public.job_applications a
        join public.jobs j on j.id = a.job_id
        where a.instructor_id = p.id
          and a.status = 'pending'
          and j.organization_id = p_organization
      )
  ),
  stats as materialized (
    select * from private.instructor_stats(array(select ap.uid from applicants ap))
  )
  select ap.uid, ap.name, ap.avatar,
         st.avg_rating, st.review_count, st.completed_count, st.reliability_score,
         coalesce(conn.in_pool, false),
         conn.instructor_id is not null
  from applicants ap
  left join public.organization_instructor_connections conn
    on conn.organization_id = p_organization and conn.instructor_id = ap.uid
  left join stats st on st.user_id = ap.uid
  order by ap.uid;
end;
$$;

revoke all on function public.organization_applicant_summaries(uuid, uuid[])
  from public, anon;
grant execute on function public.organization_applicant_summaries(uuid, uuid[])
  to authenticated;
