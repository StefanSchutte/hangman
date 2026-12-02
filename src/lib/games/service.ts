import {
  DIFFICULTY_CONFIG,
  createGame,
  getStatus,
  guessLetter,
  scoreGame,
  solve,
  takeHint,
  toPublicView,
  type GuessOutcome,
} from "@/lib/engine";
import type { WordService } from "@/lib/words/service";
import { mutateGame, type GameStore, type StoredGame } from "./store";
import type { GameDTO, GameSettings, Hint, HintResponse, MoveResponse } from "./types";

export type GameErrorCode = "not_found" | "conflict";

export class GameError extends Error {
  constructor(
    readonly code: GameErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "GameError";
  }
}

export interface GameServiceDeps {
  store: GameStore;
  words: Pick<WordService, "getWord">;
  now?: () => number;
  newId?: () => string;
}

/** The only view of a game that leaves the server. */
export function toDTO(game: StoredGame): GameDTO {
  const view = toPublicView(game.state);
  const over = view.status !== "playing";
  return {
    id: game.id,
    settings: game.settings,
    view,
    category: game.revealedCategory || over ? game.entry.category : null,
    freeHints: DIFFICULTY_CONFIG[game.settings.difficulty].freeHints,
    result: over
      ? {
          word: game.state.word,
          score: scoreGame(game.state),
          cefr: game.entry.cefr,
          wordSource: game.entry.source,
        }
      : null,
  };
}

/**
 * Server-authoritative Hangman. The browser only ever sends moves and receives
 * PublicGameView snapshots; the word, timing and score live here.
 */
export class GameService {
  private readonly store: GameStore;
  private readonly words: GameServiceDeps["words"];
  private readonly now: () => number;
  private readonly newId: () => string;

  constructor(deps: GameServiceDeps) {
    this.store = deps.store;
    this.words = deps.words;
    this.now = deps.now ?? Date.now;
    this.newId = deps.newId ?? (() => crypto.randomUUID());
  }

  async start(playerId: string, settings: GameSettings): Promise<GameDTO> {
    const exclude = await this.store.recentWords(playerId);
    const { source, ...request } = settings;
    const entry = await this.words.getWord({ ...request, exclude }, source);
    const game: StoredGame = {
      id: this.newId(),
      playerId,
      version: 1,
      settings,
      entry,
      state: createGame(entry.word, settings.difficulty, { now: this.now() }),
      revealedCategory: false,
    };
    await this.store.create(game);
    await this.store.pushRecent(playerId, entry.word);
    return toDTO(game);
  }

  async get(playerId: string, gameId: string): Promise<GameDTO> {
    return toDTO(await this.owned(playerId, gameId));
  }

  async guess(playerId: string, gameId: string, letter: string): Promise<MoveResponse> {
    await this.owned(playerId, gameId);
    let outcome: GuessOutcome = "invalid";
    const result = await mutateGame(this.store, gameId, (g) => {
      const r = guessLetter(g.state, letter, this.now());
      outcome = r.outcome;
      return r.state === g.state ? null : { ...g, state: r.state };
    });
    if (!result) throw notFound();
    return { game: toDTO(result.after), outcome };
  }

  async solve(playerId: string, gameId: string, attempt: string): Promise<MoveResponse> {
    await this.owned(playerId, gameId);
    let outcome: GuessOutcome = "invalid";
    const result = await mutateGame(this.store, gameId, (g) => {
      const r = solve(g.state, attempt, this.now());
      outcome = r.outcome;
      return r.state === g.state ? null : { ...g, state: r.state };
    });
    if (!result) throw notFound();
    return { game: toDTO(result.after), outcome };
  }

  /**
   * First hint reveals the category; later hints reveal the first missing letter.
   * (AI-written clues replace the letter hints in a later phase.)
   */
  async hint(playerId: string, gameId: string): Promise<HintResponse> {
    await this.owned(playerId, gameId);
    let hint: Hint | null = null;
    const result = await mutateGame(this.store, gameId, (g) => {
      hint = null;
      if (getStatus(g.state) !== "playing") return null;
      const state = takeHint(g.state);
      if (!g.revealedCategory) {
        hint = { kind: "category", category: g.entry.category };
        return { ...g, state, revealedCategory: true };
      }
      const missing = [...g.state.word].find(
        (c) => /[A-Z]/.test(c) && !g.state.guessed.includes(c),
      );
      if (!missing) return null;
      hint = { kind: "letter", letter: missing };
      return { ...g, state: guessLetter(state, missing, this.now()).state };
    });
    if (!result) throw notFound();
    return { game: toDTO(result.after), hint };
  }

  /** Games are private to the player who started them; others get a plain 404. */
  private async owned(playerId: string, gameId: string): Promise<StoredGame> {
    const game = await this.store.get(gameId);
    if (!game || game.playerId !== playerId) throw notFound();
    return game;
  }
}

function notFound() {
  return new GameError("not_found", "Game not found");
}
