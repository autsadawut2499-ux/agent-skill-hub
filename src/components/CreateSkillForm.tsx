"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { JsonSchema } from "@/db/schema";
import { getDictionary, localePath, type Dictionary, type Locale } from "@/i18n";
import type { RunMode } from "@/lib/runs/execute";
import { readRunEvents } from "@/lib/runs/stream-client";
import type { ReviewResult } from "@/lib/review/types";
import { PinDigitsInput } from "@/components/PinDigitsInput";
import { CodeCard, CodeFrame } from "./CodeCard";
import { FormSection } from "./create/FormSection";
import { PlatformNotesView } from "./PlatformNotes";
import { clearCreateDraft, readCreateDraft, writeCreateDraft } from "@/lib/skills/create-draft-storage";
import { CREATOR_CARDS_EVENT, readCreatorKey, storeCreatorKey } from "@/lib/skills/creator-key-client";
import { isCompleteEditPin } from "@/lib/skills/edit-pin-client";
import { saveSkillAgentKey } from "@/lib/skills/skill-agent-key-vault";
import { fill } from "@/lib/i18n/format";
import {
  buildDraft,
  CREATOR_PROVIDERS,
  draftSlug,
  emptyCreatorForm,
  findCreatorProvider,
  inferSchema,
  isCustomProvider,
  parseCapabilityJson,
  withoutJsonExportStep,
  type CreatorForm,
} from "@/lib/skills/creator";
import {
  connectorsReadyToSave,
  emptyConnectorRow,
  isBlankConnectorRow,
  isCompleteConnectorRow,
  type ConnectorRowDraft,
} from "@/lib/retrieval/service-connectors";
import { inputClass } from "@/lib/ui/form-classes";

type ConnectorRow = ConnectorRowDraft;

type Props = {
  lang: Locale;
  t: Dictionary["create"];
  run: Dictionary["run"];
  code: Dictionary["code"];
  detail: Dictionary["detail"];
  editSlug?: string;
};

type TestState = { running: boolean; stream: string; mode?: RunMode; result?: { summary: string; data: Record<string, unknown> }; error?: string };
type SaveState = {
  saving: boolean;
  saved?: boolean;
  updated?: boolean;
  demo?: boolean;
  slug?: string;
  creatorKey?: string;
  /** Skill-scoped invoke key (ash_…) shown once after publish — not the creator or LLM key. */
  agentApiKey?: string;
  endpointPath?: string;
  error?: string;
};
type RuntimeSaveState = { saving: boolean; saved?: boolean; hint?: string; updatedAt?: string; fingerprint?: string; error?: string };

export function CreateSkillForm({ lang, t, run, code, detail, editSlug }: Props) {
  const editing = Boolean(editSlug);
  const workspaceKey = editSlug || "_draft";
  const initialDraftRef = useRef(readCreateDraft(workspaceKey));
  const preferLocalDraft = useRef(Boolean(initialDraftRef.current));
  const initialDraft = initialDraftRef.current;

  const [form, setForm] = useState<CreatorForm>(() => initialDraft?.form ?? emptyCreatorForm(t.sampleJson));
  const [slugLocked, setSlugLocked] = useState(() => (initialDraft ? initialDraft.slugLocked || Boolean(editSlug) : Boolean(editSlug)));
  const [aiKey, setAiKey] = useState(() => initialDraft?.aiKey ?? "");
  const [editPin, setEditPin] = useState("");
  const [editPinConfirm, setEditPinConfirm] = useState("");
  const [pinError, setPinError] = useState("");
  const [pinOk, setPinOk] = useState("");
  const [pinConfirmed, setPinConfirmed] = useState(false);
  const [connectors, setConnectors] = useState<ConnectorRow[]>(() =>
    initialDraft?.connectors?.length ? initialDraft.connectors : [emptyConnectorRow()],
  );
  const [runtimeSave, setRuntimeSave] = useState<RuntimeSaveState>({ saving: false });
  const [jsonError, setJsonError] = useState(false);
  const [test, setTest] = useState<TestState>({ running: false, stream: "" });
  const [outputSchema, setOutputSchema] = useState<JsonSchema | null>(null);
  const [review, setReview] = useState<ReviewResult | null>(null);
  const [checkedSig, setCheckedSig] = useState("");
  const [agreed, setAgreed] = useState(false);
  /** Fingerprint of form/runtime inputs when the last live test succeeded. */
  const [passedTestFingerprint, setPassedTestFingerprint] = useState<string | null>(null);
  const persistFingerprintRef = useRef("");
  const [save, setSave] = useState<SaveState>({ saving: false });
  const [creatorKeyCopied, setCreatorKeyCopied] = useState(false);
  const [agentKeyCopied, setAgentKeyCopied] = useState(false);
  const [endpointCopied, setEndpointCopied] = useState(false);
  const [exampleCopied, setExampleCopied] = useState(false);
  const [issuingAgentKey, setIssuingAgentKey] = useState(false);
  const [issuedSkillKey, setIssuedSkillKey] = useState<{ key: string; endpointPath?: string; slug: string } | null>(null);
  const [agentKeyError, setAgentKeyError] = useState("");
  const [origin, setOrigin] = useState("");
  const [loadError, setLoadError] = useState("");
  const [loadingEdit, setLoadingEdit] = useState(Boolean(editSlug));
  const fileRef = useRef<HTMLInputElement>(null);
  const persistReady = useRef(false);
  const imported = parseCapabilityJson(form.inputJson);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);
  const steps = form.steps.filter((s) => s.trim());
  const persistFingerprint = JSON.stringify({
    organization: form.organization,
    nameLocal: form.nameLocal,
    steps: form.steps,
    prompt: form.prompt,
    inputJson: form.inputJson,
    provider: form.provider,
    model: form.model,
    providerBaseUrl: form.providerBaseUrl,
    aiKey,
    connectors: connectors.map((c) => ({
      url: c.url,
      providerName: c.providerName,
      apiKey: c.apiKey,
    })),
  });
  persistFingerprintRef.current = persistFingerprint;
  const sig = JSON.stringify([persistFingerprint, runtimeSave.updatedAt]);
  const runtimeReady = Boolean(runtimeSave.saved && runtimeSave.fingerprint === persistFingerprint);
  // Blank rows = no external API (allowed). Filled rows must be complete (link + provider + key).
  const connectorsValid =
    connectors.length > 0 &&
    (connectors.every(isBlankConnectorRow) || connectors.every((c) => isCompleteConnectorRow(c)));
  const canConfirmRuntime = Boolean(
    form.nameLocal.trim() &&
      imported &&
      steps.length &&
      aiKey.trim() &&
      connectorsValid &&
      (!isCustomProvider(form.provider) || /^https:\/\//i.test(form.providerBaseUrl.trim())),
  );
  const needsConnectorHint =
    review?.ok === true &&
    checkedSig === sig &&
    review.findings.some((f) => f.field === "serviceConnectors" || f.message.includes("Service Connector"));
  const canTest = canConfirmRuntime && runtimeReady;
  // Successful live test for the current form/runtime inputs (result event, not stream-only).
  const tested =
    Boolean(test.result) &&
    !test.running &&
    !test.error &&
    passedTestFingerprint === persistFingerprint &&
    outputSchema !== null;
  // Edit: published skill can issue a key without re-testing. Create: need a successful live test.
  const canCreateAgentApiKey = editing || tested;
  const passed = tested && checkedSig === sig && review?.ok === true && review.verdict !== "reject";
  // Edit: save without test. Create: successful test is enough (Validate/Check removed).
  const canAgree = editing || tested || passed;
  const canConfirmSave = editing ? agreed : tested && agreed;

  const skillSlugForKey = editSlug || save.slug || form.slug.trim() || issuedSkillKey?.slug || "";
  const agentEndpointPath =
    issuedSkillKey?.endpointPath || save.endpointPath || (skillSlugForKey ? `/api/v1/skills/${skillSlugForKey}/invoke` : "");
  const agentEndpointUrl = agentEndpointPath
    ? `${origin || ""}${agentEndpointPath.startsWith("/") ? "" : "/"}${agentEndpointPath}`
    : "";
  const agentInvokeExample = useMemo(() => {
    const key = issuedSkillKey?.key || save.agentApiKey || "ash_…";
    const sample = imported?.sampleInput ?? { example: "replace with skill input" };
    return JSON.stringify(
      {
        method: "POST",
        url: agentEndpointUrl || agentEndpointPath || "/api/v1/skills/{slug}/invoke",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        body: sample,
      },
      null,
      2,
    );
  }, [agentEndpointPath, agentEndpointUrl, imported?.sampleInput, issuedSkillKey?.key, save.agentApiKey]);

  const set = <K extends keyof CreatorForm>(key: K, value: CreatorForm[K]) => setForm((f) => ({ ...f, [key]: value }));

  function setCapabilityName(nameLocal: string) {
    setForm((f) => ({
      ...f,
      nameLocal,
      nameEn: "",
      slug: slugLocked ? f.slug : nameLocal.trim() ? draftSlug(nameLocal) : "",
    }));
  }

  useEffect(() => {
    const key = readCreatorKey();
    if (!key) {
      if (editSlug) {
        setLoadError(t.loadError);
        setLoadingEdit(false);
      }
      persistReady.current = true;
      return;
    }
    let cancelled = false;
    const keepLocal = preferLocalDraft.current;

    async function load() {
      try {
        let loadedAiKey = "";
        let loadedForm: CreatorForm | null = null;
        let loadedConnectors: ConnectorRow[] | null = null;
        const localAiEmpty = !(initialDraftRef.current?.aiKey?.trim());
        const localConnectorsEmpty = !(initialDraftRef.current?.connectors ?? []).some(
          (c) => c.url.trim() && c.providerName.trim() && c.apiKey.trim(),
        );

        // Always fetch the published skill when editing so owner secrets can refill empty local drafts.
        if (editSlug) {
          const res = await fetch(`/api/creator/skills/${encodeURIComponent(editSlug)}`, { headers: { "X-Creator-Key": key! }, cache: "no-store" });
          if (!res.ok) throw new Error("load_failed");
          const body = (await res.json()) as {
            organization: string;
            skill: {
              name: string;
              slug: string;
              description: string;
              provider: string;
              providerBaseUrl?: string | null;
              model: string;
              prompt?: string;
              workflowSteps: string[];
              sampleInput: Record<string, unknown> | null;
              outputSchema?: JsonSchema | null;
              aiApiKey?: string | null;
              serviceConnectorUrls?: string[];
              serviceConnectors?: { url: string; providerName: string; apiKey: string }[];
            };
          };
          if (cancelled) return;
          loadedForm = {
            organization: body.organization,
            nameLocal: body.skill.name,
            nameEn: "",
            slug: body.skill.slug,
            description: body.skill.description,
            inputJson: JSON.stringify(
              {
                sampleInput: body.skill.sampleInput ?? {},
                description: body.skill.description,
                workflowSteps: body.skill.workflowSteps,
                provider: body.skill.provider,
                model: body.skill.model,
              },
              null,
              2,
            ),
            steps: withoutJsonExportStep(body.skill.workflowSteps),
            prompt: body.skill.prompt?.trim() || "",
            provider: CREATOR_PROVIDERS.some((p) => p.id === body.skill.provider) ? body.skill.provider : CREATOR_PROVIDERS[0]!.id,
            model: body.skill.model,
            providerBaseUrl: body.skill.providerBaseUrl?.trim() || "",
          };
          if (typeof body.skill.aiApiKey === "string" && body.skill.aiApiKey) loadedAiKey = body.skill.aiApiKey;
          if (body.skill.serviceConnectors?.length) {
            loadedConnectors = body.skill.serviceConnectors.map((row, i) => ({
              id: `skill-${i}-${Date.now().toString(36)}`,
              url: row.url,
              providerName: row.providerName,
              apiKey: row.apiKey,
            }));
          } else if (body.skill.serviceConnectorUrls?.length) {
            loadedConnectors = body.skill.serviceConnectorUrls.map((url, i) => ({
              id: `url-${i}-${Date.now().toString(36)}`,
              url,
              providerName: "",
              apiKey: "",
            }));
          }
          if (!keepLocal) {
            setForm(loadedForm);
            if (loadedAiKey) setAiKey(loadedAiKey);
            if (loadedConnectors) setConnectors(loadedConnectors);
          } else {
            if (localAiEmpty && loadedAiKey) setAiKey(loadedAiKey);
            if (localConnectorsEmpty && loadedConnectors?.some((c) => c.url.trim())) setConnectors(loadedConnectors);
          }
          // Keep published output schema so edit-save works without re-running Test.
          if (body.skill.outputSchema && typeof body.skill.outputSchema === "object") {
            setOutputSchema(body.skill.outputSchema);
          }
          setSlugLocked(true);
          setLoadError("");
        }

        const runtimeRes = await fetch(`/api/creator/runtime?workspaceKey=${encodeURIComponent(workspaceKey)}`, {
          headers: { "X-Creator-Key": key! },
          cache: "no-store",
        });
        if (cancelled || !runtimeRes.ok) {
          if (loadedAiKey || loadedConnectors?.length) {
            setRuntimeSave({
              saving: false,
              saved: Boolean(loadedAiKey),
              hint: loadedAiKey ? loadedAiKey.slice(-4) : undefined,
            });
          }
          return;
        }
        const runtimeBody = (await runtimeRes.json()) as {
          config?: {
            aiKeyHint: string;
            aiApiKey?: string;
            updatedAt: string;
            provider: string;
            model: string;
            providerBaseUrl: string | null;
            workflowSteps: string[];
            organization: string;
            skillName: string;
            prompt?: string;
            serviceConnectors?: { url: string; providerName: string; apiKey: string }[];
          };
        };
        const cfg = runtimeBody.config;
        if (!cfg) return;

        if (cfg.aiApiKey) loadedAiKey = cfg.aiApiKey;
        if (cfg.serviceConnectors?.length) {
          loadedConnectors = cfg.serviceConnectors.map((row, i) => ({
            id: `loaded-${i}-${Date.now().toString(36)}`,
            url: row.url,
            providerName: row.providerName,
            apiKey: row.apiKey,
          }));
        } else if (!loadedConnectors?.length) {
          loadedConnectors = [emptyConnectorRow()];
        }

        if (!keepLocal) {
          const nextForm: CreatorForm = {
            ...(loadedForm ?? form),
            organization: cfg.organization || loadedForm?.organization || form.organization,
            nameLocal: cfg.skillName || loadedForm?.nameLocal || form.nameLocal,
            steps: cfg.workflowSteps?.length ? withoutJsonExportStep(cfg.workflowSteps) : loadedForm?.steps ?? form.steps,
            prompt: cfg.prompt?.trim() || loadedForm?.prompt || form.prompt,
            provider: CREATOR_PROVIDERS.some((p) => p.id === cfg.provider) ? cfg.provider : loadedForm?.provider || form.provider,
            model: cfg.model || loadedForm?.model || form.model,
            providerBaseUrl: cfg.providerBaseUrl ?? loadedForm?.providerBaseUrl ?? form.providerBaseUrl,
          };
          loadedForm = nextForm;
          setForm(nextForm);
          if (loadedAiKey) setAiKey(loadedAiKey);
          setConnectors(loadedConnectors);
        } else {
          // Keep in-progress form text, but restore create-time secrets if the local draft lost them.
          if (localAiEmpty && loadedAiKey) setAiKey(loadedAiKey);
          if (localConnectorsEmpty && loadedConnectors?.some((c) => c.url.trim())) setConnectors(loadedConnectors);
        }

        const fingerprintSource = {
          organization: loadedForm?.organization ?? form.organization,
          nameLocal: loadedForm?.nameLocal ?? form.nameLocal,
          steps: loadedForm?.steps ?? form.steps,
          prompt: loadedForm?.prompt ?? form.prompt,
          inputJson: loadedForm?.inputJson ?? form.inputJson,
          provider: loadedForm?.provider ?? form.provider,
          model: loadedForm?.model ?? form.model,
          providerBaseUrl: loadedForm?.providerBaseUrl ?? form.providerBaseUrl,
          aiKey: loadedAiKey || aiKey,
          connectors: (loadedConnectors ?? connectors).map((c) => ({
            url: c.url,
            providerName: c.providerName,
            apiKey: c.apiKey,
          })),
        };
        setRuntimeSave({
          saving: false,
          saved: Boolean(loadedAiKey || cfg.aiApiKey),
          hint: cfg.aiKeyHint || (loadedAiKey ? loadedAiKey.slice(-4) : undefined),
          updatedAt: cfg.updatedAt,
          fingerprint: loadedAiKey || cfg.aiApiKey ? JSON.stringify(fingerprintSource) : undefined,
        });
      } catch {
        if (!cancelled && editSlug) setLoadError(t.loadError);
      } finally {
        if (!cancelled && editSlug) setLoadingEdit(false);
        if (!cancelled) persistReady.current = true;
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [editSlug, t.loadError, workspaceKey]);

  // Auto-save draft so route changes / back navigation restore the form.
  useEffect(() => {
    if (!persistReady.current && !preferLocalDraft.current) return;
    const handle = window.setTimeout(() => {
      writeCreateDraft({
        v: 1,
        workspaceKey,
        form,
        connectors,
        aiKey,
        slugLocked,
        savedAt: Date.now(),
      });
      preferLocalDraft.current = true;
    }, 250);
    return () => window.clearTimeout(handle);
  }, [form, connectors, aiKey, slugLocked, workspaceKey]);

  async function confirmRuntime() {
    const draft = buildDraft(form, null);
    if (!draft || !imported) {
      setRuntimeSave({ saving: false, error: t.errors.sample_input_required });
      return;
    }
    if (!aiKey.trim()) {
      setRuntimeSave({ saving: false, error: t.errors.ai_key_required });
      return;
    }
    if (isCustomProvider(form.provider) && !/^https:\/\//i.test(form.providerBaseUrl.trim())) {
      setRuntimeSave({ saving: false, error: t.errors.provider_base_url_required });
      return;
    }
    const readyConnectors = connectorsReadyToSave(
      connectors.map((c) => ({ url: c.url, providerName: c.providerName, apiKey: c.apiKey })),
    );
    if (!readyConnectors) {
      setRuntimeSave({ saving: false, error: t.errors.connector_fields_required });
      return;
    }
    setRuntimeSave({ saving: true });
    const creatorKey = readCreatorKey();
    const headers: Record<string, string> = { "Content-Type": "application/json", ...(creatorKey ? { "X-Creator-Key": creatorKey } : {}) };
    const response = await fetch("/api/creator/runtime", {
      method: "POST",
      headers,
      body: JSON.stringify({
        workspaceKey,
        provider: form.provider,
        providerBaseUrl: form.providerBaseUrl || undefined,
        model: form.model,
        aiApiKey: aiKey.trim(),
        skillName: draft.name,
        organization: form.organization,
        prompt: draft.prompt,
        workflowSteps: draft.workflowSteps,
        inputSchema: draft.inputSchema,
        sampleInput: imported.sampleInput,
        serviceConnectors: readyConnectors,
      }),
    });
    const body = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      creatorKey?: string;
      config?: {
        aiKeyHint: string;
        aiApiKey?: string;
        updatedAt: string;
        serviceConnectors?: { url: string; providerName: string; apiKey: string }[];
      };
      error?: keyof typeof t.errors;
    };
    if (body.creatorKey) storeCreatorKey(body.creatorKey);
    if (body.ok && body.config) {
      if (body.config.aiApiKey) setAiKey(body.config.aiApiKey);
      if (body.config.serviceConnectors?.length) {
        setConnectors(
          body.config.serviceConnectors.map((row, i) => ({
            id: `saved-${i}-${Date.now().toString(36)}`,
            url: row.url,
            providerName: row.providerName,
            apiKey: row.apiKey,
          })),
        );
      }
      const nextAiKey = body.config.aiApiKey || aiKey;
      const nextConnectors = body.config.serviceConnectors?.length
        ? body.config.serviceConnectors
        : connectors.map((c) => ({ url: c.url, providerName: c.providerName, apiKey: c.apiKey }));
      const nextFingerprint = JSON.stringify({
        organization: form.organization,
        nameLocal: form.nameLocal,
        steps: form.steps,
        prompt: form.prompt,
        inputJson: form.inputJson,
        provider: form.provider,
        model: form.model,
        providerBaseUrl: form.providerBaseUrl,
        aiKey: nextAiKey,
        connectors: nextConnectors,
      });
      setRuntimeSave({
        saving: false,
        saved: true,
        hint: body.config.aiKeyHint || nextAiKey.slice(-4),
        updatedAt: body.config.updatedAt,
        fingerprint: nextFingerprint,
      });
    } else {
      setRuntimeSave({ saving: false, error: t.errors[body.error ?? "other"] ?? t.errors.other });
    }
  }

  function updateConnector(id: string, patch: Partial<ConnectorRow>) {
    setConnectors((rows) => rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  }

  function addConnector() {
    setConnectors((rows) => [...rows, emptyConnectorRow()]);
  }

  function removeConnector(id: string) {
    setConnectors((rows) => (rows.length <= 1 ? rows : rows.filter((r) => r.id !== id)));
  }

  function beautify() {
    const value = parseCapabilityJson(form.inputJson);
    setJsonError(!value);
    if (!value) return;
    try {
      set("inputJson", JSON.stringify(JSON.parse(form.inputJson), null, 2));
    } catch {
      setJsonError(true);
    }
  }

  function applyImport(text: string) {
    const value = parseCapabilityJson(text);
    setJsonError(!value);
    if (!value) return;
    setForm((f) => ({
      ...f,
      inputJson: JSON.stringify(JSON.parse(text), null, 2),
      description: value.description?.trim() || f.description,
      steps: value.workflowSteps?.length ? withoutJsonExportStep(value.workflowSteps) : f.steps,
      provider: value.provider && CREATOR_PROVIDERS.some((p) => p.id === value.provider) ? value.provider : f.provider,
      model: value.model?.trim() || f.model,
    }));
  }

  async function onImportFile(file: File | undefined) {
    if (!file) return;
    applyImport(await file.text());
  }

  async function runTest() {
    if (!runtimeReady) return;
    const creatorKey = readCreatorKey();
    if (!creatorKey) {
      setTest({ running: false, stream: "", error: t.errors.unknown_creator });
      return;
    }

    // Refresh active runtime from DB immediately before the live call.
    const refresh = await fetch(`/api/creator/runtime?workspaceKey=${encodeURIComponent(workspaceKey)}`, {
      headers: { "X-Creator-Key": creatorKey },
      cache: "no-store",
    });
    if (!refresh.ok) {
      const body = (await refresh.json().catch(() => ({}))) as { error?: keyof typeof t.errors };
      setTest({ running: false, stream: "", error: t.errors[body.error ?? "runtime_not_saved"] ?? t.runtimeNeedSave });
      setRuntimeSave((s) => ({ ...s, saved: false, fingerprint: undefined }));
      return;
    }
    const refreshed = (await refresh.json()) as {
      config: { aiKeyHint: string; updatedAt: string };
    };
    // DB is the execution source of truth; keep local confirm fingerprint so Test stays enabled.
    setRuntimeSave((s) => ({
      ...s,
      saving: false,
      saved: true,
      hint: refreshed.config.aiKeyHint,
      updatedAt: refreshed.config.updatedAt,
      fingerprint: s.fingerprint ?? persistFingerprint,
    }));

    setTest({ running: true, stream: "", mode: "live" });
    setSave({ saving: false });
    setPassedTestFingerprint(null);
    setIssuedSkillKey(null);
    setAgentKeyError("");
    setAgentKeyCopied(false);
    setEndpointCopied(false);
    setExampleCopied(false);
    setAgreed(false);
    try {
      const response = await fetch("/api/skills/test", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Creator-Key": creatorKey },
        body: JSON.stringify({ workspaceKey, locale: lang }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: keyof typeof t.errors; message?: string };
        setTest({
          running: false,
          stream: "",
          error: t.errors[body.error ?? "other"] ?? body.message ?? fill(getDictionary(lang).common.httpError, { status: response.status }),
        });
        return;
      }
      await readRunEvents(response, (ev) => {
        if (ev.type === "start") setTest((s) => ({ ...s, mode: ev.mode }));
        else if (ev.type === "delta") setTest((s) => ({ ...s, stream: s.stream + ev.text }));
        else if (ev.type === "result") {
          setTest((s) => ({ ...s, result: { summary: ev.summary, data: ev.data }, error: undefined }));
          setOutputSchema(inferSchema(ev.data) ?? { type: "object", properties: {} });
          // Capture fingerprint at success time so the API Key section unlocks reliably.
          setPassedTestFingerprint(persistFingerprintRef.current);
        } else if (ev.type === "error") {
          setTest((s) => ({ ...s, error: ev.message }));
          setPassedTestFingerprint(null);
        }
      });
    } catch (error) {
      setTest((s) => ({ ...s, error: (error as Error).message }));
    } finally {
      setTest((s) => ({ ...s, running: false }));
    }
  }

  async function confirm(opts?: { agree?: boolean }): Promise<{
    ok: boolean;
    slug?: string;
    agentApiKey?: string;
    endpointPath?: string;
  } | null> {
    const draft = buildDraft(form, outputSchema);
    const accept = opts?.agree || agreed;
    if (!draft || !accept) return null;
    if (opts?.agree) setAgreed(true);
    const pinFilled = Boolean(editPin || editPinConfirm);
    if (!editing || pinFilled) {
      if (!isCompleteEditPin(editPin) || !isCompleteEditPin(editPinConfirm)) {
        setPinError(t.editPinIncomplete);
        setPinOk("");
        setSave({ saving: false, error: t.errors.edit_pin_required });
        return null;
      }
      if (editPin !== editPinConfirm) {
        setPinError(t.editPinMismatch);
        setPinOk("");
        setSave({ saving: false, error: t.errors.edit_pin_mismatch });
        return null;
      }
      if (!pinConfirmed) {
        setPinError(t.editPinIncomplete);
        setPinOk("");
        setSave({ saving: false, error: t.errors.edit_pin_required });
        return null;
      }
    }
    setPinError("");
    setSave({ saving: true });
    const creatorKey = readCreatorKey();
    const headers: Record<string, string> = { "Content-Type": "application/json", ...(creatorKey ? { "X-Creator-Key": creatorKey } : {}) };
    const readyConnectors = connectorsReadyToSave(
      connectors.map((c) => ({ url: c.url, providerName: c.providerName, apiKey: c.apiKey })),
    );
    if (!readyConnectors) {
      setSave({ saving: false, error: t.errors.connector_fields_required });
      return null;
    }
    const payload = {
      ...draft,
      organization: form.organization,
      aiApiKey: aiKey || undefined,
      serviceConnectorUrls: readyConnectors.map((c) => c.url),
      ...(!editing || pinFilled ? { editPin } : {}),
    };
    const response = editing
      ? await fetch(`/api/creator/skills/${encodeURIComponent(editSlug!)}`, { method: "PATCH", headers, body: JSON.stringify(payload) })
      : await fetch("/api/skills", { method: "POST", headers, body: JSON.stringify(payload) });
    const body = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      saved?: boolean;
      slug?: string;
      creatorKey?: string;
      agentApiKey?: string;
      endpointPath?: string;
      error?: keyof typeof t.errors;
    };
    if (body.creatorKey) storeCreatorKey(body.creatorKey);
    if (body.saved) window.dispatchEvent(new Event(CREATOR_CARDS_EVENT));
    if (body.ok) {
      clearCreateDraft(workspaceKey);
      preferLocalDraft.current = false;
      setAgentKeyCopied(false);
      const slug = body.slug ?? editSlug;
      setSave({
        saving: false,
        saved: body.saved,
        updated: editing && body.saved,
        demo: !body.saved,
        slug,
        creatorKey: body.creatorKey,
        agentApiKey: body.agentApiKey,
        endpointPath: body.endpointPath,
      });
      if (body.agentApiKey && slug) {
        setIssuedSkillKey({ key: body.agentApiKey, endpointPath: body.endpointPath, slug });
        saveSkillAgentKey({ slug, key: body.agentApiKey, name: form.nameLocal, kind: "agent" });
      }
      return { ok: true, slug, agentApiKey: body.agentApiKey, endpointPath: body.endpointPath };
    }
    setSave({ saving: false, error: t.errors[body.error ?? "other"] ?? t.errors.other });
    return null;
  }

  /** Issue a skill-scoped ash_ key (publish first when still a draft). */
  async function createAgentApiKey() {
    if (!canCreateAgentApiKey || issuingAgentKey) return;
    setIssuingAgentKey(true);
    setAgentKeyError("");
    setAgentKeyCopied(false);
    setEndpointCopied(false);
    setExampleCopied(false);
    try {
      let slug = editSlug || save.slug;
      if (!slug) {
        const published = await confirm({ agree: true });
        if (!published?.ok || !published.slug) {
          setAgentKeyError(t.agentApiKeyNeedPublish);
          return;
        }
        if (published.agentApiKey) {
          setIssuedSkillKey({
            key: published.agentApiKey,
            endpointPath: published.endpointPath,
            slug: published.slug,
          });
          saveSkillAgentKey({
            slug: published.slug,
            key: published.agentApiKey,
            name: form.nameLocal,
            kind: "agent",
          });
          return;
        }
        slug = published.slug;
      }

      const creatorKey = readCreatorKey();
      if (!creatorKey) {
        setAgentKeyError(t.errors.unknown_creator);
        return;
      }
      const res = await fetch(`/api/creator/skills/${encodeURIComponent(slug)}/agent-key`, {
        method: "POST",
        headers: { "X-Creator-Key": creatorKey },
      });
      const body = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        agentApiKey?: string;
        endpointPath?: string;
        error?: string;
      };
      if (!res.ok || !body.ok || !body.agentApiKey) {
        setAgentKeyError(t.agentApiKeyIssueFailed);
        return;
      }
      setIssuedSkillKey({ key: body.agentApiKey, endpointPath: body.endpointPath, slug });
      saveSkillAgentKey({ slug, key: body.agentApiKey, name: form.nameLocal, kind: "agent" });
      setSave((s) => ({
        ...s,
        agentApiKey: body.agentApiKey,
        endpointPath: body.endpointPath ?? s.endpointPath,
        slug: slug ?? s.slug,
      }));
    } catch {
      setAgentKeyError(t.agentApiKeyIssueFailed);
    } finally {
      setIssuingAgentKey(false);
    }
  }

  function downloadResult() {
    if (!test.result) return;
    const blob = new Blob([JSON.stringify(test.result, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${form.slug || "skill"}-result.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const resultJson = test.result ? JSON.stringify(test.result, null, 2) : test.stream;

  if (loadingEdit) return <p className="text-sm text-zinc-500">{t.loading}</p>;

  return (
    <div className="flex flex-col gap-4">
      {editing && (
        <p className="rounded-md border border-cyan-400/30 bg-cyan-400/5 px-3 py-2 text-sm text-cyan-100">
          {t.editing}: <span className="font-mono">{editSlug}</span>
        </p>
      )}
      {loadError && <p role="alert" className="text-sm text-red-400">{loadError}</p>}

      <FormSection title={t.org}>
        <input value={form.organization} onChange={(e) => set("organization", e.target.value)} maxLength={160} className={inputClass} aria-label={t.org} />
      </FormSection>

      <FormSection title={t.capability}>
        <input
          value={form.nameLocal}
          onChange={(e) => setCapabilityName(e.target.value)}
          maxLength={160}
          className={inputClass}
          aria-label={t.capability}
        />
        <label className="flex flex-col gap-1 text-sm text-zinc-200">
          {t.slug}
          <input
            value={form.slug}
            readOnly={slugLocked}
            onChange={(e) => set("slug", e.target.value.toLowerCase())}
            maxLength={80}
            className={`${inputClass} font-mono read-only:opacity-70`}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm text-zinc-200">
          {t.description}
          <textarea value={form.description} onChange={(e) => set("description", e.target.value)} rows={2} maxLength={1000} className={inputClass} />
        </label>
      </FormSection>

      <FormSection title={t.input}>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => fileRef.current?.click()} className="rounded-md border border-zinc-700 px-3 py-1.5 text-xs text-zinc-200 hover:border-zinc-500">
            {t.importFile}
          </button>
          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => void onImportFile(e.target.files?.[0])} />
        </div>
        <CodeFrame title={code.capabilityJson} code={form.inputJson} labels={code} actions={<button type="button" onClick={beautify} className="text-[11px] text-cyan-300 hover:text-cyan-200">{t.beautify}</button>}>
          <textarea
            value={form.inputJson}
            onChange={(e) => {
              set("inputJson", e.target.value);
              setJsonError(false);
            }}
            onBlur={() => {
              // Defer so right-click paste can finish before JSON beautify runs.
              window.setTimeout(() => beautify(), 0);
            }}
            rows={10}
            spellCheck={false}
            aria-label={t.input}
            className="block w-full resize-y bg-transparent p-4 font-mono text-xs leading-relaxed text-white outline-none"
          />
        </CodeFrame>
        {jsonError && (
          <span role="alert" className="text-xs text-red-400">
            {t.invalidJson}
          </span>
        )}
      </FormSection>

      <FormSection title={t.workflow}>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-sm text-zinc-200">
              <tr>
                <th className="w-16 py-1 font-normal">{t.stepCol}</th>
                <th className="font-normal">{t.workflow}</th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody>
              {form.steps.map((step, i) => (
                <tr key={i} className="align-top border-t border-zinc-800">
                  <td className="py-2 pr-2 font-mono text-xs text-cyan-300">{i + 1}</td>
                  <td className="py-2 pr-2">
                    <textarea
                      value={step}
                      onChange={(e) => set("steps", form.steps.map((s, j) => (j === i ? e.target.value : s)))}
                      rows={2}
                      maxLength={1000}
                      aria-label={`${t.stepLabel} ${i + 1}`}
                      className={inputClass}
                    />
                  </td>
                  <td className="py-2">
                    {form.steps.length > 1 && (
                      <button type="button" onClick={() => set("steps", form.steps.filter((_, j) => j !== i))} aria-label={t.removeStep} title={t.removeStep} className="px-2 text-zinc-500 hover:text-red-400">
                        ×
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              <tr className="align-top border-t border-cyan-400/20 bg-cyan-400/5">
                <td className="py-2 pr-2 font-mono text-xs text-cyan-300">{form.steps.length + 1}</td>
                <td className="py-2 pr-2">
                  <textarea value={t.jsonExportStep} readOnly rows={2} aria-label={t.workflowJsonLocked} className={`${inputClass} cursor-not-allowed opacity-80`} />
                </td>
                <td className="py-2" />
              </tr>
            </tbody>
          </table>
        </div>
        <button type="button" onClick={() => set("steps", [...form.steps, ""])} className="link-accent self-start text-sm">
          {t.addStep}
        </button>
      </FormSection>

      <FormSection title={t.prompt}>
        <textarea
          value={form.prompt}
          onChange={(e) => set("prompt", e.target.value)}
          rows={editing ? 8 : 4}
          maxLength={8000}
          aria-label={t.prompt}
          className={inputClass}
        />
      </FormSection>

      <FormSection title={t.aiKey}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm text-zinc-200">
            {t.provider}
            <select
              value={form.provider}
              onChange={(e) => {
                const p = findCreatorProvider(e.target.value) ?? CREATOR_PROVIDERS[0]!;
                setForm((f) => ({
                  ...f,
                  provider: p.id,
                  model: p.model,
                  providerBaseUrl: p.custom ? f.providerBaseUrl : "",
                }));
              }}
              className={inputClass}
            >
              {CREATOR_PROVIDERS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.custom ? t.providerCustom : p.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm text-zinc-200">
            {t.model}
            <input
              value={form.model}
              onChange={(e) => set("model", e.target.value)}
              list={`model-suggestions-${form.provider}`}
              maxLength={160}
              className={`${inputClass} font-mono`}
            />
            <datalist id={`model-suggestions-${form.provider}`}>
              {(() => {
                const suggested = findCreatorProvider(form.provider)?.model;
                return suggested ? <option value={suggested} /> : null;
              })()}
            </datalist>
          </label>
        </div>
        {isCustomProvider(form.provider) && (
          <label className="flex flex-col gap-1 text-sm text-zinc-200">
            {t.providerBaseUrl}
            <input
              value={form.providerBaseUrl}
              onChange={(e) => set("providerBaseUrl", e.target.value)}
              type="url"
              required
              className={`${inputClass} font-mono`}
            />
          </label>
        )}
        <input
          type="text"
          value={aiKey}
          onChange={(e) => setAiKey(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          aria-label={t.aiKey}
          className={`${inputClass} font-mono`}
        />
        {aiKey.trim() && (
          <p className="rounded-md border border-zinc-800 bg-zinc-950/60 px-3 py-2 font-mono text-xs text-cyan-100 break-all" data-testid="visible-ai-api-key">
            {t.apiKeyActive}: {aiKey}
          </p>
        )}
      </FormSection>

      <FormSection title={t.serviceConnectors}>
        <div id="service-connectors" className="flex flex-col gap-3">
          {connectors.map((row, index) => (
            <div key={row.id} className="grid gap-2 rounded-md border border-zinc-800 p-3 sm:grid-cols-[1.2fr_1fr_1fr_auto]">
              <label className="flex flex-col gap-1 text-sm text-zinc-200">
                {t.connectorLink}
                <input
                  type="url"
                  value={row.url}
                  onChange={(e) => updateConnector(row.id, { url: e.target.value })}
                  autoComplete="off"
                  className={`${inputClass} font-mono`}
                />
              </label>
              <label className="flex flex-col gap-1 text-sm text-zinc-200">
                {t.connectorProviderName}
                <input
                  type="text"
                  value={row.providerName}
                  onChange={(e) => updateConnector(row.id, { providerName: e.target.value })}
                  autoComplete="off"
                  className={inputClass}
                />
              </label>
              <label className="flex flex-col gap-1 text-sm text-zinc-200">
                {t.connectorApiKey}
                <input
                  type="text"
                  value={row.apiKey}
                  onChange={(e) => updateConnector(row.id, { apiKey: e.target.value })}
                  autoComplete="off"
                  spellCheck={false}
                  className={`${inputClass} font-mono`}
                />
              </label>
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={() => removeConnector(row.id)}
                  disabled={connectors.length <= 1}
                  className="rounded-md border border-zinc-700 px-3 py-2 text-xs text-zinc-300 hover:border-zinc-500 disabled:opacity-40"
                  aria-label={`${t.connectorRemove} ${index + 1}`}
                >
                  {t.connectorRemove}
                </button>
              </div>
            </div>
          ))}
        </div>
        <button type="button" onClick={addConnector} className="link-accent self-start text-sm">
          {t.connectorAdd}
        </button>
      </FormSection>

      <FormSection title={t.editPinSection}>
        <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:gap-6">
          <PinDigitsInput
            value={editPin}
            onChange={(pin) => {
              setEditPin(pin);
              setPinError("");
              setPinOk("");
              setPinConfirmed(false);
            }}
            label={t.editPin}
            data-testid="create-edit-pin"
          />
          <PinDigitsInput
            value={editPinConfirm}
            onChange={(pin) => {
              setEditPinConfirm(pin);
              setPinError("");
              setPinOk("");
              setPinConfirmed(false);
            }}
            label={t.editPinConfirm}
            data-testid="create-edit-pin-confirm"
          />
        </div>
        <button
          type="button"
          onClick={() => {
            if (editing && !editPin && !editPinConfirm) {
              setPinError("");
              setPinOk(t.editPinConfirmOk);
              setPinConfirmed(true);
              return;
            }
            if (!isCompleteEditPin(editPin) || !isCompleteEditPin(editPinConfirm)) {
              setPinOk("");
              setPinConfirmed(false);
              setPinError(t.editPinIncomplete);
              return;
            }
            if (editPin !== editPinConfirm) {
              setPinOk("");
              setPinConfirmed(false);
              setPinError(t.editPinMismatch);
              return;
            }
            setPinError("");
            setPinOk(t.editPinConfirmOk);
            setPinConfirmed(true);
          }}
          className="self-start rounded-md border border-cyan-400/50 bg-cyan-400/10 px-3 py-1.5 text-sm font-medium text-cyan-100 hover:border-cyan-300"
          data-testid="create-edit-pin-confirm-btn"
        >
          {t.editPinConfirmAction}
        </button>
        {pinError ? (
          <p role="alert" className="text-sm text-red-400" data-testid="create-edit-pin-error">
            {pinError}
          </p>
        ) : null}
        {pinOk ? (
          <p className="text-sm text-emerald-300" data-testid="create-edit-pin-ok">
            {pinOk}
          </p>
        ) : null}
      </FormSection>

      <div className="flex flex-col gap-2 rounded-md border border-zinc-800 px-3 py-3">
        <button
          type="button"
          onClick={() => void confirmRuntime()}
          disabled={runtimeSave.saving || !canConfirmRuntime}
          className="btn-primary self-start disabled:opacity-40"
        >
          {runtimeSave.saving ? t.runtimeSaving : t.runtimeConfirm}
        </button>
        {runtimeReady && (
          <div className="flex flex-col gap-1 text-xs text-emerald-300">
            <p>
              {t.runtimeSaved}
              {aiKey.trim() ? ` · ${t.apiKeyActive}: ${aiKey}` : runtimeSave.hint ? ` · ${aiKey || `••••${runtimeSave.hint}`}` : ""}
            </p>
            {connectors.some((c) => c.url.trim() && c.apiKey.trim()) && (
              <ul className="list-disc space-y-1 pl-4 text-cyan-100">
                {connectors
                  .filter((c) => c.url.trim() && c.apiKey.trim())
                  .map((c) => (
                    <li key={c.id} className="break-all font-mono">
                      {c.providerName || "connector"} · {c.url} · {c.apiKey}
                    </li>
                  ))}
              </ul>
            )}
          </div>
        )}
        {runtimeSave.error && (
          <p role="alert" className="text-sm text-red-400">
            {runtimeSave.error}
          </p>
        )}
      </div>

      <FormSection title={t.test}>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => void runTest()} disabled={!canTest || test.running} className="btn-primary disabled:opacity-40" data-testid="run-live-test">
            {test.running ? t.testing : t.runTest}
          </button>
          {test.result && (
            <button type="button" onClick={downloadResult} className="rounded-md border border-zinc-700 px-3 py-1.5 text-xs text-zinc-200 hover:border-zinc-500">
              {t.downloadResult}
            </button>
          )}
          {test.mode === "live" && (
            <span className="text-xs text-emerald-300">
              {run.mode}: {run.modeLive}
            </span>
          )}
        </div>
        <CodeCard title={code.responseJson} code={resultJson || ""} labels={code} json={Boolean(test.result)} testId="test-result" live />
        {test.error && (
          <p role="alert" className="text-sm text-red-400">
            {run.error}: {test.error}
          </p>
        )}
      </FormSection>

      <FormSection title={t.agentApiKeySection}>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void createAgentApiKey()}
            disabled={!canCreateAgentApiKey || issuingAgentKey || save.saving || Boolean(issuedSkillKey?.key || save.agentApiKey)}
            className="btn-primary disabled:opacity-40"
            data-testid="create-skill-agent-key"
          >
            {issuingAgentKey
              ? t.creatingAgentApiKey
              : issuedSkillKey?.key || save.agentApiKey
                ? t.agentApiKeyAlreadyIssued
                : t.createAgentApiKey}
          </button>
        </div>
        {agentKeyError ? (
          <p role="alert" className="text-sm text-red-400">
            {agentKeyError}
          </p>
        ) : null}
        {(issuedSkillKey || save.agentApiKey) && (
          <div className="flex flex-col gap-3 rounded-md border border-cyan-400/30 bg-cyan-400/5 p-4 text-sm" data-testid="skill-agent-key-issued">
            <div>
              <p className="font-medium text-cyan-100">{t.agentApiKeyIssued}</p>
            </div>
            <div className="flex flex-col gap-1">
              <p className="text-zinc-200">{t.agentApiKeyLabel}</p>
              <div className="flex gap-2">
                <code className="min-w-0 flex-1 break-all rounded bg-zinc-900 px-2 py-1.5 text-cyan-50">
                  {issuedSkillKey?.key || save.agentApiKey}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    const key = issuedSkillKey?.key || save.agentApiKey;
                    if (!key) return;
                    void navigator.clipboard.writeText(key);
                    setAgentKeyCopied(true);
                  }}
                  className="link-accent shrink-0"
                  data-testid="copy-skill-agent-key"
                >
                  {agentKeyCopied ? t.agentApiKeyCopied : t.agentApiKeyCopy}
                </button>
              </div>
            </div>
            {agentEndpointUrl ? (
              <div className="flex flex-col gap-1">
                <p className="text-zinc-200">{t.agentApiKeyEndpoint}</p>
                <div className="flex gap-2">
                  <code className="min-w-0 flex-1 break-all rounded bg-zinc-900 px-2 py-1.5 text-zinc-200">{agentEndpointUrl}</code>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(agentEndpointUrl);
                      setEndpointCopied(true);
                    }}
                    className="link-accent shrink-0"
                    data-testid="copy-skill-endpoint"
                  >
                    {endpointCopied ? t.agentApiKeyCopied : t.agentApiKeyCopyEndpoint}
                  </button>
                </div>
              </div>
            ) : null}
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-zinc-200">{t.agentApiKeyUsageTitle}</p>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(agentInvokeExample);
                    setExampleCopied(true);
                  }}
                  className="link-accent shrink-0"
                  data-testid="copy-skill-invoke-example"
                >
                  {exampleCopied ? t.agentApiKeyCopied : t.agentApiKeyCopyUsage}
                </button>
              </div>
              <CodeCard title={t.agentApiKeyUsageFile} code={agentInvokeExample} labels={code} json testId="skill-invoke-example" />
            </div>
          </div>
        )}
      </FormSection>

      <FormSection title={t.validate}>
        {review && checkedSig === sig && (
          <div role="status" className={`rounded-md border p-3 text-sm ${passed ? "border-emerald-500/40 bg-emerald-500/10" : "border-red-500/40 bg-red-500/10"}`}>
            <p className="font-medium">{passed ? t.passed : t.failed}</p>
            {review.ok ? (
              <>
                <ul className="mt-2 list-disc pl-5 text-sm">
                  {review.findings.map((f, i) => (
                    <li key={i}>
                      <span className="font-mono">
                        {(f.severity === "error" ? t.severityError : f.severity === "warning" ? t.severityWarning : t.severityInfo)} · {f.field}
                      </span>
                      : {f.message}
                    </li>
                  ))}
                </ul>
                {needsConnectorHint && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-100">
                    <button
                      type="button"
                      className="link-accent shrink-0"
                      onClick={() => {
                        if (connectors.every(isBlankConnectorRow)) {
                          document.getElementById("service-connectors")?.scrollIntoView({ behavior: "smooth", block: "center" });
                          return;
                        }
                        addConnector();
                        window.setTimeout(() => {
                          document.getElementById("service-connectors")?.scrollIntoView({ behavior: "smooth", block: "center" });
                        }, 0);
                      }}
                    >
                      {t.connectorAdd}
                    </button>
                  </div>
                )}
              </>
            ) : (
              <ul className="mt-2 list-disc pl-5 text-xs">
                {review.issues.map((i, n) => (
                  <li key={n}>
                    <span className="font-mono">{i.path}</span>: {i.message}
                  </li>
                ))}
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
        <label className="flex items-start gap-2 text-sm text-zinc-300">
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} disabled={!canAgree} className="mt-1" />
          <span>{t.agree}</span>
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void confirm()}
            disabled={!canConfirmSave || save.saving || Boolean(save.saved && !editing)}
            className="btn-primary disabled:opacity-40"
          >
            {save.saving ? t.saving : editing ? t.confirmUpdate : t.confirm}
          </button>
          {save.saved && save.slug && (
            <span className="text-sm text-emerald-300">
              {save.updated ? t.updated : t.saved} ·{" "}
              <Link href={localePath(lang, `/skills/${save.slug}`)} className="link-accent">
                {t.viewCard}
              </Link>
              {" · "}
              <Link href={localePath(lang, `/create/${save.slug}`)} className="link-accent">
                {t.manageCard}
              </Link>
            </span>
          )}
          {save.demo && <span className="text-sm text-amber-300">{t.savedOffline}</span>}
          {save.error && (
            <span role="alert" className="text-sm text-red-400">
              {save.error}
            </span>
          )}
        </div>
        {save.creatorKey && (
          <div className="flex flex-col gap-2 rounded-md border border-amber-400/30 bg-amber-400/5 p-3 text-xs" data-testid="creator-key-issued">
            <p className="text-amber-200">{t.creatorKeyIssued}</p>
            <div className="flex gap-2">
              <code className="min-w-0 flex-1 truncate rounded bg-zinc-900 px-2 py-1">{save.creatorKey}</code>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(save.creatorKey!);
                  setCreatorKeyCopied(true);
                }}
                className="link-accent"
              >
                {creatorKeyCopied ? t.creatorKeyCopied : t.creatorKeyCopy}
              </button>
            </div>
          </div>
        )}
      </FormSection>
    </div>
  );
}
