import Link from "next/link";
import { BellRing } from "lucide-react";

import type { DueReminder } from "@/lib/calculations";
import { getI18n } from "@/lib/i18n/server";
import { messageFor } from "@/lib/push/reminder-messages";
import { Button } from "@/components/ui/button";

function actionFor(reminder: DueReminder): "clockIn" | "clockOut" | "startBreak" | "endBreak" {
  switch (reminder.kind) {
    case "clock_out":
    case "long_shift":
      return "clockOut";
    case "break_due":
      return "startBreak";
    case "break_over":
    case "long_break":
      return "endBreak";
    case "custom":
      return reminder.reminderKind === "clock_out" ? "clockOut" : reminder.reminderKind === "break" ? "startBreak" : "clockIn";
    default:
      return "clockIn";
  }
}

/** In-app reminders (shift starting, clock out, break time), each one tap from the Time page. */
export async function ReminderBanner({ reminders, onTimePage = false }: { reminders: DueReminder[]; onTimePage?: boolean }) {
  if (reminders.length === 0) return null;
  const { locale, m } = await getI18n();
  return (
    <div className="space-y-2" role="status">
      {reminders.slice(0, 2).map((reminder) => {
        const message = messageFor(reminder, m, locale);
        return (
          <div
            key={reminder.dedupeKey}
            className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-primary/20 bg-primary/[0.06] px-4 py-3"
          >
            <BellRing className="size-5 shrink-0 text-primary" aria-hidden="true" />
            <div className="min-w-[12rem] flex-1">
              <p className="text-[15px] font-semibold">{message.title}</p>
              <p className="text-sm text-muted-foreground">{message.body}</p>
            </div>
            {!onTimePage && (
              <Button asChild size="sm">
                <Link href="/time">{m.reminders.bannerAction[actionFor(reminder)]}</Link>
              </Button>
            )}
          </div>
        );
      })}
    </div>
  );
}
