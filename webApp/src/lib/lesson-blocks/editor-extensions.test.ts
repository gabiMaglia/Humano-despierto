import { describe, expect, it } from "vitest";
import { getSchema } from "@tiptap/core";
import { Node } from "@tiptap/pm/model";
import { lessonTextExtensions } from "./editor-extensions";
import { docToMarkup, markupToDoc } from "./editor-doc";

const schema = getSchema(lessonTextExtensions());

describe("esquema del editor de texto (T-124): solo lo de §9", () => {
  it("tiene exactamente los nodos y marcas que entiende el intérprete", () => {
    expect(Object.keys(schema.nodes).sort()).toEqual(
      ["blockquote", "bulletList", "doc", "hardBreak", "heading", "listItem", "orderedList", "paragraph", "text"],
    );
    expect(Object.keys(schema.marks).sort()).toEqual(["bold", "italic"]);
  });

  it("el título es de un solo nivel", () => {
    expect(() => Node.fromJSON(schema, { type: "doc", content: [{ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "x" }] }] }).check()).not.toThrow();
    // level 1 no tiene `## `: el esquema lo acepta como atributo pero el serializador siempre emite `## `
    expect(docToMarkup({ type: "doc", content: [{ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "x" }] }] })).toBe("## x");
  });

  it("las listas no anidan y la cita solo lleva párrafos", () => {
    const nested = { type: "doc", content: [{ type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph" }, { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph" }] }] }] }] }] };
    expect(() => Node.fromJSON(schema, nested).check()).toThrow();
    const quoteWithList = { type: "doc", content: [{ type: "blockquote", content: [{ type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph" }] }] }] }] };
    expect(() => Node.fromJSON(schema, quoteWithList).check()).toThrow();
  });

  it.each([
    "",
    "## T\n\nuna **fuerte** y *suave*\nsigue\n\n- a\n- b\n\n3. c\n\n> q1\n>\n> q2",
    "***a***\n\n**a *b***",
    "\\- literal\n\n1\\. literal",
  ])("lo que produce el intérprete es un documento válido: %j", (md) => {
    const json = markupToDoc(md);
    const node = Node.fromJSON(schema, json);
    expect(() => node.check()).not.toThrow();
    // el editor no cambia el documento al cargarlo
    expect(docToMarkup(node.toJSON())).toBe(docToMarkup(json));
  });
});
