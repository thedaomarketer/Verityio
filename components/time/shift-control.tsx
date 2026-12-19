"use client";

import { useEffect, useMemo, useState, useSyncExternalStore, useTransition } from "react";
import { CloudOff, Coffee, Square } from "lucide-react";

import { formatHms, formatTime } from "@/lib/format";
import { useI18n } from "@/lib/i18n/client";
import {
  applyPunches,
  parseShiftSnapshot,
  readShiftSnapshotRaw,
  saveShiftSnapshot,
  type ShiftState,
} from "@/lib/offline/punch-queue";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ActiveShiftCard, type ActiveShiftData } from "./active-shift-card";
import { ClockInCard } from "./clock-in-card";
import { usePunch, usePunchQueue } from "./use-punch";

interface Job {
  id: string;
  name: string;
  color: string;
}

/**
 * The clock-in / clock-out card on Home and Time. Shows the server's view of
 * the shift, or -- while taps made offline are waiting to sync -- the shift
 * as those taps left it, so you can keep clocking with no signal.
 */
export function ShiftControl({ activeShift, jobs, timezone }: { activeShift: ActiveShiftData | null; jobs: Job[]; timezone: string }) {
  const queue = usePunchQueue();

  // Remember the server's view so the offline screen can still clock in or out.
  useEffect(() => {
    if (queue.length === 0) saveShiftSnapshot({ activeShift, jobs, timezone });
  }, [queue.length, activeShift, jobs, timezone]);

  if (queue.length === 0) {
    return activeShift ? <ActiveShiftCard shift={activeShift} timezone={timezone} /> : <ClockInCard jobs={jobs} />;
  }

  const base: ShiftState = {
    working: Boolean(activeShift),
    shiftRef: activeShift?.id ?? null,
    startedAt: activeShift?.actual_start ?? null,
    jobName: activeShift?.job?.name ?? null,
    breakRef: activeShift?.breaks.find((b) => b.ended_at === null)?.id ?? null,
  };
  const state = applyPunches(base, queue);
  return state.working ? <OfflineShiftCard state={state} timezone={timezone} /> : <ClockInCard jobs={jobs} />;
}

function OfflineShiftCard({ state, timezone }: { state: ShiftState; timezone: string }) {
  const { intl, m } = useI18n();
  const punch = usePunch();
  const [isPending, startTransition] = useTransition();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const elapsed = state.startedAt ? Math.max(0, Math.floor((now - new Date(state.startedAt).getTime()) / 1000)) : 0;
  const run = (fn: () => Promise<unknown>) => startTransition(async () => void (await fn()));

  return (
    <Card className="border-primary/30 bg-primary/5">
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-base">
            {m.time.working}
            {state.breakRef ? ` · ${m.time.onBreak}` : ""}
          </CardTitle>
          <Badge variant="secondary" className="gap-1">
            <CloudOff className="size-3" aria-hidden="true" /> {m.offlinePunches.savedOfflineBadge}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-2 text-center">
          <div>
            <p className="text-[22px] leading-tight font-bold tabular-nums">
              {state.startedAt ? formatTime(state.startedAt, timezone, intl) : "–"}
            </p>
            <p className="text-xs text-muted-foreground">{state.jobName ?? m.time.started}</p>
          </div>
          <div>
            <p className="text-[22px] leading-tight font-bold tabular-nums">{formatHms(elapsed)}</p>
            <p className="text-xs text-muted-foreground">{m.time.elapsed}</p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            className="h-auto min-h-11 min-w-0 flex-1 py-2 whitespace-normal"
            disabled={isPending}
            onClick={() =>
              run(() =>
                state.breakRef
                  ? punch({ kind: "break_end", breakRef: state.breakRef })
                  : punch({ kind: "break_start", shiftRef: state.shiftRef!, isPaid: false })
              )
            }
          >
            <Coffee /> {state.breakRef ? m.time.endBreak : m.time.takeBreak}
          </Button>
          <Button
            variant="destructive"
            className="h-auto min-h-11 min-w-0 flex-1 py-2 whitespace-normal"
            disabled={isPending}
            onClick={() => run(() => punch({ kind: "clock_out", shiftRef: state.shiftRef! }))}
          >
            <Square /> {m.time.clockOut}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

const noSubscribe = () => () => {};

/** Clocking from the offline screen, using the last shift and jobs this phone saw. */
export function OfflineShiftControl() {
  const raw = useSyncExternalStore(noSubscribe, readShiftSnapshotRaw, () => null);
  const snapshot = useMemo(() => parseShiftSnapshot<ActiveShiftData, Job>(raw), [raw]);
  if (!snapshot) return null;
  return <ShiftControl activeShift={snapshot.activeShift} jobs={snapshot.jobs} timezone={snapshot.timezone} />;
}
