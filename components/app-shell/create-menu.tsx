"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight, Clock, Plus, Receipt, Timer, type LucideIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useI18n } from "@/lib/i18n/client";
import type { Messages } from "@/lib/i18n/messages/en";

type CreateMessageKey = keyof Messages["createMenu"];

interface CreateAction {
  href: string;
  label: CreateMessageKey;
  description: CreateMessageKey;
  icon: LucideIcon;
}

/**
 * The three things people record every day. Everything else (mileage, notes,
 * jobs) is one tap away inside its own section, so this stays a short list.
 */
const CREATE_ACTIONS: CreateAction[] = [
  { href: "/time", label: "clockIn", description: "clockInDescription", icon: Timer },
  { href: "/time?new=shift", label: "logShift", description: "logShiftDescription", icon: Clock },
  { href: "/expenses?new=1", label: "addExpense", description: "addExpenseDescription", icon: Receipt },
];

/**
 * The quick-create entry point: a round button beside the tab bar on mobile
 * (in `MobileNav`), a plain button on desktop (in `SidebarNav`). Each row
 * deep-links to the page that already owns the relevant form (via a `?new=`
 * param its dialog reads on mount) rather than duplicating that logic here.
 */
export function CreateMenu({ variant }: { variant: "fab" | "button" }) {
  const [open, setOpen] = useState(false);
  const { m } = useI18n();

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        {variant === "fab" ? (
          <button
            type="button"
            aria-label={m.createMenu.create}
            className="flex size-16 items-center justify-center rounded-full bg-foreground text-background shadow-[0_8px_24px_rgb(0_0_0/0.22)] transition-transform duration-150 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none active:scale-90"
          >
            <Plus className="size-7" strokeWidth={2.25} />
          </button>
        ) : (
          <Button className="w-full">
            <Plus /> {m.createMenu.create}
          </Button>
        )}
      </SheetTrigger>
      <SheetContent side="bottom" className="mx-auto max-w-xl pb-[max(1.25rem,env(safe-area-inset-bottom))] md:rounded-t-3xl">
        <SheetHeader className="px-5 pt-1 pb-0">
          <SheetTitle className="font-display text-2xl font-medium">{m.createMenu.title}</SheetTitle>
          <SheetDescription>{m.createMenu.description}</SheetDescription>
        </SheetHeader>

        <ul className="mx-5 overflow-hidden rounded-2xl bg-secondary/60">
          {CREATE_ACTIONS.map((action, i) => (
            <li key={action.href} className={i > 0 ? "border-t border-black/[0.06]" : undefined}>
              <Link
                href={action.href}
                onClick={() => setOpen(false)}
                className="flex min-h-16 items-center gap-3.5 px-4 py-3 transition-colors outline-none focus-visible:bg-black/[0.05] active:bg-black/[0.05]"
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-foreground text-background">
                  <action.icon className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] leading-tight font-semibold">{m.createMenu[action.label]}</span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">{m.createMenu[action.description]}</span>
                </span>
                <ChevronRight className="size-4 text-muted-foreground/60" />
              </Link>
            </li>
          ))}
        </ul>
      </SheetContent>
    </Sheet>
  );
}
