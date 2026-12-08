"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AskAiDrawer } from "@/components/site/AskAiDrawer";
import { SparkleIcon } from "@/components/site/SparkleIcon";
import { localePath, type Dictionary, type Locale } from "@/i18n";

type SearchHit = {
  kind: "card" | "creator";
  slug: string;
  name: string;
  organization: string;
  description: string;
};

type Props = {
  lang: Locale;
  t: Dictionary["chrome"];
};

export function SiteHeaderTools({ lang, t }: Props) {
  const router = useRouter();
  const [askOpen, setAskOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogTitleId = useId();

  const openSearch = useCallback(() => {
    setSearchOpen(true);
    setAskOpen(false);
  }, []);

  const closeSearch = useCallback(() => {
    setSearchOpen(false);
    setQuery("");
    setHits([]);
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openSearch();
      }
      if (e.key === "Escape") {
        if (searchOpen) closeSearch();
        else if (askOpen) setAskOpen(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [askOpen, searchOpen, openSearch, closeSearch]);

  useEffect(() => {
    if (!searchOpen) return;
    const id = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, [searchOpen]);

  useEffect(() => {
    if (!searchOpen) return;
    let cancelled = false;
    const handle = window.setTimeout(() => {
      setLoading(true);
      fetch(`/api/search?q=${encodeURIComponent(query.trim())}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : { results: [] }))
        .then((body: { results?: SearchHit[] }) => {
          if (!cancelled) setHits(body.results ?? []);
        })
        .catch(() => {
          if (!cancelled) setHits([]);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [query, searchOpen]);

  function goTo(hit: SearchHit) {
    closeSearch();
    if (hit.kind === "creator") {
      router.push(`${localePath(lang)}?q=${encodeURIComponent(hit.organization)}#skills`);
      return;
    }
    router.push(localePath(lang, `/skills/${hit.slug}`));
  }

  const cards = hits.filter((h) => h.kind === "card");
  const creators = hits.filter((h) => h.kind === "creator");

  return (
    <>
      <div className="site-header-tools flex items-center justify-center gap-1.5 sm:gap-2">
        <button
          type="button"
          onClick={openSearch}
          className="site-tool-search inline-flex h-9 w-[min(100%,16rem)] items-center gap-2 rounded-md border border-zinc-600/80 bg-zinc-950/60 px-2.5 text-left text-xs text-zinc-400 hover:border-cyan-400/40 sm:w-[18rem]"
          aria-label={t.searchAria}
        >
          <svg className="h-3.5 w-3.5 shrink-0 text-zinc-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <span className="min-w-0 flex-1 truncate">{t.searchPlaceholder}</span>
          <kbd className="hidden rounded border border-zinc-700 px-1 py-0.5 font-mono text-[10px] text-zinc-500 sm:inline">{t.searchShortcut}</kbd>
        </button>
        <button
          type="button"
          onClick={() => {
            setAskOpen(true);
            closeSearch();
          }}
          className="site-tool-ask inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border border-cyan-400/35 bg-cyan-400/10 px-2.5 text-xs font-medium text-cyan-100 hover:border-cyan-300/60 hover:bg-cyan-400/15"
          aria-expanded={askOpen}
          aria-controls="ask-ai-drawer"
        >
          <SparkleIcon className="h-3.5 w-3.5 text-cyan-300" />
          <span>{t.askAi}</span>
        </button>
      </div>

      {searchOpen && (
        <div className="fixed inset-0 z-[60] flex items-start justify-center bg-black/60 px-4 pt-[12vh]" role="presentation" onClick={closeSearch}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={dialogTitleId}
            className="w-full max-w-lg overflow-hidden rounded-xl border border-zinc-700 bg-zinc-950 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id={dialogTitleId} className="sr-only">
              {t.searchTitle}
            </h2>
            <div className="flex items-center gap-2 border-b border-zinc-800 px-3 py-2">
              <svg className="h-4 w-4 text-zinc-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t.searchPlaceholder}
                className="min-w-0 flex-1 bg-transparent py-2 text-sm text-zinc-100 outline-none placeholder:text-zinc-500"
                autoComplete="off"
              />
              <kbd className="rounded border border-zinc-700 px-1.5 py-0.5 font-mono text-[10px] text-zinc-500">{t.searchShortcut}</kbd>
            </div>
            <div className="max-h-80 overflow-y-auto py-1">
              {loading && <p className="px-3 py-3 text-xs text-zinc-500">{t.searchLoading}</p>}
              {!loading && hits.length === 0 && <p className="px-3 py-3 text-xs text-zinc-500">{t.searchEmpty}</p>}
              {!loading && creators.length > 0 && (
                <section>
                  <h3 className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">{t.searchCreators}</h3>
                  <ul>
                    {creators.map((hit) => (
                      <li key={`creator-${hit.organization}`}>
                        <button type="button" className="flex w-full flex-col gap-0.5 px-3 py-2.5 text-left hover:bg-cyan-400/10" onClick={() => goTo(hit)}>
                          <span className="text-sm text-zinc-100">{hit.name}</span>
                          <span className="truncate text-xs text-zinc-500">{t.searchCreatorHint}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {!loading && cards.length > 0 && (
                <section>
                  <h3 className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">{t.searchCards}</h3>
                  <ul>
                    {cards.map((hit) => (
                      <li key={`card-${hit.slug}`}>
                        <button type="button" className="flex w-full flex-col gap-0.5 px-3 py-2.5 text-left hover:bg-cyan-400/10" onClick={() => goTo(hit)}>
                          <span className="text-sm text-zinc-100">{hit.name}</span>
                          <span className="truncate text-xs text-zinc-500">
                            {hit.organization} · {hit.slug}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          </div>
        </div>
      )}

      <AskAiDrawer open={askOpen} onClose={() => setAskOpen(false)} lang={lang} t={t} />
    </>
  );
}
