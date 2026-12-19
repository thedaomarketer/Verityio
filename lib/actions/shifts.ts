"use server";

import { revalidatePath } from "next/cache";

import { createClient } from "@/lib/supabase/server";
import { logAudit } from "@/lib/audit/log";
import { requireUserContext } from "@/lib/data/context";
import { getI18n } from "@/lib/i18n/server";
import { validationMessage } from "@/lib/i18n/validation";
import { manualShiftSchema } from "@/lib/validation/shifts";
import {
  resolvePunchTime,
  type PunchTimeRejection,
  resolveLocalShiftRange,
  shiftsOverlap,
  validateBreakWithinShift,
  validateShiftTimes,
} from "@/lib/calculations";

export interface ActionResult {
  error?: string;
}

/** Clock-in and break-start also return the new row's id, so taps queued offline can refer to it. */
export interface PunchResult extends ActionResult {
  id?: string;
}

type Messages = Awaited<ReturnType<typeof getI18n>>["m"];

function punchError(m: Messages, reason: PunchTimeRejection): string {
  if (reason === "too_old") return m.errors.punchTooOld;
  if (reason === "before_start") return m.errors.punchBeforeStart;
  return m.errors.punchTimeInvalid;
}

/** Marks rows written from a tap that was saved on the phone while it had no signal. */
function offlineNote(at: Date, recordedOffline: boolean) {
  return recordedOffline ? { recorded_offline: true, recorded_at: at.toISOString(), synced_at: new Date().toISOString() } : null;
}

function revalidateTime() {
  revalidatePath("/dashboard");
  revalidatePath("/time");
}

/**
 * `recordedAt` is only sent for a tap queued offline (see
 * `lib/offline/punch-queue.ts`); otherwise the server's clock is used.
 */
export async function clockInAction(jobId: string, recordedAt?: string): Promise<PunchResult> {
  const { m } = await getI18n();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: m.errors.mustSignIn };

  const time = resolvePunchTime(recordedAt, new Date());
  if (!time.ok) return { error: punchError(m, time.reason) };

  const { data: existingActive } = await supabase
    .from("shifts")
    .select("id")
    .eq("user_id", user.id)
    .eq("status", "active")
    .maybeSingle();

  if (existingActive) {
    return { error: m.errors.alreadyClockedIn };
  }

  // A late-synced clock-in starts in the past, so it must not land inside a shift recorded since.
  if (time.recordedOffline && (await overlapsExistingShift(supabase, user.id, time.at, null))) {
    return { error: m.errors.overlap };
  }

  const { data, error } = await supabase
    .from("shifts")
    .insert({ user_id: user.id, job_id: jobId, actual_start: time.at.toISOString(), status: "active" })
    .select("id")
    .single();

  if (error) {
    return { error: m.errors.clockInFailed };
  }

  await logAudit({
    userId: user.id,
    entityType: "shift",
    entityId: data.id,
    action: "clocked_in",
    newData: offlineNote(time.at, time.recordedOffline),
  });

  revalidateTime();
  return { id: data.id };
}

export async function clockOutAction(shiftId: string, recordedAt?: string): Promise<ActionResult> {
  const { m } = await getI18n();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: m.errors.mustSignIn };

  const { data: shift } = await supabase
    .from("shifts")
    .select("actual_start, breaks(started_at, ended_at)")
    .eq("id", shiftId)
    .eq("user_id", user.id)
    .eq("status", "active")
    .maybeSingle();
  if (!shift?.actual_start) return { error: m.errors.clockOutFailed };

  // The shift can't end before it started, or before a break it closes began.
  const latestStart = [shift.actual_start, ...shift.breaks.map((b) => b.started_at)].reduce((a, b) =>
    new Date(b) > new Date(a) ? b : a
  );
  const time = resolvePunchTime(recordedAt, new Date(), latestStart);
  if (!time.ok) return { error: punchError(m, time.reason) };
  const end = time.at.toISOString();

  // Close out any still-open break first so stored data matches what the
  // calculation engine will report.
  await supabase
    .from("breaks")
    .update({ ended_at: end })
    .eq("shift_id", shiftId)
    .eq("user_id", user.id)
    .is("ended_at", null);

  const { error } = await supabase
    .from("shifts")
    .update({ actual_end: end, status: "completed" })
    .eq("id", shiftId)
    .eq("user_id", user.id)
    .eq("status", "active");

  if (error) {
    return { error: m.errors.clockOutFailed };
  }

  await logAudit({
    userId: user.id,
    entityType: "shift",
    entityId: shiftId,
    action: "clocked_out",
    newData: offlineNote(time.at, time.recordedOffline),
  });

  revalidateTime();
  return {};
}

export async function startBreakAction(shiftId: string, isPaid: boolean, recordedAt?: string): Promise<PunchResult> {
  const { m } = await getI18n();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: m.errors.mustSignIn };

  const { data: shift } = await supabase
    .from("shifts")
    .select("actual_start, breaks(ended_at)")
    .eq("id", shiftId)
    .eq("user_id", user.id)
    .eq("status", "active")
    .maybeSingle();
  if (!shift?.actual_start) return { error: m.errors.breakStartFailed };

  if (shift.breaks.some((b) => b.ended_at === null)) {
    return { error: m.errors.alreadyOnBreak };
  }

  // A new break can't start before the shift did, or inside a break already taken.
  const latestEnd = [shift.actual_start, ...shift.breaks.flatMap((b) => (b.ended_at ? [b.ended_at] : []))].reduce((a, b) =>
    new Date(b) > new Date(a) ? b : a
  );
  const time = resolvePunchTime(recordedAt, new Date(), latestEnd);
  if (!time.ok) return { error: punchError(m, time.reason) };

  const { data, error } = await supabase
    .from("breaks")
    .insert({ shift_id: shiftId, user_id: user.id, started_at: time.at.toISOString(), is_paid: Boolean(isPaid) })
    .select("id")
    .single();

  if (error) {
    return { error: m.errors.breakStartFailed };
  }

  await logAudit({
    userId: user.id,
    entityType: "break",
    entityId: data.id,
    action: "break_started",
    newData: offlineNote(time.at, time.recordedOffline),
  });

  revalidateTime();
  return { id: data.id };
}

export async function endBreakAction(breakId: string, recordedAt?: string): Promise<ActionResult> {
  const { m } = await getI18n();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: m.errors.mustSignIn };

  const { data: openBreak } = await supabase
    .from("breaks")
    .select("started_at")
    .eq("id", breakId)
    .eq("user_id", user.id)
    .is("ended_at", null)
    .maybeSingle();
  if (!openBreak) return { error: m.errors.breakEndFailed };

  const time = resolvePunchTime(recordedAt, new Date(), openBreak.started_at);
  if (!time.ok) return { error: punchError(m, time.reason) };

  const { error } = await supabase
    .from("breaks")
    .update({ ended_at: time.at.toISOString() })
    .eq("id", breakId)
    .eq("user_id", user.id)
    .is("ended_at", null);

  if (error) {
    return { error: m.errors.breakEndFailed };
  }

  await logAudit({
    userId: user.id,
    entityType: "break",
    entityId: breakId,
    action: "break_ended",
    newData: offlineNote(time.at, time.recordedOffline),
  });

  revalidateTime();
  return {};
}

async function overlapsExistingShift(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  start: Date,
  end: Date | null,
  excludeShiftId?: string
): Promise<boolean> {
  let query = supabase
    .from("shifts")
    .select("id, actual_start, actual_end")
    .eq("user_id", userId)
    .not("actual_start", "is", null)
    .neq("status", "cancelled");

  if (excludeShiftId) {
    query = query.neq("id", excludeShiftId);
  }

  const { data: otherShifts } = await query;

  return (otherShifts ?? []).some((other) =>
    shiftsOverlap(
      { start, end },
      { start: other.actual_start as string, end: other.actual_end as string | null }
    )
  );
}

function parseShiftForm(formData: FormData) {
  return manualShiftSchema.safeParse({
    jobId: formData.get("jobId"),
    date: formData.get("date"),
    startTime: formData.get("startTime"),
    endTime: formData.get("endTime"),
    endDate: formData.get("endDate"),
    breakMinutes: formData.get("breakMinutes") || 0,
    notes: formData.get("notes"),
  });
}

export async function createManualShiftAction(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const { m } = await getI18n();
  const parsed = parseShiftForm(formData);
  if (!parsed.success) return { error: validationMessage(m, parsed.error) };

  const ctx = await requireUserContext();
  if (!ctx) return { error: m.errors.mustSignIn };
  const user = { id: ctx.userId };

  const { jobId, breakMinutes, notes } = parsed.data;
  const { start, end } = resolveLocalShiftRange(
    { ...parsed.data, endDate: parsed.data.endDate || undefined },
    ctx.timezone
  );
  if (validateShiftTimes(start, end)) return { error: m.errors.endBeforeStart };

  const supabase = await createClient();
  if (await overlapsExistingShift(supabase, user.id, start, end)) return { error: m.errors.overlap };

  const { data: shift, error } = await supabase
    .from("shifts")
    .insert({
      user_id: user.id,
      job_id: jobId,
      actual_start: start.toISOString(),
      actual_end: end.toISOString(),
      status: "completed",
      notes: notes || null,
    })
    .select("id")
    .single();

  if (error || !shift) {
    return { error: m.errors.shiftSaveFailed };
  }

  if (breakMinutes > 0) {
    const breakStart = new Date(start.getTime() + 60_000);
    const breakEnd = new Date(breakStart.getTime() + breakMinutes * 60_000);
    const breakTimeError = validateBreakWithinShift(
      { startedAt: breakStart, endedAt: breakEnd },
      { start, end }
    );
    if (!breakTimeError) {
      await supabase.from("breaks").insert({
        shift_id: shift.id,
        user_id: user.id,
        started_at: breakStart.toISOString(),
        ended_at: breakEnd.toISOString(),
        is_paid: false,
      });
    }
  }

  await logAudit({ userId: user.id, entityType: "shift", entityId: shift.id, action: "created" });

  revalidatePath("/dashboard");
  revalidatePath("/time");
  return {};
}

export async function updateManualShiftAction(
  shiftId: string,
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const { m } = await getI18n();
  const parsed = parseShiftForm(formData);
  if (!parsed.success) return { error: validationMessage(m, parsed.error) };

  const ctx = await requireUserContext();
  if (!ctx) return { error: m.errors.mustSignIn };
  const user = { id: ctx.userId };

  const { jobId, notes } = parsed.data;
  const { start, end } = resolveLocalShiftRange(
    { ...parsed.data, endDate: parsed.data.endDate || undefined },
    ctx.timezone
  );
  if (validateShiftTimes(start, end)) return { error: m.errors.endBeforeStart };

  const supabase = await createClient();
  if (await overlapsExistingShift(supabase, user.id, start, end, shiftId)) return { error: m.errors.overlap };

  const { data: before } = await supabase
    .from("shifts")
    .select("*")
    .eq("id", shiftId)
    .eq("user_id", user.id)
    .maybeSingle();

  const { error } = await supabase
    .from("shifts")
    .update({
      job_id: jobId,
      actual_start: start.toISOString(),
      actual_end: end.toISOString(),
      notes: notes || null,
    })
    .eq("id", shiftId)
    .eq("user_id", user.id);

  if (error) {
    return { error: m.errors.shiftUpdateFailed };
  }

  await logAudit({
    userId: user.id,
    entityType: "shift",
    entityId: shiftId,
    action: "updated",
    oldData: before,
    newData: { actual_start: start.toISOString(), actual_end: end.toISOString(), job_id: jobId },
  });

  revalidatePath("/dashboard");
  revalidatePath("/time");
  return {};
}

export async function deleteShiftAction(shiftId: string): Promise<ActionResult> {
  const { m } = await getI18n();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: m.errors.mustSignIn };

  const { data: before } = await supabase
    .from("shifts")
    .select("*")
    .eq("id", shiftId)
    .eq("user_id", user.id)
    .maybeSingle();

  const { error } = await supabase.from("shifts").delete().eq("id", shiftId).eq("user_id", user.id);

  if (error) {
    return { error: m.errors.shiftDeleteFailed };
  }

  await logAudit({ userId: user.id, entityType: "shift", entityId: shiftId, action: "deleted", oldData: before });

  revalidatePath("/dashboard");
  revalidatePath("/time");
  return {};
}
