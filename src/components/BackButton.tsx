"use client";

import { usePathname, useRouter } from "next/navigation";
import { Suspense } from "react";

type Props = { label: string };

function BackArrow() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="h-4 w-4">
      <path d="M15 5 8 12l7 7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M9 12h11" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function BackButtonInner({ label }: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const isHome = /^\/(th|en)\/?$/.test(pathname);
  if (isHome) return null;

  return (
    <div className="px-2 pt-1">
      <button
        type="button"
        onClick={() => router.back()}
        aria-label={label}
        className="inline-flex items-center gap-1.5 rounded-md border border-zinc-500/60 bg-zinc-950/40 px-3 py-1.5 text-sm font-medium text-zinc-200 backdrop-blur transition-colors hover:border-cyan-300/50 hover:text-cyan-100"
      >
        <BackArrow />
        <span>{label}</span>
      </button>
    </div>
  );
}

export function BackButton(props: Props) {
  return (
    <Suspense fallback={null}>
      <BackButtonInner {...props} />
    </Suspense>
  );
}
