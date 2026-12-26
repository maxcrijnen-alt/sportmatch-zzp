-- E-mail bij boekingsmeldingen. Bestaande meldingen worden niet nagemaild.

-- Gebruikers markeren meldingen alleen als gelezen; de inhoud ligt vast.
revoke update on public.notifications from anon, authenticated;
grant update (read_at) on public.notifications to authenticated;

create table public.notification_preferences (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  email_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.notification_preferences enable row level security;
revoke all on public.notification_preferences from public, anon, authenticated;
grant select, insert, update on public.notification_preferences to authenticated;
grant all on public.notification_preferences to service_role;

create policy "eigen e-mailvoorkeur lezen" on public.notification_preferences
  for select to authenticated using (user_id = auth.uid());
create policy "eigen e-mailvoorkeur toevoegen" on public.notification_preferences
  for insert to authenticated with check (user_id = auth.uid());
create policy "eigen e-mailvoorkeur wijzigen" on public.notification_preferences
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Verzendlijst: één rij per melding, dus nooit twee mails voor dezelfde melding.
-- Bevat geen adres of inhoud en is niet leesbaar voor gebruikers.
create table public.notification_emails (
  notification_id uuid primary key references public.notifications (id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'sent', 'skipped', 'expired')),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  last_error text,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);

create index notification_emails_pending_idx
  on public.notification_emails (next_attempt_at) where status = 'pending';

alter table public.notification_emails enable row level security;
revoke all on public.notification_emails from public, anon, authenticated;
grant all on public.notification_emails to service_role;

create or replace function private.enqueue_notification_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.notification_type not in (
    'application_received', 'invitation_received', 'counteroffer_received',
    'confirmation_requested', 'segment_confirmation_requested',
    'job_confirmed', 'job_segments_confirmed', 'job_cancelled',
    'replacement_proposed', 'replacement_decided', 'no_show_recorded',
    'review_available', 'reminder_24h', 'document_expired', 'chat_message'
  ) then
    return new;
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = new.user_id and p.demo_session_id is null
  ) or exists (
    select 1 from public.notification_preferences np
    where np.user_id = new.user_id and not np.email_enabled
  ) then
    return new;
  end if;

  -- Hooguit één e-mail per uur per gesprek, zolang de vorige melding ongelezen is.
  if new.notification_type = 'chat_message' and exists (
    select 1
    from public.notifications n
    join public.notification_emails e on e.notification_id = n.id
    where n.user_id = new.user_id
      and n.notification_type = 'chat_message'
      and n.href = new.href
      and n.read_at is null
      and e.status in ('pending', 'sent')
      and e.created_at > now() - interval '1 hour'
  ) then
    return new;
  end if;

  insert into public.notification_emails (notification_id) values (new.id);
  return new;
end;
$$;

revoke all on function private.enqueue_notification_email() from public, anon, authenticated;

create trigger enqueue_notification_email
  after insert on public.notifications
  for each row execute function private.enqueue_notification_email();

-- Reserveert mails voor verzending. Gelijktijdige aanroepen krijgen nooit
-- dezelfde rij. Het adres komt uit Auth: profiles.email is door de gebruiker
-- zelf aan te passen en zou mail naar een willekeurig adres mogelijk maken.
create or replace function public.claim_notification_emails(p_limit integer default 20)
returns table (
  notification_id uuid, recipient text, notification_type text,
  title text, body text, href text, attempts integer
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  -- Na 24 uur is een melding achterhaald en onthoudt de maildienst de sleutel
  -- tegen dubbele verzending niet meer.
  update public.notification_emails e set status = 'expired'
  where e.status = 'pending' and e.created_at < now() - interval '24 hours';

  update public.notification_emails e set status = 'skipped'
  from public.notifications n
  where n.id = e.notification_id
    and e.status = 'pending'
    and e.next_attempt_at <= now()
    and (
      n.read_at is not null
      or exists (
        select 1 from public.notification_preferences np
        where np.user_id = n.user_id and not np.email_enabled
      )
      or not exists (
        select 1 from auth.users u
        where u.id = n.user_id and u.email_confirmed_at is not null and u.email <> ''
      )
    );

  return query
  with due as (
    select e.notification_id
    from public.notification_emails e
    where e.status = 'pending' and e.next_attempt_at <= now()
    order by e.created_at
    limit least(greatest(p_limit, 1), 100)
    for update skip locked
  ), claimed as (
    update public.notification_emails e
    set attempts = e.attempts + 1,
        next_attempt_at = now() + interval '5 minutes' * power(2, least(e.attempts, 6))
    from due
    where e.notification_id = due.notification_id
    returning e.notification_id, e.attempts
  )
  select n.id, u.email::text, n.notification_type, n.title, n.body, n.href, c.attempts
  from claimed c
  join public.notifications n on n.id = c.notification_id
  join auth.users u on u.id = n.user_id
  where u.email_confirmed_at is not null;
end;
$$;

revoke all on function public.claim_notification_emails(integer) from public, anon, authenticated;
grant execute on function public.claim_notification_emails(integer) to service_role;
