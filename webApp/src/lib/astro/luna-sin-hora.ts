import { SIGNS, SIGN_IDS, type SignId, formatDegree, norm360, signOf } from "./zodiac";

export const FRANJA_IDS = ["dia", "madrugada", "manana", "tarde", "noche"] as const;
export type FranjaId = (typeof FRANJA_IDS)[number];

/** Horas locales desde la medianoche del día de nacimiento. */
export const FRANJAS: Record<FranjaId, { desde: number; hasta: number; nombre: string }> = {
  dia: { desde: 0, hasta: 24, nombre: "Todo el día" },
  madrugada: { desde: 0, hasta: 6, nombre: "Madrugada" },
  manana: { desde: 6, hasta: 12, nombre: "Mañana" },
  tarde: { desde: 12, hasta: 18, nombre: "Tarde" },
  noche: { desde: 18, hasta: 24, nombre: "Noche" },
};

export type MoonRange = { desde: number; hasta: number };
export type MoonDay = Record<FranjaId, MoonRange>;

/** La Luna nunca retrograda: en una franja va siempre de su longitud al empezar a la del final. */
export function lunaDelDia(lonAt: (hora: number) => number): MoonDay {
  return Object.fromEntries(
    FRANJA_IDS.map((f) => [f, { desde: lonAt(FRANJAS[f].desde), hasta: lonAt(FRANJAS[f].hasta) }]),
  ) as MoonDay;
}

export function signosEntre(desde: number, hasta: number): SignId[] {
  const out: SignId[] = [signOf(desde)];
  const fin = SIGN_IDS.indexOf(signOf(hasta));
  let i = SIGN_IDS.indexOf(out[0]!);
  while (i !== fin) {
    i = (i + 1) % 12;
    out.push(SIGN_IDS[i]!);
  }
  return out;
}

const lugar = (lon: number) => `${formatDegree(lon)} de ${SIGNS[signOf(norm360(lon))].nombre}`;

export function describirLuna(r: MoonRange): { desde: string; hasta: string; signos: SignId[]; cambiaDeSigno: boolean } {
  const signos = signosEntre(r.desde, r.hasta);
  return { desde: lugar(r.desde), hasta: lugar(r.hasta), signos, cambiaDeSigno: signos.length > 1 };
}
