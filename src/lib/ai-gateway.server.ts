import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createMistral } from "@ai-sdk/mistral";
import { createGroq } from "@ai-sdk/groq";

export function getAiApiKey(): string | undefined {
  return (
    process.env["GROQ_API_KEY"] ||
    process.env["MISTRAL_API_KEY"] ||
    process.env["GEMINI_API_KEY"] ||
    process.env["GOOGLE_API_KEY"] ||
    process.env["OPENAI_API_KEY"] ||
    process.env["OPENROUTER_API_KEY"] ||
    process.env["AI_GATEWAY_API_KEY"] ||
    process.env["LOVABLE_API_KEY"]
  );
}

export function getAiModelName(defaultModel = "openai/gpt-oss-120b"): string {
  if (process.env["GROQ_API_KEY"]) {
    return process.env["GROQ_MODEL"] || process.env["AI_MODEL"] || "openai/gpt-oss-120b";
  }
  if (process.env["MISTRAL_API_KEY"]) {
    return process.env["MISTRAL_MODEL"] || process.env["AI_MODEL"] || "mistral-medium-latest";
  }
  if (process.env["GEMINI_API_KEY"] || process.env["GOOGLE_API_KEY"]) {
    return process.env["GEMINI_MODEL"] || process.env["AI_MODEL"] || "gemini-3-flash-preview";
  }
  if (process.env["OPENAI_API_KEY"] && !process.env["OPENROUTER_API_KEY"]) {
    return process.env["OPENAI_MODEL"] || "gpt-4o-mini";
  }
  return process.env["AI_MODEL"] || defaultModel;
}

/**
 * Uses the flagship, largest reasoning model specifically for deep multi-agent research.
 */
export function getResearchModelName(): string {
  if (process.env["RESEARCH_MODEL"]) {
    return process.env["RESEARCH_MODEL"];
  }
  if (process.env["GROQ_API_KEY"]) {
    return process.env["GROQ_RESEARCH_MODEL"] || process.env["GROQ_MODEL"] || "openai/gpt-oss-120b";
  }
  if (process.env["MISTRAL_API_KEY"]) {
    return process.env["MISTRAL_RESEARCH_MODEL"] || process.env["MISTRAL_MODEL"] || "mistral-medium-latest";
  }
  if (process.env["GEMINI_API_KEY"] || process.env["GOOGLE_API_KEY"]) {
    return process.env["GEMINI_RESEARCH_MODEL"] || "gemini-3-flash-preview";
  }
  if (process.env["OPENAI_API_KEY"] && !process.env["OPENROUTER_API_KEY"]) {
    return process.env["OPENAI_RESEARCH_MODEL"] || "gpt-4o-mini";
  }
  return "openai/gpt-oss-120b";
}

/**
 * Provider-specific options to prevent excessive hidden reasoning latency on Gemini 2.5/3 models.
 */
export function getAiProviderOptions(
  modelName: string,
  mode: "fast" | "standard" | "research" = "standard",
) {
  const isGoogleActive =
    !process.env["GROQ_API_KEY"] &&
    !process.env["MISTRAL_API_KEY"] &&
    Boolean(process.env["GEMINI_API_KEY"] || process.env["GOOGLE_API_KEY"]);

  if (!isGoogleActive || !modelName.toLowerCase().startsWith("gemini-")) {
    return undefined;
  }

  if (modelName.toLowerCase().startsWith("gemini-3")) {
    const thinkingLevel =
      mode === "fast" ? "minimal" : mode === "research" ? "medium" : "low";
    return { google: { thinkingConfig: { thinkingLevel } } };
  }

  if (modelName.toLowerCase().startsWith("gemini-2.5-flash")) {
    const thinkingBudget = mode === "fast" ? 0 : mode === "research" ? 4096 : 1024;
    return { google: { thinkingConfig: { thinkingBudget } } };
  }

  return undefined;
}

/**
 * Execute an AI function with exponential backoff on 429 Rate Limit errors.
 */
export async function withAiRateLimitRetry<T>(
  fn: () => Promise<T>,
  options: { maxRetries?: number; initialDelayMs?: number; label?: string } = {},
): Promise<T> {
  const maxRetries = options.maxRetries ?? 3;
  let delayMs = options.initialDelayMs ?? 1500;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      const lowerMsg = errMsg.toLowerCase();
      const isRetryable =
        lowerMsg.includes("rate limit") ||
        lowerMsg.includes("429") ||
        lowerMsg.includes("quota") ||
        lowerMsg.includes("too many requests") ||
        lowerMsg.includes("resource_exhausted") ||
        lowerMsg.includes("503") ||
        lowerMsg.includes("502") ||
        lowerMsg.includes("504") ||
        lowerMsg.includes("unavailable") ||
        lowerMsg.includes("high demand") ||
        lowerMsg.includes("overloaded");

      if (isRetryable && attempt < maxRetries) {
        console.warn(
          `[AI Gateway] ${options.label ?? "Call"} transient error (attempt ${attempt}/${maxRetries}). Waiting ${delayMs}ms before retry...`,
        );
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        delayMs *= 2; // exponential backoff
        continue;
      }
      throw err;
    }
  }

  return fn();
}

export function createAiGatewayProvider(apiKey?: string) {
  const key = apiKey || getAiApiKey();
  if (!key) {
    throw new Error(
      "No AI API key configured. Please set GROQ_API_KEY, MISTRAL_API_KEY, GEMINI_API_KEY, OPENAI_API_KEY, OPENROUTER_API_KEY, or AI_GATEWAY_API_KEY in your .env file.",
    );
  }

  // 1. Groq
  if (
    (process.env["GROQ_API_KEY"] && (!apiKey || key === process.env["GROQ_API_KEY"])) ||
    key.startsWith("gsk_")
  ) {
    return createGroq({
      apiKey: key,
    });
  }

  // 2. Mistral AI
  if (
    (process.env["MISTRAL_API_KEY"] && (!apiKey || key === process.env["MISTRAL_API_KEY"])) ||
    key.startsWith("mstrl_")
  ) {
    return createMistral({
      apiKey: key,
    });
  }

  // 3. Gemini / Google AI
  if (
    ((process.env["GEMINI_API_KEY"] || process.env["GOOGLE_API_KEY"]) &&
      (!apiKey ||
        key === process.env["GEMINI_API_KEY"] ||
        key === process.env["GOOGLE_API_KEY"])) ||
    key.startsWith("AIza") ||
    key.startsWith("AQ.")
  ) {
    return createGoogleGenerativeAI({
      apiKey: key,
    });
  }

  // 2. OpenRouter
  if (process.env["OPENROUTER_API_KEY"] || key === process.env["OPENROUTER_API_KEY"]) {
    return createOpenAICompatible({
      name: "openrouter",
      baseURL: "https://openrouter.ai/api/v1",
      headers: {
        Authorization: `Bearer ${key}`,
      },
    });
  }

  // 3. Custom AI Gateway
  if (process.env["AI_GATEWAY_BASE_URL"]) {
    return createOpenAICompatible({
      name: "custom-gateway",
      baseURL: process.env["AI_GATEWAY_BASE_URL"],
      headers: {
        Authorization: `Bearer ${key}`,
      },
    });
  }

  // 4. Lovable AI Gateway (Fallback if key provided)
  if (process.env["LOVABLE_API_KEY"] && key === process.env["LOVABLE_API_KEY"]) {
    return createOpenAICompatible({
      name: "lovable",
      baseURL: "https://ai.gateway.lovable.dev/v1",
      headers: {
        "Lovable-API-Key": key,
        "X-Lovable-AIG-SDK": "vercel-ai-sdk",
      },
    });
  }

  // 5. Default OpenAI
  return createOpenAICompatible({
    name: "openai",
    baseURL: process.env["OPENAI_BASE_URL"] || "https://api.openai.com/v1",
    headers: {
      Authorization: `Bearer ${key}`,
    },
  });
}
