-- Connections next to the pool: repeatable actions, the RPC of the previous
-- app version, pool-only invitations, order, and isolation between
-- organizations, the instructor and demos. Synthetic fixtures inside one
-- rolled-back transaction; never execute test files against production.
\set ON_ERROR_STOP on
begin;

create function pg_temp.cp(label text) returns uuid language sql immutable
as $$ select md5('connections-and-pool-' || label)::uuid $$;
create function pg_temp.check(condition boolean, label text) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if condition is distinct from true then raise exception 'FAIL: %', label; end if;
end $$;
create function pg_temp.act_as(label text) returns void
language sql security invoker set search_path = '' as $$
  select set_config('request.jwt.claim.sub', pg_temp.cp(label)::text, false);
$$;
create function pg_temp.refused(statement text, expected text) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  execute statement;
  raise exception 'FAIL: statement was accepted: %', statement;
exception when others then
  if sqlerrm like 'FAIL:%' then raise; end if;
  if position(expected in sqlerrm) = 0 then
    raise exception 'FAIL: expected "%", got "%"', expected, sqlerrm;
  end if;
end $$;
-- Runs one action on org A and returns 'connected,in_pool'.
create function pg_temp.act(p_action text, p_label text default 'anna') returns text
language sql security invoker set search_path = '' as $$
  select r.is_connected::text || ',' || r.in_pool::text
  from public.change_instructor_connection(pg_temp.cp('org_a'), pg_temp.cp(p_label), p_action) r;
$$;
grant execute on function pg_temp.cp(text), pg_temp.check(boolean, text), pg_temp.act_as(text),
  pg_temp.refused(text, text), pg_temp.act(text, text) to authenticated;

insert into public.demo_sessions (id) values (pg_temp.cp('demo'));
insert into auth.users (id, email, raw_user_meta_data)
select pg_temp.cp(label), label || '@connections.test',
       jsonb_build_object('role', role, 'full_name', name)
from (values
  ('owner', 'organization', 'Owner A'), ('invited_member', 'organization', 'Invited member'),
  ('owner_b', 'organization', 'Owner B'), ('demo_owner', 'organization', 'Demo owner'),
  ('anna', 'instructor', 'Verbinding Anna'), ('bram', 'instructor', 'Verbinding Bram'),
  ('cato', 'instructor', 'Verbinding Cato'), ('demo_instr', 'instructor', 'Verbinding Demo')
) f(label, role, name);
update public.profiles set demo_session_id = pg_temp.cp('demo')
where id in (pg_temp.cp('demo_owner'), pg_temp.cp('demo_instr'));
insert into public.instructor_profiles (user_id, years_experience, travel_distance_km)
values (pg_temp.cp('anna'), 1, 30), (pg_temp.cp('bram'), 5, 30),
       (pg_temp.cp('cato'), 9, 30), (pg_temp.cp('demo_instr'), 5, 30);
insert into public.instructor_sports (user_id, sport_id)
select pg_temp.cp(l), (select id from public.sports where slug = 'fitness')
from unnest(array['anna', 'bram', 'cato', 'demo_instr']) l;
insert into public.document_uploads (user_id, doc_type, storage_path, original_filename, status, expires_at)
select pg_temp.cp(l), 'vog', 'tests/connections/' || l || '.pdf', 'synthetic.pdf', 'approved', current_date + 365
from unnest(array['anna', 'bram', 'cato', 'demo_instr']) l;
select pg_temp.act_as('owner');
insert into public.organizations (id, name, org_type, created_by, demo_session_id)
values (pg_temp.cp('org_a'), 'Connections A', 'gym', pg_temp.cp('owner'), null),
       (pg_temp.cp('org_b'), 'Connections B', 'gym', pg_temp.cp('owner_b'), null),
       (pg_temp.cp('org_demo'), 'Connections Demo', 'gym', pg_temp.cp('demo_owner'), pg_temp.cp('demo'));
insert into public.organization_members (organization_id, user_id, member_role, state)
values (pg_temp.cp('org_a'), pg_temp.cp('owner'), 'owner', 'active'),
       (pg_temp.cp('org_a'), pg_temp.cp('invited_member'), 'planner', 'invited'),
       (pg_temp.cp('org_b'), pg_temp.cp('owner_b'), 'owner', 'active'),
       (pg_temp.cp('org_demo'), pg_temp.cp('demo_owner'), 'owner', 'active');
insert into public.organization_locations (id, organization_id, name, city_id)
values (pg_temp.cp('loc_a'), pg_temp.cp('org_a'), 'A', (select id from public.cities where name = 'Utrecht'));
insert into public.jobs (id, organization_id, location_id, created_by, job_type, sport_id,
                         title, starts_on, start_time, end_time, pay_type, pay_hourly_rate_cents, status)
values (pg_temp.cp('job'), pg_temp.cp('org_a'), pg_temp.cp('loc_a'), pg_temp.cp('owner'), 'one_time',
        (select id from public.sports where slug = 'fitness'), 'Pool job',
        date '2030-06-05', '10:00', '11:00', 'hourly', 4500, 'open');

-- Rows written without the new column (like every row that existed before the
-- migration) are pool members.
insert into public.organization_instructor_connections (organization_id, instructor_id, created_by)
values (pg_temp.cp('org_a'), pg_temp.cp('anna'), pg_temp.cp('owner'));
select pg_temp.check((select in_pool from public.organization_instructor_connections
                      where organization_id = pg_temp.cp('org_a')), 'existing connection lost its place in the pool');
delete from public.organization_instructor_connections where organization_id = pg_temp.cp('org_a');

-- API surface
do $$
declare v_fn regprocedure := 'public.change_instructor_connection(uuid,uuid,text)';
begin
  perform pg_temp.check(not has_function_privilege('anon', v_fn, 'EXECUTE')
    and has_function_privilege('authenticated', v_fn, 'EXECUTE'), 'grants');
  perform pg_temp.check((select not prosecdef and proconfig @> array['search_path=""'] from pg_proc where oid = v_fn),
    'must be SECURITY INVOKER with an empty search_path');
  perform pg_temp.check(not has_table_privilege('anon', 'public.organization_instructor_connections', 'UPDATE')
    and not has_any_column_privilege('anon', 'public.organization_instructor_connections', 'UPDATE'), 'anon can update');
  perform pg_temp.check(
    has_column_privilege('authenticated', 'public.organization_instructor_connections', 'in_pool', 'UPDATE')
    and not has_column_privilege('authenticated', 'public.organization_instructor_connections', 'instructor_id', 'UPDATE')
    and not has_column_privilege('authenticated', 'public.organization_instructor_connections', 'organization_id', 'UPDATE')
    and not has_column_privilege('authenticated', 'public.organization_instructor_connections', 'created_by', 'UPDATE'),
    'more than in_pool can be updated');
end $$;

set role authenticated;
select pg_temp.act_as('owner');

-- Every action repeated: the second call changes nothing.
do $$
declare v_step text[];
begin
  foreach v_step slice 1 in array array[
    ['unpool', 'false,false'], ['disconnect', 'false,false'],
    ['connect', 'true,false'], ['connect', 'true,false'],
    ['pool', 'true,true'], ['pool', 'true,true'],
    ['connect', 'true,true'],  -- a stale "connect" keeps the pool membership
    ['unpool', 'true,false'], ['unpool', 'true,false'],
    ['disconnect', 'false,false'], ['disconnect', 'false,false'],
    ['pool', 'true,true'], ['disconnect', 'false,false']
  ] loop
    perform pg_temp.check(pg_temp.act(v_step[1]) = v_step[2], format('%s should give %s', v_step[1], v_step[2]));
    perform pg_temp.check((select count(*) from public.organization_instructor_connections)
      = (v_step[2] like 'true%')::integer, 'number of rows after ' || v_step[1]);
  end loop;
end $$;
select pg_temp.refused($$select pg_temp.act('everything')$$, 'Onbekende actie');
select pg_temp.refused($$select pg_temp.act(null)$$, 'Onbekende actie');
select pg_temp.refused($$select pg_temp.act('connect', 'owner_b')$$, 'Instructeur niet gevonden');
select pg_temp.refused($$select pg_temp.act('connect', 'demo_instr')$$, 'Instructeur niet gevonden');

-- The previous app version: "add to pool" also lifts a plain connection.
select pg_temp.act('connect');
select public.set_instructor_connection(pg_temp.cp('org_a'), pg_temp.cp('anna'), true);
select pg_temp.check((select in_pool from public.organization_instructor_connections), 'old RPC does not add to the pool');
select public.set_instructor_connection(pg_temp.cp('org_a'), pg_temp.cp('anna'), false);
select pg_temp.check(not exists (select 1 from public.organization_instructor_connections), 'old RPC does not remove');

-- Anna is a connection, Bram is in the pool, Cato is neither.
select pg_temp.act('connect'), pg_temp.act('pool', 'bram');
do $$
declare v_result record;
begin
  perform pg_temp.check(
    (select array_agg(full_name || ':' || is_connected || ':' || in_pool order by ordinality)
     from public.search_organization_candidates(pg_temp.cp('org_a'), p_query => 'Verbinding') with ordinality)
      = array['Verbinding Bram:true:true', 'Verbinding Anna:true:false', 'Verbinding Cato:false:false'],
    'connections first, then best match');
  perform pg_temp.check(
    (select array_agg(full_name order by ordinality)
     from public.search_organization_candidates(pg_temp.cp('org_a'), p_query => 'Verbinding', p_sort => 'experience') with ordinality)
      = array['Verbinding Cato', 'Verbinding Bram', 'Verbinding Anna'], 'a chosen order must be followed as is');
  perform pg_temp.check(
    (select array_agg(full_name order by full_name)
     from public.search_organization_candidates(pg_temp.cp('org_a'), p_relation => 'connected'))
      = array['Verbinding Anna', 'Verbinding Bram'], 'connected filter');
  perform pg_temp.check(
    (select array_agg(full_name) from public.search_organization_candidates(pg_temp.cp('org_a'), p_relation => 'pool'))
      = array['Verbinding Bram'], 'pool filter');

  perform pg_temp.check(not exists (select 1 from public.job_invitations where job_id = pg_temp.cp('job')),
    'connecting sent an invitation');
  select * into v_result from public.invite_connected_instructors(pg_temp.cp('job'));
  perform pg_temp.check(v_result.invited_count = 1 and v_result.skipped_count = 0, 'pool invitation count');
  perform pg_temp.check((select array_agg(instructor_id) from public.job_invitations where job_id = pg_temp.cp('job'))
    = array[pg_temp.cp('bram')], 'only the pool may be invited');
end $$;

-- Nobody else: another organization, a member who did not accept yet, the
-- instructor and a demo organization.
do $$
declare
  v_who text;
  v_rows integer;
begin
  foreach v_who in array array['owner_b', 'invited_member', 'anna', 'bram', 'demo_owner'] loop
    perform pg_temp.act_as(v_who);
    perform pg_temp.check(not exists (select 1 from public.organization_instructor_connections), v_who || ' reads connections');
    update public.organization_instructor_connections set in_pool = false;
    get diagnostics v_rows = row_count;
    perform pg_temp.check(v_rows = 0, v_who || ' updates connections');
    perform pg_temp.refused($q$select pg_temp.act('connect')$q$, 'Geen toegang');
    perform pg_temp.refused($q$select pg_temp.act('disconnect')$q$, 'Geen toegang');
  end loop;
end $$;
select pg_temp.act_as('owner_b');
select pg_temp.check(not exists (
  select 1 from public.search_organization_candidates(pg_temp.cp('org_b'), p_query => 'Verbinding')
  where is_connected or in_pool), 'another organization sees who is connected');

-- The instructor hears nothing about a connection or the pool.
reset role;
select pg_temp.check(not exists (
  select 1 from public.notifications
  where user_id in (pg_temp.cp('anna'), pg_temp.cp('cato'))
     or (user_id = pg_temp.cp('bram') and (title || body) ~* '(poule|connectie)')), 'instructor was told');
rollback;
select 'CONNECTIONS AND POOL TESTS GESLAAGD' as resultaat;
