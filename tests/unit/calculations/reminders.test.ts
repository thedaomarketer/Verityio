import { describe, expect, it } from "vitest";

import { dueReminders, type ReminderInput } from "@/lib/calculations/reminders";

const TZ = "America/Toronto";

function input(overrides: Partial<ReminderInput>): ReminderInput {
  return {
    now: new Date("2024-06-14T14:00:00Z"), // Fri Jun 14, 10:00 in Toronto
    timezone: TZ,
    activeShift: null,
    openBreak: null,
    paydays: [],
    holidayNames: new Map(),
    ...overrides,
  };
}

describe("dueReminders", () => {
  it("nothing is due for an idle user", () => {
    expect(dueReminders(input({}))).toEqual([]);
  });

  it("flags a shift open for 12 hours or more, once per shift", () => {
    const shift = { id: "s1", startedAt: "2024-06-14T02:00:00Z", jobName: "Maple" }; // 12h ago
    expect(dueReminders(input({ activeShift: shift }))).toEqual([
      { kind: "long_shift", dedupeKey: "long_shift:s1", jobName: "Maple", minutes: 720 },
    ]);
    const younger = { ...shift, startedAt: "2024-06-14T02:01:00Z" }; // 11h59m
    expect(dueReminders(input({ activeShift: younger }))).toEqual([]);
  });

  it("flags a break open for an hour or more", () => {
    const openBreak = { id: "b1", startedAt: "2024-06-14T12:59:00Z" };
    expect(dueReminders(input({ openBreak }))).toEqual([{ kind: "long_break", dedupeKey: "long_break:b1", minutes: 61 }]);
    expect(dueReminders(input({ openBreak: { id: "b2", startedAt: "2024-06-14T13:30:00Z" } }))).toEqual([]);
  });

  it("sends a payday reminder on the local payday date, after 8am local", () => {
    const paydays = [{ jobId: "j1", jobName: "Maple", nextPayday: new Date("2024-06-14T04:00:00Z") }];
    expect(dueReminders(input({ paydays }))).toEqual([
      { kind: "payday", dedupeKey: "payday:j1:2024-06-14", jobName: "Maple", holidayName: null },
    ]);
    // 7:30 in Toronto: too early.
    expect(dueReminders(input({ paydays, now: new Date("2024-06-14T11:30:00Z") }))).toEqual([]);
    // The day before: not yet.
    expect(dueReminders(input({ paydays, now: new Date("2024-06-13T20:00:00Z") }))).toEqual([]);
  });

  it("uses the user's local date, not UTC, near midnight", () => {
    // 23:30 Jun 14 in Toronto is already Jun 15 in UTC.
    const now = new Date("2024-06-15T03:30:00Z");
    const paydays = [{ jobId: "j1", jobName: "Maple", nextPayday: new Date("2024-06-14T04:00:00Z") }];
    expect(dueReminders(input({ now, paydays })).map((r) => r.dedupeKey)).toEqual(["payday:j1:2024-06-14"]);
  });

  it("mentions a public holiday that falls on payday", () => {
    const now = new Date("2024-07-01T14:00:00Z");
    const paydays = [{ jobId: "j1", jobName: "Maple", nextPayday: new Date("2024-07-01T04:00:00Z") }];
    const holidayNames = new Map([["2024-07-01", "Canada Day"]]);
    expect(dueReminders(input({ now, paydays, holidayNames }))[0]).toMatchObject({ holidayName: "Canada Day" });
  });
});

describe("clock-in, clock-out, break and custom reminders", () => {
  const settings = {
    beforeShiftMinutes: 15,
    clockOut: true,
    breakAfterMinutes: 300,
    breakOver: true,
    defaultBreakMinutes: 30,
    payday: true,
  };
  // now = Fri Jun 14 2024, 10:00 Toronto (14:00Z)
  const at = (minutesFromNow: number) => new Date(new Date("2024-06-14T14:00:00Z").getTime() + minutesFromNow * 60_000).toISOString();
  const kinds = (overrides: Partial<ReminderInput>) => dueReminders(input({ settings, ...overrides })).map((r) => r.dedupeKey);

  it("reminds before a scheduled shift, then nudges if it started without a clock-in", () => {
    const shift = { id: "shift:a", start: at(10), end: at(490), jobName: "Maple" };
    expect(kinds({ upcomingShifts: [shift] })).toEqual(["shift_soon:shift:a"]);
    expect(kinds({ upcomingShifts: [{ ...shift, start: at(20) }] })).toEqual([]); // too early
    expect(kinds({ upcomingShifts: [{ ...shift, start: at(-12) }] })).toEqual(["missed_clock_in:shift:a"]);
    expect(kinds({ upcomingShifts: [{ ...shift, start: at(-60) }] })).toEqual([]); // too late to nag
  });

  it("stays quiet about clocking in once you're clocked in, or when turned off", () => {
    const shift = { id: "shift:a", start: at(10), end: null, jobName: "Maple" };
    expect(kinds({ upcomingShifts: [shift], activeShift: { id: "s1", startedAt: at(-1), jobName: "Maple" } })).toEqual([]);
    expect(dueReminders(input({ settings: { ...settings, beforeShiftMinutes: 0 }, upcomingShifts: [shift] }))).toEqual([]);
  });

  it("reminds to clock out after the scheduled end", () => {
    const activeShift = { id: "s1", startedAt: at(-200), jobName: "Maple", scheduledEnd: at(-11), endedBreaks: [at(-100)] };
    expect(kinds({ activeShift })).toEqual(["clock_out:s1"]);
    expect(kinds({ activeShift: { ...activeShift, scheduledEnd: at(-5) } })).toEqual([]);
    expect(dueReminders(input({ settings: { ...settings, clockOut: false }, activeShift }))).toEqual([]);
  });

  it("reminds to take a break after a long stretch, counting from the last break", () => {
    const activeShift = { id: "s1", startedAt: at(-301), jobName: "Maple", endedBreaks: [] as string[] };
    expect(kinds({ activeShift })).toEqual(["break_due:s1:0"]);
    expect(kinds({ activeShift: { ...activeShift, endedBreaks: [at(-120)] } })).toEqual([]);
    expect(kinds({ activeShift: { ...activeShift, startedAt: at(-700), endedBreaks: [at(-310)] } })).toEqual(["break_due:s1:1"]);
    // Not while a break is running.
    expect(kinds({ activeShift, openBreak: { id: "b1", startedAt: at(-5) } })).toEqual([]);
  });

  it("says when the usual break length is up", () => {
    const activeShift = { id: "s1", startedAt: at(-120), jobName: "Maple" };
    expect(kinds({ activeShift, openBreak: { id: "b1", startedAt: at(-31) } })).toEqual(["break_over:b1"]);
    expect(kinds({ activeShift, openBreak: { id: "b1", startedAt: at(-20) } })).toEqual([]);
  });

  it("fires custom alerts at their local time on chosen days, and skips ones that don't apply", () => {
    const alert = { id: "c1", label: "Clock in!", kind: "clock_in" as const, timeOfDay: "09:50:00", days: [1, 2, 3, 4, 5] };
    expect(kinds({ customReminders: [alert] })).toEqual(["custom:c1:2024-06-14"]); // Friday, 10 minutes late is fine
    expect(kinds({ customReminders: [{ ...alert, days: [0, 6] }] })).toEqual([]); // weekends only
    expect(kinds({ customReminders: [{ ...alert, timeOfDay: "09:00" }] })).toEqual([]); // an hour ago
    expect(kinds({ customReminders: [{ ...alert, timeOfDay: "10:05" }] })).toEqual([]); // not yet
    expect(kinds({ customReminders: [alert], activeShift: { id: "s1", startedAt: at(-5), jobName: "Maple" } })).toEqual([]);
  });

  it("can turn the payday reminder off", () => {
    const paydays = [{ jobId: "j1", jobName: "Maple", nextPayday: new Date("2024-06-14T04:00:00Z") }];
    expect(dueReminders(input({ paydays, settings: { ...settings, payday: false } }))).toEqual([]);
  });
});
