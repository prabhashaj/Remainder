import { embedMany, embed } from "ai";
import { createAiGatewayProvider } from "./ai-gateway.server";
import { log } from "./logger.server";

function isMistralActive(): boolean {
  return Boolean(process.env["MISTRAL_API_KEY"]);
}

function isGeminiActive(): boolean {
  return !isMistralActive() && Boolean(process.env["GEMINI_API_KEY"] || process.env["GOOGLE_API_KEY"]);
}

/**
 * Returns the correct embedding model name and provider for the active AI provider.
 * Mirrors the same env-var priority as getAiModelName() / createAiGatewayProvider().
 */
function getEmbeddingModel() {
  // 1. Mistral AI (mistral-embed outputs 1024 dimensions, matching pgvector schema)
  if (isMistralActive()) {
    const provider = createAiGatewayProvider(process.env["MISTRAL_API_KEY"]);
    return provider.textEmbeddingModel("mistral-embed");
  }

  // 2. Gemini / Google AI
  if (isGeminiActive()) {
    const googleKey = process.env["GEMINI_API_KEY"] || process.env["GOOGLE_API_KEY"];
    const provider = createAiGatewayProvider(googleKey);
    return provider.textEmbeddingModel("gemini-embedding-001");
  }

  // 3. OpenAI (direct, not OpenRouter)
  if (process.env["OPENAI_API_KEY"] && !process.env["OPENROUTER_API_KEY"]) {
    const provider = createAiGatewayProvider(process.env["OPENAI_API_KEY"]);
    return provider.textEmbeddingModel("text-embedding-3-small");
  }

  // 4. OpenRouter
  if (process.env["OPENROUTER_API_KEY"]) {
    const provider = createAiGatewayProvider(process.env["OPENROUTER_API_KEY"]);
    return provider.textEmbeddingModel("text-embedding-3-small");
  }

  // 5. Custom AI Gateway or Lovable — best-effort OpenAI-compatible embedding
  if (process.env["AI_GATEWAY_BASE_URL"] || process.env["LOVABLE_API_KEY"]) {
    const provider = createAiGatewayProvider(
      process.env["AI_GATEWAY_API_KEY"] || process.env["LOVABLE_API_KEY"],
    );
    log("warn", "embedding_provider_fallback", {
      note: "Using text-embedding-3-small as fallback — verify your gateway supports OpenAI embedding API",
    });
    return provider.textEmbeddingModel("text-embedding-3-small");
  }

  throw new Error("No embedding provider configured (Groq does not support embeddings; configure MISTRAL_API_KEY or GEMINI_API_KEY).");
}

export async function generateEmbeddings(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];

  const model = getEmbeddingModel();
  const providerOptions = isGeminiActive() ? { google: { outputDimensionality: 1024 } } : undefined;

  try {
    const { embeddings } = await embedMany({
      model,
      values: texts,
      ...(providerOptions ? { providerOptions } : {}),
    });
    return embeddings;
  } catch (err) {
    log("error", "generate_embeddings_failed", {
      error: err instanceof Error ? err.message : String(err),
      provider: isMistralActive()
        ? "mistral"
        : isGeminiActive()
          ? "gemini"
          : process.env["OPENAI_API_KEY"]
            ? "openai"
            : process.env["OPENROUTER_API_KEY"]
              ? "openrouter"
              : "unknown",
    });
    throw new Error("Embedding generation failed");
  }
}

export async function generateEmbedding(text: string): Promise<number[]> {
  if (!text.trim()) return [];

  const model = getEmbeddingModel();
  const providerOptions = isGeminiActive() ? { google: { outputDimensionality: 1024 } } : undefined;

  try {
    const { embedding } = await embed({
      model,
      value: text,
      ...(providerOptions ? { providerOptions } : {}),
    });
    return embedding;
  } catch (err) {
    log("error", "generate_embedding_failed", {
      error: err instanceof Error ? err.message : String(err),
    });
    throw new Error("Embedding generation failed");
  }
}
