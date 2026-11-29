# Créditos · figuras de los signos

Grabados de Johannes Hevelius, «Firmamentum Sobiescianum, sive uranographia» (en el «Prodromus astronomiae», 1690), dominio público. Escaneos de la Biblioteca Nacional de Polonia (Polona) subidos a Wikimedia Commons con la etiqueta «Public domain» (categoría `PD-old-100-expired`); autor en Commons: «Jan Heweliusz». Sin verificar: los términos de uso del sitio de Polona; solo se tomó lo que informa Commons.

Cada WebP es un encuadre rectangular de la lámina que contiene la figura entera, con aire y con los vecinos y rótulos del mapa, dentro del marco. De la lámina solo se atenúa la banda punteada de la eclíptica, que parte cada figura por la mitad; no se recorta ninguna silueta. Los encuadres están en `encuadres-signos.json`.

| Archivo | Página de Commons (título del archivo) |
|---|---|
| `aries` | Aries - Prodromus astronomiae 1690 (5590435).jpg |
| `tauro` | Taurus - Prodromus astronomiae 1690 (5590444).jpg |
| `geminis` | Gemini - Prodromus astronomiae 1690 (5590456).jpg |
| `cancer` | Cancer - Prodromus astronomiae 1690 (5590465).jpg |
| `leo` | Leo - Prodromus astronomiae 1690 (5590481).jpg |
| `virgo` | Virgo - Prodromus astronomiae 1690 (5590489).jpg |
| `libra` | Libra - Prodromus astronomiae 1690 (5590502).jpg |
| `escorpio` | Scorpiius - Prodromus astronomiae 1690 (5590511).jpg |
| `sagitario` | Sagittarius - Prodromus astronomiae 1690 (436253).jpg |
| `capricornio` | Capricorn - Prodromus astronomiae 1690 (5590532).jpg |
| `acuario` | Aquarius - Prodromus astronomiae 1690 (5590543).jpg |
| `piscis` | Pisces - Prodromus astronomiae 1690 (5590556).jpg |

Cómo rehacerlas: `webApp/scripts/astro-figuras/` (`descargar.mjs signos`, `enmarcar.mjs`, `encuadres-signos.json`, `fuentes-signos.json`, `previsualizar.mjs` para ver el encuadre sobre la lámina).

## Marco (T-115)

Todas las imágenes de esta carpeta son la lámina entera (o un encuadre rectangular que contiene la figura entera) dentro de un marco xilográfico: la portada de Lucas Cranach el Viejo y taller con la historia de Salomé y san Juan Bautista, Metropolitan Museum of Art, archivo de Wikimedia Commons `Title-Border with the Story of Salome and St. John the Baptist MET DP843409.jpg` (https://commons.wikimedia.org/wiki/File:Title-Border_with_the_Story_of_Salome_and_St._John_the_Baptist_MET_DP843409.jpg).

Lo que dice Commons, textual (API, 2026-11-28): licencia «CC0»; UsageTerms «Creative Commons Zero, Public Domain Dedication»; autor «Lucas Cranach the Elder and workshop»; Credit «This file was donated to Wikimedia Commons as part of a project by the Metropolitan Museum of Art»; Permission «This file is made available under the Creative Commons CC0 1.0 Universal Public Domain Dedication». Commons no da fecha. Sin riesgo de licencia.

Qué se ve en el marco: arriba, una escena de banquete (dos hombres sentados a una mesa con un plato y una copa, un sirviente que lleva una pila de fuentes y otras figuras, ante una puerta en arco); abajo, un cortejo de personajes con trajes de época (uno con flauta y tambor, parejas, un hombre con escudo) sobre un piso embaldosado; a la izquierda, en cada tramo, una mujer con sombrero de plumas que sostiene una bandeja con una cabeza cortada; a la derecha, un hombre con una espada. La decapitación en sí no aparece. Como las columnas se repiten, la mujer con la bandeja se ve varias veces.

Cómo se arma: `webApp/scripts/astro-figuras/enmarcar.mjs`, con las medidas del marco en `orla.json` (medidas sobre la lámina completa). Las escenas de arriba y de abajo van enteras, sin espejar, a todo el ancho, con su alto reducido al 60 % del que tendrían con escala pareja (con escala pareja las dos escenas ocupaban ~50 % del alto en las apaisadas); las columnas repiten el tramo entero (figura con su arco), ajustado apenas al alto. El color del papel es un parámetro (`--papel=f7f5f0` por defecto, o `original`).

Historial: hasta T-114 el marco fue una portada de Ambrosius Holbein (1517) del British Museum, cuya ficha dice «released as CC BY-NC-SA 4.0»; se reemplazó por esta.
