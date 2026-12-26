-- Only synthetic actors in the isolated migration test database.
\set ON_ERROR_STOP on
begin;
create function pg_temp.pilot_id(label text) returns uuid language sql immutable
as $$ select md5('sportmatch-pilot-20261212-'||label)::uuid $$;
create function pg_temp.check_pilot(condition boolean, label text) returns void language plpgsql
as $$ begin if condition is not true then raise exception 'FAIL: %',label; end if; end $$;
grant execute on function pg_temp.pilot_id(text), pg_temp.check_pilot(boolean,text) to authenticated;

insert into auth.users(id,email,raw_user_meta_data)
select pg_temp.pilot_id(label), label||'@pilot.test', jsonb_build_object('role',role,'full_name',label)
from (values ('school','organization'),('other','organization'),('new','instructor'),
  ('available','instructor'),('no-vog','instructor')) actors(label,role);
insert into public.instructor_profiles(user_id,hourly_rate_cents)
select pg_temp.pilot_id(label),4500 from (values ('new'),('available'),('no-vog')) actors(label);
insert into public.instructor_sports(user_id,sport_id)
select pg_temp.pilot_id(label), (select id from public.sports where slug='fitness')
from (values ('new'),('available'),('no-vog')) actors(label);
insert into public.document_uploads(user_id,doc_type,storage_path,original_filename,status)
select pg_temp.pilot_id(label),'vog','tests/pilot/'||label||'.pdf','synthetic.pdf','approved'
from (values ('new'),('available')) actors(label);
insert into public.organizations(id,name,org_type,created_by)
values(pg_temp.pilot_id('org'),'Synthetic','gym',pg_temp.pilot_id('school'));
insert into public.organization_members(organization_id,user_id,member_role)
values(pg_temp.pilot_id('org'),pg_temp.pilot_id('school'),'owner');
insert into public.organization_locations(id,organization_id,name,city_id)
values(pg_temp.pilot_id('loc'),pg_temp.pilot_id('org'),'Synthetic',(select id from public.cities where name='Utrecht'));
insert into public.jobs(id,organization_id,location_id,created_by,job_type,sport_id,title,starts_on,start_time,end_time,pay_type,pay_hourly_rate_cents)
select pg_temp.pilot_id(label),pg_temp.pilot_id('org'),pg_temp.pilot_id('loc'),pg_temp.pilot_id('school'),
  kind::public.job_type,(select id from public.sports where slug='fitness'),label,current_date+days,'10:00','11:00','hourly',5000
from (values ('series','recurring',10),('later','one_time',24),('expired','one_time',-1),('outside','one_time',38)) f(label,kind,days);
insert into public.job_recurrence_rules(job_id,interval_weeks,ends_on,occurrence_count)
values(pg_temp.pilot_id('series'),2,current_date+24,8);
insert into public.availability_rules(user_id,weekday,start_time,end_time)
values(pg_temp.pilot_id('available'),extract(dow from current_date+10),'09:00','12:00');
insert into public.demo_sessions(id) values(pg_temp.pilot_id('demo'));
update public.profiles set demo_session_id=pg_temp.pilot_id('demo') where id=pg_temp.pilot_id('new');
set local role authenticated;
select set_config('request.jwt.claim.sub',pg_temp.pilot_id('school')::text,true);
select pg_temp.check_pilot(jsonb_array_length(public.job_suggestions(pg_temp.pilot_id('series')))=1,'demo candidate excluded');
do $$ begin
  perform public.invite_instructor(pg_temp.pilot_id('series'),pg_temp.pilot_id('new'));
  raise exception 'FAIL: cross-scope invitation succeeded';
exception when sqlstate 'SM001' then null; end $$;
reset role;
update public.profiles set demo_session_id=null where id=pg_temp.pilot_id('new');
select pg_temp.check_pilot(not has_function_privilege('anon','public.job_suggestions(uuid)','execute')
  and not has_function_privilege('authenticated','private.job_dates(uuid)','execute'),'no anonymous or internal RPC');
select pg_temp.check_pilot((select count(*)=2 from private.job_dates(pg_temp.pilot_id('series'))),'inclusive recurrence end');

set local role authenticated;
select set_config('request.jwt.claim.sub',pg_temp.pilot_id('other')::text,true);
select pg_temp.check_pilot(public.job_suggestions(pg_temp.pilot_id('series'))='[]'::jsonb,'non-member blocked');
select set_config('request.jwt.claim.sub',pg_temp.pilot_id('school')::text,true);
select pg_temp.check_pilot(jsonb_array_length(matches)=2
  and matches->0->>'user_id'=pg_temp.pilot_id('available')::text
  and matches->0->'available'='true'::jsonb and matches->1->'available'='null'::jsonb
  and matches->1->'reliability'='null'::jsonb and matches->1->'nearby'='null'::jsonb
  and matches->1->'rate_fits'='true'::jsonb and matches->1->'qualified'='null'::jsonb
  and not ((matches->0) ?| array['note','birth_date','email','kvk_number','btw_number','phone']),
  'eligibility, unknowns, no reviews, ranking and minimisation')
from (select public.job_suggestions(pg_temp.pilot_id('series')) matches offset 0) m;
select pg_temp.check_pilot(public.job_suggestions(pg_temp.pilot_id('expired'))='[]'::jsonb,'expired suggestions');
do $$ begin
  perform public.invite_instructor(pg_temp.pilot_id('expired'),pg_temp.pilot_id('new'));
  raise exception 'FAIL: expired invitation succeeded';
exception when others then if sqlerrm <> 'Deze opdracht is al afgelopen.' then raise; end if; end $$;
select set_config('request.jwt.claim.sub',pg_temp.pilot_id('new')::text,true);
select pg_temp.check_pilot((select count(*)=1 from public.job_recurrence_rules where job_id=pg_temp.pilot_id('series')),'series visible before applying');
do $$ begin
  perform public.apply_to_job(pg_temp.pilot_id('expired'));
  raise exception 'FAIL: expired application succeeded';
exception when others then if sqlerrm <> 'Deze opdracht staat niet meer open voor reacties.' then raise; end if; end $$;
reset role;
insert into public.availability_exceptions(user_id,on_date,is_available,note)
values(pg_temp.pilot_id('available'),current_date+24,false,'private test note');
select set_config('request.jwt.claim.sub',pg_temp.pilot_id('school')::text,true);
set local role authenticated;
select pg_temp.check_pilot(matches->1->'available'='false'::jsonb and matches::text not like '%private test note%',
  'date exception takes precedence and notes stay private')
from (select public.job_suggestions(pg_temp.pilot_id('series')) matches offset 0) m;
reset role;
insert into public.job_segments(id,job_id,position,start_time,end_time)
values(pg_temp.pilot_id('segment'),pg_temp.pilot_id('series'),1,'10:00','10:30');
insert into public.job_applications(id,job_id,instructor_id)
values(pg_temp.pilot_id('application'),pg_temp.pilot_id('series'),pg_temp.pilot_id('new'));
insert into public.job_segment_confirmations(job_id,segment_id,application_id,instructor_id,organization_agreed_by,confirmed_at)
values(pg_temp.pilot_id('series'),pg_temp.pilot_id('segment'),pg_temp.pilot_id('application'),
  pg_temp.pilot_id('new'),pg_temp.pilot_id('school'),now());
select pg_temp.check_pilot(public.instructor_has_schedule_conflict(pg_temp.pilot_id('new'),pg_temp.pilot_id('later'),'09:45','10:15')
  and not public.instructor_has_schedule_conflict(pg_temp.pilot_id('new'),pg_temp.pilot_id('later'),'10:30','11:00')
  and not public.instructor_has_schedule_conflict(pg_temp.pilot_id('new'),pg_temp.pilot_id('outside'),'10:00','11:00'),
  'partial coverage, adjacent slots and ended recurrence');
set local role authenticated;
select pg_temp.check_pilot(not has_column_privilege('authenticated','public.availability_exceptions','note','select')
  and not exists(select from public.my_availability_exceptions()),'notes inaccessible to school');
select set_config('request.jwt.claim.sub',pg_temp.pilot_id('available')::text,true);
select public.save_my_unavailability(current_date+24,'updated');
select pg_temp.check_pilot((select count(*)=1 and bool_and(note='updated') from public.my_availability_exceptions()),'owner reads own update');
select set_config('request.jwt.claim.sub',pg_temp.pilot_id('new')::text,true);
select pg_temp.check_pilot(not exists(select from public.my_availability_exceptions()),'notes inaccessible to peer');
reset role;
rollback;
\echo 'PILOT WORKFLOW TESTS PASSED'
