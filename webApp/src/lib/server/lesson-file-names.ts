import "server-only";
import { createHash } from "node:crypto";
import type { LessonFileKind } from "@/lib/validation/lesson-files";

/**
 * Nombre del objeto en `lesson-files` para un bloque y el `fileId` que devolvio el pedido de subida
 * (T-120 ronda 2, B1). Sale de un hash del bloque y del uuid del fileId, sin estado guardado: la
 * confirmacion lo recalcula, y el mismo fileId usado con otro bloque nombra OTRO objeto. Asi un
 * objeto pedido para un bloque no se puede adjuntar a otro, ni un rechazo de otro bloque lo alcanza.
 * Sin secreto a proposito: no se busca ocultar el nombre sino que nadie pueda elegirlo; para hacer
 * coincidir el objeto de otro bloque habria que encontrar una preimagen de SHA-256.
 */
export function objectNameFor(blockId: string, fileUuid: string, kind: LessonFileKind): string {
  const hex = createHash("sha256").update(`lesson-file:${blockId}:${fileUuid}`).digest("hex");
  const uuid = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
  return `${uuid}.${kind}`;
}
