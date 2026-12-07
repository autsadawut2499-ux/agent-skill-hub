import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("Ask AI prompt fallback", () => {
  it("exports a non-empty Thai fallback that mentions Service Connector rules", async () => {
    const { FALLBACK_ASK_AI_PROMPT, ASK_AI_PROMPT_KEY } = await import("../src/lib/site/ask-ai-prompt");
    assert.equal(ASK_AI_PROMPT_KEY, "ask_ai_system_prompt");
    assert.ok(FALLBACK_ASK_AI_PROMPT.includes("Ask AI"));
    assert.ok(FALLBACK_ASK_AI_PROMPT.includes("Dechasawat Group"));
    assert.ok(FALLBACK_ASK_AI_PROMPT.includes("Service Connectors"));
    assert.ok(FALLBACK_ASK_AI_PROMPT.includes("ห้ามแต่งข้อมูลสมมติ"));
    assert.ok(FALLBACK_ASK_AI_PROMPT.includes("เว้นว่าง"));
  });

  it("returns fallback when DATABASE_URL is unset", async () => {
    const previous = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    try {
      // Re-import path still uses module cache; call getAskAiSystemPrompt which checks isDbConfigured().
      const { getAskAiSystemPrompt, FALLBACK_ASK_AI_PROMPT } = await import("../src/lib/site/ask-ai-prompt");
      const result = await getAskAiSystemPrompt();
      assert.equal(result.source, "fallback");
      assert.equal(result.prompt, FALLBACK_ASK_AI_PROMPT);
    } finally {
      if (previous !== undefined) process.env.DATABASE_URL = previous;
    }
  });
});
