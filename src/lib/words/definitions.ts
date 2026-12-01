import { z } from "zod";

type Fetch = typeof fetch;

export interface Meaning {
  partOfSpeech: string;
  definitions: { definition: string; example?: string }[];
}

export interface Definition {
  word: string;
  phonetic?: string;
  audioUrl?: string;
  meanings: Meaning[];
  source: "free-dictionary" | "datamuse";
  sourceUrl?: string;
}

const MAX_MEANINGS = 3;
const MAX_DEFS = 2;

const FreeDictionarySchema = z.array(
  z.object({
    word: z.string(),
    phonetic: z.string().optional(),
    phonetics: z
      .array(z.object({ text: z.string().optional(), audio: z.string().optional() }))
      .default([]),
    meanings: z.array(
      z.object({
        partOfSpeech: z.string(),
        definitions: z.array(z.object({ definition: z.string(), example: z.string().optional() })),
      }),
    ),
    sourceUrls: z.array(z.string()).default([]),
  }),
);

const DatamuseSchema = z.array(
  z.object({ word: z.string(), defs: z.array(z.string()).optional() }),
);

const DATAMUSE_POS: Record<string, string> = {
  n: "noun",
  v: "verb",
  adj: "adjective",
  adv: "adverb",
};

async function fromFreeDictionary(word: string, f: Fetch, signal?: AbortSignal) {
  const res = await f(
    `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`,
    {
      signal,
    },
  );
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Free Dictionary responded ${res.status}`);
  const entries = FreeDictionarySchema.parse(await res.json());
  if (entries.length === 0) return null;

  // Merge entries (the API splits homographs) and group by part of speech.
  const byPos = new Map<string, Meaning["definitions"]>();
  for (const m of entries.flatMap((e) => e.meanings)) {
    const list = byPos.get(m.partOfSpeech) ?? [];
    list.push(...m.definitions.map(({ definition, example }) => ({ definition, example })));
    byPos.set(m.partOfSpeech, list);
  }
  const phonetics = entries.flatMap((e) => e.phonetics);
  const result: Definition = {
    word: entries[0]!.word,
    phonetic: entries.find((e) => e.phonetic)?.phonetic ?? phonetics.find((p) => p.text)?.text,
    audioUrl: phonetics.find((p) => p.audio?.startsWith("https://"))?.audio,
    meanings: [...byPos.entries()]
      // The part of speech with the most senses is usually the primary one ("solve": verb).
      .sort((a, b) => b[1].length - a[1].length)
      .slice(0, MAX_MEANINGS)
      .map(([partOfSpeech, defs]) => ({
        partOfSpeech,
        definitions: defs.slice(0, MAX_DEFS),
      })),
    source: "free-dictionary",
    sourceUrl: entries[0]!.sourceUrls[0],
  };
  return result.meanings.length > 0 ? result : null;
}

async function fromDatamuse(word: string, f: Fetch, signal?: AbortSignal) {
  const res = await f(`https://api.datamuse.com/words?sp=${encodeURIComponent(word)}&md=d&max=1`, {
    signal,
  });
  if (!res.ok) throw new Error(`Datamuse responded ${res.status}`);
  const [hit] = DatamuseSchema.parse(await res.json());
  if (!hit || hit.word !== word.toLowerCase() || !hit.defs?.length) return null;

  const byPos = new Map<string, Meaning["definitions"]>();
  for (const raw of hit.defs) {
    const [tag = "", text = ""] = raw.split("\t");
    const pos = DATAMUSE_POS[tag] ?? "other";
    const list = byPos.get(pos) ?? [];
    list.push({ definition: text.trim() });
    byPos.set(pos, list);
  }
  const result: Definition = {
    word: hit.word,
    meanings: [...byPos.entries()].slice(0, MAX_MEANINGS).map(([partOfSpeech, defs]) => ({
      partOfSpeech,
      definitions: defs.slice(0, MAX_DEFS),
    })),
    source: "datamuse",
  };
  return result;
}

/**
 * Looks a word up in the Free Dictionary API, falling back to Datamuse definitions
 * (WordNet/Wiktionary based) when the word is missing or the API is down.
 * Returns null when the sources answered but don't know the word; throws when no source
 * could be reached, so callers (and caches) can tell "unknown word" from "outage".
 */
export async function lookupDefinition(
  word: string,
  options: { fetch?: Fetch; signal?: AbortSignal } = {},
): Promise<Definition | null> {
  const f = options.fetch ?? globalThis.fetch.bind(globalThis);
  const normalised = word.trim().toLowerCase();
  let primaryError: unknown = null;
  try {
    const primary = await fromFreeDictionary(normalised, f, options.signal);
    if (primary) return primary;
  } catch (err) {
    // Free Dictionary is a volunteer service and is sometimes down; fall through.
    primaryError = err;
  }
  try {
    return await fromDatamuse(normalised, f, options.signal);
  } catch (err) {
    if (primaryError) throw new AggregateError([primaryError, err], "No dictionary reachable");
    return null;
  }
}
