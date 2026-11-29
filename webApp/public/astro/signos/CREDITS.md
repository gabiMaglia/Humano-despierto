# Créditos · figuras de los signos

Grabados de Johannes Hevelius, «Firmamentum Sobiescianum, sive uranographia» (en el «Prodromus astronomiae», 1690), dominio público. Escaneos de la Biblioteca Nacional de Polonia (Polona) subidos a Wikimedia Commons con la etiqueta «Public domain» (categoría `PD-old-100-expired`). Sin verificar: los términos de uso del sitio de Polona; solo se tomó lo que informa Commons.

Cada WebP es un recorte de una lámina, convertido a tinta sobre transparente (se quitó el papel, la franja de la eclíptica, las líneas de latitud y longitud, los rótulos y las figuras vecinas). Piscis recoloca los dos peces uno junto al otro; en la lámina están a media hoja de distancia.

| Archivo | Página de Commons (título del archivo) |
|---|---|
| `aries.webp` | Aries - Prodromus astronomiae 1690 (5590435).jpg |
| `tauro.webp` | Taurus - Prodromus astronomiae 1690 (5590444).jpg |
| `geminis.webp` | Gemini - Prodromus astronomiae 1690 (5590456).jpg |
| `cancer.webp` | Cancer - Prodromus astronomiae 1690 (5590465).jpg |
| `leo.webp` | Leo - Prodromus astronomiae 1690 (5590481).jpg |
| `virgo.webp` | Virgo - Prodromus astronomiae 1690 (5590489).jpg |
| `libra.webp` | Libra - Prodromus astronomiae 1690 (5590502).jpg |
| `escorpio.webp` | Scorpiius - Prodromus astronomiae 1690 (5590511).jpg |
| `sagitario.webp` | Sagittarius - Prodromus astronomiae 1690 (436253).jpg |
| `capricornio.webp` | Capricorn - Prodromus astronomiae 1690 (5590532).jpg |
| `acuario.webp` | Aquarius - Prodromus astronomiae 1690 (5590543).jpg |
| `piscis.webp` | Pisces - Prodromus astronomiae 1690 (5590556).jpg |

Cómo rehacerlas: `webApp/scripts/astro-figuras/` (`descargar.mjs`, `enmarcar.mjs`, `encuadres-signos.json`, `fuentes-signos.json`).

Nota (T-114): lo dicho arriba sobre recortar la silueta, quitar papel, marco o vecinos describe el trabajo anterior y ya no aplica; hoy cada imagen es la lámina entera enmarcada (ver «Orla»). Neptuno y Plutón incluyen su nicho y su inscripción; Beham, su filete y su rótulo.

## Orla (T-114)

Todas las imágenes de esta carpeta son la lámina entera (o un encuadre rectangular que contiene la figura entera) dentro de la orla xilográfica de Ambrosius Holbein, portada con Lucrecia y Tarquinio impresa por Johann Froben, 1517 (British Museum 1895,0122.1117), archivo de Wikimedia Commons `Print, title-page (BM 1895,0122.1117).jpg`.

Lo que dice Commons, textual (API, 2026-11-28): licencia «Public domain»; autor «Print made by: Ambrosius Holbein, Printed by: Johann Froben»; fecha 1517; campo Permission: «© The Trustees of the British Museum, released as CC BY-NC-SA 4.0»; Copyrighted: False. Es decir, Commons la marca dominio público por ser reproducción fiel de una obra del siglo XVI, pero el propio museo publica la imagen con una licencia no comercial. Los términos del museo no se verificaron y no se encontró la misma orla con CC0 en el Met (0 resultados para «Ambrosius Holbein») ni en Cleveland (0); Rijksmuseum, Art Institute of Chicago y National Gallery of Art no se pudieron consultar. Decisión pendiente del dueño.

Cómo se arma: `webApp/scripts/astro-figuras/enmarcar.mjs` (esquinas y tramos que se repiten; el friso de personajes va una sola vez, a todo el ancho). El color del papel es un parámetro (`--papel=f7f5f0` por defecto, o `original`).

