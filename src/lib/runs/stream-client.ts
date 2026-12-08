import type { RunEvent } from "./execute";

// Reads an NDJSON stream of RunEvents from /api/skills/*/run or /api/skills/test.
export async function readRunEvents(response: Response, onEvent: (event: RunEvent) => void): Promise<void> {
  if (!response.body) return;
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += value;
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        onEvent(JSON.parse(trimmed) as RunEvent);
      } catch {
        // Ignore a torn/partial NDJSON line; keep reading the stream.
      }
    }
  }
  if (buffer.trim()) {
    try {
      onEvent(JSON.parse(buffer.trim()) as RunEvent);
    } catch {
      /* incomplete trailing chunk */
    }
  }
}
