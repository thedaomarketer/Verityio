"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MoreHorizontal } from "lucide-react";

import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n/client";
import { isNavItemActive, isRouteActive, NAV_ITEMS, type NavItem } from "./nav-items";
import { CreateMenu } from "./create-menu";

const MORE_TAB: NavItem = { href: "/more", label: "more", icon: MoreHorizontal };
const TABS = [...NAV_ITEMS.filter((item) => item.mobile), MORE_TAB];

function Tab({ item, active }: { item: NavItem; active: boolean }) {
  const { m } = useI18n();
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "mx-0.5 flex h-12 flex-col items-center justify-center gap-0.5 rounded-full text-[10px] font-medium transition-colors",
        active ? "bg-primary/10 text-primary" : "text-muted-foreground active:bg-black/5"
      )}
    >
      <item.icon className="size-[22px]" strokeWidth={active ? 2.25 : 1.75} />
      <span className="max-w-full truncate px-1">{m.nav[item.tabLabel ?? item.label]}</span>
    </Link>
  );
}

/**
 * Floating frosted tab bar: Home, Time, Money, Reports and More, with the
 * round "+" button sitting beside it rather than inside, so every tab gets
 * an equal, thumb-sized column.
 */
export function MobileNav() {
  const pathname = usePathname();
  const { m } = useI18n();
  const moreActive =
    isRouteActive(pathname, "/more") ||
    !NAV_ITEMS.some((item) => item.mobile && isNavItemActive(pathname, item));

  return (
    <nav
      aria-label={m.nav.primary}
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(0.625rem,env(safe-area-inset-bottom))] md:hidden"
    >
      <div className="mx-auto flex max-w-md items-center gap-2">
        <div className="glass pointer-events-auto grid h-16 flex-1 grid-cols-5 items-center rounded-full border border-white/70 px-1 shadow-[0_8px_32px_rgb(0_0_0/0.12)]">
          {TABS.map((item) => (
            <Tab key={item.href} item={item} active={item === MORE_TAB ? moreActive : isNavItemActive(pathname, item)} />
          ))}
        </div>
        <div className="pointer-events-auto">
          <CreateMenu variant="fab" />
        </div>
      </div>
    </nav>
  );
}
