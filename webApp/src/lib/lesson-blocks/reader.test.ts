import { describe, expect, it } from "vitest";
import { splitLeadingVideo, toReaderBlocks, type ReaderBlockRow } from "./reader";

const LESSON = "11111111-1111-4111-8111-111111111111";
const row = (over: Partial<ReaderBlockRow> & Pick<ReaderBlockRow, "id" | "position" | "type">): ReaderBlockRow => ({
  body: null, alt: null, caption: null, file_name: null, size_bytes: null, updated_at: "2026-12-13T10:00:00Z", ...over,
});
const opts = { lessonId: LESSON, hasVideo: false, signedIn: true, downloadEnabled: false };

describe("toReaderBlocks", () => {
  it("ordena por posicion y mapea cada tipo", () => {
    const out = toReaderBlocks(
      [
        row({ id: "b2", position: 2, type: "image", alt: "Una carta", caption: "Pie", size_bytes: 1000 }),
        row({ id: "b1", position: 1, type: "text", body: "## Hola" }),
        row({ id: "b3", position: 3, type: "pdf", file_name: "Apunte.pdf", size_bytes: 2048 }),
      ],
      opts,
    );
    expect(out.blocks).toEqual([
      { id: "b1", type: "text", body: "## Hola" },
      { id: "b2", type: "image", src: `/leccion/${LESSON}/archivo/b2?v=2026-12-13T10%3A00%3A00Z`, alt: "Una carta", caption: "Pie" },
      { id: "b3", type: "pdf", name: "Apunte.pdf", sizeLabel: "2 KB", openHref: `/leccion/${LESSON}/archivo/b3`, downloadHref: null },
    ]);
  });

  it("el PDF ofrece descarga solo si el curso la permite", () => {
    const pdf = row({ id: "b3", position: 1, type: "pdf", file_name: "A.pdf", size_bytes: 10 });
    const on = toReaderBlocks([pdf], { ...opts, downloadEnabled: true }).blocks[0];
    expect(on).toMatchObject({ downloadHref: `/leccion/${LESSON}/archivo/b3?descargar=1` });
  });

  it("descarta lo vacio: texto en blanco, imagen o pdf sin archivo", () => {
    const out = toReaderBlocks(
      [
        row({ id: "a", position: 1, type: "text", body: "   \n" }),
        row({ id: "b", position: 2, type: "image", alt: "x" }),
        row({ id: "c", position: 3, type: "pdf" }),
      ],
      opts,
    );
    expect(out.blocks).toEqual([]);
  });

  it("sin sesion no entrega imagen ni pdf y cuenta los bloqueados", () => {
    const out = toReaderBlocks(
      [
        row({ id: "a", position: 1, type: "text", body: "hola" }),
        row({ id: "b", position: 2, type: "image", alt: "x", size_bytes: 5 }),
        row({ id: "c", position: 3, type: "pdf", file_name: "A.pdf", size_bytes: 5 }),
      ],
      { ...opts, signedIn: false },
    );
    expect(out.blocks.map((b) => b.type)).toEqual(["text"]);
    expect(out.lockedBlocks).toBe(2);
  });

  it("con video y sin bloque video, el video va primero", () => {
    const out = toReaderBlocks([row({ id: "a", position: 1, type: "text", body: "hola" })], { ...opts, hasVideo: true });
    expect(out.blocks.map((b) => b.type)).toEqual(["video", "text"]);
  });

  it("un bloque video sin video en la leccion no se dibuja", () => {
    const out = toReaderBlocks([row({ id: "v", position: 1, type: "video" })], opts);
    expect(out.blocks).toEqual([]);
  });

  it("el bloque video queda en su posicion", () => {
    const out = toReaderBlocks(
      [row({ id: "a", position: 1, type: "text", body: "hola" }), row({ id: "v", position: 2, type: "video" })],
      { ...opts, hasVideo: true },
    );
    expect(out.blocks.map((b) => b.type)).toEqual(["text", "video"]);
  });

  it("nunca expone file_path ni la URL de Storage", () => {
    const dirty = { ...row({ id: "b", position: 1, type: "pdf", file_name: "A.pdf", size_bytes: 5 }), file_path: "lessons/x/y/z.pdf" };
    const json = JSON.stringify(toReaderBlocks([dirty], opts));
    expect(json).not.toContain("lessons/x");
    expect(json).not.toContain("supabase");
  });
});

describe("splitLeadingVideo", () => {
  it("separa el video si es el primer bloque", () => {
    const blocks = [{ id: "v", type: "video" as const }, { id: "t", type: "text" as const, body: "x" }];
    expect(splitLeadingVideo(blocks)).toEqual({ leadingVideo: true, rest: [blocks[1]] });
  });
  it("si no es el primero, no toca nada", () => {
    const blocks = [{ id: "t", type: "text" as const, body: "x" }, { id: "v", type: "video" as const }];
    expect(splitLeadingVideo(blocks)).toEqual({ leadingVideo: false, rest: blocks });
  });
});
