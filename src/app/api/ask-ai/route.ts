import type { NextRequest } from "next/server";
import { z } from "zod";
import { locales } from "@/i18n/config";
import { allowRun } from "@/lib/runs/rate-limit";
import { fetchWithRetry } from "@/lib/runs/provider";
import { systemAiConfig } from "@/lib/review/system-ai";
import { getAskAiSystemPrompt } from "@/lib/site/ask-ai-prompt";

const bodySchema = z.object({
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(4000) }))
    .min(1)
    .max(30)
    .refine((m) => m.at(-1)?.role === "user", "last message must be user"),
  locale: z.enum(locales).default("th"),
});

type AskEvent =
  | { type: "start"; source: "database" | "fallback" }
  | { type: "delta"; text: string }
  | { type: "result"; text: string }
  | { type: "error"; message: string };

/**
 * Site-wide Ask AI helper (creator form guidance). Uses SYSTEM_AI_* and a DB-backed system prompt.
 */
export async function POST(request: NextRequest) {
  const client = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!allowRun(`${client}:ask-ai`, 40)) return Response.json({ error: "rate_limited" }, { status: 429 });

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await request.json());
  } catch {
    return Response.json({ error: "invalid_body" }, { status: 400 });
  }

  const ai = systemAiConfig();
  if (!ai) {
    return Response.json({ error: "system_ai_required" }, { status: 503 });
  }

  const { prompt, source } = await getAskAiSystemPrompt();
  const localeLine =
    body.locale === "en"
      ? "Reply in English unless the user writes in Thai."
      : "ตอบเป็นภาษาไทย เว้นแต่ผู้ใช้ถามเป็นภาษาอังกฤษ";

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: AskEvent) => controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      send({ type: "start", source });
      try {
        const response = await fetchWithRetry(fetch, `${ai.baseUrl}/chat/completions`, {
          method: "POST",
          headers: { Authorization: `Bearer ${ai.apiKey}`, "Content-Type": "application/json" },
          signal: request.signal,
          body: JSON.stringify({
            model: ai.model,
            temperature: 0.3,
            stream: true,
            messages: [
              { role: "system", content: `${prompt}\n\n${localeLine}` },
              ...body.messages.map((m) => ({ role: m.role, content: m.content })),
            ],
          }),
        });
        if (!response.ok) {
          send({ type: "error", message: `HTTP ${response.status}` });
          controller.close();
          return;
        }
        if (!response.body) {
          send({ type: "error", message: "empty_stream" });
          controller.close();
          return;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let full = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data:")) continue;
            const data = trimmed.slice(5).trim();
            if (data === "[DONE]") continue;
            try {
              const json = JSON.parse(data) as { choices?: { delta?: { content?: string } }[] };
              const piece = json.choices?.[0]?.delta?.content ?? "";
              if (piece) {
                full += piece;
                send({ type: "delta", text: piece });
              }
            } catch {
              /* ignore malformed SSE chunk */
            }
          }
        }
        send({ type: "result", text: full.trim() || "(empty)" });
      } catch (error) {
        if ((error as Error).name === "AbortError") {
          send({ type: "error", message: "cancelled" });
        } else {
          send({ type: "error", message: error instanceof Error ? error.message : "ask_ai_failed" });
        }
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Prompt-Source": source,
    },
  });
}
