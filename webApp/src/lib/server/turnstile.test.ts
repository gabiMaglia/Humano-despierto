import { afterEach, describe, expect, it, vi } from "vitest";
import { humanCheckFromEnv, verifyTurnstile } from "./turnstile";

type Call = { url: string; init: RequestInit };
const ok = (body: unknown, calls: Call[] = [], status = 200): typeof fetch =>
  (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;

const base = { secretKey: "1x0000000000000000000000000000000AA", timeoutMs: 1000 };

describe("verifyTurnstile", () => {
  it("valida contra siteverify con el secreto, el token y la IP", async () => {
    const calls: Call[] = [];
    const r = await verifyTurnstile("XXXX.DUMMY.TOKEN.XXXX", { ...base, remoteIp: "203.0.113.9", fetch: ok({ success: true, hostname: "localhost" }, calls) });
    expect(r).toEqual({ ok: true });
    expect(calls[0]!.url).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    const body = new URLSearchParams(String(calls[0]!.init.body));
    expect(body.get("secret")).toBe(base.secretKey);
    expect(body.get("response")).toBe("XXXX.DUMMY.TOKEN.XXXX");
    expect(body.get("remoteip")).toBe("203.0.113.9");
  });

  it("sin IP conocida no la manda", async () => {
    const calls: Call[] = [];
    await verifyTurnstile("t", { ...base, remoteIp: "unknown", fetch: ok({ success: true }, calls) });
    expect(new URLSearchParams(String(calls[0]!.init.body)).has("remoteip")).toBe(false);
  });

  it("token inválido o vencido: falla con sus códigos", async () => {
    const r = await verifyTurnstile("t", { ...base, fetch: ok({ success: false, "error-codes": ["timeout-or-duplicate"] }) });
    expect(r).toEqual({ ok: false, reason: "invalid", codes: ["timeout-or-duplicate"] });
  });

  it("acción distinta de la del widget: falla", async () => {
    const r = await verifyTurnstile("t", { ...base, fetch: ok({ success: true, action: "login" }) });
    expect(r).toMatchObject({ ok: false, reason: "action" });
  });

  it.each([
    ["vacío", ""],
    ["no texto", 42],
    ["más largo que 2048", "x".repeat(2049)],
  ])("token %s: falla sin llamar a Cloudflare", async (_n, token) => {
    const calls: Call[] = [];
    expect(await verifyTurnstile(token, { ...base, fetch: ok({ success: true }, calls) })).toEqual({ ok: false, reason: "missing" });
    expect(calls).toHaveLength(0);
  });

  it("error de red: falla", async () => {
    const boom = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    expect(await verifyTurnstile("t", { ...base, fetch: boom })).toEqual({ ok: false, reason: "network" });
  });

  it("respuesta no 2xx o rara: falla", async () => {
    expect(await verifyTurnstile("t", { ...base, fetch: ok({ success: true }, [], 500) })).toEqual({ ok: false, reason: "network" });
    expect(await verifyTurnstile("t", { ...base, fetch: ok("hola") })).toEqual({ ok: false, reason: "invalid", codes: [] });
  });

  it("si Cloudflare no contesta, el plazo propio corta", async () => {
    const hang = ((_u: unknown, init?: RequestInit) =>
      new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal!.reason)))) as typeof fetch;
    expect(await verifyTurnstile("t", { ...base, timeoutMs: 20, fetch: hang })).toEqual({ ok: false, reason: "timeout" });
    const deaf = (() => new Promise(() => {})) as typeof fetch;
    expect(await verifyTurnstile("t", { ...base, timeoutMs: 20, fetch: deaf })).toEqual({ ok: false, reason: "timeout" });
  });
});

describe("humanCheckFromEnv", () => {
  it("con las dos claves, Turnstile es obligatorio; si falta cualquiera, queda apagado", () => {
    const both = { NEXT_PUBLIC_TURNSTILE_SITE_KEY: "1x00000000000000000000AA", TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA" };
    expect(humanCheckFromEnv(both)).toBeTypeOf("function");
    expect(humanCheckFromEnv({ ...both, TURNSTILE_SECRET_KEY: "" })).toBeNull();
    expect(humanCheckFromEnv({ ...both, NEXT_PUBLIC_TURNSTILE_SITE_KEY: undefined })).toBeNull();
    expect(humanCheckFromEnv({})).toBeNull();
  });
});

// T-108 · R2-O2: siteverify trae `hostname` (donde se resolvió el desafío). Las claves de prueba siempre
// devuelven example.com (developers.cloudflare.com/turnstile/troubleshooting/testing), así que con ellas no se compara.
describe("verifyTurnstile · hostname (T-108)", () => {
  const real = { secretKey: "0x4AAAAAAAreal-secret", timeoutMs: 1000, expectedHostname: "humanodespierto.com" };

  it("otro hostname: falla", async () => {
    const r = await verifyTurnstile("t", { ...real, fetch: ok({ success: true, hostname: "estafa.example", action: "lectura-ia" }) });
    expect(r).toMatchObject({ ok: false, reason: "hostname" });
  });

  it("el hostname del sitio: pasa", async () => {
    expect(await verifyTurnstile("t", { ...real, fetch: ok({ success: true, hostname: "humanodespierto.com", action: "lectura-ia" }) })).toEqual({ ok: true });
  });

  it("sin hostname en la respuesta: no se compara", async () => {
    expect(await verifyTurnstile("t", { ...real, fetch: ok({ success: true }) })).toEqual({ ok: true });
  });

  it("con una clave de prueba no se compara (siempre devuelve example.com)", async () => {
    for (const secretKey of ["1x0000000000000000000000000000000AA", "3x0000000000000000000000000000000AA"]) {
      expect(await verifyTurnstile("t", { ...real, secretKey, fetch: ok({ success: true, hostname: "example.com" }) })).toEqual({ ok: true });
    }
  });

  it("sin hostname esperado (SITE_URL vacía) no se compara", async () => {
    expect(await verifyTurnstile("t", { secretKey: real.secretKey, timeoutMs: 1000, fetch: ok({ success: true, hostname: "otro.example" }) })).toEqual({ ok: true });
  });

  it("humanCheckFromEnv toma el hostname de SITE_URL", async () => {
    const env = { NEXT_PUBLIC_TURNSTILE_SITE_KEY: "0x4AAAAAAAsite", TURNSTILE_SECRET_KEY: real.secretKey, SITE_URL: "https://humanodespierto.com/" };
    const check = humanCheckFromEnv(env, ok({ success: true, hostname: "estafa.example" }))!;
    expect(await check("t", "unknown")).toMatchObject({ ok: false, reason: "hostname" });
    const good = humanCheckFromEnv(env, ok({ success: true, hostname: "humanodespierto.com" }))!;
    expect(await good("t", "unknown")).toEqual({ ok: true });
  });
});

// T-108 · R2-O1: con una sola de las dos claves queda apagado como antes, pero ya no en silencio.
describe("humanCheckFromEnv · configuración a medias (T-108)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it.each([
    ["falta el secreto", { NEXT_PUBLIC_TURNSTILE_SITE_KEY: "0x4AAAAAAAsite-valor" }, "TURNSTILE_SECRET_KEY"],
    ["falta la clave del sitio", { TURNSTILE_SECRET_KEY: "0x4AAAAAAAsecret-valor" }, "NEXT_PUBLIC_TURNSTILE_SITE_KEY"],
  ])("%s: apagado, y lo registra una sola vez y sin valores", async (_n, env, missing) => {
    vi.resetModules();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fresh = await import("./turnstile");
    expect(fresh.humanCheckFromEnv(env)).toBeNull();
    expect(fresh.humanCheckFromEnv(env)).toBeNull();
    await vi.waitFor(() => expect(warn).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 10));
    const lines = warn.mock.calls.map((c) => String(c[0])).filter((l) => l.includes("turnstile_misconfigured"));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain(missing);
    expect(lines[0]).not.toContain("valor");
  });

  it("sin ninguna de las dos (local, sin captcha) no registra nada", async () => {
    vi.resetModules();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fresh = await import("./turnstile");
    expect(fresh.humanCheckFromEnv({})).toBeNull();
    await new Promise((r) => setTimeout(r, 10));
    expect(warn.mock.calls.filter((c) => String(c[0]).includes("turnstile_misconfigured"))).toHaveLength(0);
  });
});

// T-108 ronda 2 (verificador V4): SITE_URL sin esquema, «//host», con punto final o en mayúsculas se normaliza;
// si aun así no da un hostname, se avisa una vez en lugar de apagar la comparación en silencio.
describe("humanCheckFromEnv · SITE_URL normalizada (T-108 V4)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });
  const keys = { NEXT_PUBLIC_TURNSTILE_SITE_KEY: "0x4AAAAAAAsite", TURNSTILE_SECRET_KEY: "0x4AAAAAAAsecret-real" };

  it.each(["humano-despierto.netlify.app", "//humano-despierto.netlify.app", "https://humano-despierto.netlify.app.", "HTTPS://Humano-Despierto.Netlify.App", "  humano-despierto.netlify.app/ruta  "])(
    "SITE_URL %j: compara contra humano-despierto.netlify.app",
    async (SITE_URL) => {
      const env = { ...keys, SITE_URL };
      expect(await humanCheckFromEnv(env, ok({ success: true, hostname: "evil.example" }))!("t", "unknown")).toMatchObject({ ok: false, reason: "hostname" });
      expect(await humanCheckFromEnv(env, ok({ success: true, hostname: "humano-despierto.netlify.app" }))!("t", "unknown")).toEqual({ ok: true });
      expect(await humanCheckFromEnv(env, ok({ success: true, hostname: "Humano-Despierto.netlify.app." }))!("t", "unknown")).toEqual({ ok: true });
    },
  );

  it.each([
    ["inválida", "http://", "site_url_invalid"],
    ["vacía", "", "site_url_missing"],
  ])("SITE_URL %s con claves reales: lo registra una sola vez, sin valores", async (_n, SITE_URL, reason) => {
    vi.resetModules();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fresh = await import("./turnstile");
    expect(fresh.humanCheckFromEnv({ ...keys, SITE_URL })).toBeTypeOf("function");
    expect(fresh.humanCheckFromEnv({ ...keys, SITE_URL })).toBeTypeOf("function");
    await vi.waitFor(() => expect(warn).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 10));
    const lines = warn.mock.calls.map((c) => String(c[0])).filter((l) => l.includes("turnstile_hostname_unchecked"));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain(reason);
    expect(lines[0]).not.toContain("secret-real");
  });

  it("con las claves de prueba no avisa (no se compara a propósito)", async () => {
    vi.resetModules();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fresh = await import("./turnstile");
    fresh.humanCheckFromEnv({ NEXT_PUBLIC_TURNSTILE_SITE_KEY: "1x00000000000000000000AA", TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA", SITE_URL: "" });
    await new Promise((r) => setTimeout(r, 10));
    expect(warn.mock.calls.filter((c) => String(c[0]).includes("turnstile_hostname_unchecked"))).toHaveLength(0);
  });
});

// T-108 ronda 3: un SITE_URL del que no sale un hostname plausible es inválido: aviso único y sin comparar.
describe("siteHostname · plausible (T-108 ronda 3)", () => {
  it.each(['"https://humano-despierto.netlify.app"', "https:/humano-despierto.netlify.app", "https://intranet", "https://humano-despierto.netlify.app,https://otra", "https:humanodespierto.com", "javascript:alert(1)"])(
    "%j no da hostname",
    async (url) => {
      const { siteHostname } = await import("./turnstile");
      expect(siteHostname(url)).toBeUndefined();
    },
  );
  it.each([
    ["localhost:3000", "localhost"],
    ["http://localhost:3000", "localhost"],
    ["humano-despierto.netlify.app:443", "humano-despierto.netlify.app"],
    [" HTTPS://HUMANO-DESPIERTO.NETLIFY.APP./ ", "humano-despierto.netlify.app"],
  ])("%j da %s", async (url, host) => {
    const { siteHostname } = await import("./turnstile");
    expect(siteHostname(url)).toBe(host);
  });
});
