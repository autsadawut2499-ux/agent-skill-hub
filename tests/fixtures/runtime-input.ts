/** Parse uploaded runtime data files into text + structured object (never invents content). */
export function parseRuntimeFileContent(filename: string, text: string): { inputText: string; inputData: Record<string, unknown> } {
  const inputText = text.replace(/^\uFEFF/, "");
  const lower = filename.toLowerCase();

  if (lower.endsWith(".json")) {
    const parsed: unknown = JSON.parse(inputText);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return { inputText, inputData: parsed as Record<string, unknown> };
    }
    return { inputText, inputData: { value: parsed as unknown } };
  }

  if (lower.endsWith(".csv")) {
    return { inputText, inputData: { rows: parseCsv(inputText) } };
  }

  // .txt and anything else: keep raw text
  return { inputText, inputData: { text: inputText } };
}

/** Prefer structured runtime data; fall back to wrapping raw text. */
export function runtimeExecutionInput(inputText: string, inputData: Record<string, unknown>): Record<string, unknown> {
  if (inputData && Object.keys(inputData).length > 0) return inputData;
  const text = inputText.trim();
  if (!text) return {};
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
    return { value: parsed as unknown };
  } catch {
    return { text };
  }
}

function parseCsv(text: string): Record<string, string>[] {
  const lines = text.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (!lines.length) return [];
  const headers = splitCsvLine(lines[0]!).map((h) => h.trim() || "column");
  return lines.slice(1).map((line) => {
    const cells = splitCsvLine(line);
    const row: Record<string, string> = {};
    headers.forEach((header, i) => {
      row[header] = cells[i] ?? "";
    });
    return row;
  });
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (ch === "," && !inQuotes) {
      out.push(cur);
      cur = "";
      continue;
    }
    cur += ch;
  }
  out.push(cur);
  return out;
}
