"use client";

import { useCallback, useEffect, useState } from "react";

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

function maskKey(key?: string) {
  return key ? `••••${key.slice(-4)}` : "ไม่มีคีย์";
}

export function LlmSettings() {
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
    setKey("");
    setMessage(profile ? "บันทึกแล้ว ใช้กับหน้าคุยกับเอเจนต์ได้ทันที" : "บันทึกไม่สำเร็จ ตรวจ URL และโมเดลอีกครั้ง");
    refresh();
  }

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={save} className="flex flex-col gap-3 rounded-xl border border-zinc-200 p-5 dark:border-zinc-800">
        <h2 className="text-lg font-semibold">เพิ่มการตั้งค่า LLM (BYOK)</h2>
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
          Router base URL (OpenAI-compatible)
          <input value={router} onChange={(e) => setRouter(e.target.value)} required type="url" className="rounded-md border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          โมเดล
          <input value={model} onChange={(e) => setModel(e.target.value)} className="rounded-md border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          API key
          <input value={key} onChange={(e) => setKey(e.target.value)} type="password" autoComplete="off" className="rounded-md border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900" />
        </label>
        <button type="submit" disabled={!byok} className="self-start rounded-md bg-zinc-900 px-4 py-2 text-sm text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900">
          บันทึกและใช้งาน
        </button>
        {message && <p role="status" className="text-sm text-zinc-600 dark:text-zinc-400">{message}</p>}
      </form>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">การตั้งค่าที่บันทึกไว้ในเบราว์เซอร์นี้</h2>
        {store.profiles.length === 0 && <p className="text-sm text-zinc-500">ยังไม่มี</p>}
        <ul className="flex flex-col gap-2">
          {store.profiles.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200 px-4 py-3 text-sm dark:border-zinc-800">
              <span>
                <strong>{p.name}</strong> · {p.router} · {p.model || "โมเดลเริ่มต้น"} · {maskKey(p.key)}
                {store.selectedId === p.id && <span className="ml-2 rounded bg-zinc-900 px-2 py-0.5 text-xs text-white dark:bg-zinc-100 dark:text-zinc-900">ใช้งานอยู่</span>}
              </span>
              <span className="flex gap-2">
                <button type="button" onClick={() => byok && setStore(byok.selectByokProfile(p.id))} className="underline">เลือก</button>
                <button type="button" onClick={() => byok && setStore(byok.deleteByokProfile(p.id))} className="text-red-600 underline">ลบ</button>
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
