import { describe, expect, it } from "vitest";
import { insertMark } from "./insert-mark";

describe("insertMark", () => {
  it("negrita y cursiva envuelven la selección y la dejan seleccionada", () => {
    expect(insertMark("hola mundo", 5, 10, "bold")).toEqual({ value: "hola **mundo**", selStart: 7, selEnd: 12 });
    expect(insertMark("hola mundo", 0, 4, "italic")).toEqual({ value: "*hola* mundo", selStart: 1, selEnd: 5 });
  });

  it("sin selección inserta un ejemplo seleccionado para reemplazar", () => {
    expect(insertMark("ab", 1, 1, "bold")).toEqual({ value: "a**texto**b", selStart: 3, selEnd: 8 });
  });

  it("título, lista, lista numerada y cita marcan el comienzo de cada línea tocada", () => {
    expect(insertMark("uno\ndos", 0, 7, "list").value).toBe("- uno\n- dos");
    expect(insertMark("uno\ndos", 0, 7, "ordered").value).toBe("1. uno\n2. dos");
    expect(insertMark("uno\ndos", 5, 5, "quote").value).toBe("uno\n> dos");
    expect(insertMark("x\nTítulo", 3, 3, "heading").value).toBe("x\n## Título");
  });

  it("volver a marcar una línea ya marcada no duplica la marca", () => {
    expect(insertMark("## T", 0, 0, "heading").value).toBe("## T");
    expect(insertMark("- a", 0, 3, "list").value).toBe("- a");
  });
});
