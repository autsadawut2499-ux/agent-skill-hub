"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { LOCALE_COOKIE, locales, type Locale } from "@/i18n/config";

const LABELS: Record<Locale, string> = { th: "ไทย", en: "EN" };

type Props = { current: Locale; label: string };

function LocaleLinks({ current, label, rest }: Props & { rest: string }) {
  return (
    <div role="group" aria-label={label} className="flex overflow-hidden rounded-full border border-cyan-300/25 text-xs">
      {locales.map((locale) => (
        <Link
          key={locale}
          href={`/${locale}${rest}`}
          hrefLang={locale}
          aria-current={locale === current ? "true" : undefined}
          onClick={() => {
            document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=31536000; samesite=lax`;
          }}
          className={`px-3 py-1 ${locale === current ? "bg-cyan-400/20 text-cyan-100" : "text-zinc-400 hover:text-zinc-100"}`}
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
