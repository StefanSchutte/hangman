import { describe, expect, it, vi } from "vitest";
import { CircuitBreaker, CircuitOpenError, withTimeout } from "@/lib/resilience/circuit-breaker";

const fail = () => Promise.reject(new Error("boom"));
const ok = () => Promise.resolve("ok");

describe("CircuitBreaker", () => {
  it("opens after the failure threshold and fails fast", async () => {
    const t = 0;
    const b = new CircuitBreaker("api", { failureThreshold: 2, cooldownMs: 1000, now: () => t });
    await expect(b.run(fail)).rejects.toThrow("boom");
    expect(b.state).toBe("closed");
    await expect(b.run(fail)).rejects.toThrow("boom");
    expect(b.state).toBe("open");

    const spy = vi.fn(ok);
    await expect(b.run(spy)).rejects.toBeInstanceOf(CircuitOpenError);
    expect(spy).not.toHaveBeenCalled();
  });

  it("half-opens after the cooldown; success closes it", async () => {
    let t = 0;
    const b = new CircuitBreaker("api", { failureThreshold: 1, cooldownMs: 1000, now: () => t });
    await expect(b.run(fail)).rejects.toThrow();
    t = 1000;
    expect(b.state).toBe("half-open");
    await expect(b.run(ok)).resolves.toBe("ok");
    expect(b.state).toBe("closed");
  });

  it("re-opens when the half-open trial fails", async () => {
    let t = 0;
    const b = new CircuitBreaker("api", { failureThreshold: 3, cooldownMs: 1000, now: () => t });
    for (let i = 0; i < 3; i++) await expect(b.run(fail)).rejects.toThrow();
    t = 1500;
    await expect(b.run(fail)).rejects.toThrow("boom");
    expect(b.state).toBe("open");
  });

  it("allows only one trial at a time while half-open", async () => {
    let t = 0;
    const b = new CircuitBreaker("api", { failureThreshold: 1, cooldownMs: 10, now: () => t });
    await expect(b.run(fail)).rejects.toThrow();
    t = 10;
    let release!: () => void;
    const slow = b.run(() => new Promise<string>((r) => (release = () => r("slow"))));
    await expect(b.run(ok)).rejects.toBeInstanceOf(CircuitOpenError);
    release();
    await expect(slow).resolves.toBe("slow");
    expect(b.state).toBe("closed");
  });

  it("resets the failure count after a success", async () => {
    const b = new CircuitBreaker("api", { failureThreshold: 2 });
    await expect(b.run(fail)).rejects.toThrow();
    await b.run(ok);
    await expect(b.run(fail)).rejects.toThrow();
    expect(b.state).toBe("closed");
  });
});

describe("withTimeout", () => {
  it("resolves fast work", async () => {
    await expect(withTimeout(() => Promise.resolve(1), 50)).resolves.toBe(1);
  });

  it("rejects and aborts slow work", async () => {
    let aborted = false;
    const p = withTimeout(
      (signal) =>
        new Promise((_, reject) =>
          signal.addEventListener("abort", () => {
            aborted = true;
            reject(signal.reason);
          }),
        ),
      10,
    );
    await expect(p).rejects.toThrow(/Timed out/);
    expect(aborted).toBe(true);
  });

  it("propagates a parent abort", async () => {
    const parent = new AbortController();
    const p = withTimeout(
      (signal) =>
        new Promise((_, reject) =>
          signal.addEventListener("abort", () => reject(new Error("aborted"))),
        ),
      1000,
      parent.signal,
    );
    parent.abort();
    await expect(p).rejects.toThrow("aborted");
  });
});
