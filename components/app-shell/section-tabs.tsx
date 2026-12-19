"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n/client";
import { isRouteActive, SECTION_TABS } from "./nav-items";

/**
 * Segmented tabs across the top of a section (Time: shifts, calendar, notes;
 * Money: expenses, mileage, budget). Each tab is a real page, so links,
 * reloads and the back button all behave normally.
 */
export function SectionTabs({ section }: { section: keyof typeof SECTION_TABS }) {
  const pathname = usePathname();
  const { m } = useI18n();

  return (
    <nav aria-label={m.nav.sections} className="flex rounded-full bg-black/[0.05] p-1">
      {SECTION_TABS[section].map((tab) => {
        const active = isRouteActive(pathname, tab.href);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex min-h-10 flex-1 items-center justify-center rounded-full px-3 text-sm font-medium transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:outline-none",
              active ? "bg-card text-foreground shadow-[0_1px_3px_rgb(0_0_0/0.12)]" : "text-muted-foreground hover:text-foreground"
            )}
          >
            {m.nav[tab.label]}
          </Link>
        );
      })}
    </nav>
  );
}
