import "server-only";

import { dueReminders, getNextPayday, holidayDisplayName, holidaysByDate, holidaysForRegion, localDateString } from "@/lib/calculations";
import type { PayFrequency } from "@/lib/calculations/payday";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { MESSAGES } from "@/lib/i18n/messages";
import { fetchPublicHolidays, type HolidayCountry } from "@/lib/holidays/nager";
import { createAdminClient } from "@/lib/supabase/admin";
import { safeTimeZone } from "@/lib/timezone";
import { sendPush } from "./onesignal";
import { messageFor, reminderSettingsFrom } from "./reminder-messages";

export interface ReminderRunSummary {
  users: number;
  due: number;
  sent: number;
  failed: number;
}

/**
 * One pass of the reminder scheduler (called every 15 minutes, see
 * app/api/cron/notifications). Only users with at least one linked device and
 * the Notifications preference on are considered. Each reminder is claimed in
 * notification_deliveries before sending, so overlapping runs can't double-send;
 * a failed send releases the claim so the next run retries.
 */
export async function runReminders(now: Date = new Date()): Promise<ReminderRunSummary> {
  const admin = createAdminClient();
  const summary: ReminderRunSummary = { users: 0, due: 0, sent: 0, failed: 0 };

  const { data: subscriptions, error: subscriptionsError } = await admin
    .from("push_subscriptions")
    .select("user_id, onesignal_id");
  if (subscriptionsError) throw subscriptionsError;

  const devicesByUser = new Map<string, string[]>();
  for (const s of subscriptions ?? []) {
    devicesByUser.set(s.user_id, [...(devicesByUser.get(s.user_id) ?? []), s.onesignal_id]);
  }
  if (devicesByUser.size === 0) return summary;

  const { data: settingsRows } = await admin
    .from("user_settings")
    .select(
      "user_id, notifications_enabled, tax_country, tax_region, default_break_minutes, remind_before_shift_minutes, remind_clock_out, remind_break_after_minutes, remind_break_over, remind_payday"
    )
    .in("user_id", [...devicesByUser.keys()])
    .eq("notifications_enabled", true);
  const userIds = (settingsRows ?? []).map((s) => s.user_id);
  summary.users = userIds.length;
  if (userIds.length === 0) return summary;

  // Scheduled work from an hour ago to three hours ahead: enough for "starts soon" and "missed clock-in".
  const windowStart = new Date(now.getTime() - 60 * 60_000).toISOString();
  const windowEnd = new Date(now.getTime() + 3 * 60 * 60_000).toISOString();
  const [
    { data: profiles },
    { data: activeShifts },
    { data: openBreaks },
    { data: jobs },
    { data: scheduledShifts },
    { data: scheduleEntries },
    { data: customRows },
  ] = await Promise.all([
    admin.from("profiles").select("id, timezone, locale").in("id", userIds),
    admin
      .from("shifts")
      .select("id, user_id, actual_start, scheduled_end, job:jobs(name), breaks(ended_at)")
      .eq("status", "active")
      .in("user_id", userIds),
    admin.from("breaks").select("id, user_id, started_at").is("ended_at", null).in("user_id", userIds),
    admin
      .from("jobs")
      .select("id, user_id, name, pay_frequency, pay_anchor_date")
      .eq("is_active", true)
      .not("pay_frequency", "is", null)
      .not("pay_anchor_date", "is", null)
      .in("user_id", userIds),
    admin
      .from("shifts")
      .select("id, user_id, scheduled_start, scheduled_end, job:jobs(name)")
      .eq("status", "scheduled")
      .is("actual_start", null)
      .gte("scheduled_start", windowStart)
      .lt("scheduled_start", windowEnd)
      .in("user_id", userIds),
    admin
      .from("schedule_entries")
      .select("id, user_id, start_at, end_at, status, job:jobs(name)")
      .gte("start_at", windowStart)
      .lt("start_at", windowEnd)
      .in("user_id", userIds),
    admin.from("custom_reminders").select("id, user_id, label, kind, time_of_day, days").eq("enabled", true).in("user_id", userIds),
  ]);

  // Holiday lists per country/year (each fetch is cached for a week).
  const holidayCache = new Map<string, Awaited<ReturnType<typeof fetchPublicHolidays>>>();
  async function holidayNamesFor(country: HolidayCountry, region: string | null, timezone: string, locale: Locale) {
    const year = Number(localDateString(now, timezone).slice(0, 4));
    const key = `${country}:${year}`;
    if (!holidayCache.has(key)) holidayCache.set(key, await fetchPublicHolidays(year, country));
    const byDate = holidaysByDate(holidaysForRegion(holidayCache.get(key) ?? [], country, region));
    return new Map([...byDate].map(([date, h]) => [date, holidayDisplayName(h, locale)]));
  }

  for (const settings of settingsRows ?? []) {
    const userId = settings.user_id;
    const profile = profiles?.find((p) => p.id === userId);
    const timezone = safeTimeZone(profile?.timezone);
    const locale: Locale = isLocale(profile?.locale) ? profile.locale : "en";
    const m = MESSAGES[locale];

    const shift = activeShifts?.find((s) => s.user_id === userId && s.actual_start);
    const openBreak = openBreaks?.find((b) => b.user_id === userId);
    const paydays = (jobs ?? [])
      .filter((j) => j.user_id === userId)
      .map((j) => ({
        jobId: j.id,
        jobName: j.name,
        nextPayday: getNextPayday(j.pay_anchor_date!, j.pay_frequency as PayFrequency, timezone, now),
      }));

    const holidayNames =
      settings.tax_country && paydays.length > 0
        ? await holidayNamesFor(settings.tax_country, settings.tax_region, timezone, locale)
        : new Map<string, string>();

    const upcomingShifts = [
      ...(scheduledShifts ?? [])
        .filter((s) => s.user_id === userId && s.scheduled_start)
        .map((s) => ({ id: `shift:${s.id}`, start: s.scheduled_start!, end: s.scheduled_end, jobName: s.job?.name ?? "" })),
      ...(scheduleEntries ?? [])
        .filter((e) => e.user_id === userId && e.status !== "cancelled")
        .map((e) => ({ id: `entry:${e.id}`, start: e.start_at, end: e.end_at, jobName: e.job?.name ?? "" })),
    ];

    const due = dueReminders({
      now,
      timezone,
      activeShift: shift
        ? {
            id: shift.id,
            startedAt: shift.actual_start!,
            jobName: shift.job?.name ?? "",
            scheduledEnd: shift.scheduled_end,
            endedBreaks: (shift.breaks ?? []).map((b) => b.ended_at).filter((end): end is string => Boolean(end)),
          }
        : null,
      openBreak: openBreak ? { id: openBreak.id, startedAt: openBreak.started_at } : null,
      paydays,
      holidayNames,
      upcomingShifts,
      customReminders: (customRows ?? [])
        .filter((r) => r.user_id === userId)
        .map((r) => ({ id: r.id, label: r.label, kind: r.kind, timeOfDay: r.time_of_day, days: r.days })),
      settings: reminderSettingsFrom(settings),
    });
    summary.due += due.length;

    for (const reminder of due) {
      const { data: claimed } = await admin
        .from("notification_deliveries")
        .upsert(
          { user_id: userId, kind: reminder.kind, dedupe_key: reminder.dedupeKey },
          { onConflict: "user_id,dedupe_key", ignoreDuplicates: true }
        )
        .select("id");
      if (!claimed || claimed.length === 0) continue; // already sent

      const sent = await sendPush({ subscriptionIds: devicesByUser.get(userId) ?? [], ...messageFor(reminder, m, locale) });
      if (sent) {
        summary.sent++;
      } else {
        summary.failed++;
        await admin.from("notification_deliveries").delete().eq("id", claimed[0].id);
      }
    }
  }

  return summary;
}
