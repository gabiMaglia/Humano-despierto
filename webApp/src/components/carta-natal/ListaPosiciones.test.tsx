// T-118 C1 · Cada ítem de la lista necesita una key única: en la ficha de un signo o de una casa los diez ítems
// comparten tipo y clave y solo cambia el planeta (QA T-117 R2-O1, aviso «two children with the same key»).
// El aviso lo da React en el cliente, no en el render de servidor: por eso se mira el árbol.
import { describe, expect, it } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { HOUSE_KEYS } from "@/lib/astro/prose";
import { PLANET_IDS, SIGN_IDS } from "@/lib/astro/zodiac";
import { planetasEn, posicionesDe } from "@/lib/astro/posicion-rutas";
import { isPlanetId } from "@/lib/astro/posiciones";
import ListaPosiciones from "./ListaPosiciones";

const LISTAS = [
  ...SIGN_IDS.map((s) => [`signo ${s}`, planetasEn("signo", s)] as const),
  ...HOUSE_KEYS.map((h) => [`casa ${h}`, planetasEn("casa", h)] as const),
  ...PLANET_IDS.filter(isPlanetId).map((p) => [`planeta ${p}`, posicionesDe(p)] as const),
];

function keysDeLaLista(el: ReactElement): (string | null)[] {
  const out: (string | null)[] = [];
  const walk = (n: ReactNode) => {
    if (Array.isArray(n)) {
      if (n.some((c) => isValidElement(c) && c.type === "li")) out.push(...n.map((c) => (isValidElement(c) ? c.key : null)));
      else n.forEach(walk);
    } else if (isValidElement<{ children?: ReactNode }>(n)) walk(n.props.children);
  };
  walk(el);
  return out;
}

describe("ListaPosiciones · keys únicas (T-118 C1)", () => {
  it.each(LISTAS)("%s: una key distinta por ítem", (_, items) => {
    const keys = keysDeLaLista(ListaPosiciones({ titulo: "t", items })!);
    expect(keys).toHaveLength(items.length);
    expect(new Set(keys).size).toBe(items.length);
  });

});
