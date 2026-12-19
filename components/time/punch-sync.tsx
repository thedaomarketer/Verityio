"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CloudOff } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { fmt } from "@/lib/i18n/config";
import { useI18n } from "@/lib/i18n/client";
import { flushPunches, readPunchQueue, resolveRefs, writePunchQueue } from "@/lib/offline/punch-queue";
import { punchApi, usePunchQueue } from "./use-punch";

const RETRY_MS = 30_000;

/**
 * Sends clock taps saved offline as soon as the phone is back online (and on
 * opening the app, and every 30 seconds while any are waiting), and shows how
 * many are still waiting. Lives in the app layout so it runs on every page.
 */
export function PunchSync() {
  const queue = usePunchQueue();
  const router = useRouter();
  const { m } = useI18n();
  const t = m.offlinePunches;
  const running = useRef(false);
  const [syncing, setSyncing] = useState(false);

  const sync = useCallback(async () => {
    const snapshot = readPunchQueue();
    if (running.current || snapshot.length === 0 || !navigator.onLine) return;
    running.current = true;
    setSyncing(true);
    try {
      const result = await flushPunches(snapshot, punchApi, t.dependencyFailed, (error) => error === m.errors.mustSignIn);
      // Keep what didn't go through plus anything tapped while this ran.
      const sentIds = new Set(snapshot.map((p) => p.id));
      const addedMeanwhile = readPunchQueue().filter((p) => !sentIds.has(p.id));
      writePunchQueue([...result.remaining, ...resolveRefs(addedMeanwhile, result.resolved)]);
      for (const { error } of result.failed) toast.error(error);
      if (result.synced > 0) {
        toast.success(t.synced);
        router.refresh();
      }
    } finally {
      running.current = false;
      setSyncing(false);
    }
  }, [router, t, m.errors.mustSignIn]);

  useEffect(() => {
    void sync();
    const onVisible = () => document.visibilityState === "visible" && void sync();
    window.addEventListener("online", sync);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("online", sync);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [sync]);

  useEffect(() => {
    if (queue.length === 0) return;
    const id = setInterval(() => void sync(), RETRY_MS);
    return () => clearInterval(id);
  }, [queue.length, sync]);

  if (queue.length === 0) return null;

  return (
    <div role="status" className="mx-auto w-full max-w-6xl px-4 pt-3 md:px-6">
      <div className="flex items-center gap-3 rounded-2xl bg-card p-3 pl-4 shadow-[0_1px_2px_rgb(0_0_0/0.05)]">
        <CloudOff className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">
            {queue.length === 1 ? t.pendingOne : fmt(t.pendingMany, { count: queue.length })}
          </p>
          <p className="text-xs text-muted-foreground">{t.pendingHint}</p>
        </div>
        <Button size="sm" variant="outline" disabled={syncing} onClick={() => void sync()}>
          {syncing ? t.syncing : t.syncNow}
        </Button>
      </div>
    </div>
  );
}
