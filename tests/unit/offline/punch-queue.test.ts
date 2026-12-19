import { describe, expect, it, vi } from "vitest";

import { applyPunches, flushPunches, localRef, type PunchApi, type QueuedPunch } from "@/lib/offline/punch-queue";

const clockIn: QueuedPunch = { id: "a", kind: "clock_in", at: "2026-03-08T13:00:00Z", jobId: "job-1", jobName: "Olympic" };
const breakStart: QueuedPunch = { id: "b", kind: "break_start", at: "2026-03-08T15:00:00Z", shiftRef: localRef(clockIn) };
const breakEnd: QueuedPunch = { id: "c", kind: "break_end", at: "2026-03-08T15:30:00Z", breakRef: localRef(breakStart) };
const clockOut: QueuedPunch = { id: "d", kind: "clock_out", at: "2026-03-08T21:00:00Z", shiftRef: localRef(clockIn) };

function api(overrides: Partial<PunchApi> = {}): PunchApi {
  return {
    clockIn: vi.fn(async () => ({ id: "shift-1" })),
    clockOut: vi.fn(async () => ({})),
    startBreak: vi.fn(async () => ({ id: "break-1" })),
    endBreak: vi.fn(async () => ({})),
    ...overrides,
  };
}

describe("flushPunches", () => {
  it("replays a whole offline shift in order, swapping local refs for real ids", async () => {
    const a = api();
    const result = await flushPunches([clockIn, breakStart, breakEnd, clockOut], a, "dep");
    expect(result).toMatchObject({ remaining: [], synced: 4, failed: [] });
    expect(a.clockIn).toHaveBeenCalledWith("job-1", clockIn.at);
    expect(a.startBreak).toHaveBeenCalledWith("shift-1", false, breakStart.at);
    expect(a.endBreak).toHaveBeenCalledWith("break-1", breakEnd.at);
    expect(a.clockOut).toHaveBeenCalledWith("shift-1", clockOut.at);
  });

  it("uses real ids as they are for a shift the server already knows", async () => {
    const a = api();
    const out: QueuedPunch = { id: "x", kind: "clock_out", at: clockOut.at, shiftRef: "server-shift" };
    await flushPunches([out], a, "dep");
    expect(a.clockOut).toHaveBeenCalledWith("server-shift", out.at);
  });

  it("keeps the rest of the queue when the network drops again", async () => {
    const a = api({ startBreak: vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))) });
    const result = await flushPunches([clockIn, breakStart, clockOut], a, "dep");
    expect(result.synced).toBe(1);
    // The shift synced, so the waiting taps now point at its real id.
    expect(result.remaining).toEqual([
      { ...breakStart, shiftRef: "shift-1" },
      { ...clockOut, shiftRef: "shift-1" },
    ]);
    expect(a.clockOut).not.toHaveBeenCalled();
  });

  it("drops a rejected tap and everything that depended on it", async () => {
    const a = api({ clockIn: vi.fn(async () => ({ error: "too old" })) });
    const result = await flushPunches([clockIn, breakStart, clockOut], a, "dep");
    expect(result.remaining).toEqual([]);
    expect(result.synced).toBe(0);
    expect(result.failed.map((f) => f.error)).toEqual(["too old", "dep", "dep"]);
    expect(a.clockOut).not.toHaveBeenCalled();
  });
});

describe("flushPunches when signed out", () => {
  it("keeps taps for later instead of dropping them", async () => {
    const a = api({ clockIn: vi.fn(async () => ({ error: "sign in" })) });
    const result = await flushPunches([clockIn, clockOut], a, "dep", (error) => error === "sign in");
    expect(result.failed).toEqual([]);
    expect(result.remaining).toEqual([clockIn, clockOut]);
  });
});

describe("applyPunches", () => {
  const idle = { working: false, shiftRef: null, startedAt: null, jobName: null, breakRef: null };

  it("shows an offline clock-in as working", () => {
    expect(applyPunches(idle, [clockIn])).toEqual({
      working: true,
      shiftRef: localRef(clockIn),
      startedAt: clockIn.at,
      jobName: "Olympic",
      breakRef: null,
    });
  });

  it("tracks a break and a clock-out on top of the server's state", () => {
    const base = { working: true, shiftRef: "server-shift", startedAt: "2026-03-08T12:00:00Z", jobName: "Olympic", breakRef: null };
    const onBreak = applyPunches(base, [{ ...breakStart, shiftRef: "server-shift" }]);
    expect(onBreak.breakRef).toBe(localRef(breakStart));
    expect(onBreak.shiftRef).toBe("server-shift");
    expect(applyPunches(base, [{ ...breakStart, shiftRef: "server-shift" }, breakEnd, clockOut]).working).toBe(false);
  });
});
