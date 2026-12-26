-- Stopping, cancelling and completing read the job without a lock. A request
-- that waited for a simultaneous confirmation or cancellation then continued on
-- a stale status: both parties saw success, or a cancellation was recorded twice.
-- Lock the job first, as confirm_job and respond_invitation already do. The
-- function bodies are otherwise unchanged; existing grants are preserved.

create or replace function public.stop_job_search(
  p_job uuid, p_reason text, p_note text default ''
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_job public.jobs;
begin
  select * into v_job from public.jobs where id = p_job for update;
  if v_job.id is null or not public.is_org_member(v_job.organization_id) then
    raise exception 'Opdracht niet gevonden of geen toegang.';
  end if;
  if v_job.status <> 'open' then raise exception 'Alleen een open opdracht kan stoppen met zoeken.'; end if;
  if exists (
    select 1 from public.job_segment_confirmations sc
    where sc.job_id = p_job
      and sc.confirmed_at is not null
      and sc.cancelled_at is null
  ) then
    raise exception 'Dit lessenblok bevat al bevestigde lessen. Annuleer die via de annuleringsflow.';
  end if;
  if p_reason not in ('match_via_sportmatch','internal_match','lesson_cancelled','no_longer_needed','other') then
    raise exception 'Kies een geldige reden.';
  end if;
  if p_reason = 'match_via_sportmatch' then
    raise exception 'Een SportMatch-match rond je af via kandidaatselectie en bevestiging.';
  end if;
  update public.jobs
  set status = 'closed', closed_reason = p_reason, closed_note = coalesce(p_note, ''),
      closed_at = now(), closed_by = auth.uid()
  where id = p_job;
end;
$$;

create or replace function public.complete_job(p_job uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.jobs;
  v_conf public.job_confirmations;
  v_instructor uuid;
  v_chat uuid;
begin
  select * into v_job from public.jobs where id = p_job for update;
  if v_job.id is null or not public.is_org_member(v_job.organization_id) then
    raise exception 'Geen toegang tot deze opdracht.';
  end if;
  if v_job.status <> 'confirmed' then
    raise exception 'Alleen bevestigde opdrachten kunnen worden afgerond.';
  end if;

  select * into v_conf
  from public.job_confirmations
  where job_id = p_job and confirmed_at is not null;

  if v_conf.id is null then
    if not exists (
      select 1 from public.job_segment_confirmations sc
      where sc.job_id = p_job
        and sc.confirmed_at is not null
        and sc.cancelled_at is null
    ) then
      raise exception 'Deze opdracht heeft geen bevestigde instructeur.';
    end if;
    if exists (
      select 1 from public.job_segments s
      where s.job_id = p_job
        and not exists (
          select 1 from public.job_segment_confirmations sc
          where sc.segment_id = s.id
            and sc.confirmed_at is not null
            and sc.cancelled_at is null
        )
    ) then
      raise exception 'Nog niet alle lessen in dit blok zijn definitief toegewezen.';
    end if;
  end if;

  update public.jobs set status = 'completed' where id = p_job;

  if v_conf.id is not null then
    v_chat := public.internal_ensure_chat(p_job, v_conf.instructor_id);
    perform public.internal_system_message(
      v_chat, 'review_available',
      'De opdracht is afgerond. Jullie kunnen elkaar nu beoordelen.'
    );
    perform public.internal_notify(
      v_conf.instructor_id, 'review_available', 'Beoordeel de samenwerking',
      'De opdracht "' || v_job.title || '" is afgerond. Laat een beoordeling achter.',
      '/opdrachten/' || p_job
    );
  else
    for v_instructor in
      select distinct sc.instructor_id
      from public.job_segment_confirmations sc
      where sc.job_id = p_job
        and sc.confirmed_at is not null
        and sc.cancelled_at is null
    loop
      v_chat := public.internal_ensure_chat(p_job, v_instructor);
      perform public.internal_system_message(
        v_chat, 'review_available',
        'Het lessenblok is afgerond. Jullie kunnen elkaar nu beoordelen.'
      );
      perform public.internal_notify(
        v_instructor, 'review_available', 'Beoordeel de samenwerking',
        'Het lessenblok "' || v_job.title || '" is afgerond. Laat een beoordeling achter.',
        '/opdrachten/' || p_job
      );
    end loop;
  end if;

  perform public.internal_notify_org(
    v_job.organization_id, 'review_available', 'Beoordeel de instructeur',
    'De opdracht "' || v_job.title || '" is afgerond. Laat de openstaande beoordeling(en) achter.',
    '/organisatie/opdrachten/' || p_job
  );
end;
$$;

create or replace function public.cancel_confirmed_job(
  p_job uuid,
  p_reason text default '',
  p_force_majeure boolean default false,
  p_evidence_path text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.jobs;
  v_conf public.job_confirmations;
  v_side public.party_side;
  v_hours numeric;
  v_base_amount integer;
  v_compensation integer;
  v_chat uuid;
  v_assignment record;
  v_total_segment_seconds numeric;
begin
  select * into v_job from public.jobs where id = p_job for update;
  if v_job.id is null or v_job.status not in ('confirmed', 'open') then
    raise exception 'Alleen bevestigde opdrachten kunnen worden geannuleerd.';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Geef een duidelijke reden voor de annulering.';
  end if;

  select * into v_conf
  from public.job_confirmations
  where job_id = p_job and confirmed_at is not null;
  v_hours := extract(epoch from (public.internal_job_starts_at(p_job) - now())) / 3600;

  if v_conf.id is not null then
    if v_conf.instructor_id = auth.uid() then v_side := 'instructor';
    elsif public.is_org_member(v_job.organization_id) then v_side := 'organization';
    else raise exception 'Geen toegang tot deze opdracht.'; end if;

    v_base_amount := case
      when v_job.pay_type = 'fixed'
        or (v_job.pay_type = 'both' and v_job.pay_amount_cents is not null)
        then coalesce(v_job.pay_amount_cents, 0)
      else round(
        coalesce(v_job.pay_hourly_rate_cents, 0)
        * extract(epoch from (v_job.end_time - v_job.start_time)) / 3600
      )::integer
    end;
    v_compensation := round(v_base_amount * 1.5)::integer;

    insert into public.cancellations (
      job_id, cancelled_by, side, instructor_id, reason, hours_before_start,
      compensation_pct, compensation_amount_cents, compensation_note,
      force_majeure_claimed, force_majeure_status, evidence_path
    ) values (
      p_job, auth.uid(), v_side, v_conf.instructor_id, btrim(p_reason),
      round(v_hours, 2), 150, v_compensation,
      '150% van de totale afgesproken vergoeding; registratie zonder automatische betaling.',
      p_force_majeure,
      case when p_force_majeure then 'pending_review' else 'not_requested' end,
      nullif(p_evidence_path, '')
    );
    update public.jobs set status = 'cancelled' where id = p_job;
    v_chat := public.internal_ensure_chat(p_job, v_conf.instructor_id);
    perform public.internal_system_message(
      v_chat, 'job_cancelled',
      case when v_side = 'instructor'
        then 'De instructeur heeft de opdracht geannuleerd.'
        else 'De organisatie heeft de opdracht geannuleerd.' end
      || ' Geregistreerde annuleringsvergoeding: 150% (€ '
      || trim(to_char(v_compensation / 100.0, 'FM999999990D00')) || ').'
      || case when p_force_majeure
        then ' Het overmachtsverzoek wacht op beoordeling door SportMatch.'
        else '' end
    );
    if v_side = 'instructor' then
      perform public.internal_notify_org(
        v_job.organization_id, 'job_cancelled',
        'Opdracht geannuleerd: ' || v_job.title,
        'De instructeur heeft geannuleerd. Bekijk de annuleringsregistratie.',
        '/organisatie/opdrachten/' || p_job
      );
    else
      perform public.internal_notify(
        v_conf.instructor_id, 'job_cancelled',
        'Opdracht geannuleerd: ' || v_job.title,
        'De sportschool heeft geannuleerd. Bekijk de annuleringsregistratie.',
        '/opdrachten/' || p_job
      );
    end if;
    return;
  end if;

  -- Segmentblokken registreren de vergoeding per betrokken instructeur. Bij
  -- een vast totaalbedrag wordt het bedrag naar tijdsduur verdeeld.
  if not exists (
    select 1 from public.job_segment_confirmations sc
    where sc.job_id = p_job
      and sc.confirmed_at is not null
      and sc.cancelled_at is null
  ) then
    raise exception 'Deze opdracht heeft geen actieve bevestigde lessen.';
  end if;

  if public.is_org_member(v_job.organization_id) then
    v_side := 'organization';
  elsif exists (
    select 1 from public.job_segment_confirmations sc
    where sc.job_id = p_job
      and sc.instructor_id = auth.uid()
      and sc.confirmed_at is not null
      and sc.cancelled_at is null
  ) then
    v_side := 'instructor';
  else
    raise exception 'Geen toegang tot dit lessenblok.';
  end if;

  select sum(extract(epoch from (s.end_time - s.start_time)))
    into v_total_segment_seconds
  from public.job_segments s where s.job_id = p_job;

  for v_assignment in
    select
      sc.instructor_id,
      array_agg(sc.segment_id order by s.position) as segment_ids,
      sum(extract(epoch from (s.end_time - s.start_time))) as seconds
    from public.job_segment_confirmations sc
    join public.job_segments s on s.id = sc.segment_id
    where sc.job_id = p_job
      and sc.confirmed_at is not null
      and sc.cancelled_at is null
      and (v_side = 'organization' or sc.instructor_id = auth.uid())
    group by sc.instructor_id
  loop
    v_base_amount := case
      when v_job.pay_type = 'fixed'
        or (v_job.pay_type = 'both' and v_job.pay_amount_cents is not null)
        then round(
          coalesce(v_job.pay_amount_cents, 0)
          * v_assignment.seconds / nullif(v_total_segment_seconds, 0)
        )::integer
      else round(
        coalesce(v_job.pay_hourly_rate_cents, 0)
        * v_assignment.seconds / 3600
      )::integer
    end;
    v_compensation := round(v_base_amount * 1.5)::integer;

    insert into public.cancellations (
      job_id, cancelled_by, side, instructor_id, segment_ids, reason,
      hours_before_start, compensation_pct, compensation_amount_cents,
      compensation_note, force_majeure_claimed, force_majeure_status,
      evidence_path
    ) values (
      p_job, auth.uid(), v_side, v_assignment.instructor_id,
      v_assignment.segment_ids, btrim(p_reason), round(v_hours, 2), 150,
      v_compensation,
      '150% van de afgesproken vergoeding voor de geannuleerde lesonderdelen; registratie zonder automatische betaling.',
      p_force_majeure,
      case when p_force_majeure then 'pending_review' else 'not_requested' end,
      nullif(p_evidence_path, '')
    );

    update public.job_segment_confirmations
    set cancelled_at = now(), cancelled_by = auth.uid()
    where job_id = p_job
      and instructor_id = v_assignment.instructor_id
      and segment_id = any(v_assignment.segment_ids)
      and cancelled_at is null;

    v_chat := public.internal_ensure_chat(p_job, v_assignment.instructor_id);
    perform public.internal_system_message(
      v_chat, 'job_cancelled',
      case when v_side = 'instructor'
        then 'De instructeur heeft de toegewezen lesonderdelen geannuleerd.'
        else 'De organisatie heeft de toegewezen lesonderdelen geannuleerd.' end
      || ' Geregistreerde annuleringsvergoeding: 150% (€ '
      || trim(to_char(v_compensation / 100.0, 'FM999999990D00')) || ').'
    );
    if v_side = 'organization' then
      perform public.internal_notify(
        v_assignment.instructor_id, 'job_cancelled',
        'Lessen geannuleerd: ' || v_job.title,
        'De sportschool heeft jouw lesonderdelen geannuleerd.',
        '/opdrachten/' || p_job
      );
    end if;
  end loop;

  if v_side = 'organization' then
    update public.jobs set status = 'cancelled' where id = p_job;
  else
    update public.jobs set status = 'open' where id = p_job;
    update public.job_applications a
    set status = 'withdrawn'
    where a.job_id = p_job
      and a.instructor_id = auth.uid()
      and not exists (
        select 1 from public.job_segment_confirmations sc
        where sc.application_id = a.id and sc.cancelled_at is null
      );
    perform public.internal_notify_org(
      v_job.organization_id, 'job_cancelled',
      'Lesonderdelen opnieuw te plannen: ' || v_job.title,
      'Een instructeur heeft toegewezen lessen geannuleerd. Deze onderdelen kunnen opnieuw worden toegewezen.',
      '/organisatie/opdrachten/' || p_job
    );
  end if;
end;
$$;
