/**
 * Extract and parse model chat JSON. Models often emit fences, prose, or
 * trailing commas that break JSON.parse — especially large ranked_smes arrays.
 */

/** Slice the first top-level `{ ... }` while respecting string escapes. */
export function extractJsonObject(text: string): string {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```[\s\S]*$/i, "")
    .trim();
  const start = cleaned.indexOf("{");
  if (start < 0) throw new SyntaxError("Model response did not contain a JSON object.");

  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < cleaned.length; i += 1) {
    const ch = cleaned[i]!;
    if (inString) {
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === "\\") {
        escaped = true;
        continue;
      }
      if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return cleaned.slice(start, i + 1);
    }
  }
  // Truncated stream: take from `{` and try to close open structures via repair.
  return cleaned.slice(start);
}

/** Fix common model JSON mistakes without inventing business data. */
export function repairModelJson(text: string): string {
  let out = text
    // Trailing commas before } or ]
    .replace(/,\s*([}\]])/g, "$1")
    // Smart / curly quotes → straight
    .replace(/[\u201C\u201D\u201E\u201F\u2033\u2036]/g, '"')
    .replace(/[\u2018\u2019\u201A\u201B\u2032\u2035]/g, "'");

  // Unescaped control chars inside strings break parse; neutralize common ones.
  out = rewriteJsonStrings(out, (raw) =>
    raw
      .replace(/\r\n/g, "\\n")
      .replace(/\n/g, "\\n")
      .replace(/\r/g, "\\n")
      .replace(/\t/g, "\\t"),
  );

  // If truncated mid-object/array, close open brackets (best-effort).
  out = closeOpenStructures(out);
  // Trailing commas can reappear after close — strip again.
  out = out.replace(/,\s*([}\]])/g, "$1");
  return out;
}

function rewriteJsonStrings(text: string, map: (inside: string) => string): string {
  let out = "";
  let inString = false;
  let escaped = false;
  let buf = "";
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (!inString) {
      if (ch === '"') {
        inString = true;
        buf = "";
        out += ch;
      } else out += ch;
      continue;
    }
    if (escaped) {
      buf += ch;
      escaped = false;
      continue;
    }
    if (ch === "\\") {
      buf += ch;
      escaped = true;
      continue;
    }
    if (ch === '"') {
      out += map(buf) + ch;
      inString = false;
      buf = "";
      continue;
    }
    buf += ch;
  }
  if (inString) out += map(buf);
  return out;
}

function closeOpenStructures(text: string): string {
  const stack: ("{" | "[")[] = [];
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (inString) {
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === "\\") {
        escaped = true;
        continue;
      }
      if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === "{" || ch === "[") stack.push(ch);
    else if (ch === "}" || ch === "]") stack.pop();
  }
  if (inString) {
    // Close a dangling string before adding brackets.
    text += '"';
  }
  // Drop a dangling trailing comma before closing.
  text = text.replace(/,\s*$/, "");
  while (stack.length) {
    const open = stack.pop();
    text += open === "{" ? "}" : "]";
  }
  return text;
}

export function parseModelJson(text: string): unknown {
  const extracted = extractJsonObject(text);
  try {
    return JSON.parse(extracted);
  } catch (first) {
    try {
      return JSON.parse(repairModelJson(extracted));
    } catch {
      throw first instanceof Error ? first : new SyntaxError(String(first));
    }
  }
}
