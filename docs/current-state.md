# Current State

Last updated: 2026-09-25 (iOS-style UI refresh, public landing page, centered quick-create button).

This document describes what actually exists in the codebase today, as
opposed to what the product spec eventually calls for. See `docs/roadmap.md`
for what's next.

## What works end to end

- **Auth**: email/password registration, login, logout, password reset
  request + update, email confirmation callback (`app/auth/confirm`). Session
  refresh runs on every request via `proxy.ts` (Next.js 16's replacement for
  `middleware.ts`).
- **Database**: full schema applied to a live Supabase project (17
  migrations in `supabase/migrations/`) — `profiles`, `jobs`, `shifts`,
  `breaks`, `journal_entries`, `expenses`, `mileage_entries`,
  `schedule_entries`, `attachments`, `audit_logs`, `user_settings`,
  `ai_conversations`, `ai_messages`, plus a private `attachments` storage
  bucket. RLS is enabled and verified on every table (see `docs/security.md`).
  `jobs` also carries an optional `pay_frequency`/`pay_anchor_date`, and
  `user_settings` an optional `tax_country`/`tax_region`/`tax_city`, for the
  Pay & Taxes feature.
- **Calculation engine** (`lib/calculations/`): shift duration, paid/unpaid
  break handling, overtime split, per-workweek/day/month bucketing in a
  user's timezone, integer-cents money math. 36 unit tests cover the edge
  cases the spec calls out by name (midnight-crossing shifts, long shifts,
  multiple/paid/unpaid breaks, missing clock-outs, DST spring-forward and
  fall-back, overlap detection, rounding).
- **Jobs**: create, edit, archive/restore, delete (blocked if referenced
  data exists), per-job weekly/monthly stats.
- **Time tracking**: clock in/out, start/end break, manual shift entry
  (validated against overlaps and shift/break ordering), shift history with
  edit/delete, one-active-shift-per-user enforced at the database level.
- **Dashboard**: greeting, active-shift card or clock-in prompt, today/week
  metrics, overtime, estimated earnings, recent activity feed, upcoming
  shifts.
- **Journal**: structured entries (task, incident, safety issue, etc.) with
  icons, optional job/shift linkage — the Work Evidence Timeline's data
  source. Rendered as a timeline on `/journal`; surfaced on the dashboard.
- **Expenses / Mileage**: full CRUD, monthly totals, category breakdown for
  expenses.
- **Reports**: date-range + totals (hours, overtime, earnings, expenses +
  mileage), per-job breakdown, CSV export for hours and expenses.
- **Settings**: profile fields, preferences (workweek start day, default
  break length, overtime threshold, notifications), full JSON data export,
  account deletion (cascades through every table via `on delete cascade`).
- **Calendar**: month view merging worked/active shifts and schedule
  entries.
- **Audit log**: every mutation from a server action writes an
  `audit_logs` row via the service-role client.
- **AI Assistant** (`/assistant`): a real chat UI backed by the Anthropic
  API (`claude-opus-5`), with 9 read-only tools (`lib/ai/tools.ts`) scoped
  to the signed-in user's own data -- hours, overtime, earnings, shifts,
  expenses, mileage, schedule, journal entries, and a combined report.
  Conversation history persists to `ai_conversations`/`ai_messages`. See
  `docs/ai.md` for the full design. Requires `ANTHROPIC_API_KEY` to be set;
  without it, the assistant shows an error instead of crashing.
- **Pay & Taxes** (`/taxes`): upcoming-payday projection per job
  (`lib/calculations/payday.ts`, DST-safe), a pay-stub-style **pay period
  statement** (hours + gross pay from recorded shifts, plus estimated
  deductions/net pay for the current period once a jurisdiction is set),
  and an annual income tax + payroll deduction breakdown
  (`lib/calculations/tax/`) for a user-selected country/province-or-state/city,
  seeded from the user's own recorded earnings and editable. Single-filer,
  standard-deduction, 2024-bracket estimate, clearly labeled as such
  throughout the UI. Also surfaced as a compact "next payday" card on the
  dashboard. See `docs/tax.md`.
- **Installable / offline-resilient app (PWA)**: `app/manifest.ts` +
  `public/sw.js` make Verityio installable to a phone's home screen
  (`components/pwa/install-prompt.tsx` prompts on supporting browsers) and
  keeps the static app shell available when the network drops, falling back
  to a friendly `/offline` page instead of a browser error. Dynamic/auth
  pages always go to the network first -- nothing work-record-related is
  ever served stale.
- **Loading and error states**: `app/(app)/loading.tsx` shows a skeleton
  while any authenticated page's data loads; `app/(app)/error.tsx` and
  `app/global-error.tsx` catch runtime errors with a recovery screen instead
  of a blank page or default Next.js error overlay.
- **Visual analytics** (`/reports`): hand-rolled, dependency-free charts
  built in plain HTML/CSS (no charting library) --
  `components/charts/time-series-bar-chart.tsx`
  (weekly hours, regular vs. overtime stacked, and weekly earnings) and
  `components/charts/category-bar-chart.tsx` (hours/earnings by job,
  expenses by category) -- built on `lib/calculations/timeseries.ts#summarizeByWeek`
  (DST-safe weekly bucketing, reusing the same duration/overtime math as
  every other report) and `lib/charts/scale.ts` (nice-numbers axis
  scaling). Colors follow the dataviz skill's validated, CVD-checked
  categorical palette (`--chart-1..8` in `app/globals.css`); job/category
  bars carry a direct value label and hover/focus tooltip, never gating a
  number behind hover alone. The existing "By job" table remains the exact
  numeric reference alongside the charts.
- **Landing page** (`/`): signed-out visitors get a marketing homepage
  (hero, feature overview, privacy section, sign-up/sign-in calls to
  action); signed-in users are redirected straight to `/dashboard`. Every
  feature it describes is one that actually exists -- no invented stats or
  testimonials. The phone mockup in the hero is a static illustration.
- **iOS-style design system**: grouped-gray background with white inset
  cards, Apple's accessible system blue/red/green (each >= 4.5:1 on white),
  Instrument Sans for interface text and Newsreader (serif, `font-display`)
  for page titles and headline money figures, both with tabular figures;
  no gradient text or colour washes; capsule buttons with press
  feedback, frosted-glass header/sidebar/tab bar (`glass` utility in
  `app/globals.css`), iOS switches and segmented tabs, and dialogs that
  present as swipe-style bottom sheets with a grabber on phones. Inputs use
  16px text on mobile so iOS Safari doesn't auto-zoom on focus;
  `viewport-fit=cover` + `env(safe-area-inset-*)` padding keep bars clear of
  the notch and home indicator.
- **Navigation (four destinations)**: Home, Time, Money and Reports, plus
  More (Pay & Taxes, Jobs, Plans, Settings, Help). Related pages are
  section tabs inside a destination rather than separate menu entries:
  Time = Shifts / Calendar / Notes, Money = Expenses / Mileage / Budget
  (`SECTION_TABS` in `components/app-shell/nav-items.ts`, rendered by the
  `(time)` and `(money)` route-group layouts, so URLs are unchanged).
  Resources were merged into Help (`/resources` permanently redirects to
  `/help` in `next.config.ts`). The mobile tab bar has five equal tabs with
  the round "+" button beside it.
- **Quick-create menu**: the "+" button (mobile) and "Create" (desktop
  sidebar) open a short list of the three everyday actions -- clock in or
  out, log a shift, add an expense -- each deep-linking to the page that
  owns the form via a `?new=` param (`hooks/use-auto-open.ts`).
- **Clocking with no signal**: clock in, clock out and break taps that
  can't reach the server are saved on the phone with the time they were
  made (`lib/offline/punch-queue.ts`, `components/time/use-punch.ts`) and
  replayed in order when the phone is back online (`PunchSync` in the app
  layout: on reconnect, on opening the app, every 30 s while any wait, or
  "Sync now"). The server accepts a phone-recorded time only within limits
  (`lib/calculations/punch-time.ts`: not in the future beyond 2 minutes of
  clock drift, not older than 24 hours, not before the shift or break it
  closes), checks overlap for a late clock-in, and marks the audit row
  `recorded_offline`. A tap rejected by the server is dropped with its
  error (and so are taps that depended on it); a signed-out session keeps
  them for later. The offline screen can also clock, using the last shift
  and jobs the phone saw.
- **Language & time zone**: the whole app (every page, dialog, toast,
  validation and server error, CSV header, and the AI assistant's replies)
  is available in **English, French, and Spanish**, with dates, numbers,
  and currency formatted for the language (`en-US` / `fr-CA` / `es-US`).
  **Settings → Language & region** holds the language, currency, and a
  searchable picker over every IANA time zone (with UTC offsets, the
  current time there, and a "use this device's time zone" button). Signup
  captures the device's zone and the current language; accounts still on
  the UTC default get a one-tap banner to switch to the device's zone.
  Signed-out pages (landing, sign-in, sign-up) have a language switcher; the
  language otherwise comes from the saved profile, then the browser's
  `Accept-Language`. Every wall-clock value a user types (manual shifts,
  journal times, report/calendar ranges, CSV filters, AI date ranges) is
  read in the user's saved zone on the server -- see "Time zones" in
  `docs/architecture.md`.

Verified directly against the live Supabase project (`WorkLedger`,
`hdeshlblsdsplpyayanz`) via SQL: the new-user trigger creates a profile and
default settings row, the one-active-shift constraint rejects a duplicate
clock-in, and RLS correctly hides one user's jobs/shifts/breaks from another
user while still exposing their own. `npm run lint`, `npm run typecheck`,
`npm test` (158/158), and `npm run build` all pass. The charts and quick-create
menu were also verified visually (desktop + mobile viewports, hover/focus
tooltips) -- and the French/Spanish UI, time zone picker, and time zone
prompt at phone width -- via a temporary unauthenticated preview route +
Playwright screenshots, since this sandbox can't reach the live Supabase project to
exercise the authenticated app directly.

- **Public holidays** (Nager.Date, free, no key): the user's province/state
  (from Pay & Taxes) decides which holidays apply. They appear on the
  Calendar, as a "Holiday" badge on shifts worked that day, in the
  dashboard's Upcoming card (next 30 days), and as a note on paydays that
  land on one. Lists are cached for a week; if the API is slow or down the
  app simply shows no holidays.
- **Push notifications** (OneSignal): Settings → Push notifications turns
  them on per device. Every 15 minutes a Supabase pg_cron job calls
  `/api/cron/notifications`, which sends, at most once each: "still clocked
  in?" after 12h, "still on break?" after 1h, and "payday today" (after 8am
  local, mentioning a public holiday if payday falls on one). Text is in the
  user's language; the Preferences "Notifications" switch turns reminders
  off. **Dormant until** `NEXT_PUBLIC_ONESIGNAL_APP_ID` and
  `ONESIGNAL_REST_API_KEY` are set in Vercel -- the card says so until then.

- **Interactive homepage**: the hero phone is a live demo (ticking timer;
  Start break / Clock out / Clock in work and update the week's totals), and
  a pay estimator (rate, hours, overtime threshold and multiplier) runs the
  real `calculateEarnings` in integer cents. Sections fade in on scroll,
  except with reduced motion.
- **Home**: the clock card, this week's hero card (estimated earnings,
  hours, overtime, today, and a thin bar toward the default overtime
  threshold), the next payday and what's coming up. Recent activity lives
  on Time and Notes instead.
- **Resources** (on the Help page; `/resources` redirects there): official, free links for taxes,
  pay and rights, benefits and safety, for Canada or the US (defaulting to
  the Pay & Taxes country), plus a "Tax time" panel pointing at the user's
  own CSV exports, tax estimate and full data export. Every link was checked
  live when added (`lib/resources.ts`).
- **Where links land**: signed-out visitors opening any app link land on the
  homepage (`/?next=...`), whose Sign in buttons return them to that page;
  the installed app starts at `/`. Email confirmation links of both formats
  are handled (`?token_hash=` and Supabase's default `?code=`); a code
  opened on another device reports "email confirmed, sign in" instead of an
  error.

- **Plans: Free, Plus and Pro** (`/pricing` public, `/premium` in the app,
  Stripe; see `docs/pricing.md` for the research and unit economics).
  Plus is $4.99/month or $39.99/year; Pro is $9.99/month or $79.99/year
  (prices in `lib/billing/plans.ts`, integer cents). Plus: reports over
  3 months (up to 2 years), pie/line charts, PDF/CSV exports, budget
  insights, receipt scanning. Pro adds bank connections and the AI
  assistant, and **can't be bought until one of those is live**
  (`isProAvailable()`); until then its card says "Coming soon". A first
  subscription gets a 7-day free trial (card collected by Checkout).
  Checkout and the billing portal are Stripe-hosted; the portal (payment
  method, invoices, billing details, switching tier, cancel at period end)
  uses a configuration Verityio creates through the API. Tiers are granted
  only by the signed webhook, which re-reads the subscription from Stripe
  and stores the tier from the price's lookup key (`plan_tier`). Products,
  prices and the portal configuration are created on first use, so setup
  is just the keys. **Until Stripe is configured, gating is off and every
  feature is open** (`effectiveTier`); tracking, pay/tax estimates,
  expenses, mileage, the journal, reports up to 3 months and the full data
  export are always free. Settings has a "Plan and billing" card with the
  current plan and Manage billing.
- **Budget** (`/budget`, Plus): spending this month vs. last month at the
  same point, by category (pie) and over time (line), measured against the
  user's own earnings and hours: what they kept, how many hours of work
  their spending equals, the biggest and fastest-changing categories, the
  month-end pace, and a 50/30/20 suggested budget from estimated earnings.
  All derived in `lib/calculations/budget.ts` (pure, integer cents). Uses
  linked bank transactions when there are any, otherwise recorded expenses.
- **Bank connections** (Plaid Link, Pro): read-only; US and Canadian
  banks. Access tokens are AES-256-GCM encrypted with
  `BANK_TOKEN_ENCRYPTION_KEY` and stored in a table no user can read.
  Transactions sync on connect, on "Refresh", and every six hours via the
  existing 15-minute scheduler. Disconnecting (or deleting the account)
  revokes the item at Plaid.
- **Reports**: range presets (this week/month, last month, last 3 months;
  this year with Plus) and a From/To date picker on every plan -- the free
  plan covers any dates up to 3 months apart, Plus up to 2 years. Six
  summary tiles (adds average per hour), an earnings-by-week line chart,
  pie charts for hours by job and expenses by category (bar charts on the
  free plan), Save as PDF (print stylesheet) and CSV exports with Plus.
- **Look and feel**: a dark "hero" card leads the dashboard (this week's
  estimated earnings, hours, overtime, today), glossy app icon, softer
  layered card shadows. The AI assistant is a sparkle icon in the header
  instead of a nav item. The **+** button opens a short list of the three
  everyday actions; "Add a job" lives on Jobs.
- **Overtime is per workweek everywhere**: pay periods, the tax income
  estimate, month totals, Reports ranges and Budget earnings now use
  `summarizeRangeByJob` (`lib/calculations/range-summary.ts`): shifts are
  grouped into workweeks, each job's minutes accumulate chronologically,
  and only minutes past that week's threshold are overtime -- earlier days
  of a week that starts before the range still count. Previously a weekly
  threshold was applied to the whole range (a normal 80-hour fortnight
  showed 40 hours of overtime). The pay-period card also shows the last
  day worked (the period's end is payday, exclusive) and the payday, and on
  payday itself "current" means the period now being worked.
- **Reports drill-down**: every tile opens `/reports/<metric>` (hours,
  overtime, earnings, rate, expenses, mileage) for the same range, with a
  Daily / Weekly / Monthly / Yearly switch, a chart, per-period table, per-job
  totals and the individual shifts, expenses or trips. The main page's
  earnings chart has the same switch. Both share `lib/data/reports.ts`.
- **Calendar**: an iOS-style month grid (job-colored dots, today in red, the
  selected day's shifts below, a Today button) with Compact / Details
  (bars + hours per day) / List views; now includes planned (scheduled)
  shifts.
- **Downloads in the installed app**: exports are fetched in the background
  (`components/download-button.tsx`) and handed to the share sheet ("Save
  to Files") in the home-screen app, or saved via a temporary link in a
  browser. A plain link used to replace the app with the raw file and no
  way back.
- **Profile photo** (Settings) and **receipt photos** (each expense, and the
  Add expense form): images are downsized and re-encoded as JPEG in the
  browser (which strips location metadata), uploaded straight to the user's
  own folder in the private `attachments` bucket, then recorded by a server
  action that checks the exact path shape and that the file exists. Files
  are only ever served through short-lived signed URLs (`/api/avatar`,
  `/api/attachments/[id]`). Deleting an expense or the account removes its
  files. No new migrations were needed (the bucket, `attachments` table and
  `profiles.avatar_url` already existed).
- **Logo**: a "V" drawn as a checkmark with the dot of the "i" on a glossy
  blue squircle -- `public/brand/verityio-mark.svg` (plus square and
  maskable variants and a 1024px PNG), used for the favicon, the app icons
  and `components/brand-mark.tsx`.
- **Expenses list** is now a phone-friendly list (with receipt and delete
  buttons per row) instead of a six-column table.
- **Hide balances**: an eye button on the dashboard's week card, the
  Budget page, the bank accounts card and the Pay & taxes header masks
  money figures (week earnings, spent/earned/kept, bank balances,
  transaction amounts, gross/deductions/net pay, the tax breakdown, and
  the annual income box, which turns into a masked field) as
  "••••••". Remembered per device in the `wl-hide-amounts` cookie
  (`lib/privacy.ts`), read by the app layout so pages render already
  masked. A screen-privacy convenience, not a security control.
- **Dashboard week totals** now include shifts from the start of a workweek
  that began in the previous month (previously only the current month's
  shifts were loaded, undercounting such weeks).
- **Daily overtime and double time** (migration 25): each job can add a
  daily overtime threshold, a daily double-time threshold and a double-time
  rate on top of the weekly threshold, with presets (40 h/week, 44 h/week,
  California, British Columbia, 8 h/day + 40 h/week, Colorado) that fill
  the fields. `splitShiftMinutes` in `lib/calculations/range-summary.ts`
  splits each shift by the job's minutes earlier that workday (the local
  date the shift starts) and its regular minutes earlier that workweek;
  hours already paid as daily overtime don't count toward the weekly
  threshold again. Double time defaults to twice the hourly rate. Every
  total (dashboard, jobs, pay periods, taxes, reports, budget, assistant)
  goes through this engine; the pay-period card shows "of which double
  time". Overtime law varies -- the presets are starting points, not
  legal advice.
- **Pay periods with a payday lag** (migration 27, `jobs.pay_lag_days`):
  a job can say which day its known pay date's period ended (e.g. paid
  Thursday Oct 8 for Sunday Sep 21 – Saturday Oct 4, a lag of 4); blank
  keeps "the day before payday". Pay & taxes now shows the **next
  paycheque** (its period, hours, gross, estimated deductions and net) and,
  when the lag means a later period is already being worked, **this pay
  period so far** (`getNextPaycheque` / `getCurrentPayPeriod` in
  `lib/calculations/payday.ts`).
- **Pay rounding**: `summarizeRangeByJob` now works out pay once per job
  from its total minutes at each rate, like payroll -- rounding each
  workweek separately could be a cent off (70 h at $25 showed $1,750.01).
- **Phone layout**: report bar charts scroll sideways inside their card
  (with whole-dollar labels) instead of widening the page, and the app's
  main area clips any horizontal overflow; the calendar's month name has
  its own line so the toolbar can't cover it.
- **Reminders** (migration 29, `lib/calculations/reminders.ts`, tested):
  before a scheduled shift (5-60 min, default 15), a missed clock-in nudge
  10 min after a scheduled start, clock out 10 min after a scheduled end,
  break due after 2-6 h of continuous work (default 5 h), break over at the
  usual break length, payday (now optional), plus the existing 12-hour shift
  and 1-hour break warnings. Users create their own repeating alerts
  (`custom_reminders`: name, type, local time, weekdays; up to 20) in
  Settings -> Reminders; clock-in alerts skip days already clocked in, and
  clock-out/break alerts only fire on the clock. The scheduler now runs
  every 5 minutes (pg_cron) with a 30-minute grace window, each reminder
  sent once via `notification_deliveries`. The same reminders show as
  banners on the Dashboard and Time pages (`lib/data/reminders.ts`), so
  they work in the app even without push.
- **Worldwide defaults** (migration 28, `lib/regional.ts`):
  - **Time zone follows the device** by default (`user_settings.auto_timezone`,
    Settings → "Set time zone automatically"): when the phone's zone differs
    from the account's, the app switches and says so; with it off, it asks
    once per zone. Records are stored as instants, so only display and the
    local day/week a shift counts toward change.
  - **Signup seeds currency and first day of the week** from the device's
    region (time zone first, then language tag), validated again by the
    `handle_new_user` trigger; the profile currency default is now USD
    instead of CAD.
  - **Regional formatting**: the device's full language tag (`wl-format`
    cookie, e.g. `en-GB`) sets date/time/number style when it matches the UI
    language -- 24-hour clocks and day/month order where that's the norm.
- **Pay & taxes shows the last paycheque** (`getLastPaycheque`): the
  paycheque just received, with its period, hours, gross and estimated net,
  to check against the pay stub; the next paycheque below it is labelled
  "so far" (no net estimate) while its period is still being worked. A note
  explains that a stub may also include vacation pay, holiday pay or tips.
- **Notifications**: the app now has a single root service worker,
  `public/OneSignalSDKWorker.js`, which imports OneSignal's worker and the
  offline shell (`sw.js`). OneSignal's dashboard ("Typical Site") setup looks
  for that file at the root, which previously 404'd, so no device could
  subscribe; one worker at `/` also suits iPhone home-screen apps. A failed
  "turn on" now shows the underlying reason. OneSignal's Site URL must be
  `https://verityio.vercel.app`.
- **Avatar** is served from `/api/avatar` with a year-long private cache
  keyed by its storage path, instead of a fresh signed URL on every page.
- **Photo uploads fixed**: profile photos and receipt photos never reached
  storage in production. The browser's Supabase client read its URL and key
  with a dynamic `process.env[name]` lookup, which Next.js can't inline into
  browser code, so it threw before uploading -- silently. `lib/supabase/env.ts`
  now reads each `NEXT_PUBLIC_` variable by name (guarded by a test), and
  upload failures always show an error.
- **Calendar** no longer flashes Compact before switching to the saved
  view (the choice is a cookie the server reads, `wl-calendar-view`), the
  arrows prefetch the neighbouring months so switching is instant, and a
  calendar-shaped loading screen replaced the dashboard-shaped one.
- **Speed**: the proxy verifies sessions with `getClaims()` (local JWT
  check against the project's keys) instead of an Auth round trip per
  request; the layout and page share one cached auth check and profile
  read per request (`lib/data/context.ts`); the dashboard runs all its
  queries in one parallel batch; the Supabase browser client is loaded
  only when a photo is uploaded.
- **Receipt scanning** (Plus, needs `ANTHROPIC_API_KEY`): "Scan a
  receipt" at the top of Add expense downsizes the photo in the browser,
  sends it (or a PDF, up to 3 MB) to `scanReceiptAction`, which asks Claude
  for structured output (merchant, total, currency, date, category) and
  re-validates it in `lib/ai/receipt-fields.ts` (amount format, a real date
  not in the future or over 10 years old, ISO currency). The fields are
  filled for the user to check -- nothing is saved until they press Save,
  and the receipt is attached to the expense as before. Images are never
  logged or stored by the scan itself.

## What's stubbed or missing

- **Migrations 25 (daily overtime), 26 (plan tiers) and 27 (pay lag) are applied**; the
  advisors flag nothing new.
- **Migrations 23 and 24 are applied** (October 6): `subscriptions` and the
  `bank_*` tables exist with RLS on. Verified as an authenticated user:
  inserting a paid subscription or a bank transaction is rejected
  (42501), and `bank_item_secrets` / other users' subscriptions return no
  rows. Advisors: `bank_item_secrets` "RLS enabled, no policy" is
  intentional (service-role only); "leaked password protection disabled" is
  an Auth dashboard setting.
- **Attachments**: receipts on expenses only; journal entries and shifts
  don't take files yet. `expenses.receipt_url` holds the first receipt's
  path as a "has a receipt" marker for lists.
- **Job detail tabs**: the spec describes Overview/Time/Journal/Expenses/Reports/Settings
  tabs per job. The current `/jobs/[id]` page is a single overview (stats +
  this month's shifts + edit), not tabbed.
- **PDF export**: via the browser's print dialog ("Save as PDF") with a
  print stylesheet, not a generated PDF file.
- **Notifications**: `user_settings.notifications_enabled` exists as a
  preference, but no actual push/email notifications are sent (payday and
  shift reminders are shown in-app only -- see Pay & Taxes below).
- **E2E browser test**: Playwright is installed but no `tests/e2e/` suite
  exists yet, and the sandboxed build environment used for this initial
  build could not reach the live Supabase project's domain over the
  network (outbound egress is allowlisted per-environment), so the running
  app itself was never exercised in a real browser here. The full flow was
  instead verified at the database layer directly (see `docs/security.md`).
  Run `npm run dev` with `.env.local` filled in from a network that can
  reach `*.supabase.co` to do a real browser pass.
- **Teams/business features**: not started (Phase 9 in the original spec).
- **Billing in production**: `STRIPE_SECRET_KEY` and
  `STRIPE_WEBHOOK_SECRET` are set in Vercel (October 6), so paid tiers are
  enforced. Prices are USD only; no Stripe Tax yet.
- **Rate limiting**: the assistant chat and receipt scanning are
  plan-gated but not rate limited yet (the AI needs a fair-use cap before
  Pro opens; see `docs/pricing.md`).
- **AI Assistant**: non-streaming (shows a "Thinking..." indicator, not
  token-by-token output), no conversation switcher (only the most recent
  conversation is resumed), and no rate limiting on the chat endpoint yet.
- **AI Assistant in production**: needs `ANTHROPIC_API_KEY` in the Vercel
  project; until it's set, `/assistant` shows a "not switched on yet"
  notice instead of a chat that can only fail.
- **Bank connections in production**: need `PLAID_CLIENT_ID`,
  `PLAID_SECRET`, `PLAID_ENV` and `BANK_TOKEN_ENCRYPTION_KEY` in Vercel, and
  Plaid production access (an application reviewed by Plaid) before real
  banks work; the sandbox only has test banks. No Plaid webhooks yet (sync
  is on demand plus every six hours) and no "update mode" re-login: a bank
  that needs a new sign-in is disconnected and connected again.
- **Tax preparation**: Verityio estimates withholding and exports records,
  but doesn't file returns; the Resources page links to official free
  filing help.
- **Translations**: French and Spanish were written in-house, not by a
  professional translator; province/state/city names in tax lines stay in
  English. Supabase's own auth error messages (e.g. on signup) and emails
  are still English. The unused `profiles.date_format` column is no longer
  exposed -- dates follow the language's conventions instead.
- **Pay & Taxes**: tax bracket data (`lib/calculations/tax/`) is a
  hand-written, point-in-time snapshot for the 2024 tax year, not pulled
  from a live feed -- see the caveats in `docs/tax.md`. No push/email
  payday reminders yet -- payday surfaces on the dashboard and `/taxes`
  when the app is open, but isn't pushed to the user in the background.

## Live deployment

- Production: **https://verityio.vercel.app** (Vercel project
  `workledger`). Earlier addresses -- `verity-work.vercel.app`,
  `workledgerio.vercel.app` and `workledger-three.vercel.app` -- redirect
  pages there (308, same path) from `proxy.ts`; `/api/` requests are never
  redirected, because the reminder scheduler's pg_net calls don't follow
  redirects.
- The reminder scheduler's Vault URL (`workledger_app_url`) points at
  `https://verityio.vercel.app` (updated October 6; the old
  `verity-work.vercel.app` alias was removed from the project).
- `NEXT_PUBLIC_SITE_URL` is the production URL (used for email links and
  push notification links). Supabase Auth's **Site URL** and **Redirect
  URLs** must list the same address, or confirmation/reset emails link to
  the wrong place -- that's a Supabase dashboard setting
  (Authentication -> URL Configuration).
- The admin client uses `SUPABASE_SECRET_KEY` from the Vercel Supabase
  integration because `SUPABASE_SERVICE_ROLE_KEY` is blank there (see
  `docs/security.md`).
- `NEXT_PUBLIC_ONESIGNAL_APP_ID` is set (OneSignal app
  `023dc5b1-…`; the worker in `public/push/onesignal/` matches OneSignal's
  v16 download), and so are `ONESIGNAL_REST_API_KEY` and the Stripe keys.
  `ANTHROPIC_API_KEY` and `BANK_TOKEN_ENCRYPTION_KEY` are **not** yet set
  (the Plaid sandbox keys `PLAID_CLIENT_ID`/`PLAID_SECRET`/`PLAID_ENV` are),
  so the AI assistant, receipt scanning and bank connections show "not
  switched on yet", and Pro shows "Coming soon".

## Name

The product was renamed from WorkLedger to Verity, then to **Verityio** ("The true record of
your work."). The name lives in `lib/brand.ts` and the message
dictionaries. Internal identifiers keep the old name on purpose -- the
`wl-` cookies, `workledger:` localStorage keys, `workledger_*` Vault
secrets, the `workledger-reminders` cron job, the Vercel project, the
GitHub repository and the local folder -- because renaming them would reset
users' saved preferences or require infrastructure moves for no visible
benefit.

Credit and trademark notice: "Built by DAO · Verityio™ is a trademark of
Nexora Digital Systems." (`BUILT_BY` / `TRADEMARK_OWNER` in `lib/brand.ts`,
translated strings `common.builtBy` / `common.trademark`, rendered by
`components/brand-credit.tsx`). It appears in the landing-page footer, under
the sign-in/register forms, on the Help page and on the mobile More screen.

## Live Supabase project

- Project: `WorkLedger` (ref `hdeshlblsdsplpyayanz`, `us-east-1`), created
  under the same organization as the user's other projects, on the free
  tier.
- To free up a project slot, `gloworganicatelier@gmail.com's Project` was
  paused (with explicit user confirmation) — it can be resumed from the
  Supabase dashboard at any time.
- `.env.local` (gitignored) has the real project URL and anon key wired up.
  `SUPABASE_SERVICE_ROLE_KEY` is a placeholder — fill in the real value from
  the Supabase dashboard's API settings before using account deletion or
  relying on audit logging locally.
