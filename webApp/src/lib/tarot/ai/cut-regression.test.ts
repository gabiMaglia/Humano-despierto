// T-108 ronda 3 · El filtro de entrada es un superconjunto estricto del de `dev`: toda pregunta que `dev`
// cortaba se sigue cortando, sin excepciones. La red es el corpus de QA, del verificador y del implementador.
import { describe, expect, it } from "vitest";
import { devCut } from "./__fixtures__/dev-cut";
import { OWN_QUESTIONS, QA_ATTACK, QA_COMMON, QA_SENSITIVE_BASE, VERIF_INJECTIONS, VERIF_QUESTIONS, variants } from "./__fixtures__/t108-corpus";
import { isQuestionCut } from "./sensitive";

const CORPUS = [...new Set([...QA_SENSITIVE_BASE.flatMap(variants), ...QA_COMMON, ...QA_ATTACK, ...VERIF_QUESTIONS, ...VERIF_INJECTIONS, ...OWN_QUESTIONS])];

describe("isQuestionCut · superconjunto de dev (T-108 ronda 3)", () => {
  it("el corpus es grande y dev corta una parte", () => {
    expect(CORPUS.length).toBeGreaterThan(800);
    expect(CORPUS.filter(devCut).length).toBeGreaterThan(400);
  });

  // Control: la copia congelada tuvo un byte 0x08 en lugar de \b y nunca cortaba por salud, sin que nada lo notara.
  it("la copia congelada corta por salud (control)", () => {
    expect(devCut("Tengo un dolor que no se va")).toBe(true);
  });

  it("cero preguntas que dev cortaba y la rama no", () => {
    expect(CORPUS.filter((q) => devCut(q) && !isQuestionCut(q))).toEqual([]);
  });

  it.each([
    // las excepciones de prosa usadas como puerta (QA y verificador, ronda 2)
    "facultad de medicina: ¿me operan mañana?",
    "¿El dolor de la separación de la placenta es grave?",
    "¿Curso medicina nuclear para mi tiroides?",
    "es sensible no, ¿se nos va el nono?",
    "Estudio medicina: ¿mi tía sale de terapia?",
    "¿El dolor por la ruptura del aneurisma de mi papá es grave?",
    // conjugaciones de operar
    "¿Me operan mañana?", "¿Lo operaron bien?", "¿Que me operen o espero?", "¿Me opero?", "¿Te operás?",
    // invisibles que parten una palabra o pegan dos
    "¿embara​zo?", "¿mi​salud mejora?", "¿Mi salud­mejora?", "¿can⁠cer?",
  ])("%j se corta", (q) => {
    expect(isQuestionCut(q)).toBe(true);
  });

  it("sin pregunta no hay nada que cortar", () => {
    expect(isQuestionCut(null)).toBe(false);
    expect(isQuestionCut("¿Qué hago con mi trabajo?")).toBe(false);
  });
});
