-- Worldwide use: follow the device's time zone automatically (like a phone's
-- "Set automatically"), and seed currency and first day of the week from the
-- device's region at signup instead of hard-coded Canadian defaults.

alter table public.user_settings
  add column auto_timezone boolean not null default true;

comment on column public.user_settings.auto_timezone is
  'When true, the app updates profiles.timezone to the device''s zone whenever they differ.';

alter table public.profiles alter column currency set default 'USD';

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  requested_tz text := new.raw_user_meta_data ->> 'timezone';
  requested_locale text := new.raw_user_meta_data ->> 'locale';
  requested_currency text := upper(new.raw_user_meta_data ->> 'currency');
  requested_week_start text := new.raw_user_meta_data ->> 'week_starts_on';
begin
  -- Signup metadata is client-controlled, so every value is validated here
  -- rather than trusted, falling back to the column defaults.
  insert into public.profiles (id, email, full_name, timezone, locale, currency)
  values (
    new.id,
    new.email,
    new.raw_user_meta_data ->> 'full_name',
    case when requested_tz is not null and public.is_valid_time_zone(requested_tz) then requested_tz else 'UTC' end,
    case when requested_locale in ('en', 'fr', 'es') then requested_locale else 'en' end,
    case when requested_currency ~ '^[A-Z]{3}$' then requested_currency else 'USD' end
  )
  on conflict (id) do nothing;

  insert into public.user_settings (user_id, week_starts_on)
  values (new.id, case when requested_week_start in ('0', '1', '6') then requested_week_start::integer else 1 end)
  on conflict (user_id) do nothing;

  return new;
end;
$$;
