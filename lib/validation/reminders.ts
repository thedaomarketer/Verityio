import { z } from "zod";

import { v } from "@/lib/i18n/validation";

export const BEFORE_SHIFT_OPTIONS = [0, 5, 10, 15, 30, 60] as const;
export const BREAK_AFTER_OPTIONS = [0, 120, 180, 240, 300, 360] as const;
export const CUSTOM_REMINDER_KINDS = ["clock_in", "clock_out", "break", "custom"] as const;
export const MAX_CUSTOM_REMINDERS = 20;

export const reminderSettingsSchema = z.object({
  beforeShiftMinutes: z.coerce.number().int().refine((n) => (BEFORE_SHIFT_OPTIONS as readonly number[]).includes(n)),
  clockOut: z.boolean(),
  breakAfterMinutes: z.coerce.number().int().refine((n) => (BREAK_AFTER_OPTIONS as readonly number[]).includes(n)),
  breakOver: z.boolean(),
  payday: z.boolean(),
});

export const customReminderSchema = z.object({
  label: z.string().trim().min(1, v("reminderLabelRequired")).max(80),
  kind: z.enum(CUSTOM_REMINDER_KINDS),
  timeOfDay: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, v("reminderTimeInvalid")),
  days: z
    .array(z.coerce.number().int().min(0).max(6))
    .min(1, v("reminderDaysRequired"))
    .max(7)
    .transform((days) => [...new Set(days)].sort()),
});
