"use client";

import { useEffect } from "react";
import { fieldIsReadOnly, insertTextAtSelection, resolveEditableField } from "@/lib/ui/editable-target";

/**
 * Makes keyboard / menu paste reliable in React controlled inputs/textareas.
 * Uses the paste event's clipboardData (no clipboard permission prompt).
 * Does not suppress the context menu — EditableContextMenu owns right-click UX.
 */
export function NativePasteBridge() {
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const field = resolveEditableField(event.target);
      if (!field || fieldIsReadOnly(field)) return;
      const text = event.clipboardData?.getData("text/plain");
      if (text == null || text === "") return;
      // Replace native insertion so React controlled state stays in sync.
      event.preventDefault();
      insertTextAtSelection(field, text);
    };

    document.addEventListener("paste", onPaste, true);
    return () => document.removeEventListener("paste", onPaste, true);
  }, []);

  return null;
}
