import type { DueReminder, ReminderSettings } from "@/lib/calculations";
import { formatMinutesAsHours } from "@/lib/format";
import { fmt, type Locale } from "@/lib/i18n/config";
import type { MESSAGES } from "@/lib/i18n/messages";

/** Reminder preferences from a user_settings row. */
export function reminderSettingsFrom(row: {
  default_break_minutes: number;
  remind_before_shift_minutes: number;
  remind_clock_out: boolean;
  remind_break_after_minutes: number;
  remind_break_over: boolean;
  remind_payday: boolean;
}): ReminderSettings {
  return {
    beforeShiftMinutes: row.remind_before_shift_minutes,
    clockOut: row.remind_clock_out,
    breakAfterMinutes: row.remind_break_after_minutes,
    breakOver: row.remind_break_over,
    defaultBreakMinutes: row.default_break_minutes,
    payday: row.remind_payday,
  };
}

export function messageFor(reminder: DueReminder, m: (typeof MESSAGES)[Locale], locale: Locale): { title: string; body: string; path: string } {
  const n = m.notifications;
  switch (reminder.kind) {
    case "long_shift":
      return {
        title: n.longShiftTitle,
        body: fmt(n.longShiftBody, { job: reminder.jobName, duration: formatMinutesAsHours(reminder.minutes, locale) }),
        path: "/time",
      };
    case "long_break":
      return {
        title: n.longBreakTitle,
        body: fmt(n.longBreakBody, { duration: formatMinutesAsHours(reminder.minutes, locale) }),
        path: "/time",
      };
    case "payday":
      return {
        title: n.paydayTitle,
        body: reminder.holidayName
          ? fmt(n.paydayHolidayBody, { job: reminder.jobName, holiday: reminder.holidayName })
          : fmt(n.paydayBody, { job: reminder.jobName }),
        path: "/taxes",
      };
    case "shift_soon":
      return {
        title: n.shiftSoonTitle,
        body: fmt(reminder.minutesUntil > 0 ? n.shiftSoonBody : n.shiftNowBody, { job: reminder.jobName, minutes: reminder.minutesUntil }),
        path: "/time",
      };
    case "missed_clock_in":
      return { title: n.missedClockInTitle, body: fmt(n.missedClockInBody, { job: reminder.jobName }), path: "/time" };
    case "clock_out":
      return { title: n.clockOutTitle, body: fmt(n.clockOutBody, { job: reminder.jobName }), path: "/time" };
    case "break_due":
      return {
        title: n.breakDueTitle,
        body: fmt(n.breakDueBody, { duration: formatMinutesAsHours(reminder.minutesWorked, locale) }),
        path: "/time",
      };
    case "break_over":
      return {
        title: n.breakOverTitle,
        body: fmt(n.breakOverBody, { duration: formatMinutesAsHours(reminder.minutes, locale) }),
        path: "/time",
      };
    case "custom":
      return { title: reminder.label, body: n.customBody[reminder.reminderKind], path: "/time" };
  }
}
