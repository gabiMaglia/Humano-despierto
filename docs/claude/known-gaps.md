# Known gaps

> Moved verbatim from `CLAUDE.md` on 2026-11-18 (section «Known gaps», measured 2026-10-21 and updated since). Same rule as there: if you change
> the code, change this file — a wrong guide is worse than none, because it is trusted.

### Known gaps (measured 2026-10-21, see `docs/superpowers/specs/2026-10-21-cierre-funcional-master.md`)
- **Lesson resources and PDF blocks are served by routes after an access check.** A `lesson_resources`
  row opens through `GET /leccion/[id]/recurso/[resourceId]` (302 to the Drive link, same empty 403 for
  every failure, `lessonResourceGet`); a PDF block opens through `GET /leccion/[id]/archivo/[blockId]`
  and downloads with `?descargar=1` only when the teacher turned on «Permitir descargar los PDF de este
  curso» (`courses.pdf_download_enabled`, T-123). The Drive link itself is still a link: whoever
  receives it from the 302 can share it.
- **«Ver como alumna» needs a published lesson** (T-123): `getLessonAccess` returns `null` (404) for a
  lesson with `is_published = false`, owner included, so the editor shows the link only once the lesson
  is published and says so before. Serving the draft to its owner is a change in `lesson-player.ts`
  (`resolvePlayerAccess` already lets the owner view). Not done in T-123 on purpose: it is debt D-T123-1.
- **Google OAuth is wired but unproven against Google** (T-041): it needs the PO's OAuth client
  credentials (see "External dependencies"); e2e only intercepts `/auth/v1/authorize`.
- **Profiles are not editable** and there is no Storage usage (T-042).
- **Mail transport is chosen by `MAIL_TRANSPORT`** (T-054, ADR-014, T-090): `smtp` (default) is a
  hand-rolled client on `node:net`/`node:tls`. Against loopback (Mailpit) it needs no AUTH and no
  TLS. Against any other host it needs `SMTP_USER` + `SMTP_PASS` **and** TLS (`SMTP_SECURE=true`
  for 465, or `SMTP_REQUIRE_TLS=true` for 587/STARTTLS), otherwise `register()` refuses to boot
  (credentials never travel in clear, in any `NODE_ENV`). `resend` posts to Resend's HTTP API.
  **Gmail option** (no domain yet): `SMTP_HOST=smtp.gmail.com`, an App Password as `SMTP_PASS`,
  and `MAIL_FROM_ADDRESS` = the Gmail address itself (Gmail rewrites any other From). Limit
  about 500 recipients/day; 550/554 `5.4.5` (daily quota) is classified transient and retried,
  535/534/530 (bad credentials) and other 5xx are permanent. `SMTP_PASS` is redacted from logs
  and error messages. `src/instrumentation.ts`
  validates the mail config in `register()` and the server does not start if it is invalid.
  A permanent provider failure (Resend or SMTP) retires the `mail_log` slot with `last_error`
  (`permanent:<status>/<name>`, migration 0036). After fixing a bad key or domain, recover with
  `delete from mail_log where sent_at is null and last_error ~ '^permanent:(401|403|535)/'` —
  never delete the `409` rows: that mail may already have gone out.
  A mail that hits a send cap is not an attempt: the slot is released (`release_rate_limited_mail_slot`)
  and `/api/mail/retry` (`retryPendingMail`, `CRON_SECRET`) re-runs announcements and, since T-097
  (D-128), transactional mails up to 3 days old with today's data (no «approved» mail for an
  enrollment no longer active). Since T-098 (G-02, closes D-127) the Netlify Scheduled Function
  `webApp/netlify/functions/mail-retry.mts` POSTs to it every 15 min with `Bearer CRON_SECRET`
  (logic in `src/lib/deploy/mail-retry-cron.ts`). A run stops starting sends ~2.5 s before an
  8 s budget (`MAIL_RUN_BUDGET_MS`; not a hard cap: a started send may last the 5 s transport timeout,
  worst case ~10.5 s; Netlify allows 60 s synchronous, 30 s scheduled); an announcement sent in the publish
  `after()` stops at 6 s and leaves one released slot so the cron resumes it, skipping recipients
  already confirmed. Orphan pending slots (recipient no longer enrolled, no resolvable mail,
  announcement withdrawn) are retired as `permanent:000/<cause>` so they never hold the 2 per-run slots.
  Enrollment (approve, reject, grant) and course-completed mails go out in
  `after()` through `mailAfterResponse` (`src/lib/server/mail/after-mail.ts`), never awaited in the
  request. SMTP connections are not reused per batch (the hand-rolled client is one dialog per send; debt D-129).
- **Server Actions never return the engine's message** (T-097, D-120). `actionError(err, msg)`
  (`src/lib/server/action-error.ts`) logs the detail as `action_failed` and returns `msg`; only a
  `UserFacingError` (`requireTeacher`, `assertOwnsCourse`, `assertOwnsPost`) passes its own text.
  A locator write rejected by the 0038 sweep tells the teacher to ask the admin and logs
  `locator_already_public` with the table; authenticated-only text (Q&A, notes, Campus) stays in
  the sweep on purpose (preview Q&A and the general thread are read by any registered account).
- **Error capture is our own, not Sentry** (migration 0078, 2026-11-09). `onRequestError`
  (`src/instrumentation.ts` -> `request-error.ts`) and the error.tsx reports (`client-error.ts`, only
  errors born in the browser: with a digest the server already recorded it) go to
  `recordErrorEvent` (`src/lib/server/error-events.ts`): grouped by fingerprint (source + path with
  ids as `:id` + redacted message) in `error_events` (service_role only, via `record_error_event`).
  The first time, a mail to `ERROR_ALERT_EMAIL` (else `MAIL_FROM_ADDRESS`); then at most once per
  fingerprint per 24 h, 3/h and 10/day overall, max 2000 fingerprints, swept after 30 days idle.
  The admin reads and resolves them in `/panel/admin/errores`. It never throws: its own failures
  go to `log.warn`. `notFound()`/`redirect()` (digest `NEXT_*`) are not errors, nor are a thrown
  `UserFacingError` or `RateLimitError` (`request_expected_error` at warn level, T-098 G-04).
- **The player's progress and note actions return `{ ok: false, error }`, never throw** (T-098,
  G-04, `src/lib/player/action-result.ts`): no session, missing note, rate limit and engine errors
  (via `actionError`) come back in Spanish; the player shows the action's own message (e.g. «Tu sesión se cerró. Volvé a iniciar sesión para guardar.»,
  or «No pudimos guardar tu avance. Revisá tu conexión: seguimos intentando.» on a network failure)
  (`ProgressSaveNotice`). `lesson_notes.body` is capped at 4000 characters in the action and by the
  CHECK `lesson_notes_body_max_length` (migration 0082, born `not valid` and validated only when no
  row violates it; if the cloud has longer notes it stays NOT VALID and `cloud-parity.sh` shows one
  expected diff: run the SQL in `docs/deploy-netlify.md` §7 before the release). `requireTeacher()` in `cursos/[courseId]/actions.ts` and `requireSession()` in
  `circulo/actions.ts` run inside the `try`; `panel/docente/actions.ts` and `diario/actions.ts`
  still call `requireTeacher()` outside it.
- **Deleting a module or a lesson from the course editor asks to type its title** (T-098, G-01,
  `components/teacher/DeleteConfirm.tsx`), with the number of students with progress counted on the
  server (`getStudentProgressCounts`, service_role after `assertOwnsCourse`). There is no DB guard:
  the cascade still deletes their progress, notes and questions.
- **Lesson files can be orphaned** (T-120, ADR-019): an object uploaded to `lesson-files` and never
  confirmed (tab closed; a confirmation rejected for anything but its content, which on purpose
  deletes nothing; or the 2 h upload token reused after the server deleted the object) stays under `lessons/<course>/<lesson>/` with no row. There
  is no periodic sweep. `removeLessonFilesUnder(courseId, lessonId?)` walks Storage, not the table, so
  deleting the module, the lesson or the course collects them (T-121: `deleteModuleAction`,
  `deleteLessonAction` and `deleteCourseAction` call `cleanupDeletedLessonFiles` after the row is gone). A failed delete logs
  `lesson_files_orphan` / `lesson_files_cleanup_failed`. `removeLessonFilesUnder` refuses while the
  lesson or course still exists (a confirmation in flight could attach an object the sweep deletes).
  Retired paths whose object was not deleted yet (`lesson_file_retired.object_removed_at is null`)
  are cleaned by `sweepRetiredLessonFiles(50)` after every block, module, lesson or course delete
  (T-121); there is no cron, so a school with no deletes keeps them until the next one. The
  2 h upload token can recreate the object of a retired path after it was deleted: an orphan only
  the folder sweep collects.
- **Block editor upload, tried in a real browser** (T-121 round 2, isolated local stack, Chromium): PDF
  and image confirm in about 1 s. Round 1 hung in «Verificando…»: Next's global `fetch` dedupes every GET
  without a `signal` by `tee()`-ing the body and keeping the other branch unread, so `await
  reader.cancel()` never resolved. A server-side `fetch` that reads only part of a body must pass its own
  `signal` and must not await `cancel()` (`readHead` in `lib/server/lesson-files.ts`). The b1 `lf*` cases
  against Storage still have not run. Progress is shown by stage, not by bytes (`fetch` gives no upload
  progress).
- **Moving a block while its lesson is deleted can deadlock** (T-121, O5, reasoned, not reproduced): the
  move holds the block rows and asks for the lesson row; the cascade holds the lesson and asks for the
  blocks. Postgres cancels one and the teacher sees the generic error. Accepted.
- **«Abrir PDF» uses the browser's viewer** (design §6, accepted for stage 1): a student with access
  can save the PDF from there even when the course does not allow downloads; turning downloads off
  only removes the `?descargar=1` link. `download` is not part of the Storage signature, so the
  open URL (60 s) also accepts it appended by hand (ADR-019 (7)).
- **The PDF check is the `%PDF-` signature at byte 0 only** (T-120, ADR-019): a polyglot that starts
  with `%PDF-` and carries HTML passes. Storage serves it as `application/pdf` from the Supabase
  domain, not the site's. The signed URL lives 60 s: enough to start reading a
  large PDF, not to resume a cut download later (the route signs a new one on each request).
  A preview lesson opened without a session shows no PDF (the block-reading rule has no `anon`).
- **Founder content is on HOLD** (B4): the flag and the card exist, but no founder profile is
  seeded; the owner loads her own photo and bio. `/guias` shows only the grid until the admin
  marks her.
- **`e2e/lecciones-bloques.spec.ts` (T-123) runs against an isolated stack** (project id and ports
  moved by hand in `supabase/config.toml`, never committed; `DBC=supabase_db_<id>` and the Supabase
  variables on the command line, nothing read from `.env.local`). It builds a course of its own and deletes it
  at the end; it needs the e2e lock `.claude/locks/e2e` like the rest.
- **Block B e2e specs never ran** (`catalogo-disciplinas`, `modalidad`, `diario-revista`,
  `creadora`): written and listed by Playwright, pending a local stack with 0074-0077 applied.
- **Tarot output guard is best effort** (T-108): `src/lib/tarot/ai/guard.ts` rejects dates, promises and contacts by
  pattern. Dates and certainties need a marker plus an event verb («en el corto plazo se concreta»), so honest prose
  («pensar a largo plazo») passes and paraphrases outside the lists also pass. The model prompt and the verdict line
  are the other two layers; the guard does not claim full coverage of Spanish.
- **Homoglyphs are a bounded table** (T-118): `latinizeBare` in `src/lib/tarot/fold.ts` maps a fixed list of Cyrillic
  and Greek look-alikes to Latin, before and after NFKD without marks (so «ά», «ё» and mathematical Greek reach the
  table too), and is one more reading in the question cut, the verdict body and the output guard. On verdict body
  lines `skeleton` (also l/1 as «i») is compared word by word, never with the letters glued together, and the sí/no
  repetition is read without l→i (so «Sil» passes). Every rule added there has to let through what `main` let
  through: `__fixtures__/t118-honest.ts` holds the honest questions and bodies that guard it. The PO closed this line
  on 2026-12-12: other scripts, digits for letters in the question («sa1ud») and paraphrase are discarded, not
  pending. Health questions in plain words that the list misses («¿Me duele el pecho, es grave?», «¿Me sirven las
  pastillas?») depend on the model's verdict, as in `main`.

- **Student lesson view (T-122):** the signal rule above holds: nothing in T-122 does a server `fetch` that reads a partial body. Images carry no known width/height (`lesson_blocks` stores no dimensions), so a lesson may shift layout while they load. `lessonFileGet` is 600 per 10 min because each image is a request.
- **Lesson text editor (T-124), what is not done or checked:** (a) the weight of the editor chunk was measured with a standalone minified bundle
  (about 110 KB gzip, 350 KB minified, without React), not with `next build` (the ticket forbade it); (b) the toolbar has no undo/redo buttons, only the
  keyboard shortcuts; (c) there is no placeholder in the empty editor; (d) when bold, bold+italic, italic and plain text follow each other with nothing
  in between (an ordinary sequence, not a rare one) the editor stores an invisible separator U+200B so the interpreter can tell the marks apart. The
  interpreter consumes it and never draws it (the student's DOM has no U+200B, so copying the text does not carry it); it does not pile up (opening
  the block drops it and saving decides again), the database treats it as invisible (`lesson_block_text_has_content`), but it **counts toward the 20 000
  characters** and stays in the stored text; (e) pasting Word lists gives plain paragraphs (Word sends them as styled paragraphs, not `<ul>`); (f) e2e/Playwright
  on macOS: `Control+B` moves the caret, the shortcut is `ControlOrMeta+B`; (g) **the backslash is now an escape**, so text already stored can look
  different to students: `a\*b` shows `a*b`, `C:\\server` shows `C:\server`, `x\.y` shows `x.y`, `\#`, `\>` and `\-` lose the backslash. A `\` before any
  other character is untouched (`C:\Users\ana` is as before). Worth telling teachers whose texts carry paths or formulas; (h) a line with only `>` between
  two quote lines now separates paragraphs of that quote; anywhere else it is drawn as `>` like before; (i) pasted HTML is rebuilt from an allow-list
  before the browser parses it (`sanitizePastedHtml`: only text tags, only bold/italic from `style`, no `on*`, no `img`/`svg`/`script`/...), so a
  hostile paste never creates a live DOM node, whatever the CSP does; table cells come out separated by a space and rows as paragraphs; (j) a `<blockquote>`
  with a heading inside pastes as an empty quote plus the heading (the text is kept).
