"use client";

import { useMemo, useState } from "react";
import { CodeCard } from "@/components/CodeCard";
import { type Dictionary, type Locale } from "@/i18n";
import { readRunEvents } from "@/lib/runs/stream-client";
import type { RunMode } from "@/lib/runs/execute";
import { inputClass } from "@/lib/ui/form-classes";
import {
  defaultSmeTestRunSelection,
  extractRankedSmes,
  sanitizePublicPayload,
  SME_GROWTH_SIGNAL_OPTIONS,
  type SmeTestRunSelection,
} from "@/lib/skills/sme-test-run";

type Props = {
  slug: string;
  sample: Record<string, unknown>;
  lang: Locale;
  t: Dictionary["detail"]["testRun"];
  code: Dictionary["code"];
  runLabels: Dictionary["run"];
};

type RunState = {
  running: boolean;
  mode?: RunMode;
  stream: string;
  summary?: string;
  data?: Record<string, unknown>;
  error?: string;
};

export function SmeTestRunPanel({ slug, sample: _unusedSample, lang, t, code, runLabels }: Props) {
  void _unusedSample;
  const [selection, setSelection] = useState<SmeTestRunSelection>(() => defaultSmeTestRunSelection());
  const [run, setRun] = useState<RunState>({ running: false, stream: "" });

  const labelOf = (opt: { labelTh: string; labelEn: string }) => (lang === "th" ? opt.labelTh : opt.labelEn);

  const ranked = run.data ? extractRankedSmes(run.data) : [];
  const publicJson = useMemo(() => {
    if (!run.data && !run.summary) return "";
    return JSON.stringify(
      sanitizePublicPayload({
        mode: run.mode ?? "live",
        summary: run.summary ?? "",
        data: run.data ?? {},
      }),
      null,
      2,
    );
  }, [run.data, run.mode, run.summary]);

  async function liveRun() {
    setRun({ running: true, stream: "", mode: "live" });
    try {
      // Server loads stored sample_input and merges the single signal choice.
      const response = await fetch(`/api/skills/${encodeURIComponent(slug)}/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          locale: lang,
          liveOnly: true,
          testRunSelection: selection,
        }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as {
          error?: string;
          issues?: { path?: string; message?: string }[];
          message?: string;
        };
        const detail =
          body.error === "rate_limited"
            ? t.rateLimited
            : body.error === "invalid_input" && body.issues?.length
              ? `${t.runFailed}: ${body.issues
                  .slice(0, 3)
                  .map((i) => `${i.path || "input"} ${i.message}`)
                  .join("; ")}`
              : body.message || (body.error ? `${t.runFailed} (${body.error})` : t.runFailed);
        setRun({
          running: false,
          stream: "",
          error: detail,
        });
        return;
      }
      let mode: RunMode = "live";
      let summary = "";
      let data: Record<string, unknown> | undefined;
      let stream = "";
      await readRunEvents(response, (ev) => {
        if (ev.type === "start") mode = ev.mode;
        else if (ev.type === "delta") stream += ev.text;
        else if (ev.type === "result") {
          summary = ev.summary;
          data = ev.data;
          mode = ev.mode;
        } else if (ev.type === "error") {
          setRun({ running: false, stream, mode: ev.mode, error: ev.message });
        }
      });
      if (data || summary) {
        setRun({ running: false, stream, mode, summary, data: data ?? {} });
      } else {
        setRun((s) => (s.error ? s : { running: false, stream, mode, error: t.runFailed }));
      }
    } catch (error) {
      setRun({
        running: false,
        stream: "",
        error: error instanceof Error ? error.message : t.runFailed,
      });
    }
  }

  function downloadJson() {
    if (!publicJson) return;
    const blob = new Blob([publicJson], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slug}-test-run.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="card flex flex-col gap-4 border border-cyan-400/30 bg-cyan-400/[0.04] p-5" data-testid="sme-test-run">
      <div className="flex flex-col gap-1">
        <p className="text-xs font-semibold uppercase tracking-wider text-cyan-300">{t.badge}</p>
        <h2 className="text-xl font-semibold text-zinc-50">{t.title}</h2>
        <p className="text-sm text-zinc-400">{t.intro}</p>
        <p className="text-xs text-zinc-500">{t.securityNote}</p>
      </div>

      <label className="flex max-w-xl flex-col gap-1 text-xs text-zinc-400">
        {t.growthSignal}
        <select
          value={selection.growthSignal}
          onChange={(e) => setSelection({ growthSignal: e.target.value })}
          className={inputClass}
          aria-label={t.growthSignal}
          data-testid="sme-growth-signal"
        >
          {SME_GROWTH_SIGNAL_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {labelOf(opt)}
            </option>
          ))}
        </select>
      </label>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void liveRun()}
          disabled={run.running}
          className="btn-primary disabled:opacity-40"
          data-testid="sme-live-run"
        >
          {run.running ? t.running : t.liveRun}
        </button>
        {run.mode ? (
          <span className="text-xs text-zinc-400">
            {runLabels.mode}: {run.mode === "live" ? runLabels.modeLive : runLabels.modeSimulated}
          </span>
        ) : null}
      </div>

      {run.error ? (
        <p role="alert" className="text-sm text-red-400">
          {run.error}
        </p>
      ) : null}

      {(run.summary || ranked.length > 0) && (
        <div className="flex flex-col gap-3 rounded-md border border-zinc-800 bg-zinc-950/50 p-4">
          <h3 className="text-sm font-semibold text-zinc-100">{t.rankingTitle}</h3>
          {run.summary ? <p className="text-sm text-zinc-300">{run.summary}</p> : null}
          {ranked.length === 0 ? (
            <p className="text-xs text-zinc-500">{t.rankingEmpty}</p>
          ) : (
            <ol className="flex flex-col gap-3">
              {ranked.map((row) => (
                <li key={`${row.rank}-${row.company_name}`} className="rounded-md border border-zinc-800 p-3 text-sm">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-medium text-zinc-50">
                      #{row.rank ?? "—"} {row.company_name}
                    </p>
                    <p className="font-mono text-xs text-cyan-200">
                      {t.score}: {row.match_score ?? "—"}
                    </p>
                  </div>
                  {(row.industry || row.country_or_region) && (
                    <p className="mt-1 text-xs text-zinc-400">
                      {[row.industry, row.country_or_region].filter(Boolean).join(" · ")}
                    </p>
                  )}
                  {row.summary ? <p className="mt-2 text-zinc-300">{row.summary}</p> : null}
                  <p className="mt-2 text-xs">
                    <span className="text-zinc-500">{t.fundingStatus}: </span>
                    <span
                      className={
                        row.funding_status_verification === "verified_from_source" ? "text-emerald-300" : "text-amber-200"
                      }
                    >
                      {row.funding_status_verification === "verified_from_source" ? t.verified : t.notVerified}
                    </span>
                  </p>
                  {row.growth_or_funding_signals_found.length > 0 ? (
                    <p className="mt-1 text-xs text-zinc-400">
                      {t.signals}: {row.growth_or_funding_signals_found.join(", ")}
                    </p>
                  ) : null}
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

      {publicJson ? (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-zinc-100">{t.jsonTitle}</h3>
            <button type="button" onClick={downloadJson} className="link-accent text-sm" data-testid="sme-download-json">
              {t.downloadJson}
            </button>
          </div>
          <CodeCard title={`${slug}-result.json`} code={publicJson} labels={code} maxLines={20} />
        </div>
      ) : null}
    </section>
  );
}
