import { describe, expect, it } from "vitest";

import { customReminderSchema } from "@/lib/validation/reminders";

const base = { label: "Clock in", kind: "clock_in", days: ["1", "2", "3", "4", "5"] };

describe("customReminderSchema", () => {
  it.each([
    ["08:45", "08:45"],
    ["08:45:00", "08:45"], // iOS Safari
    ["08:45:00.000", "08:45"],
    ["8:45", "08:45"],
    [" 20:05 ", "20:05"],
    ["23:59", "23:59"],
    ["00:00", "00:00"],
  ])("accepts %j as %s", (timeOfDay, expected) => {
    const parsed = customReminderSchema.safeParse({ ...base, timeOfDay });
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.timeOfDay).toBe(expected);
  });

  it.each(["24:00", "12:60", "", "noon", "1245"])("rejects %j", (timeOfDay) => {
    expect(customReminderSchema.safeParse({ ...base, timeOfDay }).success).toBe(false);
  });

  it("requires at least one day and dedupes and sorts them", () => {
    expect(customReminderSchema.safeParse({ ...base, timeOfDay: "08:45", days: [] }).success).toBe(false);
    const parsed = customReminderSchema.safeParse({ ...base, timeOfDay: "08:45", days: ["5", "1", "5"] });
    expect(parsed.success && parsed.data.days).toEqual([1, 5]);
  });
});
