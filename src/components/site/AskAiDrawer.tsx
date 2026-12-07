"use client";

import { useEffect, useId, useRef, useState } from "react";
import { SparkleIcon } from "@/components/site/SparkleIcon";
import { inputClass } from "@/lib/ui/form-classes";
import type { Dictionary, Locale } from "@/i18n";

type Msg = { role: "user" | "assistant"; content: string };

type Props = {
  open: boolean;
  onClose: () => void;
  lang: Locale;
  t: Dictionary["chrome"];
};

export function AskAiDrawer({ open, onClose, lang, t }: Props) {
  const titleId = useId();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [draft, setDraft] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      return;
    }
    const id = window.setTimeout(() => inputRef.current?.focus(), 50);
    return () => window.clearTimeout(id);
  }, [open]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, streaming]);

  async function send() {
    const text = draft.trim();
    if (!text || streaming) return;
    const nextMessages: Msg[] = [...messages, { role: "user", content: text }];
    setMessages(nextMessages);
    setDraft("");
    setError("");
    setStreaming(true);
    const controller = new AbortController();
    abortRef.current = controller;

    let assistant = "";
    setMessages((m) => [...m, { role: "assistant", content: "" }]);

    try {
      const response = await fetch("/api/ask-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ messages: nextMessages, locale: lang }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error === "system_ai_required" ? t.askAiNeedSystem : body.error ?? t.askAiError);
      }
      const reader = response.body?.getReader();
      if (!reader) throw new Error(t.askAiError);
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const event = JSON.parse(line) as { type: string; text?: string; message?: string };
            if (event.type === "delta" && event.text) {
              assistant += event.text;
              const snapshot = assistant;
              setMessages((m) => {
                const copy = [...m];
                copy[copy.length - 1] = { role: "assistant", content: snapshot };
                return copy;
              });
            } else if (event.type === "error") {
              throw new Error(event.message === "cancelled" ? t.askAiCancelled : event.message || t.askAiError);
            } else if (event.type === "result" && event.text && !assistant) {
              assistant = event.text;
              setMessages((m) => {
                const copy = [...m];
                copy[copy.length - 1] = { role: "assistant", content: assistant };
                return copy;
              });
            }
          } catch (parseErr) {
            if (parseErr instanceof SyntaxError) continue;
            throw parseErr;
          }
        }
      }
      if (!assistant.trim()) {
        setMessages((m) => {
          const copy = [...m];
          copy[copy.length - 1] = { role: "assistant", content: t.askAiEmpty };
          return copy;
        });
      }
    } catch (err) {
      if ((err as Error).name === "AbortError") {
        setError(t.askAiCancelled);
      } else {
        setError((err as Error).message || t.askAiError);
      }
      setMessages((m) => (m.at(-1)?.role === "assistant" && !m.at(-1)?.content ? m.slice(0, -1) : m));
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[70]" role="presentation">
      <button type="button" className="absolute inset-0 bg-black/50" aria-label={t.askAiClose} onClick={onClose} />
      <aside
        id="ask-ai-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="ask-ai-drawer absolute inset-y-0 right-0 flex w-full max-w-md flex-col border-l border-zinc-700 bg-zinc-950 shadow-2xl"
      >
        <header className="flex items-center justify-between gap-2 border-b border-zinc-800 px-4 py-3">
          <div className="flex items-center gap-2">
            <SparkleIcon className="h-4 w-4 text-cyan-300" />
            <h2 id={titleId} className="text-sm font-semibold text-zinc-50">
              {t.askAi}
            </h2>
          </div>
          <button type="button" onClick={onClose} className="rounded-md border border-zinc-700 px-2 py-1 text-xs text-zinc-300 hover:border-zinc-500">
            {t.askAiClose}
          </button>
        </header>
        <p className="border-b border-zinc-800/80 px-4 py-2 text-xs text-zinc-500">{t.askAiNote}</p>
        <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 py-3">
          {messages.length === 0 && <p className="text-sm text-zinc-500">{t.askAiEmptyState}</p>}
          {messages.map((m, i) => (
            <div
              key={`${m.role}-${i}`}
              className={`max-w-[95%] rounded-lg px-3 py-2 text-sm whitespace-pre-wrap ${
                m.role === "user" ? "ml-auto bg-cyan-500/15 text-cyan-50" : "mr-auto bg-zinc-900 text-zinc-200"
              }`}
            >
              {m.content || (streaming && i === messages.length - 1 ? "…" : "")}
            </div>
          ))}
          <div ref={bottomRef} />
        </div>
        {error && (
          <p role="alert" className="px-4 text-xs text-red-400">
            {error}
          </p>
        )}
        <form
          className="flex flex-col gap-2 border-t border-zinc-800 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <textarea
            ref={inputRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={3}
            maxLength={4000}
            placeholder={t.askAiPlaceholder}
            className={`${inputClass} resize-none`}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send();
              }
            }}
          />
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={!streaming}
              onClick={() => abortRef.current?.abort()}
              className="text-xs text-zinc-500 hover:text-zinc-300 disabled:opacity-40"
            >
              {t.askAiStop}
            </button>
            <button type="submit" disabled={streaming || !draft.trim()} className="btn-primary px-3 py-1.5 text-xs disabled:opacity-40">
              {streaming ? t.askAiSending : t.askAiSend}
            </button>
          </div>
        </form>
      </aside>
    </div>
  );
}
