"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { PinDigitsInput } from "@/components/PinDigitsInput";
import { localePath, type Dictionary, type Locale } from "@/i18n";
import { readCreatorKey } from "@/lib/skills/creator-key-client";
import {
  clearEditUnlock,
  isCompleteEditPin,
  markEditUnlocked,
  readEditUnlockToken,
} from "@/lib/skills/edit-pin-client";

type Labels = Dictionary["editPin"];

type DialogProps = {
  open: boolean;
  slug: string;
  labels: Labels;
  onClose: () => void;
  onUnlocked: (unlockToken: string) => void;
};

async function verifyPinAgainstDatabase(slug: string, pin: string, creatorKey: string) {
  const res = await fetch(`/api/creator/skills/${encodeURIComponent(slug)}/edit-pin`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Creator-Key": creatorKey },
    body: JSON.stringify({ pin }),
    cache: "no-store",
  });
  const body = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    unlockToken?: string;
  };
  return { res, body };
}

function mapPinError(error: string | undefined, labels: Labels) {
  if (error === "wrong_edit_pin") return labels.wrong;
  if (error === "invalid_edit_pin") return labels.incomplete;
  if (error === "unknown_creator") return labels.needKey;
  return labels.failed;
}

/** Best-effort: treat a stored unlock token as valid without waiting on the network. */
function hasLocalUnlock(slug: string): boolean {
  return Boolean(readEditUnlockToken(slug));
}

function EditPinDialog({ open, slug, labels, onClose, onUnlocked }: DialogProps) {
  const titleId = useId();
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);

  if (!open) return null;

  async function submitPin(nextPin: string) {
    if (submitting.current) return;
    if (!isCompleteEditPin(nextPin)) {
      setError(labels.incomplete);
      return;
    }
    const key = readCreatorKey();
    if (!key) {
      setError(labels.needKey);
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const { res, body } = await verifyPinAgainstDatabase(slug, nextPin, key);
      if (!res.ok || !body.ok || !body.unlockToken) {
        setError(mapPinError(body.error, labels));
        setBusy(false);
        submitting.current = false;
        return;
      }
      markEditUnlocked(slug, body.unlockToken);
      onUnlocked(body.unlockToken);
    } catch {
      setError(labels.failed);
      setBusy(false);
      submitting.current = false;
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="presentation" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-sm rounded-lg border border-zinc-700 bg-zinc-950 p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
        data-testid="edit-pin-dialog"
      >
        <h2 id={titleId} className="text-lg font-semibold text-zinc-50">
          {labels.title}
        </h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitPin(pin);
          }}
          className="mt-4 flex flex-col gap-3"
        >
          <PinDigitsInput
            value={pin}
            onChange={(next) => {
              setPin(next);
              setError("");
              if (isCompleteEditPin(next)) void submitPin(next);
            }}
            label={labels.pinLabel}
            autoFocus
            disabled={busy}
            data-testid="edit-pin-input"
          />
          {error ? (
            <p role="alert" className="text-sm text-red-400" data-testid="edit-pin-error">
              {error}
            </p>
          ) : null}
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={busy || !isCompleteEditPin(pin)}
              className="rounded-md border border-cyan-400/50 bg-cyan-400/10 px-3 py-1.5 text-sm font-medium text-cyan-100 hover:border-cyan-300 disabled:opacity-50"
              data-testid="edit-pin-submit"
            >
              {busy ? labels.checking : labels.submit}
            </button>
            <button type="button" onClick={onClose} disabled={busy} className="rounded-md border border-zinc-600 px-3 py-1.5 text-sm text-zinc-200 hover:border-zinc-400 disabled:opacity-50">
              {labels.cancel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

type ButtonProps = {
  slug: string;
  lang: Locale;
  labels: Labels;
  className?: string;
  testId?: string;
  children: ReactNode;
};

/** Edit control: one PIN entry per session, then navigate with a stored unlock token. */
export function EditPinButton({ slug, lang, labels, className, testId, children }: ButtonProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const go = useCallback(
    (unlockToken?: string) => {
      if (unlockToken) markEditUnlocked(slug, unlockToken);
      const token = unlockToken || readEditUnlockToken(slug) || "";
      const q = new URLSearchParams({ edit: slug });
      if (token) q.set("unlock", token);
      router.push(localePath(lang, `/create?${q.toString()}`));
    },
    [lang, router, slug],
  );

  function onClick() {
    // Already unlocked this session — open the editor without asking for PIN again.
    if (hasLocalUnlock(slug)) {
      go();
      return;
    }
    setOpen(true);
    const key = readCreatorKey();
    if (!key) return;

    // Legacy cards (no PIN): skip dialog using status from one GET.
    void (async () => {
      try {
        const res = await fetch(`/api/creator/skills/${encodeURIComponent(slug)}/edit-pin`, {
          headers: { "X-Creator-Key": key },
          cache: "no-store",
        });
        if (!res.ok) return;
        const body = (await res.json()) as { required?: boolean; unlockToken?: string };
        if (!body.required && body.unlockToken) {
          setOpen(false);
          go(body.unlockToken);
        }
      } catch {
        /* keep dialog */
      }
    })();
  }

  return (
    <>
      <button type="button" onClick={onClick} className={className} data-testid={testId}>
        {children}
      </button>
      {open ? (
        <EditPinDialog
          key={`${slug}-pin`}
          open={open}
          slug={slug}
          labels={labels}
          onClose={() => setOpen(false)}
          onUnlocked={(token) => {
            setOpen(false);
            go(token);
          }}
        />
      ) : null}
    </>
  );
}

type PageGateProps = {
  slug: string;
  labels: Labels;
  children: ReactNode;
  loadingLabel: string;
  /** Unlock token from ?unlock= after the Edit dialog (one entry). */
  initialUnlockToken?: string | null;
};

/**
 * Blocks create?edit= until unlocked once this session.
 * If a token is already in sessionStorage / ?unlock=, show the form immediately (no second PIN).
 */
export function EditPinPageGate({ slug, labels, children, loadingLabel, initialUnlockToken }: PageGateProps) {
  const bootToken = initialUnlockToken?.trim() || readEditUnlockToken(slug);
  const [state, setState] = useState<"loading" | "gate" | "ready">(() => (bootToken ? "ready" : "loading"));
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);

  useEffect(() => {
    let cancelled = false;

    // Persist URL unlock into session so refresh still skips the PIN.
    if (initialUnlockToken?.trim()) {
      markEditUnlocked(slug, initialUnlockToken.trim());
      // Drop ?unlock= from the address bar so the token is not left in history.
      if (typeof window !== "undefined") {
        try {
          const url = new URL(window.location.href);
          if (url.searchParams.has("unlock")) {
            url.searchParams.delete("unlock");
            window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
          }
        } catch {
          /* ignore */
        }
      }
    }

    async function check() {
      const key = readCreatorKey();
      const storedToken = readEditUnlockToken(slug) || initialUnlockToken?.trim() || null;

      // Optimistic: token present → stay/ready without blocking the UI.
      if (storedToken) {
        if (!cancelled) setState("ready");
        if (!key) return;
        try {
          const res = await fetch(
            `/api/creator/skills/${encodeURIComponent(slug)}/edit-pin?unlockToken=${encodeURIComponent(storedToken)}`,
            { headers: { "X-Creator-Key": key }, cache: "no-store" },
          );
          if (cancelled) return;
          if (!res.ok) {
            clearEditUnlock(slug);
            setState("gate");
          }
        } catch {
          /* keep optimistic ready — avoid forcing a second PIN on a flaky network */
        }
        return;
      }

      if (!key) {
        if (!cancelled) setState("gate");
        return;
      }

      try {
        const res = await fetch(`/api/creator/skills/${encodeURIComponent(slug)}/edit-pin`, {
          headers: { "X-Creator-Key": key },
          cache: "no-store",
        });
        if (cancelled) return;
        if (!res.ok) {
          setState("gate");
          return;
        }
        const body = (await res.json()) as { required?: boolean; unlockToken?: string };
        if (!body.required) {
          if (body.unlockToken) markEditUnlocked(slug, body.unlockToken);
          setState("ready");
          return;
        }
        setState("gate");
      } catch {
        if (!cancelled) setState("gate");
      }
    }

    void check();
    return () => {
      cancelled = true;
    };
  }, [slug, initialUnlockToken]);

  async function submitPin(nextPin: string) {
    if (submitting.current) return;
    if (!isCompleteEditPin(nextPin)) {
      setError(labels.incomplete);
      return;
    }
    const key = readCreatorKey();
    if (!key) {
      setError(labels.needKey);
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const { res, body } = await verifyPinAgainstDatabase(slug, nextPin, key);
      if (!res.ok || !body.ok || !body.unlockToken) {
        setError(mapPinError(body.error, labels));
        setBusy(false);
        submitting.current = false;
        return;
      }
      markEditUnlocked(slug, body.unlockToken);
      setState("ready");
    } catch {
      setError(labels.failed);
      setBusy(false);
      submitting.current = false;
    }
  }

  if (state === "loading") return <p className="text-sm text-zinc-500">{loadingLabel}</p>;
  if (state === "ready") return <>{children}</>;

  return (
    <section className="card flex flex-col gap-3 p-5" data-testid="edit-pin-page-gate">
      <h2 className="text-lg font-semibold text-zinc-50">{labels.title}</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submitPin(pin);
        }}
        className="flex max-w-sm flex-col gap-3"
      >
        <PinDigitsInput
          value={pin}
          onChange={(next) => {
            setPin(next);
            setError("");
            if (isCompleteEditPin(next)) void submitPin(next);
          }}
          label={labels.pinLabel}
          autoFocus
          disabled={busy}
          data-testid="edit-pin-page-input"
        />
        {error ? (
          <p role="alert" className="text-sm text-red-400">
            {error}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={busy || !isCompleteEditPin(pin)}
          className="self-start rounded-md border border-cyan-400/50 bg-cyan-400/10 px-3 py-1.5 text-sm font-medium text-cyan-100 hover:border-cyan-300 disabled:opacity-50"
          data-testid="edit-pin-page-submit"
        >
          {busy ? labels.checking : labels.submit}
        </button>
      </form>
    </section>
  );
}
