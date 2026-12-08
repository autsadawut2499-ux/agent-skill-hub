"use client";

import { useEffect, useId, useRef, type ClipboardEvent, type KeyboardEvent } from "react";
import { digitsOnlyPin } from "@/lib/skills/edit-pin-client";

const LENGTH = 6;

type Props = {
  value: string;
  onChange: (pin: string) => void;
  label: string;
  autoFocus?: boolean;
  disabled?: boolean;
  "data-testid"?: string;
};

function toSlots(value: string): string[] {
  const digits = digitsOnlyPin(value, LENGTH);
  return Array.from({ length: LENGTH }, (_, i) => digits[i] ?? "");
}

/** Six separate 0–9 boxes; advances on input, backspaces to previous, pastes a full PIN. */
export function PinDigitsInput({ value, onChange, label, autoFocus, disabled, "data-testid": testId }: Props) {
  const baseId = useId();
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const slots = toSlots(value);

  useEffect(() => {
    if (!autoFocus || disabled) return;
    refs.current[0]?.focus();
  }, [autoFocus, disabled]);

  function emit(next: string[]) {
    onChange(next.join("").slice(0, LENGTH));
  }

  function focusAt(index: number) {
    const el = refs.current[Math.max(0, Math.min(LENGTH - 1, index))];
    el?.focus();
    el?.select();
  }

  function setDigit(index: number, digit: string) {
    const next = [...slots];
    next[index] = digit;
    emit(next);
    if (digit && index < LENGTH - 1) focusAt(index + 1);
  }

  function onKeyDown(index: number, e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace") {
      e.preventDefault();
      if (slots[index]) {
        const next = [...slots];
        next[index] = "";
        emit(next);
        return;
      }
      if (index > 0) {
        const next = [...slots];
        next[index - 1] = "";
        emit(next);
        focusAt(index - 1);
      }
      return;
    }
    if (e.key === "ArrowLeft" && index > 0) {
      e.preventDefault();
      focusAt(index - 1);
      return;
    }
    if (e.key === "ArrowRight" && index < LENGTH - 1) {
      e.preventDefault();
      focusAt(index + 1);
      return;
    }
    if (/^\d$/.test(e.key)) {
      e.preventDefault();
      setDigit(index, e.key);
    }
  }

  function onPaste(index: number, e: ClipboardEvent<HTMLInputElement>) {
    e.preventDefault();
    const pasted = digitsOnlyPin(e.clipboardData.getData("text"), LENGTH);
    if (!pasted) return;
    const next = [...slots];
    for (let i = 0; i < pasted.length && index + i < LENGTH; i++) {
      next[index + i] = pasted[i]!;
    }
    emit(next);
    focusAt(Math.min(index + pasted.length, LENGTH - 1));
  }

  return (
    <div className="flex flex-col gap-1" data-testid={testId}>
      <span className="text-sm text-zinc-200">{label}</span>
      <div className="flex gap-2" role="group" aria-label={label}>
        {slots.map((digit, index) => (
          <input
            key={`${baseId}-${index}`}
            ref={(el) => {
              refs.current[index] = el;
            }}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete={index === 0 ? "one-time-code" : "off"}
            maxLength={1}
            value={digit}
            disabled={disabled}
            aria-label={`${label} ${index + 1}`}
            onChange={(e) => {
              const d = digitsOnlyPin(e.target.value, 1);
              setDigit(index, d);
            }}
            onKeyDown={(e) => onKeyDown(index, e)}
            onPaste={(e) => onPaste(index, e)}
            onFocus={(e) => e.currentTarget.select()}
            className="h-11 w-10 rounded-md border border-zinc-700 bg-zinc-900 text-center font-mono text-lg text-zinc-100 focus:border-cyan-400/60 focus:outline-none disabled:opacity-50"
            data-testid={testId ? `${testId}-${index}` : undefined}
          />
        ))}
      </div>
    </div>
  );
}
