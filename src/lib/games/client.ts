import type {
  ApiErrorBody,
  ApiErrorCode,
  DuelCreated,
  DuelRequest,
  ExplainResponse,
  GameDTO,
  HintResponse,
  MoveResponse,
  StartRequest,
} from "./types";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode | "network",
    message: string,
    readonly retryAfter?: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function call<T>(path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: body === undefined ? "GET" : "POST",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, "network", "You appear to be offline.");
  }
  if (res.ok) return (await res.json()) as T;

  let code: ApiErrorCode = "unavailable";
  let message = "Something went wrong.";
  try {
    const err = ((await res.json()) as ApiErrorBody).error;
    code = err.code;
    message = err.message;
  } catch {
    // non-JSON error page; keep the defaults
  }
  const retry = Number(res.headers.get("Retry-After"));
  throw new ApiError(res.status, code, message, Number.isFinite(retry) ? retry : undefined);
}

/** Typed client for the game REST API. */
export const gamesApi = {
  start: (request: StartRequest) => call<GameDTO>("/api/games", request),
  get: (id: string) => call<GameDTO>(`/api/games/${encodeURIComponent(id)}`),
  guess: (id: string, letter: string) =>
    call<MoveResponse>(`/api/games/${encodeURIComponent(id)}/guess`, { letter }),
  solve: (id: string, attempt: string) =>
    call<MoveResponse>(`/api/games/${encodeURIComponent(id)}/solve`, { attempt }),
  hint: (id: string) => call<HintResponse>(`/api/games/${encodeURIComponent(id)}/hint`, {}),
  explain: (id: string) =>
    call<ExplainResponse>(`/api/games/${encodeURIComponent(id)}/explain`, {}),
};

export const duelsApi = {
  create: (duel: DuelRequest) => call<DuelCreated>("/api/duels", duel),
};
