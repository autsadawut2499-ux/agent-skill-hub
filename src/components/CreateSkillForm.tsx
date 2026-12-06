"use client";

import Link from "next/link";
import { useState } from "react";
import type { JsonSchema } from "@/db/schema";
import { localePath, type Dictionary, type Locale } from "@/i18n";
import type { RunMode } from "@/lib/runs/execute";
import { readRunEvents } from "@/lib/runs/stream-client";
import type { ReviewResult } from "@/lib/review/types";
import { CodeCard, CodeFrame } from "./CodeCard";
import { PlatformNotesView } from "./PlatformNotes";
import { CREATOR_CARDS_EVENT, readCreatorKey, storeCreatorKey } from "@/lib/skills/creator-key-client";
import { buildDraft, CREATOR_PROVIDERS, draftSlug, inferSchema, parseJsonObject, type CreatorForm } from "@/lib/skills/creator";

type Props = { lang: Locale; t: Dictionary["create"]; run: Dictionary["run"]; code: Dictionary["code"]; detail: Dictionary["detail"] };
type TestState = { running: boolean; stream: string; mode?: RunMode; result?: { summary: string; data: Record<string, unknown> }; error?: string };
type SaveState = { saving: boolean; saved?: boolean; demo?: boolean; slug?: string; error?: string };

const inputClass = "w-full rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm";
const SAMPLE = '{"text": "Team agreed to ship the beta on Friday. Anna owns QA, Ben updates the docs."}';

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="card flex flex-col gap-3 p-5">
      <h2 className="flex items-center gap-3 font-semibold text-zinc-50">
        <span className="icon-tile h-7 w-7 text-sm">{n}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}

export function CreateSkillForm({ lang, t, run, code, detail }: Props) {
  const [form, setForm] = useState<CreatorForm>({
    organization: "",
    name: "",
    slug: "",
    description: "",
    inputJson: JSON.stringify(JSON.parse(SAMPLE), null, 2),
    steps: [""],
    provider: CREATOR_PROVIDERS[0].id,
    model: CREATOR_PROVIDERS[0].model,
  });
  const [slugTouched, setSlugTouched] = useState(false);
  const [aiKey, setAiKey] = useState("");
  const [jsonError, setJsonError] = useState(false);
  const [test, setTest] = useState<TestState>({ running: false, stream: "" });
  const [outputSchema, setOutputSchema] = useState<JsonSchema | null>(null);
  const [testedSig, setTestedSig] = useState("");
  const [review, setReview] = useState<ReviewResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkedSig, setCheckedSig] = useState("");
  const [save, setSave] = useState<SaveState>({ saving: false });

  // Any edit after a test or check invalidates it.
  const sig = JSON.stringify([form, aiKey]);
  const sample = parseJsonObject(form.inputJson);
  const steps = form.steps.filter((s) => s.trim());
  const canTest = Boolean(form.name.trim() && sample && steps.length);
  const tested = testedSig === sig && outputSchema !== null;
  const passed = tested && checkedSig === sig && review?.ok === true && review.verdict !== "reject";

  const set = <K extends keyof CreatorForm>(key: K, value: CreatorForm[K]) => setForm((f) => ({ ...f, [key]: value }));

  function setName(name: string) {
    setForm((f) => ({ ...f, name, slug: slugTouched ? f.slug : name.trim() ? draftSlug(name) : "" }));
  }

  function beautify() {
    const value = parseJsonObject(form.inputJson);
    setJsonError(!value);
    if (value) set("inputJson", JSON.stringify(value, null, 2));
  }

  async function runTest() {
    const draft = buildDraft(form, null);
    if (!draft || !sample) return;
    setTest({ running: true, stream: "" });
    setSave({ saving: false });
    try {
      const response = await fetch("/api/skills/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ draft: { ...draft, organization: form.organization }, aiApiKey: aiKey || undefined, input: sample, locale: lang }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        setTest({ running: false, stream: "", error: body.error ?? `HTTP ${response.status}` });
        return;
      }
      await readRunEvents(response, (ev) => {
        if (ev.type === "start") setTest((s) => ({ ...s, mode: ev.mode }));
        else if (ev.type === "delta") setTest((s) => ({ ...s, stream: s.stream + ev.text }));
        else if (ev.type === "result") {
          setTest((s) => ({ ...s, result: { summary: ev.summary, data: ev.data } }));
          setOutputSchema(inferSchema(ev.data));
          setTestedSig(sig);
        } else setTest((s) => ({ ...s, error: ev.message }));
      });
    } catch (error) {
      setTest((s) => ({ ...s, error: (error as Error).message }));
    } finally {
      setTest((s) => ({ ...s, running: false }));
    }
  }

  async function runCheck() {
    const draft = buildDraft(form, outputSchema);
    if (!draft) return;
    setChecking(true);
    try {
      const response = await fetch("/api/skills/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      setReview((await response.json()) as ReviewResult);
      setCheckedSig(sig);
    } finally {
      setChecking(false);
    }
  }

  async function confirm() {
    const draft = buildDraft(form, outputSchema);
    if (!draft) return;
    setSave({ saving: true });
    const creatorKey = readCreatorKey();
    const response = await fetch("/api/skills", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(creatorKey ? { "X-Creator-Key": creatorKey } : {}) },
      body: JSON.stringify({ ...draft, organization: form.organization, aiApiKey: aiKey || undefined }),
    });
    const body = (await response.json().catch(() => ({}))) as { ok?: boolean; saved?: boolean; slug?: string; creatorKey?: string; error?: keyof typeof t.errors };
    if (body.creatorKey) storeCreatorKey(body.creatorKey);
    if (body.saved) window.dispatchEvent(new Event(CREATOR_CARDS_EVENT));
    if (body.ok) setSave({ saving: false, saved: body.saved, demo: !body.saved, slug: body.slug });
    else setSave({ saving: false, error: t.errors[body.error ?? "other"] ?? t.errors.other });
  }

  const resultJson = test.result ? JSON.stringify(test.result, null, 2) : test.stream;

  return (
    <div className="flex flex-col gap-4">
      <Step n={1} title={t.org}>
        <input value={form.organization} onChange={(e) => set("organization", e.target.value)} placeholder={t.orgPlaceholder} maxLength={160} className={inputClass} aria-label={t.org} />
      </Step>

      <Step n={2} title={t.capability}>
        <input value={form.name} onChange={(e) => setName(e.target.value)} placeholder={t.capabilityPlaceholder} maxLength={160} className={inputClass} aria-label={t.capability} />
        <label className="flex flex-col gap-1 text-xs text-zinc-400">
          {t.slug}
          <input value={form.slug} onChange={(e) => { setSlugTouched(true); set("slug", e.target.value.toLowerCase()); }} maxLength={80} className={`${inputClass} font-mono`} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-zinc-400">
          {t.description}
          <textarea value={form.description} onChange={(e) => set("description", e.target.value)} placeholder={t.descriptionPlaceholder} rows={2} maxLength={1000} className={inputClass} />
        </label>
      </Step>

      <Step n={3} title={t.input}>
        <p className="text-xs text-zinc-400">{t.inputNote}</p>
        <CodeFrame title="input.json" code={form.inputJson} labels={code} actions={<button type="button" onClick={beautify} className="text-[11px] text-cyan-300 hover:text-cyan-200">{t.beautify}</button>}>
          <textarea value={form.inputJson} onChange={(e) => { set("inputJson", e.target.value); setJsonError(false); }} onBlur={beautify} rows={8} spellCheck={false} aria-label={t.input} className="block w-full resize-y bg-transparent p-4 font-mono text-xs leading-relaxed text-sky-100 outline-none" />
        </CodeFrame>
        {jsonError && <span role="alert" className="text-xs text-red-400">{t.invalidJson}</span>}
      </Step>

      <Step n={4} title={t.workflow}>
        <ol className="flex flex-col gap-2">
          {form.steps.map((step, i) => (
            <li key={i} className="flex items-start gap-2">
              <span className="mt-2 w-14 shrink-0 text-xs text-cyan-300">{t.stepLabel} {i + 1}</span>
              <textarea value={step} onChange={(e) => set("steps", form.steps.map((s, j) => (j === i ? e.target.value : s)))} placeholder={t.stepPlaceholder} rows={2} maxLength={1000} aria-label={`${t.stepLabel} ${i + 1}`} className={inputClass} />
              {form.steps.length > 1 && (
                <button type="button" onClick={() => set("steps", form.steps.filter((_, j) => j !== i))} aria-label={t.removeStep} title={t.removeStep} className="mt-1.5 px-2 text-zinc-500 hover:text-red-400">×</button>
              )}
            </li>
          ))}
        </ol>
        <button type="button" onClick={() => set("steps", [...form.steps, ""])} className="link-accent self-start text-sm">{t.addStep}</button>
      </Step>

      <Step n={5} title={t.aiKey}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-xs text-zinc-400">
            {t.provider}
            <select value={form.provider} onChange={(e) => { const p = CREATOR_PROVIDERS.find((x) => x.id === e.target.value)!; setForm((f) => ({ ...f, provider: p.id, model: p.model })); }} className={inputClass}>
              {CREATOR_PROVIDERS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-zinc-400">
            {t.model}
            <input value={form.model} onChange={(e) => set("model", e.target.value)} maxLength={160} className={`${inputClass} font-mono`} />
          </label>
        </div>
        <input type="password" value={aiKey} onChange={(e) => setAiKey(e.target.value)} autoComplete="off" placeholder="API key" aria-label={t.aiKey} className={`${inputClass} font-mono`} />
        <p className="text-xs text-zinc-500">{t.keyNote}</p>
      </Step>

      <Step n={6} title={t.test}>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={runTest} disabled={!canTest || test.running} className="btn-primary disabled:opacity-40">{test.running ? t.testing : t.runTest}</button>
          {!canTest && <span className="text-xs text-zinc-500">{t.testNeeds}</span>}
          {test.mode && <span className="text-xs text-zinc-400">{run.mode}: {test.mode === "live" ? run.modeLive : run.modeSimulated}</span>}
        </div>
        <p className="text-xs text-zinc-400">{t.resultBox}</p>
        <CodeCard title="response.json" code={resultJson || t.resultEmpty} labels={code} json={Boolean(test.result)} testId="test-result" live />
        {test.error && <p role="alert" className="text-sm text-red-400">{run.error}: {test.error}</p>}
        {tested && <p className="text-xs text-zinc-500">{t.outputNote}</p>}
      </Step>

      <Step n={7} title={t.validate}>
        <button type="button" onClick={runCheck} disabled={!tested || checking} className="btn-primary self-start disabled:opacity-40">{checking ? t.checking : t.runCheck}</button>
        {!tested && <p className="text-xs text-zinc-500">{t.needTest}</p>}
        {review && checkedSig === sig && (
          <div role="status" className={`rounded-md border p-3 text-sm ${passed ? "border-emerald-500/40 bg-emerald-500/10" : "border-red-500/40 bg-red-500/10"}`}>
            <p className="font-medium">{passed ? t.passed : t.failed}</p>
            {review.ok ? (
              <>
                <p className="mt-1 text-xs text-zinc-400">{review.summary}</p>
                <ul className="mt-2 list-disc pl-5 text-xs">
                  {review.findings.map((f, i) => <li key={i}><span className="font-mono">{f.severity} · {f.field}</span>: {f.message}</li>)}
                </ul>
              </>
            ) : (
              <ul className="mt-2 list-disc pl-5 text-xs">
                {review.issues.map((i, n) => <li key={n}><span className="font-mono">{i.path}</span>: {i.message}</li>)}
              </ul>
            )}
          </div>
        )}
        {review?.ok && checkedSig === sig && (
          <div className="flex flex-col gap-2 rounded-md border border-zinc-800 p-3">
            <h3 className="font-medium text-zinc-100">{detail.platform}</h3>
            <PlatformNotesView notes={review.platformNotes} lang={lang} t={detail} />
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={confirm} disabled={!passed || save.saving || save.saved} className="btn-primary disabled:opacity-40">{save.saving ? t.saving : t.confirm}</button>
          {save.saved && save.slug && (
            <span className="text-sm text-emerald-300">
              {t.saved} · <Link href={localePath(lang, `/skills/${save.slug}`)} className="link-accent">{t.viewCard}</Link>
            </span>
          )}
          {save.demo && <span className="text-sm text-amber-300">{t.savedDemo}</span>}
          {save.error && <span role="alert" className="text-sm text-red-400">{save.error}</span>}
        </div>
      </Step>
    </div>
  );
}
