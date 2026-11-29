import { describe, expect, it } from "vitest";
import { sharedRequest, type SharedEntry } from "./shared-request";

// Diferido a mano: el test decide cuándo corre lo que el hook dejaría para después del montaje.
function manualDefer() {
  const queue: (() => void)[] = [];
  return { defer: (fn: () => void) => void queue.push(fn), flush: () => queue.splice(0).forEach((fn) => fn()) };
}

const pending = () => {
  let resolve!: (v: string | null) => void;
  const promise = new Promise<string | null>((r) => (resolve = r));
  return { promise, resolve };
};

describe("sharedRequest", () => {
  it("dos suscriptores de la misma clave comparten un solo pedido", () => {
    const map = new Map<string, SharedEntry<string | null>>();
    const { defer } = manualDefer();
    let started = 0;
    const p = pending();
    const a = sharedRequest(map, "k", () => (started++, p.promise), defer);
    const b = sharedRequest(map, "k", () => (started++, p.promise), defer);
    expect(started).toBe(1);
    expect(a.promise).toBe(b.promise);
  });

  it("al irse el último suscriptor, aborta el pedido", () => {
    const map = new Map<string, SharedEntry<string | null>>();
    const { defer, flush } = manualDefer();
    let signal: AbortSignal | null = null;
    const s = sharedRequest(map, "k", (sig) => ((signal = sig), pending().promise), defer);
    s.release();
    flush();
    expect(signal!.aborted).toBe(true);
    expect(map.has("k")).toBe(false);
  });

  it("desmontar y volver a montar enseguida (StrictMode) reusa el pedido sin abortarlo", () => {
    const map = new Map<string, SharedEntry<string | null>>();
    const { defer, flush } = manualDefer();
    let signal: AbortSignal | null = null;
    let started = 0;
    const first = sharedRequest(map, "k", (sig) => ((signal = sig), started++, pending().promise), defer);
    first.release();
    const second = sharedRequest(map, "k", () => (started++, pending().promise), defer);
    flush();
    expect(started).toBe(1);
    expect(signal!.aborted).toBe(false);
    expect(second.promise).toBe(first.promise);
  });

  it("liberar dos veces no descuenta de más", () => {
    const map = new Map<string, SharedEntry<string | null>>();
    const { defer, flush } = manualDefer();
    let signal: AbortSignal | null = null;
    const a = sharedRequest(map, "k", (sig) => ((signal = sig), pending().promise), defer);
    sharedRequest(map, "k", () => pending().promise, defer);
    a.release();
    a.release();
    flush();
    expect(signal!.aborted).toBe(false);
  });

  it("terminado el pedido, la clave se libera para uno nuevo", async () => {
    const map = new Map<string, SharedEntry<string | null>>();
    const { defer } = manualDefer();
    const p = pending();
    const s = sharedRequest(map, "k", () => p.promise, defer);
    p.resolve("listo");
    await expect(s.promise).resolves.toBe("listo");
    expect(map.has("k")).toBe(false);
  });
});
