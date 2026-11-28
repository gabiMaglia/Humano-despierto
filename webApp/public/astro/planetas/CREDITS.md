# Créditos · figuras de los planetas

Grabados de Hans Sebald Beham, «Los siete planetas con los signos del zodíaco» (“Zeven planeten en sterrenbeelden”, 1539), Rijksmuseum, Ámsterdam. Escaneos subidos a Wikimedia Commons con licencia Creative Commons Zero (dominio público); la ficha de Commons de cada plancha figura como autor «Rijksmuseum» y la autoría de Beham consta en la descripción y en las categorías («Seven Planets and Constellations series by Sebald Beham»). Licencia verificada en la API de Commons el 2026-11-28: las siete dicen «CC0».

Cada WebP es el planeta de su plancha, convertido a tinta sobre transparente: se quitó el marco, el rótulo, el número, el glifo, el paisaje y el animal o la figura del signo. Luna y Venus conservan el torso descubierto del grabado original. En el Sol, el disco solar se funde en círculo porque en la plancha los rayos llegan hasta el marco.

| Archivo | Plancha (Rijksmuseum) | Página de Commons (título del archivo) |
|---|---|---|
| `sol.webp` | RP-P-OB-10.830 | Apollo (Sol) met sterrenbeeld Leeuw Sol (titel op object) Zeven planeten en sterrenbeelden (serietitel), RP-P-OB-10.830.jpg |
| `luna.webp` | RP-P-OB-10.833 | Diana (Luna) met sterrenbeeld Kreeft Lvna (titel op object) Zeven planeten en sterrenbeelden (serietitel), RP-P-OB-10.833.jpg |
| `mercurio.webp` | RP-P-OB-10.832 | Mercurius met sterrenbeelden Maagd en Tweelingen Mercvrivs (titel op object) Zeven planeten en sterrenbeelden (serietitel), RP-P-OB-10.832.jpg |
| `venus.webp` | RP-P-OB-10.831 | Venus met sterrenbeelden Stier en Weegschaal Venvs (titel op object) Zeven planeten en sterrenbeelden (serietitel), RP-P-OB-10.831.jpg |
| `marte.webp` | RP-P-OB-10.829 | Mars met sterrenbeelden Ram en Schorpioen Mars (titel op object) Zeven planeten en sterrenbeelden (serietitel), RP-P-OB-10.829.jpg |
| `jupiter.webp` | RP-P-OB-10.828 | Jupiter met sterrenbeelden Boogschutter en Vissen Jvpider (titel op object) Zeven planeten en sterrenbeelden (serietitel), RP-P-OB-10.828.jpg |
| `saturno.webp` | RP-P-OB-10.827 | Saturnus met sterrenbeelden Steenbok en Waterman Sattvrnvs (titel op object) Zeven planeten en sterrenbeelden (serietitel), RP-P-OB-10.827.jpg |

Cómo rehacerlas: `webApp/scripts/astro-figuras/` (`descargar.mjs planetas`, `procesar.mjs planetas`, `poligonos-planetas.json`, `fuentes-planetas.json`).

## Neptuno y Plutón (Caraglio)

Grabados de Jacopo Caraglio según Rosso Fiorentino, «Dioses y diosas en nichos» (“Gods and Goddesses in Niches”, 1526), Metropolitan Museum of Art, Nueva York. Escaneos donados por el museo a Wikimedia Commons con licencia Creative Commons Zero; autor en Commons: «Giovanni Jacopo Caraglio / Rosso Fiorentino». Licencia, autor y año verificados en la API de Commons el 2026-11-28 (CC0, 1526).

Cada WebP es el dios recortado de su nicho con una máscara poligonal dibujada sobre la lámina, sin la inscripción latina ni el número: los nichos son una trama oscura que no se separa con un umbral, así que en algunos bordes quedan restos finos de trama. Neptuno conserva el tridente, el manto y el caballo de mar; Plutón, el bidente y Cerbero, porque son lo que identifica a cada dios. Los dos son desnudos íntegros en el original y no se retocaron. La tinta se reforzó para que pese como la de Beham.

| Archivo | Página de Commons (título del archivo) |
|---|---|
| `neptuno.webp` | Plate 5- Neptune standing in a niche holding a trident, with a hippocampus (sea-horse) behind him, from a series of gods and goddesses MET DP830913.jpg |
| `pluton.webp` | Plate 7- Pluto in a niche, holding a bident, with Cerberus next to him, from a series of mythological gods and goddesses MET DP830883.jpg (se descartó la otra impresión, DP832201, más blanda y con margen de papel) |

Cómo rehacerlas: `webApp/scripts/astro-figuras/` (`descargar.mjs dioses`, `procesar.mjs dioses`, `poligonos-dioses.json`, `fuentes-dioses.json`).
