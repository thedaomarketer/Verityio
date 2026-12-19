import type { LucideIcon } from "lucide-react";

import type { Messages } from "@/lib/i18n/messages/en";
import {
  BarChart3,
  Briefcase,
  Clock,
  Crown,
  HelpCircle,
  House,
  Landmark,
  Settings,
  Wallet,
} from "lucide-react";

export interface NavItem {
  href: string;
  /** Key into `m.nav`; resolved with `useI18n()` where rendered. */
  label: keyof Messages["nav"];
  /** Shorter label for the mobile tab bar, when the full one doesn't fit. */
  tabLabel?: keyof Messages["nav"];
  icon: LucideIcon;
  /** Other routes that belong to this destination (its section tabs), so it stays highlighted there. */
  match?: string[];
  /**
   * Shown in the mobile tab bar. Keep exactly four flagged: with the "More"
   * tab that makes five, beside the separate round "+" button.
   */
  mobile?: boolean;
}

export function isRouteActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function isNavItemActive(pathname: string, item: NavItem) {
  return [item.href, ...(item.match ?? [])].some((href) => isRouteActive(pathname, href));
}

/**
 * The whole app in four everyday destinations. Related pages sit inside them
 * as section tabs (see `SECTION_TABS`) instead of each having its own entry.
 */
export const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "dashboard", tabLabel: "dashboardTab", icon: House, mobile: true },
  { href: "/time", label: "time", icon: Clock, match: ["/calendar", "/journal"], mobile: true },
  { href: "/expenses", label: "money", icon: Wallet, match: ["/mileage", "/budget"], mobile: true },
  { href: "/reports", label: "reports", icon: BarChart3, mobile: true },
  { href: "/taxes", label: "taxes", icon: Landmark },
  { href: "/jobs", label: "jobs", icon: Briefcase },
];

export const SECONDARY_NAV_ITEMS: NavItem[] = [
  { href: "/premium", label: "premium", icon: Crown },
  { href: "/settings", label: "settings", icon: Settings },
  { href: "/help", label: "help", icon: HelpCircle },
];

/** Tabs shown at the top of each page in a section, in order. */
export const SECTION_TABS = {
  time: [
    { href: "/time", label: "shifts" },
    { href: "/calendar", label: "calendar" },
    { href: "/journal", label: "journal" },
  ],
  money: [
    { href: "/expenses", label: "expenses" },
    { href: "/mileage", label: "mileage" },
    { href: "/budget", label: "budget" },
  ],
} as const satisfies Record<string, readonly { href: string; label: keyof Messages["nav"] }[]>;
