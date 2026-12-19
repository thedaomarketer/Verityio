/**
 * When did a clock-in, clock-out or break tap actually happen?
 *
 * Normally the server's own clock decides. A tap made with no signal is kept
 * on the phone with the time it was made and sent once the phone is back
 * online; that recorded time is accepted only within tight limits so a
 * wrong device clock or a tampered request can't rewrite the record:
 *
 * - never in the future (a little clock drift is clamped to "now"),
 * - never more than a day old (anything older should be a manual edit,
 *   which is audited as one),
 * - never before the shift or break it closes.
 */

/** Oldest offline tap the server will still accept. */
export const MAX_OFFLINE_PUNCH_AGE_MINUTES = 24 * 60;
/** How far ahead of the server a device clock may run before the tap is rejected. */
export const PUNCH_CLOCK_SKEW_MINUTES = 2;

export type PunchTimeRejection = "invalid" | "future" | "too_old" | "before_start";

export type PunchTime =
  | { ok: true; at: Date; /** True when the time came from the device, not the server. */ recordedOffline: boolean }
  | { ok: false; reason: PunchTimeRejection };

export function resolvePunchTime(
  recordedAt: string | null | undefined,
  now: Date,
  notBefore?: string | Date | null
): PunchTime {
  if (recordedAt == null) return { ok: true, at: now, recordedOffline: false };

  // Absolute instants only: an ISO string without an offset would be read in the server's zone.
  if (!/(Z|[+-]\d{2}:?\d{2})$/.test(recordedAt)) return { ok: false, reason: "invalid" };
  const at = new Date(recordedAt);
  if (Number.isNaN(at.getTime())) return { ok: false, reason: "invalid" };

  const aheadMs = at.getTime() - now.getTime();
  if (aheadMs > PUNCH_CLOCK_SKEW_MINUTES * 60_000) return { ok: false, reason: "future" };
  const resolved = aheadMs > 0 ? now : at;

  if (now.getTime() - resolved.getTime() > MAX_OFFLINE_PUNCH_AGE_MINUTES * 60_000) {
    return { ok: false, reason: "too_old" };
  }
  if (notBefore != null && resolved.getTime() < new Date(notBefore).getTime()) {
    return { ok: false, reason: "before_start" };
  }
  return { ok: true, at: resolved, recordedOffline: true };
}
