"use client";

import { useState, type ReactNode } from "react";

export type CodeLabels = { copy: string; copied: string; expand: string; collapse: string };

const TOKEN = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g;

// Minimal JSON syntax colouring: keys, strings, literals and numbers.
export function highlightJson(code: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of code.matchAll(TOKEN)) {
    const i = m.index;
    if (i > last) out.push(code.slice(last, i));
    const cls = m[1] ? (m[2] ? "text-sky-300" : "text-emerald-300") : m[3] ? "text-violet-300" : "text-amber-300";
    out.push(<span key={i} className={cls}>{m[1] ?? m[0]}</span>);
    if (m[2]) out.push(m[2]);
    last = i + m[0].length;
  }
  out.push(code.slice(last));
  return out;
}

function CopyButton({ code, labels }: { code: string; labels: CodeLabels }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => navigator.clipboard.writeText(code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}
      className="rounded border border-white/10 px-2 py-0.5 text-[11px] text-zinc-300 hover:border-cyan-400 hover:text-cyan-200"
    >
      {copied ? labels.copied : labels.copy}
    </button>
  );
}

// Carbon-style window frame around code: traffic-light dots, file title and actions.
export function CodeFrame({ title, code, labels, actions, children }: { title: string; code?: string; labels: CodeLabels; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="code-card">
      <div className="flex items-center gap-3 border-b border-white/5 bg-white/[0.03] px-3 py-2">
        <span className="flex gap-1.5" aria-hidden>
          <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f56]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#ffbd2e]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#27c93f]" />
        </span>
        <span className="flex-1 truncate text-center font-mono text-[11px] text-zinc-500">{title}</span>
        <span className="flex items-center gap-2">
          {actions}
          {code ? <CopyButton code={code} labels={labels} /> : null}
        </span>
      </div>
      {children}
    </div>
  );
}

export function CodeCard({ title, code, labels, json = true, maxLines = 16, testId, live }: { title: string; code: string; labels: CodeLabels; json?: boolean; maxLines?: number; testId?: string; live?: boolean }) {
  const [open, setOpen] = useState(false);
  const long = code.split("\n").length > maxLines;
  const toggle = long ? (
    <button type="button" onClick={() => setOpen((o) => !o)} className="text-[11px] text-cyan-300 hover:text-cyan-200">{open ? labels.collapse : labels.expand}</button>
  ) : null;
  return (
    <CodeFrame title={title} code={code} labels={labels} actions={toggle}>
      <pre data-testid={testId} aria-live={live ? "polite" : undefined} className={`overflow-auto p-4 font-mono text-xs leading-relaxed text-zinc-200 ${long && !open ? "max-h-80" : ""}`}>
        {json ? highlightJson(code) : code}
      </pre>
    </CodeFrame>
  );
}
