"use client";

import { useEffect, useRef, useState } from "react";

type BootResult = { engine: { mockLLM?: boolean; byokKey?: string } };
type RuntimeModule = {
  boot: (root: Element, opts: { originUrl: string; sandboxWorkerUrl: string }) => Promise<BootResult>;
};

export function AgentMount() {
  const rootRef = useRef<HTMLDivElement>(null);
  const started = useRef(false);
  const [status, setStatus] = useState("กำลังเชื่อมต่อผู้ช่วย…");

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
          needsKey
            ? "ผู้ช่วยต้องใช้คีย์ผู้ให้บริการ AI ของคุณ ตั้งค่าได้ที่หน้า “ตั้งค่า LLM” หรือ ⚙ AI model settings ด้านล่าง"
            : "ผู้ช่วยพร้อมใช้งาน",
        );
      } catch (error) {
        console.error("Assistant startup failed", error);
        setStatus("โหลดผู้ช่วยไม่สำเร็จ หน้าอื่นของเว็บยังใช้งานได้ตามปกติ");
      }
    })();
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
