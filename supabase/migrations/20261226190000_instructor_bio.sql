-- A short personal introduction, separate from the work experience text.
-- Additive: existing rows start empty and existing INSERT/UPDATE rights and
-- RLS on instructor_profiles apply unchanged.
alter table public.instructor_profiles
  add column bio text not null default ''
  constraint instructor_profiles_bio_length check (char_length(bio) <= 280);

-- No direct SELECT grant: the bio is only read through the two identity-checked
-- functions below. Adding a result column requires recreating them; audience
-- and returned private fields stay exactly the same.
drop function public.get_instructor_private_profile(uuid);
create function public.get_instructor_private_profile(p_instructor uuid)
returns table (
  user_id uuid,
  birth_date date,
  bio text,
  work_experience text,
  years_experience integer,
  hourly_rate_cents integer,
  travel_distance_km integer,
  kvk_number text,
  btw_number text
)
language sql stable security definer set search_path = ''
as $$
  select i.user_id, i.birth_date, i.bio, i.work_experience, i.years_experience,
         i.hourly_rate_cents, i.travel_distance_km, i.kvk_number, i.btw_number
  from public.instructor_profiles i
  where i.user_id = p_instructor
    and auth.uid() is not null
    and (i.user_id = auth.uid() or private.is_admin())
    and private.profile_in_demo_scope(i.user_id);
$$;

drop function public.get_instructor_candidate_profile(uuid);
create function public.get_instructor_candidate_profile(p_instructor uuid)
returns table (
  user_id uuid,
  age integer,
  bio text,
  work_experience text,
  years_experience integer,
  hourly_rate_cents integer,
  travel_distance_km integer
)
language sql stable security definer set search_path = ''
as $$
  select i.user_id,
         case when i.birth_date <= (now() at time zone 'Europe/Amsterdam')::date
              then extract(year from age((now() at time zone 'Europe/Amsterdam')::date, i.birth_date))::integer
              else null end,
         i.bio, i.work_experience, i.years_experience, i.hourly_rate_cents,
         i.travel_distance_km
  from public.instructor_profiles i
  where i.user_id = p_instructor
    and auth.uid() is not null
    and private.profile_in_demo_scope(i.user_id)
    and (i.user_id = auth.uid() or private.is_admin() or exists (
      select 1 from public.profiles p
      join public.organization_members m on m.user_id = p.id and m.state = 'active'
      where p.id = auth.uid() and p.role = 'organization'
        and private.organization_in_demo_scope(m.organization_id)
    ));
$$;

revoke all on function public.get_instructor_private_profile(uuid)
  from public, anon, authenticated;
revoke all on function public.get_instructor_candidate_profile(uuid)
  from public, anon, authenticated;
grant execute on function public.get_instructor_private_profile(uuid) to authenticated;
grant execute on function public.get_instructor_candidate_profile(uuid) to authenticated;
