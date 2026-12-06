"use client";

import { CodeCard, type CodeLabels } from "./CodeCard";
import { useEffect, useRef, useState } from "react";
import type { Dictionary, Locale } from "@/i18n";
import type { ChatMessage } from "@/lib/runs/execute";
import { readRunEvents } from "@/lib/runs/stream-client";

const inputClass = "w-full rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm";
const storageKey = (slug: string) => `ash-connection:${slug}`;

type Status = "idle" | "checking" | "connected" | "invalid";

// Customer side of a skill card: connection key, request-connection action and live chat with the agent.
// The connection key is the customer's own and stays in this browser; the creator's AI key never leaves the server.
export function SkillConnect({ slug, lang, t, code, invokeUrl, sample }: { slug: string; lang: Locale; t: Dictionary["connect"]; code: CodeLabels; invokeUrl: string; sample: string }) {
  const [key, setKey] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [issued, setIssued] = useState<{ key: string; persisted: boolean } | null>(null);
  const [copied, setCopied] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const logRef = useRef<HTMLDivElement>(null);

  async function checkKey(candidate: string): Promise<boolean> {
    const res = await fetch(`/api/skills/${slug}/connect`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "verify", key: candidate }) });
    return res.ok && ((await res.json()) as { ok?: boolean }).ok === true;
  }

  async function verify(candidate: string) {
    applyVerify(candidate, await checkKey(candidate));
  }

  function applyVerify(candidate: string, ok: boolean) {
    setKey(candidate);
    setStatus(ok ? "connected" : "invalid");
    if (ok) localStorage.setItem(storageKey(slug), candidate);
    else localStorage.removeItem(storageKey(slug));
  }

  useEffect(() => {
    const saved = localStorage.getItem(storageKey(slug));
    if (saved) void checkKey(saved).then((ok) => applyVerify(saved, ok));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [messages]);

  async function request() {
    setRequesting(true);
    const res = await fetch(`/api/skills/${slug}/connect`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "request" }) });
    setRequesting(false);
    if (!res.ok) return setStatus("invalid");
    const body = (await res.json()) as { key: string; persisted: boolean };
    setIssued(body);
    setCopied(false);
    setStatus("checking");
    await verify(body.key);
  }

  function disconnect() {
    localStorage.removeItem(storageKey(slug));
    setKey("");
    setIssued(null);
    setStatus("idle");
  }

  async function send(event: React.FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || busy || status !== "connected") return;
    const history: ChatMessage[] = [...messages, { role: "user" as const, content: text }].slice(-20);
    setMessages([...history, { role: "assistant", content: "" }]);
    setDraft("");
    setBusy(true);
    setError("");
    const appendReply = (delta: string) =>
      setMessages((m) => [...m.slice(0, -1), { role: "assistant" as const, content: m.at(-1)!.content + delta }]);
    try {
      const res = await fetch(`/api/skills/${slug}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({ messages: history, locale: lang }),
      });
      if (res.status === 401) setStatus("invalid");
      if (!res.ok) throw new Error(((await res.json()) as { error?: string }).error ?? `HTTP ${res.status}`);
      await readRunEvents(res, (e) => {
        if (e.type === "delta") appendReply(e.text);
        if (e.type === "error") setError(e.message);
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setMessages((m) => (m.at(-1)?.content ? m : m.slice(0, -1)));
      setBusy(false);
    }
  }

  const connected = status === "connected";
  const curl = `curl -X POST ${invokeUrl} \\\n  -H "Authorization: Bearer ${connected ? `ash_…${key.slice(-4)}` : "<connection key>"}" \\\n  -H "Content-Type: application/json" \\\n  -d '${sample}'`;

  return (
    <section className="card flex flex-col gap-4 p-5">
      <header className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{t.title}</h2>
        <span className={`rounded-full px-2 py-0.5 text-xs ${connected ? "bg-emerald-400/15 text-emerald-200" : "bg-zinc-700/40 text-zinc-300"}`}>
          {connected ? t.connected : t.notConnected}
        </span>
      </header>

      <form onSubmit={(e) => { e.preventDefault(); if (!key.trim()) return; setStatus("checking"); void verify(key.trim()); }} className="flex flex-col gap-2">
        <label htmlFor={`key-${slug}`} className="text-sm text-zinc-400">{t.keyLabel}</label>
        <div className="flex flex-wrap gap-2">
          <input id={`key-${slug}`} type="password" value={key} onChange={(e) => { setKey(e.target.value); setStatus("idle"); }} placeholder="ash_…" autoComplete="off" className={`${inputClass} min-w-0 flex-1 font-mono`} />
          {connected ? (
            <button type="button" onClick={disconnect} className="rounded-md border border-zinc-700 px-3 text-sm">{t.disconnect}</button>
          ) : (
            <button type="submit" disabled={!key.trim() || status === "checking"} className="btn-primary disabled:opacity-40">{status === "checking" ? t.checking : t.connect}</button>
          )}
        </div>
        {status === "invalid" && <p className="text-xs text-red-400">{t.invalid}</p>}
        <p className="text-xs text-zinc-500">{t.keyNote}</p>
      </form>

      {!connected && (
        <button type="button" onClick={request} disabled={requesting} className="self-start rounded-md border border-cyan-400/40 px-3 py-1.5 text-sm text-cyan-200 hover:bg-cyan-400/10 disabled:opacity-40">
          {requesting ? t.requesting : t.request}
        </button>
      )}
      {issued && (
        <div className="flex flex-col gap-2 rounded-md border border-amber-400/30 bg-amber-400/5 p-3 text-xs">
          <p className="text-amber-200">{issued.persisted ? t.issued : `${t.issued} ${t.issuedDemo}`}</p>
          <div className="flex gap-2">
            <code className="min-w-0 flex-1 truncate rounded bg-zinc-900 px-2 py-1">{issued.key}</code>
            <button type="button" onClick={() => { void navigator.clipboard.writeText(issued.key); setCopied(true); }} className="link-accent">{copied ? t.copied : t.copy}</button>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <h3 className="font-medium">{t.chatTitle}</h3>
        <div ref={logRef} aria-live="polite" className="flex h-72 flex-col gap-2 overflow-y-auto rounded-md border border-zinc-800 bg-zinc-950/60 p-3 text-sm">
          {messages.length === 0 && <p className="m-auto text-center text-xs text-zinc-500">{connected ? t.empty : t.locked}</p>}
          {messages.map((m, i) => (
            <div key={i} className={`max-w-[85%] whitespace-pre-wrap rounded-lg px-3 py-2 ${m.role === "user" ? "self-end bg-cyan-400/15 text-cyan-50" : "self-start bg-zinc-800/70"}`}>
              <span className="mb-0.5 block text-[10px] uppercase tracking-wide text-zinc-500">{m.role === "user" ? t.you : t.agent}</span>
              {m.content || "…"}
            </div>
          ))}
        </div>
        {error && <p className="text-xs text-red-400">{t.error}: {error}</p>}
        <form onSubmit={send} className="flex gap-2">
          <input value={draft} onChange={(e) => setDraft(e.target.value)} disabled={!connected} maxLength={2000} placeholder={t.placeholder} aria-label={t.placeholder} className={`${inputClass} min-w-0 flex-1 disabled:opacity-50`} />
          <button type="submit" disabled={!connected || busy || !draft.trim()} className="btn-primary disabled:opacity-40">{t.send}</button>
        </form>
      </div>

      <details className="text-xs">
        <summary className="cursor-pointer text-zinc-400">{t.code}</summary>
        <div className="mt-2"><CodeCard title="curl" code={curl} labels={code} json={false} /></div>
      </details>
    </section>
  );
}
