import { describe, expect, it } from "vitest";

import { MAX_OFFLINE_PUNCH_AGE_MINUTES, resolvePunchTime } from "@/lib/calculations/punch-time";

const now = new Date("2026-03-08T12:00:00Z");

describe("resolvePunchTime", () => {
  it("uses the server clock when no time was recorded on the device", () => {
    expect(resolvePunchTime(undefined, now)).toEqual({ ok: true, at: now, recordedOffline: false });
    expect(resolvePunchTime(null, now)).toEqual({ ok: true, at: now, recordedOffline: false });
  });

  it("accepts a recent offline tap recorded with a local offset", () => {
    const result = resolvePunchTime("2026-03-08T06:45:00-05:00", now);
    expect(result).toEqual({ ok: true, at: new Date("2026-03-08T11:45:00Z"), recordedOffline: true });
  });

  it("accepts a tap made an hour ago", () => {
    const result = resolvePunchTime("2026-03-08T11:00:00Z", now);
    expect(result.ok && result.at.toISOString()).toBe("2026-03-08T11:00:00.000Z");
    expect(result.ok && result.recordedOffline).toBe(true);
  });

  it("clamps slight device clock drift to now", () => {
    const result = resolvePunchTime("2026-03-08T12:01:30Z", now);
    expect(result.ok && result.at).toEqual(now);
  });

  it("rejects a time clearly in the future", () => {
    expect(resolvePunchTime("2026-03-08T12:05:00Z", now)).toEqual({ ok: false, reason: "future" });
  });

  it("rejects a tap older than a day", () => {
    const old = new Date(now.getTime() - (MAX_OFFLINE_PUNCH_AGE_MINUTES + 1) * 60_000).toISOString();
    expect(resolvePunchTime(old, now)).toEqual({ ok: false, reason: "too_old" });
    const edge = new Date(now.getTime() - MAX_OFFLINE_PUNCH_AGE_MINUTES * 60_000).toISOString();
    expect(resolvePunchTime(edge, now).ok).toBe(true);
  });

  it("rejects strings that aren't absolute instants", () => {
    expect(resolvePunchTime("2026-03-08T11:00:00", now)).toEqual({ ok: false, reason: "invalid" });
    expect(resolvePunchTime("yesterday", now)).toEqual({ ok: false, reason: "invalid" });
    expect(resolvePunchTime("2026-13-45T99:00:00Z", now)).toEqual({ ok: false, reason: "invalid" });
  });

  it("rejects a clock-out before the shift started", () => {
    expect(resolvePunchTime("2026-03-08T08:59:00Z", now, "2026-03-08T09:00:00Z")).toEqual({ ok: false, reason: "before_start" });
    expect(resolvePunchTime("2026-03-08T09:00:00Z", now, "2026-03-08T09:00:00Z").ok).toBe(true);
  });

  it("handles a tap recorded across the spring-forward DST change", () => {
    // 2026-03-08 02:30 doesn't exist in Toronto; offsets make the instant unambiguous.
    const result = resolvePunchTime("2026-03-08T03:30:00-04:00", now, "2026-03-08T01:30:00-05:00");
    expect(result.ok && result.at.toISOString()).toBe("2026-03-08T07:30:00.000Z");
  });
});
