/**
 * Clock-in, clock-out and break taps made with no signal.
 *
 * Each tap is stored on the phone with the moment it was made, in order, and
 * replayed through the normal server actions once the phone is back online.
 * The server decides whether that recorded time is acceptable (see
 * `lib/calculations/punch-time.ts`); nothing here is trusted on its own.
 *
 * A tap can refer to a shift or break that was itself started offline: such
 * references are `local:<punch id>` and are swapped for the real id when the
 * earlier tap syncs.
 */

export type PunchKind = "clock_in" | "clock_out" | "break_start" | "break_end";

export interface QueuedPunch {
  id: string;
  kind: PunchKind;
  /** ISO instant the tap was made on the phone. */
  at: string;
  jobId?: string;
  jobName?: string;
  shiftRef?: string;
  breakRef?: string;
  isPaid?: boolean;
}

export interface PunchApi {
  clockIn(jobId: string, at: string): Promise<{ error?: string; id?: string }>;
  clockOut(shiftId: string, at: string): Promise<{ error?: string }>;
  startBreak(shiftId: string, isPaid: boolean, at: string): Promise<{ error?: string; id?: string }>;
  endBreak(breakId: string, at: string): Promise<{ error?: string }>;
}

export const LOCAL_REF_PREFIX = "local:";
export const localRef = (punch: Pick<QueuedPunch, "id">) => `${LOCAL_REF_PREFIX}${punch.id}`;

export interface FlushResult {
  /** Taps still waiting: the network dropped again partway through. */
  remaining: QueuedPunch[];
  synced: number;
  failed: { punch: QueuedPunch; error: string }[];
  /** Local refs that now have real ids; apply to any taps added meanwhile with `resolveRefs`. */
  resolved: Record<string, string>;
}

/** Points taps at the real ids of shifts and breaks that have since synced. */
export function resolveRefs(queue: QueuedPunch[], resolved: Record<string, string>): QueuedPunch[] {
  return queue.map((punch) => ({
    ...punch,
    shiftRef: punch.shiftRef && (resolved[punch.shiftRef] ?? punch.shiftRef),
    breakRef: punch.breakRef && (resolved[punch.breakRef] ?? punch.breakRef),
  }));
}

/**
 * Replays queued taps in order. A tap the server rejects is dropped (with its
 * error) and so is anything that depended on it; a network failure stops the
 * replay and keeps the rest for next time.
 */
export async function flushPunches(
  queue: QueuedPunch[],
  api: PunchApi,
  dependencyError: string,
  /** Errors worth retrying later rather than dropping the tap (e.g. signed out). */
  isRetryable: (error: string) => boolean = () => false
): Promise<FlushResult> {
  const resolved = new Map<string, string>();
  const failed: FlushResult["failed"] = [];
  let synced = 0;

  const real = (ref: string | undefined): string | null => {
    if (!ref) return null;
    return ref.startsWith(LOCAL_REF_PREFIX) ? (resolved.get(ref) ?? null) : ref;
  };

  for (let i = 0; i < queue.length; i++) {
    const punch = queue[i];
    let result: { error?: string; id?: string; retry?: boolean };
    try {
      if (punch.kind === "clock_in") {
        result = punch.jobId ? await api.clockIn(punch.jobId, punch.at) : { error: dependencyError };
      } else if (punch.kind === "break_end") {
        const breakId = real(punch.breakRef);
        result = breakId ? await api.endBreak(breakId, punch.at) : { error: dependencyError };
      } else {
        const shiftId = real(punch.shiftRef);
        if (!shiftId) result = { error: dependencyError };
        else if (punch.kind === "clock_out") result = await api.clockOut(shiftId, punch.at);
        else result = await api.startBreak(shiftId, Boolean(punch.isPaid), punch.at);
      }
    } catch {
      // Still offline (or the request never reached the server): keep this tap and everything after it.
      result = { retry: true };
    }

    if (result.retry || (result.error && isRetryable(result.error))) {
      const done = Object.fromEntries(resolved);
      return { remaining: resolveRefs(queue.slice(i), done), synced, failed, resolved: done };
    }
    if (result.error) {
      failed.push({ punch, error: result.error });
    } else {
      synced++;
      if (result.id) resolved.set(localRef(punch), result.id);
    }
  }
  return { remaining: [], synced, failed, resolved: Object.fromEntries(resolved) };
}

export interface ShiftState {
  working: boolean;
  shiftRef: string | null;
  startedAt: string | null;
  jobName: string | null;
  breakRef: string | null;
}

/** What the shift looks like once the queued taps are applied on top of the last state the server reported. */
export function applyPunches(base: ShiftState, queue: QueuedPunch[]): ShiftState {
  return queue.reduce<ShiftState>((state, punch) => {
    switch (punch.kind) {
      case "clock_in":
        return { working: true, shiftRef: localRef(punch), startedAt: punch.at, jobName: punch.jobName ?? null, breakRef: null };
      case "clock_out":
        return { working: false, shiftRef: null, startedAt: null, jobName: null, breakRef: null };
      case "break_start":
        return { ...state, breakRef: localRef(punch) };
      case "break_end":
        return { ...state, breakRef: null };
    }
  }, base);
}

// ---- Storage (browser only) -------------------------------------------------

const STORAGE_KEY = "verityio-punch-queue";
const CHANGE_EVENT = "verityio-punch-queue-change";
const EMPTY: QueuedPunch[] = [];
let cached: { raw: string | null; queue: QueuedPunch[] } = { raw: null, queue: EMPTY };

function isPunch(value: unknown): value is QueuedPunch {
  if (!value || typeof value !== "object") return false;
  const p = value as Record<string, unknown>;
  return typeof p.id === "string" && typeof p.at === "string" && ["clock_in", "clock_out", "break_start", "break_end"].includes(p.kind as string);
}

export function readPunchQueue(): QueuedPunch[] {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return EMPTY;
  }
  if (raw === cached.raw) return cached.queue;
  let queue = EMPTY;
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    queue = Array.isArray(parsed) ? parsed.filter(isPunch) : EMPTY;
  } catch {
    queue = EMPTY;
  }
  cached = { raw, queue };
  return queue;
}

export function writePunchQueue(queue: QueuedPunch[]) {
  try {
    if (queue.length === 0) window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, JSON.stringify(queue));
  } catch {
    // Storage blocked (private mode): nothing more we can do; the tap's error toast already showed.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function subscribePunchQueue(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

// ---- Last known shift (so the offline screen can still clock) --------------

const SNAPSHOT_KEY = "verityio-shift-snapshot";

export interface ShiftSnapshot<Shift, Job> {
  activeShift: Shift | null;
  jobs: Job[];
  timezone: string;
}

export function saveShiftSnapshot<Shift, Job>(snapshot: ShiftSnapshot<Shift, Job>) {
  try {
    window.localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snapshot));
  } catch {
    // Storage unavailable: the offline screen just won't offer clocking.
  }
}

/** The saved snapshot as stored (a stable string, so it can back `useSyncExternalStore`). */
export function readShiftSnapshotRaw(): string | null {
  try {
    return window.localStorage.getItem(SNAPSHOT_KEY);
  } catch {
    return null;
  }
}

export function parseShiftSnapshot<Shift, Job>(raw: string | null): ShiftSnapshot<Shift, Job> | null {
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (!parsed || typeof parsed !== "object") return null;
    const snap = parsed as ShiftSnapshot<Shift, Job>;
    return Array.isArray(snap.jobs) && typeof snap.timezone === "string" ? snap : null;
  } catch {
    return null;
  }
}
