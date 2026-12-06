"use client";

import { useEffect, useRef, useState } from "react";
import type { Dictionary } from "@/i18n";

type BootResult = { engine: { mockLLM?: boolean; byokKey?: string } };
type RuntimeModule = {
  boot: (root: Element, opts: { originUrl: string; sandboxWorkerUrl: string }) => Promise<BootResult>;
};

export function AgentMount({ t }: { t: Dictionary["agent"] }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const started = useRef(false);
  const [status, setStatus] = useState(t.connecting);

  useEffect(() => {
    if (started.current || !rootRef.current) return;
    started.current = true;
    const root = rootRef.current;
    (async () => {
      try {
        const runtimeUrl = new URL("/runtime/index.js", location.origin).href;
        const runtime: RuntimeModule = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ runtimeUrl);
        const { engine } = await runtime.boot(root, {
          originUrl: location.origin,
          sandboxWorkerUrl: new URL("/runtime/sandbox-worker.js", location.origin).href,
        });
        const needsKey = !engine.mockLLM && (!engine.byokKey || engine.byokKey === "demo");
        setStatus(
          needsKey ? t.needsKey : t.ready,
        );
      } catch (error) {
        console.error("Assistant startup failed", error);
        setStatus(t.failed);
      }
    })();
    // The runtime boots once per mount; locale changes remount the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="flex flex-col gap-3">
      <p id="assistant-status" role="status" className="text-sm text-zinc-600 dark:text-zinc-400">
        {status}
      </p>
      <div id="agent-app" ref={rootRef}>
        <div data-ns-slot="header" />
        <div className="assistant-panels">
          <div data-ns-slot="chat" />
          <div data-ns-slot="agents" />
        </div>
        <div data-ns-slot="settings" />
      </div>
    </div>
  );
}
