import { describe, expect, it } from "vitest";
import { getSchema } from "@tiptap/core";
import { Node } from "@tiptap/pm/model";
import { AllSelection, EditorState, TextSelection } from "@tiptap/pm/state";
import { docToMarkup, markupToDoc } from "./editor-doc";
import { pasteTransaction } from "./editor-paste";
import { lessonTextExtensions } from "./editor-extensions";

const schema = getSchema(lessonTextExtensions());
const make = (md: string) => Node.fromJSON(schema, markupToDoc(md));

// Dónde de buen principio, de a una forma de seleccionar: todo, un tramo, o el cursor en un punto.
function stateAt(md: string, from: number | "all", to = from === "all" ? 0 : from): EditorState {
  const doc = make(md);
  const selection = from === "all" ? new AllSelection(doc) : TextSelection.create(doc, from, to);
  return EditorState.create({ schema, doc, selection });
}
// Posición dentro del primer texto del documento: `at("**abc**", 2)` queda entre «b» y «c».
function at(md: string, offset: number): number {
  let pos = -1;
  make(md).descendants((n, p) => {
    if (pos < 0 && n.isText) pos = p + offset;
  });
  return pos;
}
function paste(state: EditorState, plain: string, html = "") {
  const tr = pasteTransaction(state, plain, html);
  if (!tr) return null;
  const next = state.apply(tr);
  next.doc.check();
  return next.doc;
}
const marksIn = (doc: Node) => {
  const out: string[] = [];
  doc.descendants((n) => void n.marks.forEach((m) => out.push(`${n.text}:${m.type.name}`)));
  return out;
};

describe("pegado de texto con marcas en el editor (D1)", () => {
  it("Cmd+A y pegar una línea: reemplaza todo, con formato y sin heredar la negrita", () => {
    const doc = paste(stateAt("**texto en negrita**", "all"), "hola **negrita** y *cursiva*")!;
    expect(docToMarkup(doc.toJSON())).toBe("hola **negrita** y *cursiva*");
    expect(marksIn(doc)).toEqual(["negrita:bold", "cursiva:italic"]);
  });

  it("Cmd+A y pegar varios bloques", () => {
    const doc = paste(stateAt("viejo\n\n- a", "all"), "## T\n\n- uno\n- dos")!;
    expect(docToMarkup(doc.toJSON())).toBe("## T\n\n- uno\n- dos");
  });

  it("selección parcial dentro de una negrita: lo pegado no es negrita", () => {
    // «**abc def**»: se selecciona «c d» (del desplazamiento 2 al 5)
    const doc = paste(stateAt("**abc def**", at("**abc def**", 2), at("**abc def**", 5)), "X **y**")!;
    expect(doc.textContent).toBe("abX yef");
    expect(marksIn(doc)).toEqual(["ab:bold", "yef:bold"]);
    expect(docToMarkup(doc.toJSON())).toBe("**ab**X **yef**");
  });

  it("cursor dentro de negrita: el texto plano pegado no hereda la marca", () => {
    const doc = paste(stateAt("**abc**", at("**abc**", 2)), "zz")!;
    expect(marksIn(doc)).toEqual(["ab:bold", "c:bold"]);
    expect(doc.textContent).toBe("abzzc");
  });

  it("cursor en un ítem de lista: una línea pegada queda en el ítem; varias líneas se unen con espacio", () => {
    const md = "- uno\n- dos";
    expect(docToMarkup(paste(stateAt(md, at(md, 3)), "X")!.toJSON())).toBe("- unoX\n- dos");
    const doc = paste(stateAt(md, at(md, 3)), "a\nb")!;
    expect(docToMarkup(doc.toJSON())).toBe("- unoa b\n- dos");
    expect(JSON.stringify(doc.toJSON())).not.toContain("hardBreak");
  });

  it("cursor en una cita: una línea con marcas y varias líneas con salto", () => {
    expect(docToMarkup(paste(stateAt("> cita", at("> cita", 2)), "X **y**")!.toJSON())).toBe("> ciX **y**ta");
    expect(docToMarkup(paste(stateAt("> cita", at("> cita", 4)), "a\nb")!.toJSON())).toBe("> citaa\n> b");
  });

  it("cursor en un título: varias líneas se unen con espacio", () => {
    expect(docToMarkup(paste(stateAt("## Tít", at("## Tít", 2)), "a\nb")!.toJSON())).toBe("## Tía bt");
    expect(docToMarkup(paste(stateAt("## Tít", at("## Tít", 2)), "**n**")!.toJSON())).toBe("## Tí**n**t");
  });

  it("documento vacío: una línea, varias, y bloques", () => {
    const empty = () => stateAt("", 1);
    expect(docToMarkup(paste(empty(), "hola")!.toJSON())).toBe("hola");
    expect(docToMarkup(paste(empty(), "a\nb")!.toJSON())).toBe("a\nb");
    expect(docToMarkup(paste(stateAt("", "all"), "## T\n\n*x*")!.toJSON())).toBe("## T\n\n*x*");
    expect(docToMarkup(paste(empty(), "## T\n\n> c")!.toJSON())).toBe("## T\n\n> c");
  });

  it("bloques pegados en medio de un párrafo dejan un documento válido", () => {
    const doc = paste(stateAt("abcd", 3), "## T\n\n- x")!;
    expect(docToMarkup(doc.toJSON())).toBe("ab\n\n## T\n\n- x\n\ncd");
  });

  it("lo ajeno al subconjunto queda literal", () => {
    expect(docToMarkup(paste(stateAt("", "all"), "[l](u) `c` ![i](a)")!.toJSON())).toBe("[l](u) `c` ![i](a)");
  });

  it("con HTML que trae formato no interviene (lo resuelve el esquema)", () => {
    expect(pasteTransaction(stateAt("a", 1), "x", "<b>x</b>")).toBeNull();
    expect(pasteTransaction(stateAt("a", 1), "", "")).toBeNull();
  });
});
