# External dependencies not yet provisioned

> Moved verbatim from `CLAUDE.md` on 2026-11-18 (section of the same name). Same rule as there: if you change
> the code, change this file — a wrong guide is worse than none, because it is trusted.

## External dependencies not yet provisioned
Several things block work and require the repo owner's accounts:
- **Supabase cloud project** exists (ref `ovjxgggytdajadlxqety`, production since 2026-11-01).
  Locally the schema runs on PGlite (`npm test`, no PostgREST) and on the Supabase stack
  (`supabase start`, where
  `harness/b1-postgrest-attacks.sh` exercises the HTTP surface). **Never run b1 against the
  cloud**: it creates users, publishes an attack course and weakens a CHECK for a while. Instead,
  with b1 green locally, `bash supabase/harness/cloud-parity.sh` compares, in a READ ONLY
  transaction, the cloud's security surface (`security-surface.sql`: grants, RLS, policies,
  function execute + body hash, triggers, constraints, migrations, POSIX classes of 0012) with
  the local stack. Same surface, same b1 result. Run it before any release; a `<` line is a
  migration not applied in the cloud yet.
- **Supabase Storage limits for `lesson-files`** (T-120, ADR-019): migration 0084 creates the bucket
  (25 MiB, PDF and three image types) on `db push`. The project's *Global file size limit* (Storage
  settings) must stay at or above 25 MiB; on the Free plan it can be at most 50 MB, and the plan
  includes 1 GB of storage and a small egress quota (5 GB in the billing table; the bandwidth page says
  5 GB cached + 5 GB uncached). Each PDF opened or downloaded counts as egress. Checked in the
  Supabase docs on 2026-12-12, not on the cloud dashboard.
- **YouTube Data API v3 key** (`YOUTUBE_API_KEY`, server-side, no `NEXT_PUBLIC_` prefix) —
  lesson duration is resolved by the server from the video, not typed by the teacher.
- **Google OAuth client** (`SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` / `_SECRET`, in
  `webApp/.env.local`; read by the Supabase CLI on `supabase start`, not by Next). Local
  authorised redirect URI: `http://127.0.0.1:54321/auth/v1/callback`. Without them the Google
  button ends in a Google error page.
- **`places` load in the cloud** (T-024): run `npm run places:load` (in `webApp/supabase`) with the
  project's `DATABASE_URL` after applying `0072`; without it the place search returns nothing.
  Check `select extname, extnamespace::regnamespace from pg_extension` first (`pg_trgm`/`unaccent`).
- **Legal consultation on birth data** and **the owner's review of the 78 texts**
  (`templates.json`, `_meta.estado`): they block the T-024 release, not development.
- **Owner's review of the natal-chart position texts** (`docs/ASTROLOGIA/fuente/revision.json` in `pendiente`, questions in `PREGUNTAS-DUENA.md`): written from her course material in `docs/ASTROLOGIA/` (originals outside git, never copied: `verificar-copia.py` fails on 8+ equal words in a row). They never predict and never speak of health, death, money or marriage as fate (`posiciones-cobertura.test.ts`); house 6 speaks of routines and daily work until she decides otherwise.
- **Owner's review of the tarot texts** (`docs/TAROT/fuente/revision.json` in `pendiente`): blocks the tarot release.
- **Auth OTP expiry = 86400** (24 h) in the cloud dashboard (Authentication > Email): the direct
  access of the teacher-invitation mail lives that long (default 1 h). Local: `config.toml`.
- **`CRON_SECRET` in Netlify** (T-098, scopes Functions and Runtime): without it the `mail-retry`
  Scheduled Function calls nothing (`missing_env` in its log) and stuck mails are never retried.
  Its first run re-sends what is stuck from the last 3 days (runbook section 6).
- **Gemini API key** (`GEMINI_API_KEY`, server-side, no `NEXT_PUBLIC_` prefix; T-106): a key from Google AI
  Studio on the school's Google account, free tier, no billing. Without it the tarot shows only the template
  reading. On the free tier Google uses prompts and answers to improve its products (the PO accepted it on
  2026-11-18) and its quota is not published per model, so a `429` can come at any time and only means the
  fallback. Optional `GEMINI_MODEL` (default `gemini-3.5-flash-lite`). The free tier is not offered in every
  country (`400 FAILED_PRECONDITION`); it was checked from Argentina with a real key on 2026-11-18 and works.
  It also has a per-minute cap: about 20 calls in a row produced one `429`. So the server itself stops at
  `GEMINI_CALLS_PER_MINUTE` (12, retries included, `src/lib/server/gemini.ts`, T-108) and answers with the
  template reading past it. The count lives in the memory of each function instance, not in a shared store: several
  Netlify instances at once can add up to more, so it brakes bursts and is not an exact site quota. Health, pregnancy and death
  questions never get a model reading: a word list and the broad health rule (`src/lib/tarot/ai/sensitive.ts`,
  `src/lib/tarot/health-words.ts`) cut them before the call, and the model itself must open its answer with
  `SENSIBLE: SI|NO` (anything but a clean `NO`, without retry, shows the template reading). Any body line that, reduced to its a-z letters, contains `sensible` or is just `si`/`no` also invalidates the output (an honest reading that says «sensible» falls back to templates, accepted). The output guard reads the text with invisible characters as they are, as spaces and removed, and shows a space where one sat between two letters or digits (T-108 rounds 4 and 5: also the exact `dev` fold, line breaks of every kind normalized to `\n`, and a body line made only of si/no, like «Sí / No», invalidates the output).
- **Cloudflare Turnstile** (`NEXT_PUBLIC_TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET_KEY`, T-106): a free widget on a
  Cloudflare account of the school, Managed mode, the site's hostname. With **both** set, `POST /api/tarot/lectura-ia`
  requires a token verified by `siteverify` before calling Gemini (no token or a rejected one: `403 {parrafos:null}`)
  and the CSP adds `https://challenges.cloudflare.com` to `script-src`, `frame-src` and `connect-src`; with either
  missing, the endpoint works without it, and the server logs `tarot_ai_turnstile_misconfigured` once per instance
  with the name of the missing variable (never a value; T-108). `siteverify` must also return the action
  `lectura-ia` and the hostname of `SITE_URL` (a token solved on another hostname is a `403`). `SITE_URL` is read
  without scheme, as `//host`, in capitals or with a trailing dot; if no hostname comes out of it (empty or
  unparseable) the hostname is not compared and the server logs `tarot_ai_turnstile_hostname_unchecked` once per
  instance (reason only). With Cloudflare's test secrets it is not compared, because they always answer
  `example.com`. **Hostnames (the only place this is written):** only the exact hostname of `SITE_URL` gets the
  written reading. `www.<domain>` and the bare `<domain>` are different hostnames, and so is
  `humano-despierto.netlify.app`: a visitor on any of the others gets only the template reading (the tirada still
  works; the log shows `tarot_ai_turnstile_failed` with `reason: "hostname"`). When a custom domain arrives, set
  `SITE_URL` to the hostname visitors actually land on and redirect the others to it. Only the written reading is protected. Local test keys and their behaviour are in `webApp/.env.example`.
- **Gmail App Password** (T-090, stopgap until a domain exists): 2-step verification on
  `despiertohumano@gmail.com`, an App Password, then `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`,
  `SMTP_SECURE=true`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM_ADDRESS=despiertohumano@gmail.com`.
  About 500 mails/day; no SPF/DKIM work needed. Replaces Resend until a domain is bought.
- **Resend** (ADR-014, needs a domain): account, `RESEND_API_KEY`, and the domain of `MAIL_FROM_ADDRESS` verified
  with SPF (`TXT` + `MX`, or `CNAME`, on `send.<domain>`) and DKIM (`TXT` on
  `resend._domainkey.<domain>`), checkable with `nslookup -type=TXT resend._domainkey.<domain>`.
  Without it every real send is a `403`, which retires the slot (see recovery above).

Secrets go in `webApp/.env.local` (gitignored). `SUPABASE_SERVICE_ROLE_KEY` and `RESEND_API_KEY`
must **never** carry the `NEXT_PUBLIC_` prefix: the first bypasses RLS entirely, the second sends
mail as the school, and the prefix would ship either to the browser.
