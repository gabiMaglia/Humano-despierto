import { expect, test, assertStackUp, ALUMNA, login, loginAs } from "./fixtures";
import { DOCENTE } from "./account";
import { psql } from "./db";

// T-123 · recorrido de punta a punta de una lección de lectura (sin video): la docente la arma con
// texto, imagen y PDF, la publica y prende/apaga la descarga; la alumna inscripta la lee, abre el
// PDF, la completa y llega a la siguiente. El curso es propio de la corrida y se borra al final.
const STAMP = Date.now();
const TITULO = `Lectura e2e ${STAMP}`;
const SLUG = `lectura-e2e-${STAMP}`;
const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);
const PDF_MINIMO = Buffer.from(
  "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n" +
    "3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n",
);

test.afterAll(() => {
  // enrollments no cae en cascada con el curso (ADR-004): primero la inscripción de la alumna.
  psql(`delete from public.enrollments where course_id in (select id from public.courses where slug like '${SLUG}%')`);
  psql(`delete from public.courses where slug like '${SLUG}%'`);
});

const lessonId = (title: string) => psql(`select l.id from public.lessons l join public.courses c on c.id = l.course_id where c.slug = '${SLUG}' and l.title = '${title}'`);

test("lección de lectura: la docente la arma y publica, la alumna la lee y la completa; la descarga sigue al interruptor", async ({ page, browser, request }) => {
  test.setTimeout(240_000);
  await assertStackUp(request);

  // ---- docente: curso, módulo y dos lecciones por el panel
  await loginAs(page, DOCENTE, /\/panel/);
  await page.goto("/panel/docente/nuevo", { waitUntil: "networkidle" });
  await page.getByLabel("Título", { exact: true }).fill(TITULO);
  await page.getByLabel("Disciplina").selectOption("tarot");
  await page.getByLabel("Nivel").fill("Iniciación");
  await page.getByLabel("Precio").fill("240");
  await page.getByRole("button", { name: "Crear curso" }).click();
  await expect(page).toHaveURL(/\/panel\/docente\/cursos\/[0-9a-f-]{36}$/);
  const courseId = page.url().split("/").pop()!;
  expect(psql(`select slug from public.courses where id = '${courseId}'`)).toBe(SLUG);

  // El interruptor nace apagado y solo existe al editar.
  const interruptor = page.getByLabel("Permitir descargar los PDF de este curso");
  await expect(interruptor).not.toBeChecked();

  await page.getByLabel("Nuevo módulo").fill("Módulo de lectura");
  await page.getByRole("button", { name: "+ Módulo" }).click();
  await expect(page.getByLabel("Nueva lección")).toBeVisible();
  for (const title of ["Primera lectura", "Segunda lectura"]) {
    await page.getByLabel("Nueva lección").fill(title);
    await page.getByRole("button", { name: "+ Lección" }).click();
    // El form se limpia al llegar la respuesta: esperar la fila evita escribir el título siguiente antes del reset.
    await expect(page.getByRole("link", { name: new RegExp(title) })).toBeVisible();
    await expect(page.getByLabel("Nueva lección")).toHaveValue("");
  }
  const first = lessonId("Primera lectura");
  const second = lessonId("Segunda lectura");

  // ---- docente: segunda lección, solo texto, publicada (es el destino de «siguiente»)
  await page.goto(`/panel/docente/cursos/${courseId}/lecciones/${second}`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Texto", exact: true }).click();
  const editor = page.getByRole("textbox", { name: /^Texto del bloque 1/ });
  await editor.click();
  await page.keyboard.type("Cierre del tema.");
  await expect(editor).toContainText("Cierre del tema.");
  await page.getByRole("button", { name: "Guardar texto" }).click();
  await expect.poll(() => psql(`select count(*) from public.lesson_blocks where lesson_id = '${second}' and body = 'Cierre del tema.'`)).toBe("1");
  await page.getByRole("button", { name: "Publicar lección" }).click();
  await expect(page.getByRole("button", { name: "Ocultar lección" })).toBeVisible();

  // ---- docente: primera lección con texto, imagen y PDF; sin video
  await page.goto(`/panel/docente/cursos/${courseId}/lecciones/${first}`, { waitUntil: "networkidle" });
  // En borrador no hay vista de alumna a la que mandar: se avisa en vez de ofrecer un 404.
  await expect(page.getByRole("link", { name: "Ver como alumna" })).toHaveCount(0);

  await page.getByRole("button", { name: "Texto", exact: true }).click();
  // T-124 · la docente escribe con el editor visual: título y negrita desde la barra, sin ver marcas.
  const texto = page.getByRole("textbox", { name: /^Texto del bloque 1/ });
  const barra = page.getByRole("toolbar", { name: "Formato del texto" });
  await texto.click();
  await barra.getByRole("button", { name: "Título", exact: true }).click();
  await expect(barra.getByRole("button", { name: "Título", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.type("Para empezar");
  await page.keyboard.press("Enter");
  await expect(barra.getByRole("button", { name: "Título", exact: true })).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.type("Leé con ");
  await barra.getByRole("button", { name: "Negrita", exact: true }).click();
  await expect(barra.getByRole("button", { name: "Negrita", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.type("calma");
  await barra.getByRole("button", { name: "Negrita", exact: true }).click();
  await page.keyboard.type(".");
  await expect(texto).toContainText("Leé con calma.");
  await expect(texto.locator("h2")).toHaveText("Para empezar");
  await expect(texto.locator("strong")).toHaveText("calma");
  // El editor nunca muestra los símbolos de marcado.
  await expect(texto).not.toContainText("**");
  await expect(texto).not.toContainText("##");
  await page.getByRole("button", { name: "Guardar texto" }).click();
  // Lo guardado es el subconjunto de marcas de siempre (diseño §9).
  await expect.poll(() => psql(`select count(*) from public.lesson_blocks where lesson_id = '${first}' and type = 'text' and body = E'## Para empezar\\n\\nLeé con **calma**.'`)).toBe("1");

  // La imagen exige su descripción guardada antes de subir el archivo.
  await page.getByRole("button", { name: "Imagen", exact: true }).click();
  await page.getByLabel("Descripción de la imagen").fill("Una carta del tarot");
  await page.getByRole("button", { name: "Guardar descripción" }).click();
  await expect.poll(() => psql(`select count(*) from public.lesson_blocks where lesson_id = '${first}' and type = 'image' and alt = 'Una carta del tarot'`)).toBe("1");
  await page.locator('input[type="file"][accept*="image"]').setInputFiles({ name: "carta.png", mimeType: "image/png", buffer: PNG_1X1 });
  await expect.poll(() => psql(`select count(*) from public.lesson_blocks where lesson_id = '${first}' and type = 'image' and file_path is not null`)).toBe("1");

  await page.getByRole("button", { name: "PDF", exact: true }).click();
  await page.locator('input[type="file"][accept*="pdf"]').setInputFiles({ name: "apunte.pdf", mimeType: "application/pdf", buffer: PDF_MINIMO });
  await expect.poll(() => psql(`select count(*) from public.lesson_blocks where lesson_id = '${first}' and type = 'pdf' and file_path is not null`)).toBe("1");

  await page.getByRole("button", { name: "Publicar lección" }).click();
  await expect(page.getByRole("button", { name: "Ocultar lección" })).toBeVisible();
  expect(psql(`select video_id is null from public.lessons where id = '${first}'`)).toBe("t");

  // ---- docente: «Ver como alumna» abre la lección en otra pestaña con texto, imagen y PDF
  const verLink = page.getByRole("link", { name: "Ver como alumna" });
  await expect(verLink).toHaveAttribute("target", "_blank");
  const [vista] = await Promise.all([page.context().waitForEvent("page"), verLink.click()]);
  await vista.waitForLoadState("networkidle");
  await expect(vista).toHaveURL(new RegExp(`/leccion/${first}$`));
  await expect(vista.getByText("Leé con")).toBeVisible();
  // La alumna ve el formato que la docente aplicó: título y negrita, sin marcas.
  await expect(vista.getByRole("heading", { name: "Para empezar" })).toBeVisible();
  await expect(vista.locator("strong", { hasText: "calma" })).toBeVisible();
  await expect(vista.getByText("**calma**")).toHaveCount(0);
  await expect(vista.locator('img[alt="Una carta del tarot"]')).toBeVisible();
  await expect(vista.getByRole("link", { name: "Abrir PDF" })).toBeVisible();
  await vista.close();

  // ---- docente: publica el curso; la alumna se inscribe por la base (la inscripción tiene su propio spec)
  await page.goto(`/panel/docente/cursos/${courseId}`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Publicar curso" }).click();
  await expect.poll(() => psql(`select status from public.courses where id = '${courseId}'`)).toBe("published");
  psql(
    `insert into public.enrollments (user_id, course_id, status, granted_by)
     select u.id, '${courseId}', 'active', null from auth.users u where u.email = '${ALUMNA.email}'`,
  );

  // ---- alumna: lee, con la descarga apagada
  const ctx = await browser.newContext();
  const alumna = await ctx.newPage();
  await login(alumna, ALUMNA);
  await alumna.goto(`/leccion/${first}`, { waitUntil: "networkidle" });
  await expect(alumna.getByText("Leé con")).toBeVisible();
  await expect(alumna.getByRole("heading", { name: "Para empezar" })).toBeVisible();
  await expect(alumna.locator("strong", { hasText: "calma" })).toBeVisible();
  await expect(alumna.locator('img[alt="Una carta del tarot"]')).toBeVisible();
  const abrir = alumna.getByRole("link", { name: "Abrir PDF" });
  await expect(abrir).toBeVisible();
  await expect(alumna.getByRole("link", { name: "Descargar", exact: true })).toHaveCount(0);
  const href = (await abrir.getAttribute("href"))!;
  const abierto = await alumna.request.get(href, { maxRedirects: 0 });
  expect(abierto.status()).toBe(302);
  const denegado = await alumna.request.get(`${href}?descargar=1`, { maxRedirects: 0 });
  expect(denegado.status()).toBe(403);

  // ---- docente prende la descarga por los datos del curso; la alumna la ve y el servidor la concede
  await page.goto(`/panel/docente/cursos/${courseId}`, { waitUntil: "networkidle" });
  await page.getByLabel("Permitir descargar los PDF de este curso").check();
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByText("Curso actualizado.")).toBeVisible();
  expect(psql(`select pdf_download_enabled from public.courses where id = '${courseId}'`)).toBe("t");

  await alumna.goto(`/leccion/${first}`, { waitUntil: "networkidle" });
  await expect(alumna.getByRole("link", { name: "Descargar", exact: true })).toBeVisible();
  const concedido = await alumna.request.get(`${href}?descargar=1`, { maxRedirects: 0 });
  expect(concedido.status()).toBe(302);

  // ---- alumna: completa y ve la siguiente
  await alumna.getByRole("button", { name: "Marcar como completada" }).click();
  await expect(alumna.getByText("Lección completada")).toBeVisible();
  expect(psql(`select count(*) from public.lesson_progress p join auth.users u on u.id = p.user_id where p.lesson_id = '${first}' and p.completed and u.email = '${ALUMNA.email}'`)).toBe("1");
  await alumna.getByRole("link", { name: "Siguiente lección" }).click();
  await expect(alumna).toHaveURL(new RegExp(`/leccion/${second}$`));
  await expect(alumna.getByText("Cierre del tema.")).toBeVisible();
  await ctx.close();

  // ---- y la apaga: vuelve el 403
  await page.goto(`/panel/docente/cursos/${courseId}`, { waitUntil: "networkidle" });
  await page.getByLabel("Permitir descargar los PDF de este curso").uncheck();
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByText("Curso actualizado.")).toBeVisible();
  expect(psql(`select pdf_download_enabled from public.courses where id = '${courseId}'`)).toBe("f");
});
