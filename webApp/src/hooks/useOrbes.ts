"use client";

import { useCallback, useSyncExternalStore } from "react";
import { DEFAULT_ORBS, ORBES_KEY, type Orbs, parseOrbs, writeOrbs } from "@/lib/astro/orbes";

// Si el storage está bloqueado la preferencia vive solo en esta pestaña: el control sigue andando.
let enMemoria: Orbs | null = null;
let cache: { raw: string | null; orbs: Orbs } = { raw: null, orbs: DEFAULT_ORBS };
const avisos = new Set<() => void>();

function leerCrudo(): string | null {
  try {
    return window.localStorage.getItem(ORBES_KEY);
  } catch {
    return null;
  }
}

// useSyncExternalStore pide la misma referencia mientras no cambie: se memoiza por el texto guardado.
function snapshot(): Orbs {
  if (enMemoria) return enMemoria;
  const raw = leerCrudo();
  if (raw !== cache.raw) cache = { raw, orbs: parseOrbs(raw) ?? DEFAULT_ORBS };
  return cache.orbs;
}

function suscribir(aviso: () => void): () => void {
  avisos.add(aviso);
  const otraPestana = (e: StorageEvent) => { if (e.key === ORBES_KEY) aviso(); };
  window.addEventListener("storage", otraPestana);
  return () => {
    avisos.delete(aviso);
    window.removeEventListener("storage", otraPestana);
  };
}

/** Orbes de la persona, recordados en el navegador. En el servidor y en el primer render son los
 *  del sitio, así la carta hidrata igual que la que manda el servidor. */
export function useOrbes(): { orbs: Orbs; setOrbs: (o: Orbs) => void; reset: () => void } {
  const orbs = useSyncExternalStore(suscribir, snapshot, () => DEFAULT_ORBS);
  const setOrbs = useCallback((o: Orbs) => {
    enMemoria = writeOrbs(o) ? null : o;
    avisos.forEach((a) => a());
  }, []);
  const reset = useCallback(() => setOrbs(DEFAULT_ORBS), [setOrbs]);
  return { orbs, setOrbs, reset };
}
