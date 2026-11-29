import "server-only";

import { dueReminders, type DueReminder } from "@/lib/calculations";
import { createClient } from "@/lib/supabase/server";
import { reminderSettingsFrom } from "@/lib/push/reminder-messages";
import type { UserContext } from "./context";

/** Reminders shown inside the app (payday has its own card, so it's left out). */
const IN_APP_KINDS = new Set<DueReminder["kind"]>([
  "shift_soon",
  "missed_clock_in",
  "clock_out",
  "break_due",
  "break_over",
  "long_shift",
  "long_break",
  "custom",
]);

/**
 * The same reminders the push scheduler would send right now, for the
 * banner on the Dashboard and Time pages -- so reminders still work while
 * the app is open even if notifications aren't turned on for this device.
 * Read through RLS; nothing is recorded (that's the scheduler's job).
 */
export async function getInAppReminders(ctx: UserContext): Promise<DueReminder[]> {
  const supabase = await createClient();
  const now = new Date();
  const windowStart = new Date(now.getTime() - 60 * 60_000).toISOString();
  const windowEnd = new Date(now.getTime() + 3 * 60 * 60_000).toISOString();

  const [{ data: settings }, { data: active }, { data: scheduled }, { data: entries }, { data: custom }] = await Promise.all([
    supabase
      .from("user_settings")
      .select("notifications_enabled, default_break_minutes, remind_before_shift_minutes, remind_clock_out, remind_break_after_minutes, remind_break_over, remind_payday")
      .eq("user_id", ctx.userId)
      .maybeSingle(),
    supabase
      .from("shifts")
      .select("id, actual_start, scheduled_end, job:jobs(name), breaks(id, started_at, ended_at)")
      .eq("user_id", ctx.userId)
      .eq("status", "active")
      .maybeSingle(),
    supabase
      .from("shifts")
      .select("id, scheduled_start, scheduled_end, job:jobs(name)")
      .eq("user_id", ctx.userId)
      .eq("status", "scheduled")
      .is("actual_start", null)
      .gte("scheduled_start", windowStart)
      .lt("scheduled_start", windowEnd),
    supabase
      .from("schedule_entries")
      .select("id, start_at, end_at, status, job:jobs(name)")
      .eq("user_id", ctx.userId)
      .gte("start_at", windowStart)
      .lt("start_at", windowEnd),
    supabase.from("custom_reminders").select("id, label, kind, time_of_day, days").eq("user_id", ctx.userId).eq("enabled", true),
  ]);
  if (!settings?.notifications_enabled) return [];

  const breaks = active?.breaks ?? [];
  const openBreak = breaks.find((b) => !b.ended_at) ?? null;

  return dueReminders({
    now,
    timezone: ctx.timezone,
    activeShift:
      active && active.actual_start
        ? {
            id: active.id,
            startedAt: active.actual_start,
            jobName: active.job?.name ?? "",
            scheduledEnd: active.scheduled_end,
            endedBreaks: breaks.map((b) => b.ended_at).filter((end): end is string => Boolean(end)),
          }
        : null,
    openBreak: openBreak ? { id: openBreak.id, startedAt: openBreak.started_at } : null,
    paydays: [],
    holidayNames: new Map(),
    upcomingShifts: [
      ...(scheduled ?? [])
        .filter((s) => s.scheduled_start)
        .map((s) => ({ id: `shift:${s.id}`, start: s.scheduled_start!, end: s.scheduled_end, jobName: s.job?.name ?? "" })),
      ...(entries ?? [])
        .filter((e) => e.status !== "cancelled")
        .map((e) => ({ id: `entry:${e.id}`, start: e.start_at, end: e.end_at, jobName: e.job?.name ?? "" })),
    ],
    customReminders: (custom ?? []).map((r) => ({ id: r.id, label: r.label, kind: r.kind, timeOfDay: r.time_of_day, days: r.days })),
    settings: reminderSettingsFrom(settings),
  }).filter((reminder) => IN_APP_KINDS.has(reminder.kind));
}
