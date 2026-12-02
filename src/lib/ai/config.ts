import { GeminiProvider, GroqProvider } from "./providers";
import type { HelpProvider } from "./types";

/**
 * Defaults are cheap, fast models on the providers' free tiers. Free model line-ups change
 * often, so both can be overridden without a code change (GEMINI_MODEL, GROQ_MODEL).
 */
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
export const DEFAULT_GROQ_MODEL = "openai/gpt-oss-20b";
/** Uncached AI generations allowed per day across all players (free-tier protection). */
export const DEFAULT_AI_DAILY_BUDGET = 200;

type Env = Record<string, string | undefined>;

/** AI providers in fallback order, from whichever keys are configured. */
export function aiProvidersFromEnv(env: Env = process.env, f?: typeof fetch): HelpProvider[] {
  const providers: HelpProvider[] = [];
  const geminiKey = env.GEMINI_API_KEY || env.GOOGLE_GENERATIVE_AI_API_KEY;
  if (geminiKey) {
    providers.push(
      new GeminiProvider({
        apiKey: geminiKey,
        model: env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL,
        fetch: f,
      }),
    );
  }
  if (env.GROQ_API_KEY) {
    providers.push(
      new GroqProvider({
        apiKey: env.GROQ_API_KEY,
        model: env.GROQ_MODEL || DEFAULT_GROQ_MODEL,
        fetch: f,
      }),
    );
  }
  return providers;
}

export function aiDailyBudget(env: Env = process.env): number {
  const raw = env.AI_DAILY_BUDGET?.trim();
  if (!raw) return DEFAULT_AI_DAILY_BUDGET;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : DEFAULT_AI_DAILY_BUDGET;
}
