"use client";

import { useSyncExternalStore } from "react";
import { toast } from "sonner";

import { clockInAction, clockOutAction, endBreakAction, startBreakAction } from "@/lib/actions/shifts";
import { useI18n } from "@/lib/i18n/client";
import {
  readPunchQueue,
  subscribePunchQueue,
  writePunchQueue,
  type PunchApi,
  type QueuedPunch,
} from "@/lib/offline/punch-queue";

const NO_PUNCHES: QueuedPunch[] = [];

/** The server actions, in the shape the offline queue replays them through. */
export const punchApi: PunchApi = {
  clockIn: (jobId, at) => clockInAction(jobId, at),
  clockOut: (shiftId, at) => clockOutAction(shiftId, at),
  startBreak: (shiftId, isPaid, at) => startBreakAction(shiftId, isPaid, at),
  endBreak: (breakId, at) => endBreakAction(breakId, at),
};

export function usePunchQueue(): QueuedPunch[] {
  return useSyncExternalStore(subscribePunchQueue, readPunchQueue, () => NO_PUNCHES);
}

/** Sends a tap now with the server's clock, as before. Throws if the request never got through. */
function sendNow(punch: QueuedPunch) {
  switch (punch.kind) {
    case "clock_in":
      return clockInAction(punch.jobId!);
    case "clock_out":
      return clockOutAction(punch.shiftRef!);
    case "break_start":
      return startBreakAction(punch.shiftRef!, Boolean(punch.isPaid));
    case "break_end":
      return endBreakAction(punch.breakRef!);
  }
}

/**
 * Clock in/out and breaks that keep working with no signal: the tap goes
 * straight to the server when it can, and is saved on the phone (with the
 * time it was made) when it can't. Taps also queue while earlier offline
 * ones are still waiting, so they always reach the server in order.
 */
export function usePunch() {
  const { m } = useI18n();

  return async function punch(input: Omit<QueuedPunch, "id" | "at">): Promise<{ ok: boolean; queued: boolean }> {
    const queued: QueuedPunch = { ...input, id: crypto.randomUUID(), at: new Date().toISOString() };
    const save = () => {
      writePunchQueue([...readPunchQueue(), queued]);
      toast(m.offlinePunches.savedOffline);
      return { ok: true, queued: true };
    };

    if (readPunchQueue().length > 0 || !navigator.onLine) return save();
    try {
      const result = await sendNow(queued);
      if (result.error) {
        toast.error(result.error);
        return { ok: false, queued: false };
      }
      return { ok: true, queued: false };
    } catch {
      return save();
    }
  };
}
