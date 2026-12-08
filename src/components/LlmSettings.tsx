"use client";

import { useCallback, useEffect, useState } from "react";
import type { Dictionary } from "@/i18n";

type ByokProfile = { id: string; name?: string; router?: string; model?: string; key?: string; updatedAt?: string };
type ByokStore = { selectedId: string; profiles: ByokProfile[] };
type ByokModule = {
  loadByokStore: () => ByokStore;
  upsertByokProfile: (p: Partial<ByokProfile>, o?: { select?: boolean }) => { profile: ByokProfile | null };
  deleteByokProfile: (id: string) => ByokStore;
  selectByokProfile: (id: string) => ByokStore;
  guessByokProfileName: (p: { router?: string; model?: string }) => string;
  saveTabByokSetup: (setup: null) => void;
};

const PRESETS = [
  { label: "Otari", router: "https://api.otari.ai/api/v1", model: "alibaba/qwen3.8-flash" },
  { label: "OpenRouter", router: "https://openrouter.ai/api/v1", model: "" },
  { label: "OpenAI", router: "https://api.openai.com/v1", model: "" },
];

export function LlmSettings({ t }: { t: Dictionary["settings"] }) {
  const [byok, setByok] = useState<ByokModule | null>(null);
  const [store, setStore] = useState<ByokStore>({ selectedId: "", profiles: [] });
  const [router, setRouter] = useState(PRESETS[0].router);
  const [model, setModel] = useState(PRESETS[0].model);
  const [key, setKey] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    const url = new URL("/runtime/byok.js", location.origin).href;
    import(/* webpackIgnore: true */ /* turbopackIgnore: true */ url).then((mod: ByokModule) => {
      setByok(mod);
      setStore(mod.loadByokStore());
    });
  }, []);

  const refresh = useCallback(() => byok && setStore(byok.loadByokStore()), [byok]);

  function save(event: React.FormEvent) {
    event.preventDefault();
    if (!byok) return;
    const { profile } = byok.upsertByokProfile({
      name: byok.guessByokProfileName({ router, model }),
      router: router.trim(),
      model: model.trim(),
      key: key.trim(),
    });
    byok.saveTabByokSetup(null);
    setMessage(profile ? t.saved : t.saveFailed);
    refresh();
  }

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={save} className="flex flex-col gap-3 rounded-xl border border-zinc-200 p-5 dark:border-zinc-800">
        <h2 className="text-lg font-semibold">{t.addTitle}</h2>
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => {
                setRouter(p.router);
                setModel(p.model);
              }}
              className="rounded-full border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700"
            >
              {p.label}
            </button>
          ))}
        </div>
        <label className="flex flex-col gap-1 text-sm">
          {t.router}
          <input value={router} onChange={(e) => setRouter(e.target.value)} required type="url" placeholder={t.routerPlaceholder} className="rounded-md border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t.model}
          <input value={model} onChange={(e) => setModel(e.target.value)} placeholder={t.modelPlaceholder} className="rounded-md border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t.apiKey}
          <input
            value={key}
            onChange={(e) => setKey(e.target.value)}
            type="text"
            autoComplete="off"
            spellCheck={false}
            placeholder={t.apiKeyPlaceholder}
            className="rounded-md border border-zinc-300 px-3 py-2 font-mono dark:border-zinc-700 dark:bg-zinc-900"
          />
        </label>
        <button type="submit" disabled={!byok} className="btn-primary self-start">
          {t.save}
        </button>
        {message && <p role="status" className="text-sm text-zinc-600 dark:text-zinc-400">{message}</p>}
      </form>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">{t.savedTitle}</h2>
        {store.profiles.length === 0 && <p className="text-sm text-zinc-500">{t.none}</p>}
        <ul className="flex flex-col gap-2">
          {store.profiles.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200 px-4 py-3 text-sm dark:border-zinc-800">
              <span className="min-w-0 break-all">
                <strong>{p.name}</strong> · {p.router} · {p.model || t.defaultModel} ·{" "}
                <span className="font-mono text-cyan-200">{p.key || t.noKey}</span>
                {store.selectedId === p.id && <span className="ml-2 rounded bg-cyan-400/15 px-2 py-0.5 text-xs text-cyan-200">{t.active}</span>}
              </span>
              <span className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (!byok) return;
                    setStore(byok.selectByokProfile(p.id));
                    setRouter(p.router || "");
                    setModel(p.model || "");
                    setKey(p.key || "");
                  }}
                  className="link-accent"
                >
                  {t.select}
                </button>
                <button type="button" onClick={() => byok && setStore(byok.deleteByokProfile(p.id))} className="text-red-400 hover:underline">
                  {t.remove}
                </button>
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
