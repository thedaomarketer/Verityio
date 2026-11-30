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
  // Browsers differ: iOS Safari can submit "08:45:00" (or "08:45:00.000") and
  // some keyboards "8:45"; store a plain zero-padded "HH:MM" either way.
  timeOfDay: z
    .string()
    .trim()
    .regex(/^([01]?\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d+)?)?$/, v("reminderTimeInvalid"))
    .transform((value) => {
      const [hours, minutes] = value.split(":");
      return `${hours.padStart(2, "0")}:${minutes}`;
    }),
  days: z
    .array(z.coerce.number().int().min(0).max(6))
    .min(1, v("reminderDaysRequired"))
    .max(7)
    .transform((days) => [...new Set(days)].sort()),
});
