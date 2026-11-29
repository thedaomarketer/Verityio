-- Clock-in / clock-out / break reminders and user-created alerts.

alter table public.user_settings
  add column remind_before_shift_minutes integer not null default 15
    check (remind_before_shift_minutes between 0 and 120),
  add column remind_clock_out boolean not null default true,
  add column remind_break_after_minutes integer not null default 300
    check (remind_break_after_minutes between 0 and 720),
  add column remind_break_over boolean not null default true,
  add column remind_payday boolean not null default true;

comment on column public.user_settings.remind_before_shift_minutes is 'Minutes before a scheduled shift to remind about clocking in; 0 turns it off.';
comment on column public.user_settings.remind_break_after_minutes is 'Remind to take a break after this many minutes of continuous work; 0 turns it off.';

-- User-created recurring alerts ("Clock in, weekdays at 8:45").
create table public.custom_reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  label text not null check (char_length(label) between 1 and 80),
  kind text not null default 'custom' check (kind in ('clock_in', 'clock_out', 'break', 'custom')),
  time_of_day time not null,
  days smallint[] not null check (cardinality(days) between 1 and 7 and days <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]),
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);

create index custom_reminders_user_id_idx on public.custom_reminders (user_id);

alter table public.custom_reminders enable row level security;

create policy "custom_reminders_select_own" on public.custom_reminders
  for select using ((select auth.uid()) = user_id);
create policy "custom_reminders_insert_own" on public.custom_reminders
  for insert with check ((select auth.uid()) = user_id);
create policy "custom_reminders_update_own" on public.custom_reminders
  for update using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "custom_reminders_delete_own" on public.custom_reminders
  for delete using ((select auth.uid()) = user_id);

alter table public.notification_deliveries drop constraint if exists notification_deliveries_kind_check;
alter table public.notification_deliveries add constraint notification_deliveries_kind_check
  check (kind in ('long_shift', 'long_break', 'payday', 'test', 'shift_soon', 'missed_clock_in', 'clock_out', 'break_due', 'break_over', 'custom'));

-- Check every 5 minutes so "starts in 10 minutes" arrives on time.
select cron.alter_job(jobid, schedule := '*/5 * * * *') from cron.job where jobname = 'workledger-reminders';
