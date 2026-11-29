"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Globe, X } from "lucide-react";
import { toast } from "sonner";

import { useDeviceTimeZone } from "@/hooks/use-device-time-zone";
import { updateTimeZoneAction } from "@/lib/actions/settings";
import { fmt } from "@/lib/i18n/config";
import { useI18n } from "@/lib/i18n/client";
import { modernTimeZoneId, timeZoneCity } from "@/lib/timezone";
import { Button } from "@/components/ui/button";

const DISMISSED_KEY = "workledger:tz-prompt-dismissed";

function wasDismissed(zone: string): boolean {
  try {
    return localStorage.getItem(DISMISSED_KEY) === zone;
  } catch {
    return false;
  }
}

function isUtc(zone: string): boolean {
  return zone === "UTC" || zone === "Etc/UTC";
}

/**
 * Keeps the account's time zone in step with the device, the way a phone's
 * "Set automatically" does. With automatic on (the default), a different
 * device zone is adopted straight away and the user is told; with it off,
 * they're asked once per zone. A device reporting UTC is ignored (that's
 * usually a browser that won't say), and every record is stored as an exact
 * instant, so changing zone only changes how times are shown and which
 * local day/week a shift counts toward -- never the hours themselves.
 */
export function TimeZonePrompt({ savedTimeZone, automatic }: { savedTimeZone: string; automatic: boolean }) {
  const { m } = useI18n();
  const router = useRouter();
  const deviceZone = useDeviceTimeZone();
  const [hidden, setHidden] = useState(false);
  const [isPending, startTransition] = useTransition();
  const attempted = useRef<string | null>(null);

  const differs = Boolean(deviceZone) && !isUtc(deviceZone!) && modernTimeZoneId(savedTimeZone) !== deviceZone;
  const zone = deviceZone ? timeZoneCity(deviceZone) : "";

  useEffect(() => {
    if (!automatic || !differs || !deviceZone || attempted.current === deviceZone) return;
    attempted.current = deviceZone;
    updateTimeZoneAction(deviceZone).then((result) => {
      if (result.error) return; // Leave it; the manual prompt below still offers the switch.
      toast.success(fmt(m.timezonePrompt.switched, { zone }));
      router.refresh();
    });
  }, [automatic, differs, deviceZone, zone, router, m.timezonePrompt.switched]);

  if (automatic || hidden || !differs || wasDismissed(deviceZone!)) return null;

  function dismiss() {
    setHidden(true);
    try {
      localStorage.setItem(DISMISSED_KEY, deviceZone!);
    } catch {
      // Best-effort only; worst case the prompt reappears next visit.
    }
  }

  return (
    <div role="region" aria-label={m.settings.region.timezone} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b bg-accent/50 px-4 py-2.5 text-sm">
      <Globe className="size-4 shrink-0 text-muted-foreground" />
      <p className="min-w-[14rem] flex-1 text-accent-foreground">{fmt(m.timezonePrompt.message, { zone })}</p>
      <div className="ml-auto flex items-center gap-1">
        <Button
          size="sm"
          disabled={isPending}
          onClick={() =>
            startTransition(async () => {
              const result = await updateTimeZoneAction(deviceZone!);
              if (result.error) {
                toast.error(result.error);
              } else {
                toast.success(m.timezonePrompt.updated);
                setHidden(true);
                router.refresh();
              }
            })
          }
        >
          {fmt(m.timezonePrompt.useIt, { zone })}
        </Button>
        <button
          type="button"
          onClick={dismiss}
          aria-label={m.timezonePrompt.notNow}
          className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-accent"
        >
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}
