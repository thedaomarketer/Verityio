"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { createClient } from "@/lib/supabase/server";
import { getI18n } from "@/lib/i18n/server";
import { validationMessage } from "@/lib/i18n/validation";
import { customReminderSchema, MAX_CUSTOM_REMINDERS, reminderSettingsSchema } from "@/lib/validation/reminders";

export interface ReminderActionResult {
  error?: string;
  success?: boolean;
}

async function currentUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

/** Which built-in reminders to send (all writes go through RLS on the caller's own row). */
export async function updateReminderSettingsAction(_prev: ReminderActionResult, formData: FormData): Promise<ReminderActionResult> {
  const { m } = await getI18n();
  const parsed = reminderSettingsSchema.safeParse({
    beforeShiftMinutes: formData.get("beforeShiftMinutes"),
    clockOut: formData.get("clockOut") === "on",
    breakAfterMinutes: formData.get("breakAfterMinutes"),
    breakOver: formData.get("breakOver") === "on",
    payday: formData.get("payday") === "on",
  });
  if (!parsed.success) return { error: validationMessage(m, parsed.error) };

  const { supabase, user } = await currentUser();
  if (!user) return { error: m.errors.mustSignIn };

  const { error } = await supabase
    .from("user_settings")
    .update({
      remind_before_shift_minutes: parsed.data.beforeShiftMinutes,
      remind_clock_out: parsed.data.clockOut,
      remind_break_after_minutes: parsed.data.breakAfterMinutes,
      remind_break_over: parsed.data.breakOver,
      remind_payday: parsed.data.payday,
    })
    .eq("user_id", user.id);
  if (error) return { error: m.errors.reminderSaveFailed };

  revalidatePath("/settings");
  return { success: true };
}

export async function createCustomReminderAction(_prev: ReminderActionResult, formData: FormData): Promise<ReminderActionResult> {
  const { m } = await getI18n();
  const parsed = customReminderSchema.safeParse({
    label: formData.get("label"),
    kind: formData.get("kind"),
    timeOfDay: formData.get("timeOfDay"),
    days: formData.getAll("days"),
  });
  if (!parsed.success) return { error: validationMessage(m, parsed.error) };

  const { supabase, user } = await currentUser();
  if (!user) return { error: m.errors.mustSignIn };

  const { count } = await supabase.from("custom_reminders").select("id", { count: "exact", head: true }).eq("user_id", user.id);
  if ((count ?? 0) >= MAX_CUSTOM_REMINDERS) return { error: m.errors.reminderLimit };

  const { error } = await supabase.from("custom_reminders").insert({
    user_id: user.id,
    label: parsed.data.label,
    kind: parsed.data.kind,
    time_of_day: parsed.data.timeOfDay,
    days: parsed.data.days,
  });
  if (error) return { error: m.errors.reminderSaveFailed };

  revalidatePath("/settings");
  return { success: true };
}

const idSchema = z.uuid();

export async function setCustomReminderEnabledAction(id: string, enabled: boolean): Promise<ReminderActionResult> {
  const { m } = await getI18n();
  if (!idSchema.safeParse(id).success) return { error: m.errors.reminderSaveFailed };
  const { supabase, user } = await currentUser();
  if (!user) return { error: m.errors.mustSignIn };
  const { error } = await supabase.from("custom_reminders").update({ enabled: Boolean(enabled) }).eq("id", id).eq("user_id", user.id);
  if (error) return { error: m.errors.reminderSaveFailed };
  revalidatePath("/settings");
  return { success: true };
}

export async function deleteCustomReminderAction(id: string): Promise<ReminderActionResult> {
  const { m } = await getI18n();
  if (!idSchema.safeParse(id).success) return { error: m.errors.reminderSaveFailed };
  const { supabase, user } = await currentUser();
  if (!user) return { error: m.errors.mustSignIn };
  const { error } = await supabase.from("custom_reminders").delete().eq("id", id).eq("user_id", user.id);
  if (error) return { error: m.errors.reminderSaveFailed };
  revalidatePath("/settings");
  return { success: true };
}
