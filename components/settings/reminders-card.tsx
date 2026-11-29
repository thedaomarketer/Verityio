"use client";

import { useActionState, useEffect, useRef, useTransition } from "react";
import { AlarmClock, Trash2 } from "lucide-react";
import { toast } from "sonner";

import {
  createCustomReminderAction,
  deleteCustomReminderAction,
  setCustomReminderEnabledAction,
  updateReminderSettingsAction,
  type ReminderActionResult,
} from "@/lib/actions/reminders";
import { BEFORE_SHIFT_OPTIONS, BREAK_AFTER_OPTIONS, CUSTOM_REMINDER_KINDS } from "@/lib/validation/reminders";
import { useI18n } from "@/lib/i18n/client";
import { fmt } from "@/lib/i18n/config";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface CustomReminderRow {
  id: string;
  label: string;
  kind: (typeof CUSTOM_REMINDER_KINDS)[number];
  timeOfDay: string;
  days: number[];
  enabled: boolean;
}

const initial: ReminderActionResult = {};
/** Display order Monday-first; values stay 0 = Sunday. */
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const selectClass =
  "flex h-11 w-full rounded-xl bg-secondary px-3 text-base outline-none focus-visible:ring-[3px] focus-visible:ring-ring/25 md:text-sm";

function Toggle({ name, defaultChecked, label }: { name: string; defaultChecked: boolean; label: string }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
      <span className="text-sm">{label}</span>
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="size-5 shrink-0 accent-[var(--primary)]" />
    </label>
  );
}

/**
 * Settings → Reminders: which built-in nudges to send (before a scheduled
 * shift, missed clock-in, clock-out, break due, break over, payday) and the
 * user's own repeating alerts.
 */
export function RemindersCard({
  settings,
  customReminders,
  pushOn,
  intl,
}: {
  settings: { beforeShiftMinutes: number; clockOut: boolean; breakAfterMinutes: number; breakOver: boolean; payday: boolean };
  customReminders: CustomReminderRow[];
  /** Whether this device can get push notifications (else: reminders show in the app only). */
  pushOn: boolean;
  intl: string;
}) {
  const { m } = useI18n();
  const t = m.reminders;
  const [settingsState, saveSettings, savingSettings] = useActionState(updateReminderSettingsAction, initial);
  const [createState, createReminder, creating] = useActionState(createCustomReminderAction, initial);
  const [isPending, startTransition] = useTransition();
  const addForm = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (settingsState.success) toast.success(t.saved);
    if (settingsState.error) toast.error(settingsState.error);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsState]);

  useEffect(() => {
    if (createState.success) {
      toast.success(t.alertAdded);
      addForm.current?.reset();
    }
    if (createState.error) toast.error(createState.error);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [createState]);

  const weekdayName = (day: number) =>
    new Date(Date.UTC(2026, 0, 4 + day, 12)).toLocaleDateString(intl, { weekday: "short", timeZone: "UTC" });
  const timeLabel = (hhmm: string) => {
    const [h, min] = hhmm.split(":").map(Number);
    return new Date(Date.UTC(2026, 0, 1, h, min)).toLocaleTimeString(intl, { hour: "numeric", minute: "2-digit", timeZone: "UTC" });
  };
  const daysLabel = (days: number[]) => {
    const key = [...days].sort().join(",");
    if (key === "0,1,2,3,4,5,6") return t.everyDay;
    if (key === "1,2,3,4,5") return t.weekdays;
    if (key === "0,6") return t.weekends;
    return WEEK.filter((d) => days.includes(d)).map(weekdayName).join(", ");
  };
  const hours = (minutes: number) => fmt(t.hoursOption, { hours: minutes / 60 });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <AlarmClock className="size-4" aria-hidden="true" /> {t.title}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <p className="text-sm text-muted-foreground">{pushOn ? t.body : t.bodyInAppOnly}</p>

        <form action={saveSettings} className="space-y-1">
          <div className="space-y-2 pb-2">
            <Label htmlFor="beforeShiftMinutes">{t.beforeShift}</Label>
            <select id="beforeShiftMinutes" name="beforeShiftMinutes" defaultValue={settings.beforeShiftMinutes} className={selectClass}>
              {BEFORE_SHIFT_OPTIONS.map((n) => (
                <option key={n} value={n}>
                  {n === 0 ? t.off : fmt(t.minutesBefore, { minutes: n })}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted-foreground">{t.beforeShiftHint}</p>
          </div>
          <div className="space-y-2 pb-2">
            <Label htmlFor="breakAfterMinutes">{t.breakAfter}</Label>
            <select id="breakAfterMinutes" name="breakAfterMinutes" defaultValue={settings.breakAfterMinutes} className={selectClass}>
              {BREAK_AFTER_OPTIONS.map((n) => (
                <option key={n} value={n}>
                  {n === 0 ? t.off : hours(n)}
                </option>
              ))}
            </select>
          </div>
          <Toggle name="clockOut" defaultChecked={settings.clockOut} label={t.clockOut} />
          <Toggle name="breakOver" defaultChecked={settings.breakOver} label={t.breakOver} />
          <Toggle name="payday" defaultChecked={settings.payday} label={t.payday} />
          <p className="pb-2 text-xs text-muted-foreground">{t.alwaysOn}</p>
          <Button type="submit" disabled={savingSettings}>
            {savingSettings ? m.common.saving : t.save}
          </Button>
        </form>

        <div className="space-y-3 border-t border-black/[0.06] pt-5">
          <div>
            <h3 className="text-sm font-semibold">{t.alertsTitle}</h3>
            <p className="text-xs text-muted-foreground">{t.alertsHint}</p>
          </div>

          {customReminders.length > 0 && (
            <ul className="divide-y divide-black/[0.06] rounded-2xl bg-secondary/60">
              {customReminders.map((reminder) => (
                <li key={reminder.id} className="flex items-center gap-3 px-3 py-2.5">
                  <input
                    type="checkbox"
                    aria-label={fmt(t.enableAlert, { label: reminder.label })}
                    defaultChecked={reminder.enabled}
                    disabled={isPending}
                    onChange={(event) =>
                      startTransition(async () => {
                        const result = await setCustomReminderEnabledAction(reminder.id, event.target.checked);
                        if (result.error) toast.error(result.error);
                      })
                    }
                    className="size-5 shrink-0 accent-[var(--primary)]"
                  />
                  <div className={reminder.enabled ? "min-w-0 flex-1" : "min-w-0 flex-1 opacity-50"}>
                    <p className="truncate text-[15px] font-medium">{reminder.label}</p>
                    <p className="text-xs text-muted-foreground">
                      {timeLabel(reminder.timeOfDay)} · {daysLabel(reminder.days)} · {t.kinds[reminder.kind]}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label={fmt(t.deleteAlert, { label: reminder.label })}
                    disabled={isPending}
                    onClick={() =>
                      startTransition(async () => {
                        const result = await deleteCustomReminderAction(reminder.id);
                        if (result.error) toast.error(result.error);
                      })
                    }
                    className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <form ref={addForm} action={createReminder} className="space-y-3 rounded-2xl border border-black/[0.06] p-3.5">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="alert-label">{t.label}</Label>
                <Input id="alert-label" name="label" maxLength={80} placeholder={t.labelPlaceholder} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="alert-kind">{t.type}</Label>
                <select id="alert-kind" name="kind" defaultValue="clock_in" className={selectClass}>
                  {CUSTOM_REMINDER_KINDS.map((kind) => (
                    <option key={kind} value={kind}>
                      {t.kinds[kind]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="alert-time">{t.time}</Label>
              <Input id="alert-time" name="timeOfDay" type="time" defaultValue="08:45" required className="sm:w-44" />
            </div>
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">{t.days}</legend>
              <div className="flex flex-wrap gap-1.5">
                {WEEK.map((day) => (
                  <label key={day} className="cursor-pointer">
                    <input type="checkbox" name="days" value={day} defaultChecked={day >= 1 && day <= 5} className="peer sr-only" />
                    <span className="flex h-11 min-w-11 items-center justify-center rounded-full bg-secondary px-3 text-sm font-medium peer-checked:bg-primary peer-checked:text-primary-foreground peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring/40">
                      {weekdayName(day)}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <p className="text-xs text-muted-foreground">{t.skipHint}</p>
            <Button type="submit" variant="outline" disabled={creating}>
              {creating ? m.common.saving : t.addAlert}
            </Button>
          </form>
        </div>
      </CardContent>
    </Card>
  );
}
