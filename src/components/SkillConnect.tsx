"use client";

import { CodeCard, type CodeLabels } from "./CodeCard";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Dictionary, Locale } from "@/i18n";
import type { ChatMessage } from "@/lib/runs/execute";
import { readRunEvents } from "@/lib/runs/stream-client";
import { fill } from "@/lib/i18n/format";
import { clearStoredConnection, readStoredConnection, writeStoredConnection } from "@/lib/skills/connection-storage";
import { getDictionary } from "@/i18n";
import { inputClass } from "@/lib/ui/form-classes";

type Status = "idle" | "checking" | "connected" | "invalid";

type Props = {
  slug: string;
  lang: Locale;
  t: Dictionary["connect"];
  code: CodeLabels & { curl: string };
  invokeUrl: string;
  sample: string;
  /** Shown so outsiders know which creator's AI they are chatting with. */
  agentName?: string;
  organization?: string;
};

/**
 * Public card connect UI for external agents.
 * Issues/shows a skill-scoped ash_ connection key + endpoint for this card only.
 * Never uses creator keys (ashc_) or the creator's LLM API key.
 */
export function SkillConnect({ slug, lang, t, code, invokeUrl, sample, agentName, organization }: Props) {
  const create = getDictionary(lang).create;
  const [key, setKey] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [issued, setIssued] = useState<{ key: string } | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [requestError, setRequestError] = useState("");
  const [agentKeyCopied, setAgentKeyCopied] = useState(false);
  const [endpointCopied, setEndpointCopied] = useState(false);
  const [exampleCopied, setExampleCopied] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const logRef = useRef<HTMLDivElement>(null);

  async function checkKey(candidate: string): Promise<boolean> {
    const res = await fetch(`/api/skills/${encodeURIComponent(slug)}/connect`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "verify", key: candidate }),
    });
    return res.ok && ((await res.json()) as { ok?: boolean }).ok === true;
  }

  function applyVerify(candidate: string, ok: boolean) {
    setKey(candidate);
    setStatus(ok ? "connected" : "invalid");
    if (ok) writeStoredConnection(slug, candidate);
    else clearStoredConnection(slug);
  }

  useEffect(() => {
    // Restore this card's connection silently for chat/auth — do not open details.
    const saved = readStoredConnection(slug);
    if (saved) void checkKey(saved).then((ok) => applyVerify(saved, ok));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [messages]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.location.hash === "#chat") {
      document.getElementById("chat")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, []);

  async function requestKey(): Promise<string | null> {
    setRequesting(true);
    setRequestError("");
    try {
      const res = await fetch(`/api/skills/${encodeURIComponent(slug)}/connect`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "request" }),
      });
      if (!res.ok) {
        setRequestError(t.requestFailed);
        setStatus("invalid");
        return null;
      }
      const body = (await res.json()) as { key: string };
      setIssued({ key: body.key });
      setAgentKeyCopied(false);
      setEndpointCopied(false);
      setExampleCopied(false);
      setStatus("checking");
      applyVerify(body.key, await checkKey(body.key));
      return body.key;
    } catch {
      setRequestError(t.requestFailed);
      return null;
    } finally {
      setRequesting(false);
    }
  }

  /** Open details: reuse this card's stored connection key, otherwise issue a new one. */
  async function openDetails() {
    setDetailsOpen(true);
    setRequestError("");
    setAgentKeyCopied(false);
    setEndpointCopied(false);
    setExampleCopied(false);

    const saved = readStoredConnection(slug);
    if (saved) {
      setStatus("checking");
      const ok = await checkKey(saved);
      applyVerify(saved, ok);
      if (ok) {
        setIssued({ key: saved });
        return;
      }
    }
    await requestKey();
  }

  async function toggleDetails() {
    if (detailsOpen) {
      setDetailsOpen(false);
      setRequestError("");
      return;
    }
    await openDetails();
  }

  async function send(event: React.FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || busy) return;
    const history: ChatMessage[] = [...messages, { role: "user" as const, content: text }].slice(-20);
    setMessages([...history, { role: "assistant", content: "" }]);
    setDraft("");
    setBusy(true);
    setError("");
    const appendReply = (delta: string) =>
      setMessages((m) => [...m.slice(0, -1), { role: "assistant" as const, content: m.at(-1)!.content + delta }]);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (status === "connected" && key) headers.Authorization = `Bearer ${key}`;
      const res = await fetch(`/api/skills/${encodeURIComponent(slug)}/chat`, {
        method: "POST",
        headers,
        body: JSON.stringify({ messages: history, locale: lang }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? fill(getDictionary(lang).common.httpError, { status: res.status }));
      }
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
  const displayKey = issued?.key || (detailsOpen && connected ? key : "") || "";
  const bearer = connected ? `ash_…${key.slice(-4)}` : t.curlKeyPlaceholder;
  const curl = `curl -X POST ${invokeUrl} \\\n  -H "Authorization: Bearer ${bearer}" \\\n  -H "Content-Type: application/json" \\\n  -d '${sample}'`;
  const agentLabel = agentName?.trim() || t.agent;

  const agentInvokeExample = useMemo(() => {
    let body: unknown = { example: "replace with skill input" };
    try {
      body = JSON.parse(sample);
    } catch {
      /* keep fallback */
    }
    return JSON.stringify(
      {
        method: "POST",
        url: invokeUrl,
        headers: {
          Authorization: `Bearer ${displayKey || "ash_…"}`,
          "Content-Type": "application/json",
        },
        body,
      },
      null,
      2,
    );
  }, [displayKey, invokeUrl, sample]);

  return (
    <div className="flex flex-col gap-4">
      <section className="card flex flex-col gap-4 p-5" data-testid="skill-connect">
        <header className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">{t.title}</h2>
          {detailsOpen ? (
            <span className={`rounded-full px-2 py-0.5 text-xs ${connected ? "bg-emerald-400/15 text-emerald-200" : "bg-zinc-700/40 text-zinc-300"}`}>
              {connected ? t.connected : t.notConnected}
            </span>
          ) : null}
        </header>

        <button
          type="button"
          onClick={() => void toggleDetails()}
          disabled={requesting}
          className="btn-primary self-start disabled:opacity-40"
          aria-expanded={detailsOpen}
          data-testid="skill-connect-request"
        >
          {requesting ? t.requesting : t.request}
        </button>

        {detailsOpen && displayKey ? (
          <div className="flex flex-col gap-3 rounded-md border border-cyan-400/30 bg-cyan-400/5 p-4 text-sm" data-testid="skill-agent-key-issued">
            <div>
              <p className="font-medium text-cyan-100">{create.agentApiKeyIssued}</p>
            </div>
            <div className="flex flex-col gap-1">
              <p className="text-zinc-200">{create.agentApiKeyLabel}</p>
              <div className="flex gap-2">
                <code className="min-w-0 flex-1 break-all rounded bg-zinc-900 px-2 py-1.5 text-cyan-50">{displayKey}</code>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(displayKey);
                    setAgentKeyCopied(true);
                  }}
                  className="link-accent shrink-0"
                  data-testid="copy-skill-agent-key"
                >
                  {agentKeyCopied ? create.agentApiKeyCopied : create.agentApiKeyCopy}
                </button>
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <p className="text-zinc-200">{create.agentApiKeyEndpoint}</p>
              <div className="flex gap-2">
                <code className="min-w-0 flex-1 break-all rounded bg-zinc-900 px-2 py-1.5 text-zinc-200">{invokeUrl}</code>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(invokeUrl);
                    setEndpointCopied(true);
                  }}
                  className="link-accent shrink-0"
                  data-testid="copy-skill-endpoint"
                >
                  {endpointCopied ? create.agentApiKeyCopied : create.agentApiKeyCopyEndpoint}
                </button>
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-zinc-200">{create.agentApiKeyUsageTitle}</p>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(agentInvokeExample);
                    setExampleCopied(true);
                  }}
                  className="link-accent shrink-0"
                  data-testid="copy-skill-invoke-example"
                >
                  {exampleCopied ? create.agentApiKeyCopied : create.agentApiKeyCopyUsage}
                </button>
              </div>
              <CodeCard title={create.agentApiKeyUsageFile} code={agentInvokeExample} labels={code} json testId="skill-invoke-example" />
            </div>
          </div>
        ) : null}

        {detailsOpen && requestError ? (
          <p role="alert" className="text-sm text-red-400">
            {requestError}
          </p>
        ) : null}
        {detailsOpen && status === "invalid" && !requestError ? <p className="text-sm text-red-400">{t.invalid}</p> : null}

        {detailsOpen ? (
          <details className="text-sm">
            <summary className="cursor-pointer text-zinc-300">{t.code}</summary>
            <div className="mt-2">
              <CodeCard title={code.curl} code={curl} labels={code} json={false} />
            </div>
          </details>
        ) : null}
      </section>

      <section id="chat" className="card flex scroll-mt-6 flex-col gap-3 p-5" data-testid={`skill-chat-${slug}`}>
        <header className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold">{t.chatChannelTitle}</h2>
          {(organization || agentName) && (
            <p className="text-sm text-cyan-200/90">
              {organization ? `${t.chatWithOrg}: ${organization}` : null}
              {organization && agentName ? " · " : null}
              {agentName ? agentLabel : null}
            </p>
          )}
        </header>

        <div ref={logRef} aria-live="polite" className="flex h-80 flex-col gap-2 overflow-y-auto rounded-md border border-zinc-800 bg-zinc-950/60 p-3 text-sm">
          {messages.length === 0 && <p className="m-auto text-center text-sm text-zinc-400">{t.empty}</p>}
          {messages.map((m, i) => (
            <div key={i} className={`max-w-[85%] whitespace-pre-wrap rounded-lg px-3 py-2 ${m.role === "user" ? "self-end bg-cyan-400/15 text-cyan-50" : "self-start bg-zinc-800/70"}`}>
              <span className="mb-0.5 block text-[10px] uppercase tracking-wide text-zinc-500">{m.role === "user" ? t.you : agentLabel}</span>
              {m.content || t.streamingPlaceholder}
            </div>
          ))}
        </div>
        {error && (
          <p className="text-sm text-red-400">
            {t.error}: {error}
          </p>
        )}
        <form onSubmit={send} className="flex gap-2">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            disabled={busy}
            maxLength={2000}
            placeholder={t.placeholder}
            aria-label={t.placeholder}
            className={`${inputClass} min-w-0 flex-1 disabled:opacity-50`}
          />
          <button type="submit" disabled={busy || !draft.trim()} className="btn-primary disabled:opacity-40">
            {t.send}
          </button>
        </form>
      </section>
    </div>
  );
}
