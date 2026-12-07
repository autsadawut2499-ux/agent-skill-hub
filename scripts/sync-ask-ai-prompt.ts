/**
 * Upsert the canonical Ask AI system prompt into site_settings.
 * Usage: npx tsx --conditions=react-server scripts/sync-ask-ai-prompt.ts
 */
import { config } from "dotenv";
config({ path: ".env.local" });
config({ path: ".env" });

async function main() {
  const { FALLBACK_ASK_AI_PROMPT, saveAskAiSystemPrompt, getAskAiSystemPrompt } = await import("../src/lib/site/ask-ai-prompt");
  const saved = await saveAskAiSystemPrompt(FALLBACK_ASK_AI_PROMPT);
  const read = await getAskAiSystemPrompt();
  console.log(JSON.stringify({ saved, source: read.source, chars: read.prompt.length, head: read.prompt.slice(0, 80) }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
