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
    for (const line of lines) if (line.trim()) onEvent(JSON.parse(line) as RunEvent);
  }
}
