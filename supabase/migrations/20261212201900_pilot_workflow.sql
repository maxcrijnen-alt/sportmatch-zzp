-- Match occurrenceDates() in src/lib/jobs/schedule.ts. Use local calendar days
-- rather than adding elapsed hours across Amsterdam DST changes.
create function private.job_dates(target uuid)
returns table (on_date date)
language sql stable set search_path = '' as $$
  select j.starts_on + n * 7 * coalesce(r.interval_weeks,1)
  from public.jobs j
  left join public.job_recurrence_rules r on r.job_id = j.id
  cross join lateral generate_series(0, case when r.job_id is null then 0
    else least(coalesce(r.occurrence_count,104),104) - 1 end) n
  where j.id = target and (r.ends_on is null or
    j.starts_on + n * 7 * r.interval_weeks <= r.ends_on);
$$;
revoke all on function private.job_dates(uuid) from public, anon, authenticated;

-- Open series must be visible to prospective candidates before applying.
create policy "herhaling van zichtbare open opdrachten" on public.job_recurrence_rules
for select to authenticated using (exists (
  select 1 from public.jobs j where j.id = job_id and j.status = 'open'
    and public.demo_scope_matches(j.demo_session_id)
));

create function private.remaining_dates(target uuid, finishes time)
returns table (on_date date)
language sql stable set search_path = '' as $$
  select d.on_date from private.job_dates(target) d
  where d.on_date + finishes > (statement_timestamp() at time zone 'Europe/Amsterdam');
$$;
revoke all on function private.remaining_dates(uuid,time) from public, anon, authenticated;

create or replace function public.instructor_has_schedule_conflict(
  target_user uuid, target_job uuid, target_start time, target_end time
) returns boolean language sql stable security definer set search_path = '' set jit = off as $$
  with bookings as (
    select j.id
    from public.job_confirmations c join public.jobs j on j.id = c.job_id
    where c.instructor_id = target_user and c.confirmed_at is not null
      and j.id <> target_job and j.status = 'confirmed'
      and j.start_time < target_end and j.end_time > target_start
    union all
    select j.id
    from public.job_segment_confirmations c
    join public.job_segments s on s.id = c.segment_id
    join public.jobs j on j.id = c.job_id
    where c.instructor_id = target_user and c.confirmed_at is not null
      and c.cancelled_at is null and j.id <> target_job
      and j.status in ('open','confirmed','closed')
      and s.start_time < target_end and s.end_time > target_start
  )
  select exists (
    select 1 from bookings b
    cross join lateral private.job_dates(b.id) booked
    join private.remaining_dates(target_job,target_end) wanted using (on_date)
  );
$$;

-- The existing RPCs lock one job. Serialise the final write across *different*
-- jobs too. The check after the lock gets a fresh READ COMMITTED snapshot.
create function private.guard_booking() returns trigger
language plpgsql volatile security definer set search_path = '' as $$
declare
  starts time;
  finishes time;
begin
  if tg_table_name = 'job_segment_confirmations' then
    select s.start_time,s.end_time into starts,finishes
      from public.job_segments s where s.id = new.segment_id and s.job_id = new.job_id;
  else
    select j.start_time,j.end_time into starts,finishes from public.jobs j where j.id = new.job_id;
  end if;
  if not exists (select from private.remaining_dates(new.job_id,finishes)) then
    raise exception 'Deze les is al afgelopen.';
  end if;
  if new.confirmed_at is not null then
    perform pg_advisory_xact_lock(hashtextextended(new.instructor_id::text, 713));
    if public.instructor_has_schedule_conflict(new.instructor_id,new.job_id,starts,finishes) then
      raise exception 'Deze les overlapt met een andere bevestigde opdracht in je agenda.';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.guard_booking() from public, anon, authenticated;
create trigger guard_whole_booking before insert or update of confirmed_at, instructor_id
  on public.job_confirmations for each row when (current_setting('role') = 'authenticated')
  execute function private.guard_booking();
create trigger guard_segment_booking before insert or update of confirmed_at, instructor_id
  on public.job_segment_confirmations for each row when (current_setting('role') = 'authenticated')
  execute function private.guard_booking();

-- An application can race with closing, confirming or inviting. Lock the job
-- before inserting so a stale request cannot create an orphan notification.
create function private.guard_application() returns trigger
language plpgsql security definer set search_path = '' as $$
declare j public.jobs;
begin
  select * into j from public.jobs where id = new.job_id for update;
  if j.status is distinct from 'open' or not exists (
    select from private.remaining_dates(j.id,j.end_time)
  ) then raise exception 'Deze opdracht staat niet meer open voor reacties.'; end if;
  return new;
end;
$$;
revoke all on function private.guard_application() from public, anon, authenticated;
create trigger guard_open_application before insert on public.job_applications
  for each row when (current_setting('role') = 'authenticated') execute function private.guard_application();

-- Ordinary PostgREST table writes cannot impersonate the state transitions in
-- the audited definer RPCs. Keep the existing administrator close operation.
create function private.guard_job_edits() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if current_user <> 'authenticated' then return new; end if;
  if private.is_admin() then return new; end if;
  if tg_op = 'INSERT' then
    if new.status <> 'open' then
      raise exception using errcode='42501', message='Plaats een opdracht met de status open.';
    end if;
  elsif new.status <> old.status or new.created_by <> old.created_by or new.id <> old.id
      or (new.organization_id,new.location_id) is distinct from (old.organization_id,old.location_id)
      or old.status <> 'open'
      or exists (select from public.job_applications where job_id=old.id)
      or exists (select from public.job_invitations where job_id=old.id)
      or exists (select from public.lesson_replacement_jobs where job_id=old.id) then
    raise exception using errcode='42501', message='Gebruik de opdrachtworkflow om deze opdracht te wijzigen.';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_job_edits() from public, anon, authenticated;
create trigger protect_job_edits before insert or update on public.jobs
  for each row execute function private.guard_job_edits();

-- Conditions also live in child tables. Serialise direct edits with the
-- invitation and response RPCs, including edits to the recurrence itself.
create function private.guard_job_conditions() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  target uuid := case when tg_op='DELETE' then old.job_id else new.job_id end;
  job_status public.job_status;
begin
  if current_user = 'authenticated' then
    if not private.is_admin() then
      select status into job_status from public.jobs where id=target for update;
      if job_status is distinct from 'open'
        or (tg_op='UPDATE' and old.job_id <> new.job_id)
        or exists (select from public.job_applications where job_id=target)
        or exists (select from public.job_invitations where job_id=target)
        or exists (select from public.lesson_replacement_jobs where job_id=target) then
        raise exception using errcode='42501', message='De opdrachtvoorwaarden liggen al vast.';
      end if;
    end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function private.guard_job_conditions() from public, anon, authenticated;
create trigger protect_job_series before insert or update or delete on public.job_recurrence_rules
  for each row execute function private.guard_job_conditions();
create trigger protect_job_segments before insert or update or delete on public.job_segments
  for each row execute function private.guard_job_conditions();
create trigger protect_job_requirements before insert or update or delete on public.job_requirements
  for each row execute function private.guard_job_conditions();


-- Invitation RPCs share the same lock order (job, then invitation). Bulk
-- invitations still count duplicates and ineligible candidates as skipped.
CREATE OR REPLACE FUNCTION public.invite_instructor(p_job uuid, p_instructor uuid, p_message text DEFAULT ''::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_job public.jobs;
  v_invitation uuid;
  v_chat uuid;
begin
  select * into v_job from public.jobs where id = p_job for update;
  if v_job.id is null or not private.can_manage_agenda(v_job.organization_id)
     or not public.demo_scope_matches(v_job.demo_session_id) then
    raise exception 'Opdracht niet gevonden of geen toegang.';
  end if;
  if v_job.status <> 'open' then
    raise exception 'Alleen open opdrachten kunnen uitnodigingen versturen.';
  end if;
  if private.has_pending_review(auth.uid()) then
    raise exception 'Je hebt nog een beoordeling openstaan. Rond die eerst af.';
  end if;
  if not private.profile_in_demo_scope(p_instructor) or not exists (
    select from public.instructor_profiles where user_id=p_instructor
  ) then
    raise exception using errcode='SM001', message='Deze instructeur kan niet meer worden uitgenodigd voor deze opdracht.';
  end if;
  if not private.has_valid_vog(p_instructor) then
    raise exception 'Deze instructeur heeft nog geen goedgekeurde, geldige VOG en kan niet worden uitgenodigd.';
  end if;
  if not public.location_has_access(v_job.location_id) then
    raise exception 'Het abonnement voor deze vestiging is niet actief.';
  end if;
  if not exists (select from private.remaining_dates(p_job,v_job.end_time)) then
    raise exception 'Deze opdracht is al afgelopen.';
  end if;
  if exists (select from public.job_applications where job_id=p_job and instructor_id=p_instructor)
    or exists (select from public.job_invitations where job_id=p_job and instructor_id=p_instructor)
    or exists (select from public.job_confirmations where job_id=p_job and instructor_id=p_instructor)
    or exists (select from public.job_segment_confirmations where job_id=p_job and instructor_id=p_instructor)
    or not public.instructor_has_access(p_instructor)
    or public.instructor_has_schedule_conflict(p_instructor,p_job,v_job.start_time,v_job.end_time)
  then
    raise exception using errcode='SM001', message='Deze instructeur kan niet meer worden uitgenodigd voor deze opdracht.';
  end if;
  insert into public.job_invitations (job_id, instructor_id, invited_by, message)
  values (p_job, p_instructor, auth.uid(), coalesce(p_message, ''))
  returning id into v_invitation;
  v_chat := public.internal_ensure_chat(p_job, p_instructor);
  perform public.internal_system_message(
    v_chat, 'invitation_sent', 'De organisatie heeft een uitnodiging gestuurd voor "' || v_job.title || '".'
  );
  perform public.internal_notify(
    p_instructor, 'invitation_received', 'Uitnodiging: ' || v_job.title,
    'Een organisatie nodigt je uit voor deze opdracht.', '/opdrachten/' || p_job
  );
  return v_invitation;
end;
$function$;

CREATE OR REPLACE FUNCTION public.invite_connected_instructors(p_job uuid, p_message text DEFAULT ''::text)
 RETURNS TABLE(invited_count integer, skipped_count integer)
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
      when unique_violation or sqlstate 'SM001' then
        -- Een gelijktijdig aangemaakte uitnodiging telt als veilig overgeslagen.
        skipped_count := skipped_count + 1;
    end;
  end loop;

  return next;
end;
$function$;

CREATE OR REPLACE FUNCTION public.respond_invitation(p_invitation uuid, p_accept boolean, p_message text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_inv public.job_invitations;
  v_job public.jobs;
  v_chat uuid;
begin
  select * into v_inv from public.job_invitations where id = p_invitation;
  if v_inv.id is null or v_inv.instructor_id <> auth.uid() then
    raise exception 'Uitnodiging niet gevonden.';
  end if;
  select * into v_job from public.jobs where id = v_inv.job_id for update;
  select * into v_inv from public.job_invitations where id = p_invitation for update;
  if v_inv.status is distinct from 'pending' then
    raise exception 'Deze uitnodiging is al beantwoord.';
  end if;
  if p_accept then
    if v_job.id is null or v_job.status <> 'open'
      or not public.demo_scope_matches(v_job.demo_session_id) then
      raise exception 'Deze opdracht staat niet meer open voor reacties.';
    end if;
    if not public.instructor_has_access(auth.uid()) then
      raise exception 'Je abonnement of proefperiode is niet actief. Activeer je abonnement om te reageren.';
    end if;
    if not private.has_valid_vog(auth.uid()) then
      raise exception 'Een goedgekeurde, geldige VOG is vereist om een uitnodiging te accepteren.';
    end if;
    if private.has_pending_review(auth.uid()) then
      raise exception 'Je hebt nog een beoordeling openstaan. Rond die eerst af.';
    end if;
    if public.instructor_has_schedule_conflict(auth.uid(),v_job.id,v_job.start_time,v_job.end_time) then
      raise exception 'Deze opdracht overlapt met een andere bevestigde opdracht in je agenda.';
    end if;
    update public.job_invitations set status = 'accepted' where id = p_invitation;
    insert into public.job_applications (job_id, instructor_id, message)
    values (v_inv.job_id, auth.uid(), coalesce(p_message, ''))
    on conflict (job_id, instructor_id) do nothing;
    if not found then
      raise exception 'Je hebt al op deze opdracht gereageerd.';
    end if;
    -- The invitation concerns the whole block. Record the same segment choices
    -- as a whole-block application, otherwise selection is impossible.
    insert into public.job_application_segments(application_id,segment_id)
    select a.id,s.id from public.job_applications a
    join public.job_segments s on s.job_id=a.job_id
    where a.job_id=v_job.id and a.instructor_id=auth.uid();
    v_chat := public.internal_ensure_chat(v_inv.job_id, auth.uid());
    perform public.internal_system_message(v_chat, 'invitation_accepted', 'De instructeur heeft de uitnodiging geaccepteerd.');
  else
    update public.job_invitations set status = 'declined' where id = p_invitation;
    v_chat := public.internal_ensure_chat(v_inv.job_id, auth.uid());
    perform public.internal_system_message(v_chat, 'invitation_declined', 'De instructeur heeft de uitnodiging afgeslagen.');
  end if;
end;
$function$;

-- Small, correlated queries were spending seconds compiling per RPC. Limit
-- the JIT setting to these two functions, leaving the database default intact.
-- Rank before limiting. Only disclose job-specific indicators, never private
-- notes, exact availability, other bookings or instructor administration.
create function private.job_suggestions(p_job uuid) returns jsonb
language sql stable security definer set search_path = '' set jit = off as $$
  with job as materialized (
    select j.*, c.lat, c.lng from public.jobs j
    join public.organization_locations l on l.id=j.location_id and l.organization_id=j.organization_id
    left join public.cities c on c.id=l.city_id
    where j.id=p_job and j.status='open' and private.can_manage_agenda(j.organization_id)
      and public.demo_scope_matches(j.demo_session_id)
      and public.location_has_access(j.location_id)
      and not private.has_pending_review(auth.uid())
  ), dates as materialized (
    select d.on_date from job j cross join lateral private.remaining_dates(j.id,j.end_time) d
  ), candidates as materialized (
    select ip.user_id, j.organization_id, j.start_time, j.end_time,
      case when c.lat is not null and c.lng is not null and j.lat is not null and j.lng is not null
        then public.distance_km(c.lat,c.lng,j.lat,j.lng) <= ip.travel_distance_km end as nearby,
      case when j.pay_type='hourly' and ip.hourly_rate_cents > 0
        then ip.hourly_rate_cents <= j.pay_hourly_rate_cents end as rate_fits
    from job j
    join public.instructor_sports sp on sp.sport_id=j.sport_id
    join public.instructor_profiles ip on ip.user_id=sp.user_id
    join public.profiles p on p.id=ip.user_id and p.role='instructor'
    left join public.cities c on c.id=p.city_id
    where exists (select from dates)
      and public.demo_scope_matches(p.demo_session_id)
      and private.has_valid_vog(ip.user_id) and public.instructor_has_access(ip.user_id)
      and not exists (select from public.job_applications where job_id=p_job and instructor_id=ip.user_id)
      and not exists (select from public.job_invitations where job_id=p_job and instructor_id=ip.user_id)
      and not exists (select from public.job_confirmations where job_id=p_job and instructor_id=ip.user_id)
      and not exists (select from public.job_segment_confirmations where job_id=p_job and instructor_id=ip.user_id)
      and not public.instructor_has_schedule_conflict(ip.user_id,p_job,j.start_time,j.end_time)
  ), signals as (
    select c.user_id,c.nearby,c.rate_fits,
      (select bool_and(exists (select from public.instructor_qualifications iq
        where iq.user_id=c.user_id and iq.qualification_id=q.qualification_id))
        from public.job_requirements q where q.job_id=p_job) as qualified,
      (select case
          when bool_or(e.is_available is false) then false
          when bool_and(coalesce(e.is_available, exists (
            select from public.availability_rules r where r.user_id=c.user_id
              and r.weekday=extract(dow from d.on_date)
              and r.start_time<=c.start_time and r.end_time>=c.end_time
          ))) then true
          when exists (select from public.availability_rules r where r.user_id=c.user_id) then false
          else null end
        from dates d left join public.availability_exceptions e
          on e.user_id=c.user_id and e.on_date=d.on_date) as available,
      exists (
        select from public.jobs past where past.organization_id=c.organization_id and past.status='completed'
          and (exists (select from public.job_confirmations b where b.job_id=past.id
                and b.instructor_id=c.user_id and b.confirmed_at is not null)
            or exists (select from public.job_segment_confirmations b where b.job_id=past.id
                and b.instructor_id=c.user_id and b.confirmed_at is not null and b.cancelled_at is null))
      ) as worked_together,
      case when st.completed_count>0 or st.no_show_count>0 then st.reliability_score end as reliability
    from candidates c cross join lateral public.instructor_public_stats(c.user_id) st
  ), ranked as (
    select s.*, (case when available then 30 when available is false then -30 else 0 end
      + case when qualified then 20 when qualified is false then -20 else 0 end
      + case when nearby then 10 when nearby is false then -10 else 0 end
      + case when rate_fits then 8 when rate_fits is false then -8 else 0 end
      + case when worked_together then 5 else 0 end
      + coalesce((reliability-70)/10,0)) as score
    from signals s
    order by score desc, user_id limit 6
  )
  select coalesce(jsonb_agg(to_jsonb(r)-'score' order by score desc,user_id),'[]'::jsonb) from ranked r;
$$;
revoke all on function private.job_suggestions(uuid) from public,anon;
grant execute on function private.job_suggestions(uuid) to authenticated;
create function public.job_suggestions(p_job uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select private.job_suggestions(p_job);
$$;
revoke all on function public.job_suggestions(uuid) from public,anon;
grant execute on function public.job_suggestions(uuid) to authenticated;

-- Exception notes can describe private circumstances. Preserve availability
-- matching and the owner's upsert, without granting note reads or filters.
revoke select on public.availability_exceptions from public,anon,authenticated;
grant select(id,user_id,on_date,is_available,created_at) on public.availability_exceptions to authenticated;

create function private.my_availability_exceptions()
returns table(id uuid,on_date date,note text)
language sql stable security definer set search_path = '' as $$
  select e.id,e.on_date,e.note from public.availability_exceptions e where e.user_id=auth.uid();
$$;
revoke all on function private.my_availability_exceptions() from public,anon;
grant execute on function private.my_availability_exceptions() to authenticated;
create function public.my_availability_exceptions()
returns table(id uuid,on_date date,note text)
language sql stable security invoker set search_path = '' as $$
  select * from private.my_availability_exceptions();
$$;
revoke all on function public.my_availability_exceptions() from public,anon;
grant execute on function public.my_availability_exceptions() to authenticated;

-- INSERT ... ON CONFLICT needs SELECT on the updated columns, including note.
create function private.save_my_unavailability(p_date date,p_note text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or p_date is null or length(p_note)>500 or not exists (
    select from public.instructor_profiles i join public.profiles p on p.id=i.user_id
    where i.user_id=auth.uid() and p.role='instructor'
  ) then raise exception using errcode='42501',message='Ongeldige uitzondering.'; end if;
  insert into public.availability_exceptions(user_id,on_date,is_available,note)
  values(auth.uid(),p_date,false,coalesce(p_note,''))
  on conflict(user_id,on_date) do update set is_available=false,note=excluded.note;
end;
$$;
revoke all on function private.save_my_unavailability(date,text) from public,anon;
grant execute on function private.save_my_unavailability(date,text) to authenticated;
create function public.save_my_unavailability(p_date date,p_note text)
returns void language sql security invoker set search_path = '' as $$
  select private.save_my_unavailability(p_date,p_note);
$$;
revoke all on function public.save_my_unavailability(date,text) from public,anon;
grant execute on function public.save_my_unavailability(date,text) to authenticated;
