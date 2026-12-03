import {
  DIFFICULTY_CONFIG,
  createGame,
  expireIfDue,
  getStatus,
  guessLetter,
  scoreGame,
  solve,
  takeHint,
  toPublicView,
  type GuessOutcome,
} from "@/lib/engine";
import { BLANK, type HelpContext, type WordHelp } from "@/lib/ai/types";
import { guestProfileId } from "@/lib/players/service";
import type { FinishedGame } from "@/lib/players/progress";
import type { ProgressSummary } from "@/lib/players/types";
import type { WordService } from "@/lib/words/service";
import type { WordEntry } from "@/lib/words/types";
import {
  DAILY_DIFFICULTY,
  TIME_LIMIT_SECONDS,
  dailyDate,
  dailyNumber,
  survivalDifficulty,
} from "./modes";
import { duelId, duelRemainingSeconds, type Duel } from "./secrets";
import { mutateGame, type GameMeta, type GameStore, type StoredGame } from "./store";
import type {
  ExplainResponse,
  GameDTO,
  GameSettings,
  Hint,
  HintResponse,
  MoveResponse,
  StartRequest,
} from "./types";

export type GameErrorCode =
  "not_found" | "conflict" | "bad_request" | "invalid_duel" | "already_played" | "unavailable";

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
  /** The daily word for a UTC date (keyed by a server secret, see secrets.ts). */
  dailyWord: (date: string) => WordEntry;
  /** Opens a duel token; null when it is invalid, tampered with or expired. */
  openDuel: (token: string) => Duel | null;
  /** AI (or dictionary) clues and explanations; without it hints go straight to letters. */
  help?: (ctx: HelpContext) => Promise<WordHelp | null>;
  /**
   * Called once when a game ends (exactly one request sees the playing -> over transition,
   * thanks to compare-and-set). Records stats/XP for the given profile.
   */
  onFinish?: (game: StoredGame, profileId: string) => Promise<ProgressSummary | null>;
  now?: () => number;
  newId?: () => string;
}

/** The only view of a game that leaves the server. */
export function toDTO(game: StoredGame, now = Date.now()): GameDTO {
  const view = toPublicView(game.state, now);
  const over = view.status !== "playing";
  const score = scoreGame(game.state);
  const { run, daily, duel } = game.meta ?? {};
  const dto: GameDTO = {
    id: game.id,
    settings: game.settings,
    view,
    // A duel word has no category: the friend's clue takes its place.
    category: !duel && (game.revealedCategory || over) ? game.entry.category : null,
    freeHints: DIFFICULTY_CONFIG[game.settings.difficulty].freeHints,
    hints: game.hintsShown ?? [],
    result: over
      ? {
          word: game.state.word,
          score,
          cefr: game.entry.cefr,
          wordSource: game.entry.source,
        }
      : null,
  };
  if (run) {
    const won = view.status === "won";
    dto.survival = {
      streak: run.streak + (won ? 1 : 0),
      total: run.total + (won ? score.total : 0),
      over: view.status === "lost",
    };
  }
  if (daily) dto.daily = { date: daily.date, number: dailyNumber(daily.date) };
  if (duel) dto.duel = { clue: duel.clue, from: duel.from };
  return dto;
}

/**
 * Server-authoritative Hangman. The browser only ever sends moves and receives
 * PublicGameView snapshots; the word, timing and score live here.
 */
export class GameService {
  private readonly store: GameStore;
  private readonly words: GameServiceDeps["words"];
  private readonly dailyWord: GameServiceDeps["dailyWord"];
  private readonly openDuel: GameServiceDeps["openDuel"];
  private readonly help: GameServiceDeps["help"];
  private readonly onFinish: GameServiceDeps["onFinish"];
  private readonly now: () => number;
  private readonly newId: () => string;

  constructor(deps: GameServiceDeps) {
    this.store = deps.store;
    this.words = deps.words;
    this.dailyWord = deps.dailyWord;
    this.openDuel = deps.openDuel;
    this.help = deps.help;
    this.onFinish = deps.onFinish;
    this.now = deps.now ?? Date.now;
    this.newId = deps.newId ?? (() => crypto.randomUUID());
  }

  async start(playerId: string, req: StartRequest): Promise<GameDTO> {
    let game: StoredGame;
    switch (req.mode) {
      case "classic":
      case "timed":
        game = await this.startWithWord(playerId, {
          mode: req.mode,
          difficulty: req.difficulty,
          category: req.category,
          source: req.source ?? "curated",
        });
        break;
      case "survival":
        game = await this.startSurvival(playerId, req.source ?? "curated", req.continueFrom);
        break;
      case "daily":
        game = await this.startDaily(playerId);
        break;
      case "duel":
        game = await this.startDuel(playerId, req.token);
        break;
    }
    return toDTO(game, this.now());
  }

  async get(playerId: string, gameId: string, profileId?: string): Promise<GameDTO> {
    const game = await this.refresh(await this.owned(playerId, gameId), profileId);
    return toDTO(game, this.now());
  }

  async guess(
    playerId: string,
    gameId: string,
    letter: string,
    profileId?: string,
  ): Promise<MoveResponse> {
    await this.owned(playerId, gameId);
    let outcome: GuessOutcome = "invalid";
    const result = await mutateGame(this.store, gameId, (g) => {
      const r = guessLetter(g.state, letter, this.now());
      outcome = r.outcome;
      return r.state === g.state ? null : { ...g, state: r.state };
    });
    if (!result) throw notFound();
    const progress = await this.finished(result, playerId, profileId);
    return { game: toDTO(result.after, this.now()), outcome, progress };
  }

  async solve(
    playerId: string,
    gameId: string,
    attempt: string,
    profileId?: string,
  ): Promise<MoveResponse> {
    await this.owned(playerId, gameId);
    let outcome: GuessOutcome = "invalid";
    const result = await mutateGame(this.store, gameId, (g) => {
      const r = solve(g.state, attempt, this.now());
      outcome = r.outcome;
      return r.state === g.state ? null : { ...g, state: r.state };
    });
    if (!result) throw notFound();
    const progress = await this.finished(result, playerId, profileId);
    return { game: toDTO(result.after, this.now()), outcome, progress };
  }

  /**
   * Hints escalate: the category (skipped for duels, which have the friend's clue), then a
   * clue, then an example sentence with the word blanked out, then one missing letter per
   * hint. Clue and example come from AI, or the dictionary when AI is unavailable; if
   * neither has anything, that step is skipped for a letter.
   */
  async hint(playerId: string, gameId: string, profileId?: string): Promise<HintResponse> {
    const game = await this.owned(playerId, gameId);
    // The (possibly slow) AI call happens before the write, never inside it.
    const stage = nextHintStage(game);
    const help =
      (stage === "clue" || stage === "example") && getStatus(game.state) === "playing"
        ? await this.helpFor(game)
        : null;

    let hint: Hint | null = null;
    const result = await mutateGame(this.store, gameId, (g) => {
      hint = null;
      const now = this.now();
      const current = expireIfDue(g.state, now);
      if (current !== g.state) return { ...g, state: current }; // ran out of time
      if (getStatus(current) !== "playing") return null;
      const state = takeHint(current, now);
      const shown = g.hintsShown ?? [];

      // Re-check the stage on the latest copy: another request may have moved it on.
      const next = nextHintStage(g);
      if (next === "category") {
        hint = { kind: "category", category: g.entry.category };
        return { ...g, state, revealedCategory: true };
      }
      const text = next === "clue" ? help?.clue : next === "example" ? help?.example : undefined;
      if ((next === "clue" || next === "example") && text && help) {
        const shownHint = { kind: next, text, source: help.source };
        hint = shownHint;
        return { ...g, state, hintsShown: [...shown, shownHint] };
      }

      const missing = [...current.word].find(
        (c) => /[A-Z]/.test(c) && !current.guessed.includes(c),
      );
      if (!missing) return null;
      hint = { kind: "letter", letter: missing };
      return { ...g, state: guessLetter(state, missing, now).state };
    });
    if (!result) throw notFound();
    const progress = await this.finished(result, playerId, profileId);
    return { game: toDTO(result.after, this.now()), hint, progress };
  }

  /** "Teach me this word": only once the round is over, since it uses the word freely. */
  async explain(playerId: string, gameId: string, profileId?: string): Promise<ExplainResponse> {
    const game = await this.refresh(await this.owned(playerId, gameId), profileId);
    if (getStatus(game.state) === "playing") {
      throw new GameError("bad_request", "Finish the round first");
    }
    const help = await this.helpFor(game);
    if (!help) return { help: null };
    const word = game.state.word.toLowerCase();
    return {
      help: {
        explanation: help.explanation,
        example: help.example?.replaceAll(BLANK, word),
        source: help.source,
      },
    };
  }

  private async helpFor(game: StoredGame): Promise<WordHelp | null> {
    if (!this.help) return null;
    try {
      return await this.help({
        word: game.state.word.toLowerCase(),
        difficulty: game.settings.difficulty,
        category: game.meta?.duel ? undefined : game.entry.category,
        cefr: game.entry.cefr,
      });
    } catch {
      return null;
    }
  }

  // ---------------------------------------------------------------- modes

  private async startWithWord(
    playerId: string,
    settings: GameSettings,
    meta?: GameMeta,
  ): Promise<StoredGame> {
    const exclude = await this.store.recentWords(playerId);
    const entry = await this.words.getWord(
      { difficulty: settings.difficulty, category: settings.category, exclude },
      settings.source,
    );
    const game = this.build(playerId, settings, entry, meta);
    await this.store.create(game);
    await this.store.pushRecent(playerId, entry.word);
    return game;
  }

  /**
   * A run is a chain of games. Continuing needs a won survival game, and each game can be
   * continued only once (claimRef), so a run can't be forked to farm points.
   */
  private async startSurvival(
    playerId: string,
    source: GameSettings["source"],
    continueFrom?: string,
  ): Promise<StoredGame> {
    if (!continueFrom) {
      const runId = this.newId();
      return this.startWithWord(
        playerId,
        { mode: "survival", difficulty: survivalDifficulty(0), source },
        { run: { id: runId, streak: 0, total: 0 } },
      );
    }

    const prev = await this.owned(playerId, continueFrom);
    const run = prev.meta?.run;
    if (prev.settings.mode !== "survival" || !run) {
      throw new GameError("bad_request", "That game is not part of a survival run");
    }
    if (getStatus(prev.state) !== "won") {
      throw new GameError("bad_request", "A survival run only continues after a win");
    }
    const key = `next:${prev.id}`;
    const existing = await this.resumeRef(playerId, key);
    if (existing) return existing;

    const streak = run.streak + 1;
    const settings: GameSettings = {
      mode: "survival",
      difficulty: survivalDifficulty(streak),
      source: prev.settings.source,
    };
    const exclude = await this.store.recentWords(playerId);
    const entry = await this.words.getWord(
      { difficulty: settings.difficulty, exclude },
      settings.source,
    );
    const total = run.total + scoreGame(prev.state).total;
    const game = this.build(playerId, settings, entry, { run: { id: run.id, streak, total } });
    return this.createClaimed(playerId, key, game, true);
  }

  /** One attempt per player per day: a second start resumes (or shows) the same game. */
  private async startDaily(playerId: string): Promise<StoredGame> {
    const date = dailyDate(this.now());
    const key = `daily:${date}:${playerId}`;
    const existing = await this.resumeRef(playerId, key);
    if (existing) return this.refresh(existing);
    const settings: GameSettings = {
      mode: "daily",
      difficulty: DAILY_DIFFICULTY,
      source: "curated",
    };
    const game = this.build(playerId, settings, this.dailyWord(date), { daily: { date } });
    return this.createClaimed(playerId, key, game, true);
  }

  /**
   * Opening the same duel link again resumes that game, so a loss can't be retried. The
   * marker outlives the game record (it lasts as long as the link), so once the game itself
   * has expired the player is told they already played instead of getting a fresh attempt.
   */
  private async startDuel(playerId: string, token: string): Promise<StoredGame> {
    const duel = this.openDuel(token);
    if (!duel) throw new GameError("invalid_duel", "This duel link is invalid or has expired");
    const key = `duel:${duelId(token)}:${playerId}`;
    if (await this.store.getRef(key)) {
      const existing = await this.resumeRef(playerId, key);
      if (existing) return existing;
      throw new GameError("already_played", "You've already played this duel");
    }
    const entry: WordEntry = {
      word: duel.word.toLowerCase(),
      difficulty: duel.difficulty,
      category: "general",
      source: "duel",
    };
    const settings: GameSettings = { mode: "duel", difficulty: duel.difficulty, source: "curated" };
    const game = this.build(playerId, settings, entry, {
      duel: { clue: duel.clue, from: duel.from },
    });
    return this.createClaimed(playerId, key, game, false, duelRemainingSeconds(duel, this.now()));
  }

  // ---------------------------------------------------------------- helpers

  private build(
    playerId: string,
    settings: GameSettings,
    entry: WordEntry,
    meta?: GameMeta,
  ): StoredGame {
    const timeLimitMs =
      settings.mode === "timed" ? TIME_LIMIT_SECONDS[settings.difficulty] * 1000 : undefined;
    return {
      id: this.newId(),
      playerId,
      version: 1,
      settings,
      entry,
      state: createGame(entry.word, settings.difficulty, { now: this.now(), timeLimitMs }),
      revealedCategory: false,
      ...(meta ? { meta } : {}),
    };
  }

  /**
   * Stores the game, then claims `key` for it. If a concurrent request claimed the key first,
   * that request's game wins and ours is left to expire unused.
   */
  private async createClaimed(
    playerId: string,
    key: string,
    game: StoredGame,
    remember: boolean,
    refTtlSeconds?: number,
  ): Promise<StoredGame> {
    await this.store.create(game);
    const winner = await this.store.claimRef(key, game.id, refTtlSeconds);
    if (winner !== game.id) {
      const other = await this.resumeRef(playerId, key);
      if (!other) throw new GameError("conflict", "Please try again");
      return other;
    }
    if (remember) await this.store.pushRecent(playerId, game.entry.word);
    return game;
  }

  private async resumeRef(playerId: string, key: string): Promise<StoredGame | null> {
    const id = await this.store.getRef(key);
    if (!id) return null;
    const game = await this.store.get(id);
    return game && game.playerId === playerId ? game : null;
  }

  /** Persists a timeout that happened while nobody was making moves. */
  private async refresh(game: StoredGame, profileId?: string): Promise<StoredGame> {
    if (expireIfDue(game.state, this.now()) === game.state) return game;
    const result = await mutateGame(this.store, game.id, (g) => {
      const state = expireIfDue(g.state, this.now());
      return state === g.state ? null : { ...g, state };
    });
    if (result) await this.finished(result, game.playerId, profileId);
    return result?.after ?? game;
  }

  /** Records a game that this request just finished. Never fails the move itself. */
  private async finished(
    result: { before: StoredGame; after: StoredGame },
    playerId: string,
    profileId?: string,
  ): Promise<ProgressSummary | null> {
    const ended =
      getStatus(result.before.state) === "playing" && getStatus(result.after.state) !== "playing";
    if (!ended || !this.onFinish) return null;
    try {
      return await this.onFinish(result.after, profileId ?? guestProfileId(playerId));
    } catch (err) {
      console.error("[games] could not record progress", err);
      return null;
    }
  }

  /** Games are private to the player who started them; others get a plain 404. */
  private async owned(playerId: string, gameId: string): Promise<StoredGame> {
    const game = await this.store.get(gameId);
    if (!game || game.playerId !== playerId) throw notFound();
    return game;
  }
}

type HintStage = "category" | "clue" | "example" | "letter";

function nextHintStage(game: StoredGame): HintStage {
  if (!game.revealedCategory && !game.meta?.duel) return "category";
  const kinds = new Set((game.hintsShown ?? []).map((h) => h.kind));
  if (!kinds.has("clue")) return "clue";
  if (!kinds.has("example")) return "example";
  return "letter";
}

/** What the progress system needs from a finished game. */
export function finishedSummary(game: StoredGame): FinishedGame {
  const { state } = game;
  const won = getStatus(state) === "won";
  const finishedAt = state.finishedAt ?? state.startedAt;
  const wrong = state.guessed.filter((l) => !state.word.includes(l));
  return {
    mode: game.settings.mode,
    difficulty: game.settings.difficulty,
    won,
    score: scoreGame(state).total,
    word: state.word,
    wrongLetters: wrong,
    misses: wrong.length + state.failedSolves,
    hintsUsed: state.hintsUsed,
    durationMs: Math.max(0, finishedAt - state.startedAt),
    timeLeftMs: won && state.deadline != null ? Math.max(0, state.deadline - finishedAt) : null,
    survivalStreak: game.meta?.run ? game.meta.run.streak + (won ? 1 : 0) : null,
    dailyDate: game.meta?.daily?.date ?? null,
  };
}

function notFound() {
  return new GameError("not_found", "Game not found");
}
