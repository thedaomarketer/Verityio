"use client";

import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";

import { updateRegionAction, type ActionResult } from "@/lib/actions/settings";
import { LOCALES, LOCALE_NAMES, type Locale } from "@/lib/i18n/config";
import { useI18n } from "@/lib/i18n/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TimeZonePicker } from "./time-zone-picker";

const initialState: ActionResult = {};

export function RegionForm({
  profile,
}: {
  profile: { locale: Locale; timezone: string; currency: string; autoTimezone: boolean };
}) {
  const { m } = useI18n();
  const t = m.settings.region;
  const [state, formAction, pending] = useActionState(updateRegionAction, initialState);
  const [automatic, setAutomatic] = useState(profile.autoTimezone);

  useEffect(() => {
    if (state.success) toast.success(t.saved);
    // `t` changes when the language does; only toast once per save.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t.title}</CardTitle>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="locale">{t.language}</Label>
              <Select name="locale" defaultValue={profile.locale}>
                <SelectTrigger className="w-full" id="locale">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LOCALES.map((locale) => (
                    <SelectItem key={locale} value={locale} lang={locale}>
                      {LOCALE_NAMES[locale]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="currency">{t.currency}</Label>
              <Input
                id="currency"
                name="currency"
                maxLength={3}
                defaultValue={profile.currency}
                autoCapitalize="characters"
                className="uppercase"
                required
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label id="timezone-label">{t.timezone}</Label>
            <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl bg-secondary/60 px-3 py-2.5">
              <input
                type="checkbox"
                name="autoTimezone"
                checked={automatic}
                onChange={(event) => setAutomatic(event.target.checked)}
                className="mt-0.5 size-5 shrink-0 accent-[var(--primary)]"
              />
              <span>
                <span className="block text-sm font-medium">{t.autoTimezone}</span>
                <span className="block text-xs text-muted-foreground">{t.autoTimezoneHint}</span>
              </span>
            </label>
            {/* Still submitted when automatic, so the zone in use stays saved as-is. */}
            <fieldset disabled={automatic} className={automatic ? "pointer-events-none opacity-50" : undefined} aria-hidden={automatic}>
              <TimeZonePicker name="timezone" defaultValue={profile.timezone} labelId="timezone-label" />
            </fieldset>
            {automatic && <input type="hidden" name="timezone" value={profile.timezone} />}
          </div>
          <p className="text-xs text-muted-foreground">{t.datesHint}</p>
          {state.error && <p className="text-sm text-destructive">{state.error}</p>}
          <Button type="submit" disabled={pending}>
            {pending ? m.common.saving : t.save}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
