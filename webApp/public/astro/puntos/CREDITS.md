# Créditos · figuras de Quirón y del Nodo Norte

Grabados de Johannes Hevelius, «Firmamentum Sobiescianum, sive uranographia» (en el «Prodromus astronomiae», 1690), dominio público. Escaneos de la Biblioteca Nacional de Polonia (Polona) subidos a Wikimedia Commons con la etiqueta «Public domain»; autor en Commons: «Jan Heweliusz». Licencia y autor verificados en la API de Commons el 2026-11-28. Sin verificar: los términos de uso del sitio de Polona.

Hevelius no dibujó a Quirón ni al Nodo Norte: el Centauro (Centaurus) y el Dragón (Draco) son figuras del atlas que la ficha usa como imagen. Por eso el texto alternativo dice «Figura del Centauro» y «Figura del Dragón».

Cada WebP es un recorte de la plancha, convertido a tinta sobre transparente. En el Centauro se dejó fuera al Lobo (Lupus) ensartado en la lanza, a Crux y los rótulos. El Dragón es la plancha más enredada: se recortó solo el cuerpo, se quitó la costura del centro del libro y varias de las líneas que cruzan la hoja (quedan algunas), y la cola se funde hacia abajo para que la figura se lea chica.

| Archivo | Cuerpo | Página de Commons (título del archivo) |
|---|---|---|
| `quiron.webp` | Quirón | Centaurus et Crux - Prodromus astronomiae 1690 (5590647).jpg |
| `nodo_norte.webp` | Nodo Norte | Draco Hevelius - Prodromus astronomiae 1690 (5590223).jpg |

Cómo rehacerlas: `webApp/scripts/astro-figuras/` (`descargar.mjs puntos`, `enmarcar.mjs`, `encuadres-puntos.json`, `fuentes-puntos.json`).

Nota (T-114): lo dicho arriba sobre recortar la silueta, quitar papel, marco o vecinos describe el trabajo anterior y ya no aplica; hoy cada imagen es la lámina entera enmarcada (ver «Orla»). Neptuno y Plutón incluyen su nicho y su inscripción; Beham, su filete y su rótulo.

## Orla (T-114)

Todas las imágenes de esta carpeta son la lámina entera (o un encuadre rectangular que contiene la figura entera) dentro de la orla xilográfica de Ambrosius Holbein, portada con Lucrecia y Tarquinio impresa por Johann Froben, 1517 (British Museum 1895,0122.1117), archivo de Wikimedia Commons `Print, title-page (BM 1895,0122.1117).jpg`.

Lo que dice Commons, textual (API, 2026-11-28): licencia «Public domain»; autor «Print made by: Ambrosius Holbein, Printed by: Johann Froben»; fecha 1517; campo Permission: «© The Trustees of the British Museum, released as CC BY-NC-SA 4.0»; Copyrighted: False. Es decir, Commons la marca dominio público por ser reproducción fiel de una obra del siglo XVI, pero el propio museo publica la imagen con una licencia no comercial. Los términos del museo no se verificaron y no se encontró la misma orla con CC0 en el Met (0 resultados para «Ambrosius Holbein») ni en Cleveland (0); Rijksmuseum, Art Institute of Chicago y National Gallery of Art no se pudieron consultar. Decisión pendiente del dueño.

Cómo se arma: `webApp/scripts/astro-figuras/enmarcar.mjs` (esquinas y tramos que se repiten; el friso de personajes va una sola vez, a todo el ancho). El color del papel es un parámetro (`--papel=f7f5f0` por defecto, o `original`).

