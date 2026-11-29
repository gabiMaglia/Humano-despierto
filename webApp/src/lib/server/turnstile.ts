import "server-only";
import { log } from "@/lib/server/log";
import { TURNSTILE_ACTION, TURNSTILE_ORIGIN, turnstileConfig } from "@/lib/security/turnstile-config";

// siteverify según developers.cloudflare.com/turnstile (verificado con Context7 el 2026-11-18):
// token de un solo uso, vence a los 300 s, hasta 2048 caracteres.
const SITEVERIFY = `${TURNSTILE_ORIGIN}/turnstile/v0/siteverify`;
const MAX_TOKEN = 2048;
// Corto a propósito: la verificación va antes del modelo, dentro del mismo tope de 60 s de Netlify.
export const TURNSTILE_TIMEOUT_MS = 5000;

export type HumanCheckResult = { ok: true } | { ok: false; reason: "missing" | "invalid" | "action" | "hostname" | "network" | "timeout"; codes?: string[] };
/** Verifica que el pedido lo hizo una persona. `ip` puede ser "unknown". */
export type HumanCheck = (token: unknown, ip: string) => Promise<HumanCheckResult>;

type VerifyDeps = { secretKey: string; timeoutMs: number; remoteIp?: string; expectedHostname?: string; fetch?: typeof fetch };

// Las claves secretas de prueba siempre responden `hostname: "example.com"` y sin `action`
// (developers.cloudflare.com/turnstile/troubleshooting/testing, verificado con Context7 el 2026-11-29).
const TEST_SECRET = /^[123]x0+AA$/;

export async function verifyTurnstile(token: unknown, deps: VerifyDeps): Promise<HumanCheckResult> {
  if (typeof token !== "string" || token.length === 0 || token.length > MAX_TOKEN) return { ok: false, reason: "missing" };
  const doFetch = deps.fetch ?? fetch;
  const body = new URLSearchParams({ secret: deps.secretKey, response: token });
  if (deps.remoteIp && deps.remoteIp !== "unknown") body.set("remoteip", deps.remoteIp);

  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const res = await Promise.race([
      doFetch(SITEVERIFY, { method: "POST", body, signal: controller.signal, cache: "no-store" }),
      // Plazo propio además de la señal, como en la llamada al modelo.
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort(new Error("timeout"));
          reject(new Error("timeout"));
        }, deps.timeoutMs);
      }),
    ]);
    if (!res.ok) return { ok: false, reason: "network" };
    const data = (await res.json()) as { success?: unknown; action?: unknown; hostname?: unknown; "error-codes"?: unknown };
    if (data?.success !== true) {
      const codes = Array.isArray(data?.["error-codes"]) ? data["error-codes"].filter((c): c is string => typeof c === "string") : [];
      return { ok: false, reason: "invalid", codes };
    }
    // Las claves de prueba pueden no devolver `action`: se compara solo si viene.
    if (typeof data.action === "string" && data.action !== "" && data.action !== TURNSTILE_ACTION) return { ok: false, reason: "action" };
    // Un token resuelto en otro sitio (la clave del widget filtrada) no sirve acá.
    const hostname = typeof data.hostname === "string" ? normalizeHost(data.hostname) : "";
    if (hostname && deps.expectedHostname && !TEST_SECRET.test(deps.secretKey) && hostname !== deps.expectedHostname) return { ok: false, reason: "hostname" };
    return { ok: true };
  } catch {
    return { ok: false, reason: controller.signal.aborted ? "timeout" : "network" };
  } finally {
    clearTimeout(timer);
  }
}

const normalizeHost = (h: string) => h.trim().toLowerCase().replace(/\.+$/, "");

// Un hostname plausible: etiquetas DNS separadas por puntos (al menos dos), o «localhost».
const PLAUSIBLE_HOST = /^(?:localhost|(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9-]{2,})$/;

/**
 * Hostname de SITE_URL aunque venga sin esquema («dominio.com», «//dominio.com»), en mayúsculas o con
 * punto final. Si no sale uno plausible (comillas, «https:/host», una sola etiqueta, una lista), undefined.
 */
export function siteHostname(siteUrl: string | undefined): string | undefined {
  const raw = siteUrl?.trim();
  if (!raw) return undefined;
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw) && !/^[^:/]+:\d+(?:\/|$)/.test(raw);
  // Con esquema, tiene que seguir «//»: «https:/host» o «https:host» no son una URL que alguien quiso escribir.
  if (hasScheme && !/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) return undefined;
  const withScheme = hasScheme ? raw : `https://${raw.replace(/^\/+/, "")}`;
  try {
    const host = normalizeHost(new URL(withScheme).hostname);
    return PLAUSIBLE_HOST.test(host) ? host : undefined;
  } catch {
    return undefined;
  }
}

let warnedHostname = false;
// Sin hostname esperado no se compara: no se apaga en silencio, se avisa una vez (sin valores).
function warnHostnameUncheckedOnce(reason: "site_url_missing" | "site_url_invalid") {
  if (warnedHostname) return;
  warnedHostname = true;
  void log.warn("tarot_ai_turnstile_hostname_unchecked", { reason });
}

let warnedHalfConfig = false;
// R2-O1 · Con una sola clave queda apagado (nunca widget sin verificación ni al revés), pero un deploy al
// que le falta el secreto perdería la protección en silencio. Una vez por instancia; solo el nombre, nunca el valor.
function warnHalfConfigOnce(env: Record<string, string | undefined>) {
  const site = Boolean(env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim());
  const secret = Boolean(env.TURNSTILE_SECRET_KEY?.trim());
  if (site === secret || warnedHalfConfig) return;
  warnedHalfConfig = true;
  void log.warn("tarot_ai_turnstile_misconfigured", { missing: site ? "TURNSTILE_SECRET_KEY" : "NEXT_PUBLIC_TURNSTILE_SITE_KEY" });
}

/** null = Turnstile apagado (falta alguna de las dos claves). */
export function humanCheckFromEnv(env: Record<string, string | undefined> = process.env, doFetch?: typeof fetch): HumanCheck | null {
  const config = turnstileConfig(env);
  if (!config) {
    warnHalfConfigOnce(env);
    return null;
  }
  const expectedHostname = siteHostname(env.SITE_URL);
  if (!expectedHostname && !TEST_SECRET.test(config.secretKey)) warnHostnameUncheckedOnce(env.SITE_URL?.trim() ? "site_url_invalid" : "site_url_missing");
  return (token, ip) => verifyTurnstile(token, { secretKey: config.secretKey, timeoutMs: TURNSTILE_TIMEOUT_MS, remoteIp: ip, expectedHostname, fetch: doFetch });
}
