"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { LOCALE_COOKIE, locales, type Locale } from "@/i18n/config";

const LABELS: Record<Locale, string> = { th: "ไทย", en: "EN" };

type Props = { current: Locale; label: string };

function LocaleLinks({ current, label, rest }: Props & { rest: string }) {
  return (
    <div role="group" aria-label={label} className="flex overflow-hidden rounded-full border border-zinc-300 text-xs dark:border-zinc-700">
      {locales.map((locale) => (
        <Link
          key={locale}
          href={`/${locale}${rest}`}
          hrefLang={locale}
          aria-current={locale === current ? "true" : undefined}
          onClick={() => {
            document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=31536000; samesite=lax`;
          }}
          className={`px-3 py-1 ${locale === current ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : ""}`}
        >
          {LABELS[locale]}
        </Link>
      ))}
    </div>
  );
}

function CurrentPathLinks(props: Props) {
  const rest = usePathname().replace(/^\/(th|en)(?=\/|$)/, "");
  return <LocaleLinks {...props} rest={rest} />;
}

// Keeps the visitor on the same page when switching; the fallback links to each locale's home.
export function LocaleSwitcher(props: Props) {
  return (
    <Suspense fallback={<LocaleLinks {...props} rest="" />}>
      <CurrentPathLinks {...props} />
    </Suspense>
  );
}
