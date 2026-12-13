# Implementation state and routes

> Moved verbatim from `CLAUDE.md` on 2026-11-18 (sections «Actual implementation state» and «Routes that exist»). Same rule as there: if you change
> the code, change this file — a wrong guide is worse than none, because it is trusted.

## Actual implementation state (measured, not aspirational)

| Area | State |
|------|-------|
| `webApp/src` | **~35.5k lines** (35,594 non-test `.ts`/`.tsx` outside `__fixtures__/`, `wc -l`, measured 2026-12-13 after T-123). 48 routes (`page.tsx`), 192 non-test `.ts`/`.tsx` files under `components/`, no mock modules (`lib/mocks/` removed in T-053), `tokens.css`. Real Supabase queries everywhere. Tarot engine (pure, no DB) in `src/lib/tarot/`, with the reading interpreted by lenses, tensions and a reflective answer in `src/lib/tarot/interpret/` (T-094); on top of it, when `GEMINI_API_KEY` is set, `POST /api/tarot/lectura-ia` asks Gemini for a written reading built only from those facts (prompt and output guard in `src/lib/tarot/ai/`, call in `src/lib/server/tarot-ai.ts`, T-106); the template reading always renders first and stays as the fallback; 78 card scans in `public/tarot/rws/`; the owner's 9 brand images in `public/brand/` (WebP, `CREDITS.md`). Tarot text comes from the owner's course material in `docs/TAROT/fuente/` (originals outside git). Natal-chart engine (pure, no DB) in `src/lib/astro/` on `astronomy-engine` (MIT, ADR-017; credits in `src/lib/astro/CREDITS.md`). Its text per position (10 planets x 12 signs and x 12 houses, each with `texto`, `luz`, `sombra`) lives in `src/lib/astro/data/posiciones/<planeta>.json` (T-101), validated on import by `posiciones.ts`; `tonoDe` orders light and shadow by the planet's aspects; Chiron, the node and Lilith keep the generic phrases of `templates.json`. Aspects of Pluto with the other nine planets have their own text by family (conjunction, flowing, tense) in `src/lib/astro/data/aspectos/pluton.json` (T-102, `aspectos-pluton.ts`); every other aspect keeps the generic phrase. The content guards shared by both live in `src/test/guardas-astro.ts`. T-104 rewrote the style of the sign shadows (no sentence opener in more than 12 of the 120 or in more than 2 planets; T-118 put the 120 sign lights under the same cap) and of the sign/house pairs that overlapped; `estilo-textos.test.ts` guards it, plus the Uranus and Neptune aspect texts (second person, no sextile on a conjunction). Each of the 240 positions has its own indexable page `/carta-natal/planetas/[slug]/[posicion]` (T-103; `posicion-rutas.ts` resolves `aries`..`piscis` or `casa-1`..`casa-12`, `PosicionLayout.tsx` renders the texts as they are in the JSON); the planet, sign and house sheets link to them and so does the chart result (`Paragraph.enlaces`). The chart result also shows a table of the 12 house cusps (`CuspsTable.tsx`), flags in the positions table a body at 5° or less before the next cusp with Placidus houses (`limite-casa.ts`, `LIMITE_CASA_GRADOS`, T-110), and offers «Descargar imagen» (the wheel to a PNG in the browser through canvas, `src/lib/ui/wheel-png.ts`, fixed name `carta-natal.png`, CSP untouched) and «Guardar como PDF» (`window.print()` with the print sheet in `globals.css`, which hides everything outside `[data-print-area]`); nothing leaves the browser. T-117 added, all in the browser and without touching what `natal_charts` stores: a triangular aspect grid (`AspectGrid.tsx`, scrolls inside its own region); editable orbs per aspect type, 0° to 12° in 1° steps (`OrbControls.tsx`; `findAspects(points, orbs)` and `aspectsFor` in `src/lib/astro/orbes.ts`; remembered in `localStorage` key `hd.carta.orbes` by `src/hooks/useOrbes.ts`; with the site defaults (`DEFAULT_ORBS`, Urania Trust) the figure uses the server's aspects untouched, and a fixture of the 15/03/1990 14:30 Buenos Aires chart in `components/carta-natal/__fixtures__/` guards that); the wheel, list and grid recompute together inside `ChartFigure.tsx`, the interpretation keeps the site orbs and says so; for a chart without time, `ChartFacts.moonDay` (`luna-sin-hora.ts`) gives the Moon's range over the local civil day and by band (madrugada, mañana, tarde, noche), shown by `LunaSinHora.tsx` (the chart itself stays at noon); the day's edges are the real local midnights (`localDayHours` in `time.ts`, so 23 h and 25 h days are right; with a fixed offset when the one used is not the zone's: LMT or a corrected zone), and `flags.moonSignUncertain` uses the same edges; the header's last item reads «orbes personalizados» when the person's orbs differ (`OrbesEtiqueta.tsx`); and «Guardar PDF corto», a one-page sheet (wheel and positions side by side, aspect grid beside the orbs note, legend and framing note) made by marking the print area with `data-print-corta` (`src/lib/ui/imprimir.ts`, removed on `afterprint`, on leaving print media or when the window gets focus back) so the print CSS hides every `[data-print-largo]` and places each `[data-zona]` on a two-column grid; `e2e/carta-natal-pdf.spec.ts` counts the pages of the real PDF and asks for 20 mm free in the worst cases. The 12 sign sheets and the 120 planet-in-sign pages show the sign's engraved figure (T-109: 12 WebP with alpha, in `public/astro/signos/` (2.5 MB since T-114)); the sheets of Sun, Moon, Mercury, Venus, Mars, Jupiter and Saturno and their 84 planet-in-house pages show the planet's (T-111: 7 WebP with alpha, in `public/astro/planetas/` (1.7 MB for the nine since T-114)). Both are catalogued with size, `alt` and credit in `src/lib/astro/imagenes.ts` and drawn by `components/carta-natal/FiguraAstro.tsx`; made by `webApp/scripts/astro-figuras/`, credits in each `CREDITS.md`; The sheets of Chiron and the North Node show Hevelius' Centaur and Dragon (T-112: 2 WebP with alpha, in `public/astro/puntos/` (459 kB since T-114), alt «Figura del Centauro» / «Figura del Dragón», same credit as the signs); they have no position pages. Neptune and Pluto show Caraglio's engravings after Rosso Fiorentino (1526, Metropolitan Museum, CC0; T-113: 2 WebP with alpha in `public/astro/planetas/` beside Beham's) on their sheet and their planet-in-house pages, and each of the 12 house sheets (`/carta-natal/casas/<n>`) shows its Roman numeral (T-113: 12 WebP with alpha, 300 px tall, ~143 kB in `public/astro/casas/`, composed by `scripts/astro-figuras/numerales.mjs` from Pacioli's I, V and X, 1509). Uranus (Pencz's «Astronomia», Rijksmuseum, CC0; `public/astro/planetas/urano.webp`) and Lilith (Saenredam's «La Caída» with the woman-faced serpent, Rijksmuseum, public domain mark; `public/astro/puntos/lilith_media.webp`) got their figure in T-116, so no body is left without one; their `alt` says what the print shows, not that it is Uranus or Lilith. The 25 figures (12 signs, 10 planets, 3 points) are the whole plate (or a hand-picked rectangle for Hevelius) inside Lucas Cranach the Elder's woodcut frame (Met, CC0; T-114, T-115, T-116): 4.59 MB in total (4.38 MiB), 129 to 228 kB each (126 to 223 KiB; the test caps at 250 KiB), 350 to 662 px wide and 538 to 747 px tall. JSON-LD, spread texts and position titles/descriptions: see `design-language.md`, «Structured data and long text» (T-100). Tests: Vitest (3716 unit tests in 264 files, next to the file; `vitest.config.mts` includes every `src/**/*.test.{ts,tsx}`, T-098) + Playwright (`e2e/`, 37 specs; `lecciones-bloques.spec.ts` of T-123 ran green on an isolated local stack), T-039. |
| `webApp/supabase` | **Schema live.** 58 migrations (last `0086`, video and its block kept together, T-121; `0032` applies before `0031` by timestamp, independent), 29 tables (`lesson_blocks`, ADR-018; `lesson_file_retired`, ADR-019; `tarot_readings`, ADR-016; `places`, `natal_charts`, T-024; `diario_post_courses`, B3; `error_events`, 0078), RLS + per-column grants + guard triggers, 1209 mutation tests (PGlite). Private Storage bucket `uploads`: `avatars/` (T-042), `covers/` (T-047) and `diario/` (B3), uploads only via service_role; its policies are only tested over HTTP by b1. Private bucket `lesson-files` (0084, ADR-019): 25 MiB, PDF and JPG/PNG/WEBP, **no policies at all**; the browser uploads with a signed upload URL for a path the server chose, and the file counts only after `finalizeBlockUploadAction` verifies it; `lesson_blocks.file_path` is tied to `lessons/<course_id>/<lesson_id>/<uuid>.<ext>` by CHECK. Its b1 cases (`lf*`) have not run yet. Fixtures `@test.local` (admin, docente, alumna) in `seed.fixtures.sql`, content seed in `seed.sql`, demo data in `demo.sql`: all **local only**, never run in the cloud (see `webApp/supabase/README.md`). |
| `mobileApp/` | **Empty directory.** No Expo scaffold. **Out of scope for Phase 2.** |
| `packages/tokens` | 763 LOC of the old Cosmos palette (marked historical in its README, D-66) — **consumed by nobody**: `webApp` does not import it (it uses its own `src/styles/tokens.css`) and `mobileApp` does not exist. Kept for when mobile returns. |
| `Gentleman-Skills/` | **Empty directory.** Referenced by the old CLAUDE.md; there is nothing in it. |
| `design_handoff_humano_humano/` | Real. `reference/brote/` (current visual reference, ADR-015); `reference/hifi/` and `reference/design-system/` are the historical Cosmos spec. Never ships. |

### Routes that exist
```
/                                   Landing (stats, disciplines, testimonials from the DB; lunar calendar computed)
/cursos  ·  /cursos/[slug]          Catalogue (7 discipline chips, ?disciplina=<key>) · course page
                                    (objectives, promo video, modality, reviews)
/guias  ·  /guias/[slug]            «Nuestros docentes»: founder card first (B4), then the grid;
                                    profile (route kept, label renamed)
/diario  ·  /diario/[slug]          Magazine by teachers: ?categoria=<key>, signed cover, related courses
/entrar                             Login + register; honours ?next=, else lands by role
/entrar/recuperar                   Request a password-reset link (neutral reply)
/entrar/nueva-clave                 Choose a new password                     [link session]
/auth/callback                      GoTrue code exchange (confirmation, recovery)
/certificado/[code]                 Public certificate verification
/inscribirme/[curso]                308 -> /cursos/[curso] (T-043; enrollment is requested from the course page)
/panel                              Student dashboard                         [auth]
/panel/perfil                       Own profile, all three roles: name, bio,  [auth]
                                    phone, birth date, avatar
/leccion/[id]                       Lesson player (T-122: the teacher's blocks [auth or preview]
                                    in order: text, image, PDF card, video;
                                    «Marcar como completada» via
                                    `confirmLessonRead`; a lesson with no
                                    video has no scrubber or chapters):
                                    YouTube IFrame API,
                                    persisted progress, chapters, notes,      [owner teacher and
                                    Q&A tab (T-030). No session and no         admin open it to
                                    preview: 307 to /entrar?next= (G-06);      answer and moderate]
                                    session without access: 404
/leccion/[id]/archivo/[blockId]     Route Handler (T-120, ADR-019): PDF or  [can read the block:
                                    image of a block (T-122). 302 (`private, no-store`) to  enrolled, preview with
                                    a 60 s signed URL in `lesson-files`;       session, owner, admin]
                                    `?descargar=1` only with
                                    `courses.pdf_download_enabled`. Every
                                    failure is the same empty 403
/circulo  ·  /circulo/[curso]       Campus threads                            [auth]
/panel/docente/**                   Teacher panel: courses, modules, lessons, [teacher]
                                    chapters, resources, diario posts,
                                    announcements (`/panel/docente/anuncios`,
                                    T-031: drafts, publish + mail, withdraw).
                                    A teacher without her own chart
                                    (`natal_charts.is_self`) sees only the
                                    chart form (T-024, product rule)
/panel/docente/cursos/[courseId]/    Lesson editor (T-121): lesson blocks       [owner teacher]
  lecciones/[lessonId]              (text with marks, image, PDF, video):
                                    add at the end, edit, move (RPC 0085),
                                    remove; signed upload to `lesson-files`
.../lecciones/[lessonId]/archivo/   Route Handler (T-121, ADR-019): the        [owner teacher]
  [blockId]                         owner's view of a `pdf`/`image` block.
                                    302 (`private, no-store`) to a 60 s
                                    signed URL; any failure, the same 403
/panel/admin                        Enrollments tab: request queue, grant by  [admin]
                                    mail + slug, searchable paged history
/panel/admin/{usuarios,cursos,invitaciones}  Admin tabs, ?q= search,     [admin]
                                    25 per page by keyset cursor (T-049)
/panel/admin/resenas                Review moderation: report queue, hide     [admin]
/panel/admin/anuncios               Withdraw published announcements (T-031)   [admin]
/panel/admin/errores                Site errors grouped by fingerprint, resolve (0078) [admin]
/tarot                              Tarot online (portada, 9 tiradas: 2 quick + 7 from the workshop)
/tarot/[tirada]                     Tirada interactiva
/tarot/pasado-presente-futuro       308 -> /tarot/cruz-simple (retired spread)
/tarot/lectura                      Lectura por query string (noindex)
/tarot/lectura/[id]                 Tirada guardada                           [auth]
/tarot/cartas  ·  /tarot/cartas/[slug]   Las 78 fichas
/panel/tarot                        Mis tiradas                               [auth]
/carta-natal                        Carta natal: with a saved chart it shows that one («mi carta», else the
                                    latest); form only with none, ?editar=<id> or ?nueva=1 (POST, nothing in the URL)
/carta-natal/[id]                   Saved chart, recomputed on open           [auth, owner; noindex]
/carta-natal/signos/[slug] · /planetas/[slug] · /casas/[n]   Indexable fact sheets (37)
/carta-natal/planetas/[slug]/[posicion]   Planet in sign or house, e.g. marte/tauro, marte/casa-7:
                                    240 indexable pages (10 planets x 24), 404 for anything else
/panel/carta-natal                  Mis cartas natales: delete, mark «mi carta»  [auth]
/invitacion/[token]                 Route Handler: accepts a teacher          [auth]
                                    invitation, refreshes the session claim
/invitacion/invalida                Neutral "invalid or expired" page
/api/csp-report                     POST only: logs csp_violation (no query strings), 20/min per IP
/api/tarot/lectura-ia               POST only (T-106): written tarot reading from Gemini, {parrafos|null};
                                    10/h per user or IP; same-origin only; off without GEMINI_API_KEY;
                                    per-minute cap of model calls per instance (T-108, external-dependencies.md);
                                    with both Turnstile keys, a verified token first (else 403)
/llms.txt                           Text guide of the citable sections (T-099); no DB, rate-limit exempt
/opengraph-image                    Brand OG image (PNG 1200x630, vendored Cinzel, no network)
/cursos/[slug]/opengraph-image-<h>  Course OG image: cover (jpg/png) or generative card; 404 if not
                                    published. Next adds the -<hash> suffix under a dynamic segment
```
Any unknown route renders `src/app/not-found.tsx` (404, `noindex` injected by Next).
`/guias/[slug]` **is** the "Maestra" screen from the original 9-screen plan, renamed.
Auth is enforced twice: `src/proxy.ts` (session + JWT role for routing) and the server layouts
under `(app)/`, which re-read `profiles.role`.
The proxy refreshes the session (`updateSession`) for `/panel` always and, for every other document,
whenever an `sb-` auth cookie is present (T-096 S-03: a Server Component cannot write the refreshed
cookie). Excluded: `/auth/**` and `/invitacion/**` (they build their own session), `/api/**`, OG
images and any path with a file extension.
