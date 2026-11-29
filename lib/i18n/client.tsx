"use client";

import { createContext, useContext, useEffect } from "react";
import { useRouter } from "next/navigation";

import { FORMAT_COOKIE, type Locale } from "./config";
import type { Messages } from "./messages/en";

interface I18nValue {
  locale: Locale;
  intl: string;
  m: Messages;
}

const I18nContext = createContext<I18nValue | null>(null);

/**
 * Receives only the active language's messages from the server layout, so the
 * client bundle never ships the other dictionaries.
 */
export function I18nProvider({
  locale,
  intl,
  messages,
  children,
}: {
  locale: Locale;
  /** The formatting locale the server rendered with, so client and server agree. */
  intl: string;
  messages: Messages;
  children: React.ReactNode;
}) {
  const router = useRouter();
  // Tell the server this device's regional style once; re-render if it changes.
  useEffect(() => {
    const tag = navigator.language;
    if (!tag || document.cookie.split("; ").includes(`${FORMAT_COOKIE}=${encodeURIComponent(tag)}`)) return;
    document.cookie = `${FORMAT_COOKIE}=${encodeURIComponent(tag)}; path=/; max-age=31536000; samesite=lax`;
    router.refresh();
  }, [router]);

  return <I18nContext.Provider value={{ locale, intl, m: messages }}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n must be used inside <I18nProvider>.");
  return value;
}
