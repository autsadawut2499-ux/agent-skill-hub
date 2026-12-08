"use client";

import { useEffect, useRef, useState } from "react";
import {
  deleteSelection,
  fieldIsReadOnly,
  insertTextAtSelection,
  readClipboardText,
  resolveEditableField,
  selectedText,
  type EditableField,
} from "@/lib/ui/editable-target";

export type EditMenuLabels = {
  cut: string;
  copy: string;
  paste: string;
  selectAll: string;
};

type MenuState = {
  x: number;
  y: number;
  field: EditableField;
  canCut: boolean;
  canCopy: boolean;
  canPaste: boolean;
};

/**
 * Custom right-click Cut/Copy/Paste/Select all for inputs & textareas.
 * Needed in embedded browsers (e.g. Cursor Simple Browser) where the native
 * OS context menu is suppressed even though contextmenu events still fire.
 */
export function EditableContextMenu({ labels }: { labels: EditMenuLabels }) {
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [pasteError, setPasteError] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<MenuState | null>(null);

  useEffect(() => {
    menuRef.current = menu;
  }, [menu]);

  useEffect(() => {
    const onContextMenu = (event: MouseEvent) => {
      const field = resolveEditableField(event.target);
      if (!field) return;
      event.preventDefault();
      event.stopPropagation();
      field.focus();
      const selected = selectedText(field);
      const readOnly = fieldIsReadOnly(field);
      setPasteError(false);
      setMenu({
        x: event.clientX,
        y: event.clientY,
        field,
        canCut: Boolean(selected) && !readOnly,
        canCopy: Boolean(selected),
        canPaste: !readOnly,
      });
    };

    const onPointerDown = (event: PointerEvent) => {
      if (!menuRef.current) return;
      if (rootRef.current?.contains(event.target as Node)) return;
      setMenu(null);
      setPasteError(false);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenu(null);
        setPasteError(false);
      }
    };

    const onScroll = () => {
      setMenu(null);
      setPasteError(false);
    };

    document.addEventListener("contextmenu", onContextMenu, true);
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("contextmenu", onContextMenu, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, []);

  if (!menu) return null;

  const run = (action: () => void | Promise<void>, opts?: { keepOpenOnError?: boolean }) => {
    const { field } = menu;
    void (async () => {
      if (!field.isConnected) {
        setMenu(null);
        return;
      }
      field.focus();
      try {
        await action();
        if (!opts?.keepOpenOnError) {
          setMenu(null);
          setPasteError(false);
        }
      } catch {
        if (opts?.keepOpenOnError) setPasteError(true);
        else {
          setMenu(null);
          setPasteError(false);
        }
      }
    })();
  };

  const itemClass =
    "block w-full px-3 py-1.5 text-left text-sm text-zinc-100 hover:bg-cyan-400/15 disabled:cursor-default disabled:text-zinc-600";

  return (
    <div
      ref={rootRef}
      role="menu"
      aria-label={labels.paste}
      className="fixed z-[1000] min-w-[10rem] overflow-hidden rounded-md border border-zinc-600/80 bg-zinc-950/95 py-1 shadow-xl backdrop-blur"
      style={{ left: Math.min(menu.x, window.innerWidth - 180), top: Math.min(menu.y, window.innerHeight - 180) }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <button
        type="button"
        role="menuitem"
        disabled={!menu.canCut}
        className={itemClass}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() =>
          run(async () => {
            const text = selectedText(menu.field);
            if (!text) return;
            try {
              await navigator.clipboard.writeText(text);
            } catch {
              /* cut still removes local selection even if clipboard write fails */
            }
            deleteSelection(menu.field);
          })
        }
      >
        {labels.cut}
      </button>
      <button
        type="button"
        role="menuitem"
        disabled={!menu.canCopy}
        className={itemClass}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() =>
          run(async () => {
            const text = selectedText(menu.field);
            if (!text) return;
            await navigator.clipboard.writeText(text);
          })
        }
      >
        {labels.copy}
      </button>
      <button
        type="button"
        role="menuitem"
        disabled={!menu.canPaste}
        className={itemClass}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() =>
          run(
            async () => {
              // Prefer Clipboard API (works on user gesture in normal browsers).
              // If blocked (embedded preview / permission), keep menu open and hint Ctrl+V —
              // NativePasteBridge still applies the real paste event to React state.
              let text = "";
              try {
                text = await readClipboardText();
              } catch {
                throw new Error("clipboard_blocked");
              }
              if (!text) throw new Error("empty_clipboard");
              insertTextAtSelection(menu.field, text);
            },
            { keepOpenOnError: true },
          )
        }
      >
        {labels.paste}
      </button>
      <button
        type="button"
        role="menuitem"
        className={itemClass}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() =>
          run(() => {
            menu.field.select();
          })
        }
      >
        {labels.selectAll}
      </button>
      {pasteError && (
        <p className="border-t border-zinc-800 px-3 py-1.5 text-[11px] text-amber-300/90" role="status">
          Ctrl+V
        </p>
      )}
    </div>
  );
}
