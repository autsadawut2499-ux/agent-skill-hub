"use client";

import { useRef, useState } from "react";
import type { Dictionary, Locale } from "@/i18n";
import type { RunEvent, RunMode } from "@/lib/runs/execute";

type Field = {
  name: string;
  type: string;
  required: boolean;
  description?: string;
  enum?: string[];
  default?: unknown;
  minimum?: number;
  maximum?: number;
  maxLength?: number;
};

type Props = { slug: string; inputSchema: Record<string, unknown>; lang: Locale; t: Dictionary["run"] };
type Final = { mode: RunMode; summary?: string; data?: Record<string, unknown>; error?: string; issues?: { path: string; message: string }[]; durationMs?: number };

function fieldsOf(schema: Record<string, unknown>): Field[] {
  const props = (schema.properties ?? {}) as Record<string, Record<string, unknown>>;
  const required = new Set((schema.required as string[] | undefined) ?? []);
  return Object.entries(props).map(([name, p]) => ({
    name,
    type: Array.isArray(p.type) ? String(p.type[0]) : String(p.type ?? "string"),
    required: required.has(name),
    description: p.description as string | undefined,
    enum: Array.isArray(p.enum) ? p.enum.map(String) : undefined,
    default: p.default,
    minimum: p.minimum as number | undefined,
    maximum: p.maximum as number | undefined,
    maxLength: p.maxLength as number | undefined,
  }));
}

function initialValues(fields: Field[]): Record<string, string | boolean> {
  return Object.fromEntries(
    fields.map((f) => [f.name, f.type === "boolean" ? Boolean(f.default) : f.default !== undefined ? (typeof f.default === "string" ? f.default : JSON.stringify(f.default)) : (f.enum?.[0] ?? "")]),
  );
}

function toInput(fields: Field[], values: Record<string, string | boolean>): Record<string, unknown> {
  const input: Record<string, unknown> = {};
  for (const f of fields) {
    const v = values[f.name];
    if (f.type === "boolean") {
      input[f.name] = Boolean(v);
      continue;
    }
    const s = String(v ?? "");
    if (s === "" && !f.required) continue;
    if (f.type === "integer" || f.type === "number") input[f.name] = s === "" ? s : Number(s);
    else if (f.type === "array" || f.type === "object") {
      try {
        input[f.name] = JSON.parse(s);
      } catch {
        input[f.name] = s;
      }
    } else input[f.name] = s;
  }
  return input;
}

const inputClass = "rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900";

export function RunPanel({ slug, inputSchema, lang, t }: Props) {
  const fields = fieldsOf(inputSchema);
  const [values, setValues] = useState(() => initialValues(fields));
  const [rawMode, setRawMode] = useState(false);
  const [raw, setRaw] = useState("");
  const [running, setRunning] = useState(false);
  const [stream, setStream] = useState("");
  const [final, setFinal] = useState<Final | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  function switchMode() {
    if (!rawMode) setRaw(JSON.stringify(toInput(fields, values), null, 2));
    setRawMode(!rawMode);
  }

  async function run(event: React.FormEvent) {
    event.preventDefault();
    let input: Record<string, unknown>;
    if (rawMode) {
      try {
        input = JSON.parse(raw);
      } catch {
        setFinal({ mode: "simulated", error: t.invalidJson });
        return;
      }
    } else input = toInput(fields, values);

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setStream("");
    setFinal(null);
    try {
      const response = await fetch(`/api/skills/${encodeURIComponent(slug)}/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input, locale: lang }),
        signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        const body = (await response.json().catch(() => ({}))) as { error?: string; issues?: Final["issues"] };
        setFinal({ mode: "simulated", error: body.error ?? `HTTP ${response.status}`, issues: body.issues });
        return;
      }
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += value;
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const ev = JSON.parse(line) as RunEvent;
          if (ev.type === "start") setFinal({ mode: ev.mode });
          else if (ev.type === "delta") setStream((s) => s + ev.text);
          else if (ev.type === "result") setFinal({ mode: ev.mode, summary: ev.summary, data: ev.data, durationMs: ev.durationMs });
          else setFinal({ mode: ev.mode, error: ev.message, durationMs: ev.durationMs });
        }
      }
    } catch (error) {
      if ((error as Error).name !== "AbortError") setFinal({ mode: "simulated", error: (error as Error).message });
    } finally {
      setRunning(false);
    }
  }

  return (
    <section className="flex flex-col gap-4 rounded-xl border border-zinc-200 p-5 dark:border-zinc-800">
      <header className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{t.title}</h2>
        <button type="button" onClick={switchMode} className="text-xs underline">{rawMode ? t.formView : t.rawJson}</button>
      </header>
      <form onSubmit={run} className="flex flex-col gap-3">
        {rawMode ? (
          <textarea value={raw} onChange={(e) => setRaw(e.target.value)} rows={8} spellCheck={false} aria-label="input JSON" className={`${inputClass} font-mono text-xs`} />
        ) : (
          fields.map((f) => {
            const id = `field-${f.name}`;
            const value = values[f.name];
            const set = (v: string | boolean) => setValues((prev) => ({ ...prev, [f.name]: v }));
            return (
              <div key={f.name} className="flex flex-col gap-1 text-sm">
                <label htmlFor={id} className="flex flex-wrap items-baseline gap-2">
                  <span className="font-mono">{f.name}</span>
                  {f.required && <span className="text-xs text-red-600">{t.required}</span>}
                  {f.description && <span className="text-xs text-zinc-500">{f.description}</span>}
                </label>
                {f.type === "boolean" ? (
                  <input id={id} type="checkbox" checked={Boolean(value)} onChange={(e) => set(e.target.checked)} className="self-start" />
                ) : f.enum ? (
                  <select id={id} value={String(value)} onChange={(e) => set(e.target.value)} className={inputClass}>
                    {f.enum.map((o) => (
                      <option key={o} value={o}>{o}</option>
                    ))}
                  </select>
                ) : f.type === "integer" || f.type === "number" ? (
                  <input id={id} type="number" step={f.type === "integer" ? 1 : "any"} min={f.minimum} max={f.maximum} required={f.required} value={String(value)} onChange={(e) => set(e.target.value)} className={inputClass} />
                ) : f.type === "string" && (f.maxLength ?? 1000) <= 200 ? (
                  <input id={id} type="text" maxLength={f.maxLength} required={f.required} value={String(value)} onChange={(e) => set(e.target.value)} className={inputClass} />
                ) : (
                  <textarea id={id} rows={4} maxLength={f.maxLength} required={f.required} value={String(value)} onChange={(e) => set(e.target.value)} className={`${inputClass} ${f.type === "string" ? "" : "font-mono text-xs"}`} />
                )}
              </div>
            );
          })
        )}
        <button type="submit" disabled={running} className="self-start rounded-md bg-zinc-900 px-4 py-2 text-sm text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900">
          {running ? t.running : t.submit}
        </button>
      </form>

      {(running || stream || final) && (
        <div className="flex flex-col gap-3" aria-live="polite">
          {final && (
            <p className="text-xs text-zinc-500">
              {t.mode}: {final.mode === "live" ? t.modeLive : t.modeSimulated}
              {final.durationMs !== undefined && ` · ${t.duration}: ${final.durationMs} ms`}
            </p>
          )}
          <div>
            <h3 className="text-sm font-medium">{t.liveOutput}</h3>
            <pre data-testid="run-stream" className="max-h-64 overflow-auto rounded-md bg-zinc-950 p-3 text-xs text-emerald-300">{stream || "…"}</pre>
          </div>
          {final?.error && (
            <div role="alert" className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200">
              <strong>{t.error}:</strong> {final.error}
              {final.issues && (
                <ul className="mt-1 list-disc pl-5 text-xs">
                  {final.issues.map((i, n) => (
                    <li key={n}><span className="font-mono">{i.path || "input"}</span>: {i.message}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {final?.summary !== undefined && (
            <div className="flex flex-col gap-2">
              <h3 className="text-sm font-medium">{t.summary}</h3>
              <p className="text-sm">{final.summary}</p>
              <h3 className="text-sm font-medium">{t.data}</h3>
              <pre className="overflow-auto rounded-md border border-zinc-200 p-3 text-xs dark:border-zinc-800">{JSON.stringify(final.data, null, 2)}</pre>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
