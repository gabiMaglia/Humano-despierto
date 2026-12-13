/** La única dirección de un archivo de bloque que ve el editor: la ruta del panel que verifica a la dueña y redirige. */
export function ownerFileHref(courseId: string, lessonId: string, blockId: string, version?: string): string {
  const href = `/panel/docente/cursos/${courseId}/lecciones/${lessonId}/archivo/${blockId}`;
  return version ? `${href}?v=${encodeURIComponent(version)}` : href;
}
