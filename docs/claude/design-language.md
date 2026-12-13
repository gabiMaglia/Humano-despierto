# Design language and SEO

> Moved verbatim from `CLAUDE.md` on 2026-11-18 (sections «Design language» and «SEO metadata»). Same rule as there: if you change
> the code, change this file — a wrong guide is worse than none, because it is trusted.

## Design language (hard constraints)
**«Brote»** (ADR-015, PO 2026-10-22). Spec: `docs/superpowers/specs/2026-10-22-rediseno-brote-design.md`;
visual reference: `design_handoff_humano_humano/reference/brote/b4-brote2.html`.
- **One light theme, with cosmic surfaces** (ADR-015 extended, PO 2026-11-08: «Brote + acentos
  cósmicos»). No `data-theme`, no toggle, no dark mode. The site stays light; four surfaces carry the
  class `.cosmico` (`globals.css`): the landing hero, the lunar calendar band, the `/tarot` header and
  the `/tarot` closing block. Cosmos and `pergamino` are still gone.
- **Cosmic tokens** (`tokens.css`, `@theme inline`): `noche` `#0E1430` · `indigo` `#2A2F6B` · `oro`
  `#D9B45A` · `--velo-min` `0.78`. They exist **only inside `.cosmico`**: a file that uses
  `bg|text|border|fill|stroke-(noche|indigo|oro)` must declare `cosmico` or
  `src/lib/ui/cosmic-tokens.test.ts` fails. Inside: text `papel` or `oro`, focus `oro`; `oro` as text
  only on solid `noche`/`indigo`, never on an image. A photo under text takes `.cosmico-velo` (>= 70 %
  `noche`). Every pair is checked in that test (>= 4.5:1 text, >= 3:1 focus). The `primary` button
  (`miel` + `bosque` text) does not change. The footer stays `bosque`.
- **Semantic tokens only**, defined once in `webApp/src/styles/tokens.css` and exposed to Tailwind
  by `@theme inline` in `src/styles/globals.css`. Palette **«Noche y oro»** (owner, 2026-11-09); the
  token names are historical (`bosque` is now night blue, `salvia` lavender-grey, `miel` gold):
  `fondo` `#F7F5F0` · `papel` `#FFFFFF` · `salvia-100` `#ECEBF3` · `salvia` `#D9D7E6` · `linea` `#E2E0EA` ·
  `tinta` `#262B45` (body text) · `bosque` `#141A38` (headings, secondary button, footer) · `bosque-700` ·
  `suave` `#555B78` (secondary text) · `miel` `#D9B45A` (primary button, `bosque` text on it: 8.6:1) ·
  `miel-hover` `#E4C373` · `miel-800` `#7A5A12` (links, accent text) · `miel-100` (tags) · `musgo` `#5A6390`
  (**icons and illustration only, never text**) · `error` `#A8322A` · `exito` `#2F6B45`. Cosmic accents
  `noche`/`indigo`/`oro` live only inside `.cosmico`. No `cosmos`, `lila`,
  `ink`, `gold` or `hh-` class names in `webApp/src`. The mail layout (`src/lib/server/mail/layout.ts`)
  and the OG images (`src/lib/og/brand.tsx`) carry the same palette as literals. Tailwind's default
  palette (`red-400`…) is not used for text either: errors are `text-error`. Radii `sm` 8 · `md` 12 · `lg` 18 · `pill`.
- **Text contrast ≥ 4.5:1.** No light text on light backgrounds, no opacity on text colours and no
  `opacity-*` on a container that holds text (a state such as «Completado» or «Mensaje borrado» is a
  background plus a label). Only genuinely inactive controls (`disabled:`, locked lessons) and
  illustration are dimmed. Never `text-suave`/`text-miel-800` on `bg-salvia`, never white on `miel`.
  The focus ring is `miel-800`; on dark surfaces (`bg-bosque`, `.sobre-oscuro`) it switches to `miel`.
- **Font: Plus Jakarta Sans only**, via `next/font/google` in `src/app/layout.tsx` (`--font-jakarta`,
  served from our origin, so CSP `font-src 'self'` is enough). `font-display`, `font-body` and
  `font-quote` still exist and all point to it; heading weight comes from the base styles.
  (OG images still render with the vendored Cinzel in `src/assets/fonts/` until T-061, D-61.)
- **Buttons:** `Button` / `ButtonLink` (`src/components/atoms/Button.tsx`), variants `primary` ·
  `secondary` · `outline` · `ghost`, sizes `md` (48px) · `sm` (40px), optional `arrow`. The variant
  CSS lives only in `globals.css` (`.btn-*`); a screen picks a variant, it never styles a button.
- **Dates and times:** `molecules/DateField` (segments DD/MM/AAAA plus a calendar popover with month
  and year selectors) and `molecules/TimeField` (HH:MM, 24 h), on `react-aria-components` with
  locale `es-AR` whatever the OS language. Never `<input type="date|time">`: native pickers showed
  mm/dd/yyyy and AM/PM. Values are ISO strings (`AAAA-MM-DD`, `HH:MM`, `src/lib/ui/date-value.ts`).
  A controlled field ignores the reset React does after a form action (`use-ignore-form-reset`).
  e2e types them with `e2e/campos.ts`.
- **Errors and limits keep their T-050/T-051 wiring in Brote.** Every `error.tsx` and
  `global-error.tsx` calls `useReportError(error)` and shows `ErrorReference` (the digest support
  looks up in the log); student routes use `layout/ErrorScreen`, the Campus `campus/CampusError`.
  A rate-limited action answers in the form state's `error`, so each form shows it with its usual
  error pattern (`FormStatus`, `panel/StatusMessage`, `reviews/ActionFeedback`), never a new banner.
- **The 78 tarot card scans** (`public/tarot/rws/*.webp`, public domain, see `CREDITS.md`) are the second raster source, also served through `next/image`.
- **The owner's brand images** (`public/brand/*.webp`, generated by her with AI and ceded to the school,
  see `CREDITS.md`; `image2` was discarded and `image5` is not shipped) are the third raster source,
  catalogued with their `alt` in `src/content/brand-images.ts` and served through `next/image` with
  reserved size. The hero and `/tarot` header use them as decorative backgrounds (`alt=""`); «Nuestra
  mirada» and the closing tarot block carry content (real `alt`). Courses without their own cover
  show `brandImageForDiscipline`. `placeholder-photos.ts` keeps only the two Unsplash photos of the
  auth screens. Line illustration in the landing uses `atoms/SkyIllustration` (moon and stars);
  `LeafIllustration` stays for the panel, auth and empty states.
- **The whole plate inside a Cranach frame (T-114, T-115; 2026-11-28).** The 23 figures of the signs, planets and points (not the house numerals) are
  no longer cut out along a polygon: every cut amputated something (a sickle, an arm, a hoof) and the owner saw it. Each image is now the **whole
  plate** (Beham and Caraglio) or a **hand-picked rectangle that contains the whole figure with air** (Hevelius, `scripts/astro-figuras/encuadres-<serie>.json`,
  checked with `previsualizar.mjs`, which draws the rectangle over the plate and dims what is left out), inside a **woodcut frame**, a real print
  and never a vector: Lucas Cranach the Elder and workshop's title border with the story of Salome and St John the Baptist (Metropolitan Museum,
  **CC0**), chosen by the owner over four other frames (T-115; the first frame, Ambrosius Holbein's from the British Museum, was CC BY-NC-SA there
  and was dropped). `enmarcar.mjs` builds it from the plate using the measurements in `orla.json`: the top scene (a banquet) and the bottom scene
  (a procession) go whole, unmirrored, across the full width; the side columns (a woman with a platter holding a severed head, a man with a sword)
  repeat whole, cut between figures never through one. The scenes are **squeezed vertically to 60 %** of what uniform scale would give: uniform
  scale made the two scenes about half of the height on wide plates, a 25 % squeeze still 39 %, and none of the options reaches the 35 % ceiling
  without a visible squeeze, so 60 % was chosen as the least deformation that gets there. The side thickness is a constant fraction of the shorter
  side, so all 23 images look alike. Paper colour is a parameter: `--papel=f7f5f0` (default, ink on transparent, so the paper is exactly the site
  background) or `--papel=original`. On the Hevelius plates the ecliptic band is smoothed away (it cuts every figure in two) but nothing else is erased.
  Size: 500 px frame side, WebP quality 66, 126 to 223 KiB each (4.06 MiB in total; cap 250 KiB in the tests). The polygons of T-109..T-113 were
  deleted (they live in git history). The rest of this section describes the earlier silhouette work and the series; where it says «cut out» it is superseded.
- **The figures of the signs and of the seven classical planets** (T-109, T-111) are the fourth raster source, two series of
  engravings, both public domain (credits and Commons pages in `public/astro/signos/CREDITS.md` and
  `public/astro/planetas/CREDITS.md`): the 12 signs from Hevelius' «Firmamentum Sobiescianum» (1690) in
  `public/astro/signos/<signo>.webp`, and Sun, Moon, Mercury, Venus, Mars, Jupiter and Saturn from Hans Sebald
  Beham's «Los siete planetas con los signos del zodíaco» (1539, Rijksmuseum, CC0) in `public/astro/planetas/<planeta>.webp`.
  Chiron and the North Node use two more Hevelius plates, the Centaur and the Dragon, in `public/astro/puntos/<punto>.webp`
  (T-112; the `alt` names the figure, never claims Hevelius drew Chiron or the node; the Wolf spitted on the Centaur's spear is left out so
  it does not read as Chiron; the Dragon is cut at the tail with a fade and keeps the plate's thin ruling lines in places).
  Neptune and Pluto (T-113) are Caraglio's engravings after Rosso Fiorentino, «Dioses y diosas en nichos» (1526, Metropolitan
  Museum, CC0), shown whole, niche and inscription included, since T-114 (T-113 had cut them out of the niche with polygon masks,
  now deleted). The sea-horse and Cerberus
  stay: they are what identifies each god. Both are full nudes in the original, untouched. Their ink was lifted
  (gamma) to weigh like Beham's. The 12 house sheets show a Roman numeral (`public/astro/casas/<n>.webp`) composed from
  Pacioli's I, V and X (De divina proportione, 1509): the construction lines are removed by a blur-and-threshold opening, the print
  texture stays, and the three letters share capital height and baseline; `FiguraAstro` gives numerals a fixed height
  (`figura.numeral`), so the twelve show the same letter. The numeral is on the house sheet only, not on the planet-in-house
  pages. Pacioli's letters are solid woodcut capitals, so their ink is lightened in the file (never with CSS `opacity`) to a warm
  grey of 110 (4.7:1 against `#F7F5F0`): 140, the lightest that gave 3:1, matched the engravings' tone but the owner found it
  too pale (2026-11-28).
  Uranus and Lilith (T-116) have no period iconography of their own, so two prints were chosen by the owner and the `alt` says only what they show: Georg Pencz's Astronomy (Rijksmuseum RP-P-OB-11.069, CC0; what looks at the sky) and Jan Saenredam's «La Caída» (Rijksmuseum RP-P-1887-A-12016, public-domain mark; the serpent with a woman's face, read as Lilith by the project's own choice, not checked against a source). The latter has two full frontal nudes and is shown whole, untouched, as the owner chose. Beham's planets are the personification only:
  the frame, the label and the animal of the sign are left out; Moon and Venus keep the original, uncovered torso.
  They are **ink on transparent** (alpha from the luminance of the plate, not a paper rectangle), so they blend with any
  background without `mix-blend-mode`; the ink is dark and `FiguraAstro` inverts it inside `.cosmico`.
  `src/lib/astro/imagenes.ts` holds src, size, `alt` and the credit of each series (a test compares them with the files);
  `FiguraAstro` serves them through `next/image` with the real size, so the page does not move while loading. Tall
  figures (all the planets) get a taller cap than the wide ones so that both series weigh alike. The sign and planet
  sheets show it large with the credit line (`CREDITO_SIGNOS`, `CREDITO_PLANETAS`); a planet-in-sign page shows the sign's
  figure and a planet-in-house page the planet's, small and without credit. Quotation marks in credits are “ ”, never « ».
  To redo them: `node scripts/astro-figuras/descargar.mjs <signos|planetas|puntos|dioses|marcos> <dir>` (plates and the border), then
  `node scripts/astro-figuras/enmarcar.mjs <signos|planetas|puntos|dioses> <dirLaminas> public/astro/<carpeta> --orla=<orla.jpg>`; the numerals:
  `node scripts/astro-figuras/numerales.mjs <dirLetras> public/astro/casas [gris]`. Look at every result on `#F7F5F0` and on `#0E1430` before accepting it.
- **Raster is allowed for photography, always through `next/image`**, with reserved size. A photo that
  carries content gets a real `alt`; a decorative one next to text that already names the thing (the
  photo of a course card, whose title is the link) gets `alt=""`. The only remote host in `images.remotePatterns` is `images.unsplash.com`, and only the closed,
  hand-verified list in `src/content/placeholder-photos.ts` (marked PLACEHOLDER in code; id
  `1469474968028-56623f02e42e` is forbidden). **No stock portraits:** a real guide without a signed
  avatar shows her initials (`atoms/Monogram`, `Avatar` with `name`), never a stranger's face (PO
  decision 3; bringing the avatar to `PublicTeacherCard` is D-62). Exception: signed `uploads` URLs (avatar, course cover)
  go through `SignedImage` (`<img>`), because they expire in 1 h and the optimizer would cache them;
  uploads stay jpg/png/webp, never SVG. Illustration is inline SVG (`LeafIllustration`, `Icon`).
- **No emojis. Unicode glyphs are not part of the language:** where one worked as an icon it is a
  line SVG from `atoms/Icon.tsx` (lesson state, stars, bookmark, votes). Glyphs that are *data*
  (`profiles.glyph`, `courses.moon_glyph`, the lunar calendar, and the `○`/`✦` defaults that
  `src/lib/server/campus.ts` fills in) are still rendered as data (D-63).
- No Starfield, ZodiacWheel, three.js canvas or Roman-numeral watermarks (deleted in T-060; `three`
  is not a dependency). Motion: `Reveal` only animates what starts below the fold. Under
  `prefers-reduced-motion` `.btn` and `.reveal` drop their transforms and every hover transform in
  `src` carries a `motion-reduce:` variant that cancels it.
- `design_handoff_humano_humano/reference/design-system/` is **historical**. Read the Brote reference
  for spec — do not paste its HTML.

**SEO metadata** (T-099): `src/lib/seo/meta.ts` holds titles, descriptions and `pageOpenGraph` (a segment's own
`openGraph` replaces the root's whole, so siteName/locale `es_AR` ride in that helper). Descriptions <= 160 (>= 70 for
natal-chart sheets), titles <= 60 counting the template suffix; `meta.test.ts` walks all 78 cards and 37 sheets. `/`, `/cursos`,
`/guias`, `/diario` carry a clean canonical. Card OG images use `public/tarot/rws/*` with the sizes in `lib/tarot/image-sizes.ts`.

**Structured data and long text** (T-100): `src/lib/seo/jsonld.ts` builds the JSON-LD (`organizationLd`, `websiteLd`, `breadcrumbLd`, `courseLd`, `articleLd`, `blogPostingLd`, `personLd`) and `serializeJsonLd` escapes `<`, `>`, `&` and U+2028/9; `components/seo/JsonLd.tsx` emits the script, and each page passes `await getCspNonce()` (`lib/server/csp-nonce.ts`, reads `x-nonce`; undefined outside a request). Only what the page shows: no `offers`, `aggregateRating` or `review`; the school signs the sheets (`author`/`publisher` = the organization) and the post/teacher pages use the real author. Per page: home = Organization + WebSite; course = Course + BreadcrumbList; teacher = Person + BreadcrumbList; diary post = BlogPosting + BreadcrumbList; every natal-chart sheet and position page and every tarot card and spread = Article + BreadcrumbList. Position pages: title `X: carta natal` (`X: significado en la carta natal` when it fits), description 120-160 made of whole sentences from the position's own texto/luz/sombra (tried as ordered combinations; if none fits, a sentence cut at a comma/semicolon/colon; if still none, a whole combination of 90-119), never an ellipsis or a cut phrase, never opening with a question. It always names planet and sign or house (T-118): sentences that already do go as they are; otherwise `posicionDescription(entrada, nombre)` puts «Marte en Tauro: » in front, lowercases the first letter unless it is a proper noun, and the first sentence repeats neither planet nor place. Whole sentences always win over a clause (T-118 round 2: today all 240 are whole sentences of 120-160, `meta.test.ts` checks it); among them, one without a second colon is preferred (six keep one, pinned by name), and a sentence that points back («esto», «ese rasgo», «en tu caso», «aquí») only opens the description if it is the first sentence of the text. Long text comes only from existing data: spread pages append `TiradaTexto` (positions from `spreads.json`, reading lines from `templates.json`, the yes/no rule from `yes-no.ts`); sign, planet and house sheets list each position with its `extractoPosicion` under an `h3`.

## Lesson text editor (T-124)
- **Two sides, one format.** Students see text through our interpreter (`src/lib/lesson-blocks/markup.ts` to nodes, `render.tsx` to React). Teachers edit it in a visual
  **Tiptap 3** editor (`@tiptap/react`, `starter-kit`, `pm`, `core`, `extension-list`, `extension-blockquote`, all pinned to the same version; `@tiptap/markdown`
  is **not** installed on purpose: it parses CommonMark and emits `_`, `*` bullets, `&nbsp;` and other escapes our interpreter does not read). What is stored in
  `lesson_blocks.body` is still the §9 subset (`## `, `**`, `*`, `- `, `1. `, `> `); no migration.
- **`src/lib/lesson-blocks/editor-doc.ts` is the bridge**, pure and tested without a browser: `markupToDoc` (read, through the interpreter) and `docToMarkup`
  (write). Every serialized line is parsed again and compared; if the interpreter would read something else it retries with an invisible separator (U+200B)
  between glued mark groups (the interpreter consumes it and never draws it; a test proves it reads every mark sequence of up to 7 runs, so there is no third fallback). The interpreter understands `\\ \* \# \> \- \.` (literal), `***x***` and runs of
  `*` (bold and italic touching), and a line with only `>` separates paragraphs inside one quote. The backslash escape changes how stored text that already had a backslash before `\ * # > - .` is drawn (see known-gaps). A literal `*`, `#`, `>`, `-` or `1.` typed by the teacher is
  escaped at the start of the line so the student sees it literal. `_` needs no escape (the interpreter has no underscore marks).
- **Normalization on save** (what the student already saw): runs of spaces, tabs and nbsp become one space; empty paragraphs, items, titles and lines are dropped;
  line breaks inside a title or a list item become a space; lists do not nest (flattened); ordered lists count one by one from their first number.
- **Schema** (`editor-extensions.ts`): document, paragraph, title (one level, level 2), bold, italic, bullet list, ordered list, quote (paragraphs only), hard break,
  undo/redo, drop and gap cursor. Link, underline, strike, code, code block, horizontal rule, trailing node and list keymap are off. Shift/Mod-Enter breaks
  the line only in paragraphs and quotes and never twice; an empty paragraph without the cursor is removed so the editor shows what the student sees.
- **Paste** (`paste.ts`): plain text, or HTML with no formatting of its own (a code editor copies `<div><span>`), goes through the interpreter (Markdown pasted
  gets formatted, whatever is not in the subset stays as literal text); HTML with formatting (Word, a web page) goes through the editor schema, which drops
  what is not allowed (colours, links, images, underline), and `h1`..`h6` become the title. The HTML is first rebuilt from an allow-list
  (`sanitizePastedHtml`, before the browser makes any DOM from it), and the paste itself is a transaction built from ready nodes (`editor-paste.ts`, testable
  without a DOM): it never inherits the marks of the selection it replaces.
- **No inline styles, no injected CSS:** `injectCSS: false`; the box and the text hierarchy are Tailwind classes with the same tokens as `LessonText`
  (`RichTextEditor.tsx` `CONTENT_CLASS`), `white-space: break-spaces` (ProseMirror needs it for the caret next to a trailing space), the gap cursor rules live
  in `globals.css`. The pressed state of a toolbar button is `.btn-ghost[aria-pressed="true"]` in `globals.css` (fill and border, not only colour).
  CSP unchanged. Note: `style-src` keeps `'unsafe-inline'` (landing and player use `style={{}}`), so the browser would not flag an injected `<style>`; a test of
  the DOM (no `style` attribute, no `<style data-tiptap-style>`) is the real guard.
- **Limit:** the counter shows the stored length (what the database checks, 20 000); a warning from 90 %, and the save button is disabled above the limit.
  A link rejected by the database (`text_has_locator`) leaves the editor untouched.
