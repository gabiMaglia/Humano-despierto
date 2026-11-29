# History of this guide

> Moved verbatim from `CLAUDE.md` on 2026-11-18 (section «History»). Same rule as there: if you change
> the code, change this file — a wrong guide is worse than none, because it is trusted.

## History
On 2026-11-28 T-116: Uranus (Pencz's Astronomy) and Lilith (Saenredam's Fall, with the woman-faced serpent) get their figure inside the Cranach frame; no planet or point is left without one.
On 2026-11-28 T-115: the frame of the 23 figures changes from Ambrosius Holbein's (British Museum, non-commercial) to Lucas Cranach the Elder's title border (Metropolitan Museum, CC0), chosen by the owner; scenes whole at 60 % height, side columns repeated whole; `orla.json` now holds measured pixel coordinates.
On 2026-11-28 T-114: silhouette cutouts (polygons) replaced by the whole plate inside Ambrosius Holbein's 1517 woodcut border for the 23 figures of signs, planets and points; `enmarcar.mjs`, `previsualizar.mjs` and per-series framing files replace the polygon scripts.
On 2026-11-28 T-113 (trial, not merged until the owner approves): Neptune and Pluto show Caraglio's engravings cut out of their niche, and the 12 house sheets show a Roman numeral composed with Pacioli's letters in a lightened grey ink; `Figura` now carries its own credit and `numeral` flag.
On 2026-11-28 T-112: the sheets of Chiron and the North Node show Hevelius' Centaur and Dragon (1690, public domain); `imagenes.ts` gains `POINT_IMAGES` and `figuraDeCuerpo`, the scripts a third series (`puntos`).
On 2026-11-28 T-111: the seven classical planets show Beham's 1539 engraving (CC0) on their sheet and in their planet-in-house pages; the figure component, the catalogue and the scripts now serve both series (`FiguraAstro`, `imagenes.ts`, `scripts/astro-figuras/`).
On 2026-11-28 T-109: the 12 sign sheets and the planet-in-sign pages show the sign's Hevelius engraving (1690, public domain) as ink on transparent; planets and houses have no figure yet.
On 2026-11-19 T-106 (QA round 2): stricter output guard (general rule future + concrete outcome, invented major arcana, links and phones), one list of forbidden terms in `src/content/forbidden-terms.ts`, and Cloudflare Turnstile in front of the written reading when both keys are set.
On 2026-11-18 T-106: the tarot reading adds a text written by Gemini (free tier) from the engine's facts, guarded before it is shown; the template reading stays as the instant fallback.
On 2026-11-18 T-103: the 240 planet-in-sign and planet-in-house texts have their own indexable page, linked from the sheets, the chart result and the sitemap.
On 2026-11-18 T-102: aspects of Pluto with the other nine planets read their own text by family instead of the generic phrase.
On 2026-11-18 T-101: the natal chart reads a text of its own per planet in sign and in house (240 entries with light and shadow) instead of three generic phrases glued together.
On 2026-11-13 T-098 (post-audit robustness, `engram/qa/AUDIT-general-2026-11-13.md`): typed confirmation for module/lesson deletes (G-01), Netlify mail-retry cron and mails in `after()` (G-02, D-127), `npm test` in the Netlify build (G-03), player actions return results (G-04), login redirect for `/leccion` (G-06), `cache()` on `getCurrentUser` (G-07), Vitest glob include (G-10), note body cap (0082, G-11).
On 2026-11-13 T-097 (part A) paid debt: account shown after an invitation link (NB-1), minimatch override, neutral action errors (D-120), drafts cut for a downgraded teacher (0081, D-121), retry of capped transactional mails (D-128).
On 2026-11-13 T-096 closed the session-isolation audit (`engram/qa/AUDIT-sesiones-2026-11-13.md`, S-01..S-07): migration 0080, invitation access never replaces an open session, session refresh on every document, one service_role factory (`createServiceRoleClient`).
On 2026-11-12 T-094: lectura interpretada por lentes, tensiones y respuesta reflexiva (`src/lib/tarot/interpret/`).
On 2026-11-12 the tarot was rebuilt on the owner's course material (78 rewritten cards, suits, 9 spreads with groups and reflection, migration 0079).
On 2026-11-08 the owner's content document replaced the landing, footer, catalogue, teachers, journal and tarot copy and added the cosmic surfaces (blocks A and C of `docs/superpowers/specs/2026-11-08-contenidos-duena-design.md`).
On 2026-10-22 T-060 replaced the Cosmos design language (dark theme, Cinzel, no raster, three.js
login canvas) with «Brote» (ADR-015); the old rules were deleted, not kept as an alternative.
Until 2026-10-21 this file still described the state of 2026-08-06 (3.6k LOC, 11 routes, "the
player has no video"); corrected by T-038 after QA rejected it.
Until 2026-08-06 this file claimed Phase 1, "webApp: scaffold only, Landing not started", and
"mobileApp: Landing implemented, ZodiacWheel built". All three were false in both directions:
the webApp had 11 routes and the mobileApp was an empty directory. It also pointed at a
`Gentleman-Skills/curated/` skill set that does not exist. Corrected by ticket T-009.

2026-11-28 (T-110): the natal chart gained a cusp table, a «near the house limit» flag (5°, Placidus only, to confirm with the owner) and image/PDF download. The PDF is the browser's print dialog, not a library: the print sheet hides everything outside `[data-print-area]` with `:has()` because the result lives inside the form.
2026-11-29 (T-117): aspect grid, editable orbs, Moon range without birth time and a one-page PDF. Orbs are a parameter of the pure `findAspects` and the recompute is client-side; with the defaults the server's aspects are used as they come, so the default chart cannot drift. The plan also asked for "sunrise" as an alternative reference for an unknown time: not done, because `natal_charts` stores only `birth_time = null` and a saved chart would reopen at noon; it needs a column (migration) and the owner's decision. The time band only narrows where the Moon was; it does not move the chart. QA round 1 rejected it: the Moon's day was taken as noon ± 12 h, wrong on 23/25 h days (now the real local midnights, and `moonSignUncertain`, which had the same flaw since T-024, moved to them: the only output difference with the previous engine, and only on clock-change days); the short PDF spilled to a second page with custom orbs (now a two-column sheet, measured by an e2e that counts PDF pages); and the e2e spec broke because the grid also has an «Ascendente» row header.
