/** Catalog of AI providers for create / test / run (OpenAI-compatible chat completions). */

export type CreatorProvider = {
  id: string;
  /** Default English brand label; UI may override via i18n. */
  label: string;
  /** Suggested model id applied when the provider is selected. */
  model: string;
  /** Fixed OpenAI-compatible base URL; omit for Custom. */
  baseUrl?: string;
  custom?: boolean;
};

export const CREATOR_PROVIDERS: readonly CreatorProvider[] = [
  { id: "gemini", label: "Google Gemini", model: "gemini-3-flash-preview", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai" },
  { id: "openai", label: "OpenAI", model: "gpt-4o-mini", baseUrl: "https://api.openai.com/v1" },
  { id: "anthropic", label: "Anthropic (Claude)", model: "claude-sonnet-4-5", baseUrl: "https://api.anthropic.com/v1" },
  { id: "deepseek", label: "DeepSeek", model: "deepseek-chat", baseUrl: "https://api.deepseek.com" },
  { id: "xai", label: "xAI (Grok)", model: "grok-2-latest", baseUrl: "https://api.x.ai/v1" },
  { id: "mistral", label: "Mistral AI", model: "mistral-small-latest", baseUrl: "https://api.mistral.ai/v1" },
  { id: "cohere", label: "Cohere", model: "command-r-plus", baseUrl: "https://api.cohere.ai/compatibility/v1" },
  { id: "meta", label: "Meta (Llama)", model: "Llama-3.3-70B-Instruct", baseUrl: "https://api.llama.com/compat/v1" },
  { id: "openrouter", label: "OpenRouter", model: "openai/gpt-4o-mini", baseUrl: "https://openrouter.ai/api/v1" },
  { id: "groq", label: "Groq", model: "llama-3.3-70b-versatile", baseUrl: "https://api.groq.com/openai/v1" },
  { id: "together", label: "Together AI", model: "meta-llama/Llama-3.3-70B-Instruct-Turbo", baseUrl: "https://api.together.xyz/v1" },
  { id: "fireworks", label: "Fireworks AI", model: "accounts/fireworks/models/llama-v3p3-70b-instruct", baseUrl: "https://api.fireworks.ai/inference/v1" },
  { id: "perplexity", label: "Perplexity", model: "sonar", baseUrl: "https://api.perplexity.ai" },
  { id: "huggingface", label: "Hugging Face", model: "Qwen/Qwen2.5-7B-Instruct", baseUrl: "https://router.huggingface.co/v1" },
  { id: "replicate", label: "Replicate", model: "openai/gpt-4o-mini", baseUrl: "https://openai-proxy.replicate.com/v1" },
  { id: "vertex", label: "Google Vertex AI", model: "google/gemini-2.0-flash-001", baseUrl: "https://us-central1-aiplatform.googleapis.com/v1/projects/PROJECT/locations/us-central1/endpoints/openapi" },
  { id: "bedrock", label: "Amazon Bedrock", model: "anthropic.claude-3-5-sonnet-20241022-v2:0", baseUrl: "https://bedrock-runtime.us-east-1.amazonaws.com/openai/v1" },
  { id: "azure", label: "Azure OpenAI", model: "gpt-4o-mini", baseUrl: "https://YOUR_RESOURCE.openai.azure.com/openai/v1" },
  { id: "custom", label: "Custom (OpenAI-Compatible)", model: "gpt-4o-mini", custom: true },
] as const;

export const DEFAULT_CREATOR_PROVIDER = CREATOR_PROVIDERS[0]!;

export const CREATOR_PROVIDER_IDS = CREATOR_PROVIDERS.map((p) => p.id) as [string, ...string[]];

export function findCreatorProvider(id: string): CreatorProvider | undefined {
  return CREATOR_PROVIDERS.find((p) => p.id === id);
}

export function isCustomProvider(id: string): boolean {
  return findCreatorProvider(id)?.custom === true;
}

/** Built-in base URLs keyed by provider id (excludes Custom). */
export const PROVIDER_BASE_URLS: Record<string, string> = Object.fromEntries(
  CREATOR_PROVIDERS.filter((p) => p.baseUrl).map((p) => [p.id, p.baseUrl!]),
);
