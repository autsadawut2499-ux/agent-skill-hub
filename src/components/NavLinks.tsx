"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

export type NavItem = { href: string; label: string; match?: string };

const base = "relative py-1 text-sm transition-colors";
const active = "text-zinc-50 after:absolute after:inset-x-0 after:-bottom-1.5 after:h-0.5 after:rounded-full after:bg-cyan-300 after:shadow-[0_0_10px_rgb(34_211_238)]";
const idle = "text-zinc-400 hover:text-zinc-100";

function Links({ items, pathname }: { items: NavItem[]; pathname: string | null }) {
  return (
    <>
      {items.map((item) => {
        const isActive = pathname !== null && item.match !== undefined && new RegExp(item.match).test(pathname);
        return (
          <Link key={item.href} href={item.href} aria-current={isActive ? "page" : undefined} className={`${base} ${isActive ? active : idle}`}>
            {item.label}
          </Link>
        );
      })}
    </>
  );
}

function CurrentLinks({ items }: { items: NavItem[] }) {
  return <Links items={items} pathname={usePathname()} />;
}

// `match` is a regex tested against the current path to underline the active item.
export function NavLinks({ items }: { items: NavItem[] }) {
  return (
    <nav className="flex flex-wrap items-center gap-x-6 gap-y-2">
      <Suspense fallback={<Links items={items} pathname={null} />}>
        <CurrentLinks items={items} />
      </Suspense>
    </nav>
  );
}
