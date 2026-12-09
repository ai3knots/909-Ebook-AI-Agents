import { ChatGoogleGenerativeAI } from '@langchain/google-genai';

/** Default Gemini model used across CRM agents, evaluators, and email intelligence. */
export const DEFAULT_GEMINI_MODEL =
  process.env.DEFAULT_GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';

/**
 * Resolves the configured Gemini API key from supported environment variable names.
 */
export function getGeminiApiKey(): string | undefined {
  const key =
    process.env.GEMINI_API ||
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY;
  return key?.trim() || undefined;
}

export interface CreateGeminiModelOptions {
  model?: string;
  temperature?: number;
  maxRetries?: number;
  apiKey?: string;
}

/**
 * Single centralized factory for LangChain ChatGoogleGenerativeAI instances.
 * Replaces 17 duplicated instantiations across agents, lib, and services.
 */
export function createGeminiModel(options: CreateGeminiModelOptions = {}): ChatGoogleGenerativeAI {
  const apiKey = options.apiKey ?? getGeminiApiKey();
  return new ChatGoogleGenerativeAI({
    apiKey,
    model: options.model || DEFAULT_GEMINI_MODEL,
    temperature: options.temperature ?? 0.1,
    ...(options.maxRetries !== undefined ? { maxRetries: options.maxRetries } : {}),
  });
}
