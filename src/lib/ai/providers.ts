import type { Definition } from "@/lib/words/definitions";
import { SYSTEM_PROMPT, maskTarget, parseHelp, userPrompt } from "./prompt";
import { BLANK, type HelpContext, type HelpProvider, type WordHelp } from "./types";

type Fetch = typeof fetch;

export class AiHttpError extends Error {
  constructor(
    readonly provider: string,
    readonly status: number,
  ) {
    super(`${provider} responded ${status}`);
    this.name = "AiHttpError";
  }
}

interface AiOptions {
  apiKey: string;
  model: string;
  fetch?: Fetch;
}

/**
 * Google Gemini (free tier via AI Studio). Uses only long-standing generateContent fields
 * and asks for JSON in the prompt, so a change to optional API features can't break it.
 */
export class GeminiProvider implements HelpProvider {
  readonly id = "gemini";
  private readonly fetch: Fetch;

  constructor(private readonly options: AiOptions) {
    this.fetch = options.fetch ?? fetch;
  }

  async generate(ctx: HelpContext, { signal }: { signal?: AbortSignal } = {}) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      this.options.model,
    )}:generateContent`;
    const res = await this.fetch(url, {
      method: "POST",
      signal,
      headers: { "content-type": "application/json", "x-goog-api-key": this.options.apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{ role: "user", parts: [{ text: userPrompt(ctx) }] }],
        generationConfig: { temperature: 0.7, maxOutputTokens: 600 },
      }),
    });
    if (!res.ok) throw new AiHttpError(this.id, res.status);
    const body = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const text = body.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    return parseHelp(text, ctx, this.id);
  }
}

/** Groq (free tier), via its OpenAI-compatible chat completions endpoint. */
export class GroqProvider implements HelpProvider {
  readonly id = "groq";
  private readonly fetch: Fetch;

  constructor(private readonly options: AiOptions) {
    this.fetch = options.fetch ?? fetch;
  }

  async generate(ctx: HelpContext, { signal }: { signal?: AbortSignal } = {}) {
    const res = await this.fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      signal,
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${this.options.apiKey}`,
      },
      body: JSON.stringify({
        model: this.options.model,
        temperature: 0.7,
        max_tokens: 600,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: userPrompt(ctx) },
        ],
      }),
    });
    if (!res.ok) throw new AiHttpError(this.id, res.status);
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    return parseHelp(body.choices?.[0]?.message?.content ?? "", ctx, this.id);
  }
}

/**
 * Last resort when no AI is configured or every AI is down: build the same hints from the
 * dictionary entry (definition as the clue, the dictionary's example as the example).
 */
export class DictionaryHelpProvider implements HelpProvider {
  readonly id = "dictionary";

  constructor(private readonly lookup: (word: string) => Promise<Definition | null>) {}

  async generate(ctx: HelpContext): Promise<WordHelp> {
    const def = await this.lookup(ctx.word);
    const senses = def?.meanings.flatMap((m) =>
      m.definitions.map((d) => ({ ...d, partOfSpeech: m.partOfSpeech })),
    );
    const first = senses?.[0];
    if (!first) throw new Error(`No dictionary entry for "${ctx.word}"`);
    const clue = maskTarget(`${capitalise(first.partOfSpeech)}: ${first.definition}`, ctx.word);
    const exampleText = senses?.find((s) => s.example)?.example;
    const example = exampleText ? maskTarget(exampleText, ctx.word) : undefined;
    return {
      clue,
      example: example?.includes(BLANK) ? example : undefined,
      explanation: senses
        .slice(0, 2)
        .map((s) => `(${s.partOfSpeech}) ${s.definition}`)
        .join(" "),
      source: this.id,
    };
  }
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
