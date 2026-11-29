import { formatInTimeZone } from "date-fns-tz";

import { localDateString, localDateTimeToInstant } from "./local-time";

/**
 * Which push reminders are due for one user right now. Pure and
 * deterministic: the scheduler (lib/push/reminders.ts) runs it every 15
 * minutes, and `dedupeKey` -- recorded in notification_deliveries -- makes
 * each reminder fire at most once however often it runs.
 */

/** A shift still open after this long has probably been forgotten. */
export const LONG_SHIFT_MINUTES = 12 * 60;
/** A break still open after this long has probably been forgotten. */
export const LONG_BREAK_MINUTES = 60;
/** Payday reminders wait until this local hour, so nobody is woken at midnight. */
export const PAYDAY_REMINDER_HOUR = 8;

/** How long after its moment a time-based reminder may still go out (covers a late or skipped scheduler run). */
export const REMINDER_GRACE_MINUTES = 30;
/** A scheduled shift not clocked into this long after it started gets a "did you forget?" nudge. */
export const MISSED_CLOCK_IN_MINUTES = 10;
/** Nudge to clock out this long after a scheduled shift's end. */
export const CLOCK_OUT_AFTER_END_MINUTES = 10;

export interface ReminderSettings {
  /** Minutes before a scheduled shift to remind; 0 = off (also turns off the missed clock-in nudge). */
  beforeShiftMinutes: number;
  /** Remind to clock out once a scheduled shift's end has passed. */
  clockOut: boolean;
  /** Remind to take a break after this many minutes of continuous work; 0 = off. */
  breakAfterMinutes: number;
  /** Remind when a break reaches the usual break length. */
  breakOver: boolean;
  /** The usual break length (Preferences), for "break's over". */
  defaultBreakMinutes: number;
  payday: boolean;
}

export interface UpcomingShift {
  /** Unique per scheduled item, e.g. "shift:<id>" or "entry:<id>". */
  id: string;
  start: string;
  end: string | null;
  jobName: string;
}

export interface CustomReminder {
  id: string;
  label: string;
  kind: "clock_in" | "clock_out" | "break" | "custom";
  /** Local wall-clock time, "HH:MM" (seconds ignored). */
  timeOfDay: string;
  /** Local weekdays, 0 = Sunday. */
  days: number[];
}

export interface ReminderInput {
  now: Date;
  timezone: string;
  activeShift: {
    id: string;
    startedAt: string;
    jobName: string;
    /** When the shift was scheduled to end, if it came from the schedule. */
    scheduledEnd?: string | null;
    /** End times of breaks already taken on this shift. */
    endedBreaks?: string[];
  } | null;
  openBreak: { id: string; startedAt: string } | null;
  paydays: { jobId: string; jobName: string; nextPayday: Date }[];
  /** Holiday names by yyyy-mm-dd, for the user's region. */
  holidayNames: Map<string, string>;
  /** Scheduled shifts around now. */
  upcomingShifts?: UpcomingShift[];
  customReminders?: CustomReminder[];
  /** Absent = only the original long-shift / long-break / payday reminders. */
  settings?: ReminderSettings;
}

export type DueReminder =
  | { kind: "long_shift"; dedupeKey: string; jobName: string; minutes: number }
  | { kind: "long_break"; dedupeKey: string; minutes: number }
  | { kind: "payday"; dedupeKey: string; jobName: string; holidayName: string | null }
  | { kind: "shift_soon"; dedupeKey: string; jobName: string; minutesUntil: number }
  | { kind: "missed_clock_in"; dedupeKey: string; jobName: string; minutesLate: number }
  | { kind: "clock_out"; dedupeKey: string; jobName: string; minutesPastEnd: number }
  | { kind: "break_due"; dedupeKey: string; minutesWorked: number }
  | { kind: "break_over"; dedupeKey: string; minutes: number }
  | { kind: "custom"; dedupeKey: string; label: string; reminderKind: CustomReminder["kind"] };

function minutesSince(iso: string, now: Date): number {
  return Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000);
}

export function dueReminders(input: ReminderInput): DueReminder[] {
  const { now, timezone } = input;
  const due: DueReminder[] = [];

  if (input.activeShift) {
    const minutes = minutesSince(input.activeShift.startedAt, now);
    if (minutes >= LONG_SHIFT_MINUTES) {
      due.push({
        kind: "long_shift",
        dedupeKey: `long_shift:${input.activeShift.id}`,
        jobName: input.activeShift.jobName,
        minutes,
      });
    }
  }

  if (input.openBreak) {
    const minutes = minutesSince(input.openBreak.startedAt, now);
    if (minutes >= LONG_BREAK_MINUTES) {
      due.push({ kind: "long_break", dedupeKey: `long_break:${input.openBreak.id}`, minutes });
    }
  }

  const settings = input.settings;
  const today = localDateString(now, timezone);
  const localHour = Number(formatInTimeZone(now, timezone, "H"));
  if (settings) due.push(...scheduleReminders(input, settings, today));
  if (localHour >= PAYDAY_REMINDER_HOUR && (!settings || settings.payday)) {
    for (const payday of input.paydays) {
      if (localDateString(payday.nextPayday, timezone) !== today) continue;
      due.push({
        kind: "payday",
        dedupeKey: `payday:${payday.jobId}:${today}`,
        jobName: payday.jobName,
        holidayName: input.holidayNames.get(today) ?? null,
      });
    }
  }

  return due;
}

function minutesBetween(from: string | Date, to: Date): number {
  return Math.floor((to.getTime() - new Date(from).getTime()) / 60_000);
}

/** Clock-in, clock-out, break and custom reminders. */
function scheduleReminders(input: ReminderInput, settings: ReminderSettings, today: string): DueReminder[] {
  const { now, timezone, activeShift, openBreak } = input;
  const due: DueReminder[] = [];

  // Before a scheduled shift, and a nudge if it started without a clock-in.
  if (!activeShift && settings.beforeShiftMinutes > 0) {
    for (const shift of input.upcomingShifts ?? []) {
      const untilStart = -minutesBetween(shift.start, now);
      if (untilStart <= settings.beforeShiftMinutes && untilStart > -MISSED_CLOCK_IN_MINUTES) {
        if (untilStart >= 0) {
          due.push({ kind: "shift_soon", dedupeKey: `shift_soon:${shift.id}`, jobName: shift.jobName, minutesUntil: untilStart });
        }
      } else if (-untilStart >= MISSED_CLOCK_IN_MINUTES && -untilStart < MISSED_CLOCK_IN_MINUTES + REMINDER_GRACE_MINUTES) {
        const stillScheduled = !shift.end || new Date(shift.end) > now;
        if (stillScheduled) {
          due.push({ kind: "missed_clock_in", dedupeKey: `missed_clock_in:${shift.id}`, jobName: shift.jobName, minutesLate: -untilStart });
        }
      }
    }
  }

  if (activeShift) {
    // Scheduled end has passed and they're still on the clock.
    if (settings.clockOut && activeShift.scheduledEnd) {
      const pastEnd = minutesBetween(activeShift.scheduledEnd, now);
      if (pastEnd >= CLOCK_OUT_AFTER_END_MINUTES && pastEnd < CLOCK_OUT_AFTER_END_MINUTES + 3 * 60) {
        due.push({ kind: "clock_out", dedupeKey: `clock_out:${activeShift.id}`, jobName: activeShift.jobName, minutesPastEnd: pastEnd });
      }
    }

    // Long stretch of work without a break (counted from the last break's end).
    if (settings.breakAfterMinutes > 0 && !openBreak) {
      const ended = (activeShift.endedBreaks ?? []).filter(Boolean);
      const since = ended.reduce((latest, end) => (end > latest ? end : latest), activeShift.startedAt);
      const worked = minutesBetween(since, now);
      if (worked >= settings.breakAfterMinutes) {
        due.push({ kind: "break_due", dedupeKey: `break_due:${activeShift.id}:${ended.length}`, minutesWorked: worked });
      }
    }
  }

  // The usual break length is up (the hour-long "still on break?" stays separate).
  if (openBreak && settings.breakOver && settings.defaultBreakMinutes > 0) {
    const minutes = minutesBetween(openBreak.startedAt, now);
    if (minutes >= settings.defaultBreakMinutes && minutes < LONG_BREAK_MINUTES) {
      due.push({ kind: "break_over", dedupeKey: `break_over:${openBreak.id}`, minutes });
    }
  }

  // User-created alerts, at their local time on their chosen weekdays.
  const weekday = Number(formatInTimeZone(now, timezone, "i")) % 7; // ISO 1-7 (Mon-Sun) -> 0 = Sunday
  for (const reminder of input.customReminders ?? []) {
    if (!reminder.days.includes(weekday)) continue;
    const at = localDateTimeToInstant(today, reminder.timeOfDay.slice(0, 5), timezone);
    const late = minutesBetween(at, now);
    if (late < 0 || late >= REMINDER_GRACE_MINUTES) continue;
    // Skip alerts that no longer make sense right now.
    if (reminder.kind === "clock_in" && activeShift) continue;
    if (reminder.kind === "clock_out" && !activeShift) continue;
    if (reminder.kind === "break" && (!activeShift || openBreak)) continue;
    due.push({ kind: "custom", dedupeKey: `custom:${reminder.id}:${today}`, label: reminder.label, reminderKind: reminder.kind });
  }

  return due;
}
