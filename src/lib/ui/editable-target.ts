export type EditableField = HTMLInputElement | HTMLTextAreaElement;

/** Resolve a focused/clickable native text field (excludes buttons, checkboxes, etc.). */
export function resolveEditableField(raw: EventTarget | null): EditableField | null {
  if (!(raw instanceof Element)) return null;
  const field = raw.closest("input, textarea");
  if (field instanceof HTMLTextAreaElement) return field.disabled ? null : field;
  if (field instanceof HTMLInputElement) {
    if (field.disabled) return null;
    const type = (field.type || "text").toLowerCase();
    if (["button", "submit", "reset", "checkbox", "radio", "file", "image", "range", "color", "hidden"].includes(type)) {
      return null;
    }
    return field;
  }
  return null;
}

export function fieldIsReadOnly(field: EditableField): boolean {
  return Boolean(field.readOnly);
}

function setNativeValue(field: EditableField, value: string) {
  const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, "value");
  if (descriptor?.set) descriptor.set.call(field, value);
  else field.value = value;
}

type TrackedField = EditableField & { _valueTracker?: { getValue?: () => string; setValue: (value: string) => void } };

/** Notify React controlled inputs that the DOM value changed. */
function notifyReactInput(field: EditableField, previousValue: string, data: string | null, inputType: string) {
  const tracked = field as TrackedField;
  if (tracked._valueTracker) {
    tracked._valueTracker.setValue(previousValue);
  }
  field.dispatchEvent(
    new InputEvent("input", { bubbles: true, composed: true, data, inputType }),
  );
  field.dispatchEvent(new Event("change", { bubbles: true }));
}

/** Insert text at the caret/selection and notify React controlled inputs. */
export function insertTextAtSelection(field: EditableField, text: string) {
  if (fieldIsReadOnly(field) || field.disabled) return;
  field.focus();

  const previousValue = field.value;
  let start = field.selectionStart;
  let end = field.selectionEnd;
  if (start == null || end == null) {
    start = previousValue.length;
    end = previousValue.length;
  }

  const next = previousValue.slice(0, start) + text + previousValue.slice(end);
  setNativeValue(field, next);
  const caret = start + text.length;
  try {
    field.setSelectionRange(caret, caret);
  } catch {
    /* some input types may reject selection */
  }
  notifyReactInput(field, previousValue, text, "insertFromPaste");
}

export function deleteSelection(field: EditableField) {
  if (fieldIsReadOnly(field) || field.disabled) return;
  const start = field.selectionStart ?? 0;
  const end = field.selectionEnd ?? 0;
  if (start === end) return;
  field.focus();
  const previousValue = field.value;
  const next = previousValue.slice(0, start) + previousValue.slice(end);
  setNativeValue(field, next);
  try {
    field.setSelectionRange(start, start);
  } catch {
    /* ignore */
  }
  notifyReactInput(field, previousValue, null, "deleteContent");
}

export function selectedText(field: EditableField): string {
  const start = field.selectionStart ?? 0;
  const end = field.selectionEnd ?? 0;
  return field.value.slice(start, end);
}

export async function readClipboardText(): Promise<string> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.readText) {
    return await navigator.clipboard.readText();
  }
  throw new Error("clipboard_unavailable");
}
