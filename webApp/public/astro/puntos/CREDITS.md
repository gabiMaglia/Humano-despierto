# Créditos · figuras de Quirón, del Nodo Norte y de Lilith

Grabados de Johannes Hevelius, «Firmamentum Sobiescianum, sive uranographia» (en el «Prodromus astronomiae», 1690), dominio público. Escaneos de la Biblioteca Nacional de Polonia (Polona) subidos a Wikimedia Commons con la etiqueta «Public domain»; autor en Commons: «Jan Heweliusz». Licencia y autor verificados en la API de Commons el 2026-11-28. Sin verificar: los términos de uso del sitio de Polona.

Hevelius no dibujó a Quirón ni al Nodo Norte: el Centauro (Centaurus) y el Dragón (Draco) son figuras del atlas que la ficha usa como imagen. Por eso el texto alternativo dice «Figura del Centauro» y «Figura del Dragón».

Cada WebP es un encuadre rectangular de la plancha que contiene la figura entera, con aire y con los vecinos y rótulos del mapa (en el Centauro, el Lobo ensartado en la lanza, Crux y los rótulos; en el Dragón, la Osa Menor y las líneas del círculo), dentro del marco. No se recorta ninguna silueta; Centaurus y Draco no traen banda de eclíptica.

| Archivo | Cuerpo | Página de Commons (título del archivo) |
|---|---|---|
| `quiron.webp` | Quirón | Centaurus et Crux - Prodromus astronomiae 1690 (5590647).jpg |
| `nodo_norte.webp` | Nodo Norte | Draco Hevelius - Prodromus astronomiae 1690 (5590223).jpg |

Cómo rehacerlas: `webApp/scripts/astro-figuras/` (`descargar.mjs puntos` (y `planetas urano`), `enmarcar.mjs`, `encuadres-puntos.json`, `fuentes-puntos.json`).

## Lilith (Saenredam)

No existe iconografía de época de Lilith como figura aparte; el proyecto eligió leerla en la serpiente de rostro de mujer del Paraíso (lectura propia, no verificada con una fuente), y por eso se usa «La Caída» (Zondeval met vrouwelijke slang): Jan Saenredam, grabado de 1597 (Commons y Rijksmuseum lo atribuyen a Saenredam; la ficha de Commons nombra además a Cornelius Schonaeus, autor de los versos, y a Rodolfo II, que dio el privilegio; una búsqueda previa atribuía el diseño a Hendrick Goltzius, pero los metadatos de Commons no lo nombran, así que el sitio no lo afirma). Rijksmuseum, Ámsterdam, inventario RP-P-1887-A-12016 (https://hdl.handle.net/10934/RM0001.COLLECT.169288), comprada con apoyo de la Vereniging Rembrandt. Licencia en Commons (API, 2026-11-28): «Public domain», plantilla `PD-old-100-1923` (es una marca de dominio público por antigüedad, no CC0). Archivo: `Zondeval met vrouwelijke slang.jpeg` (https://commons.wikimedia.org/wiki/File:Zondeval_met_vrouwelijke_slang.jpeg), 2001×3000 px, la mayor resolución que ofrece. Lo que se ve: Adán y Eva, desnudos y de frente, ella le ofrece una manzana; en una rama del árbol, la serpiente con rostro de mujer; alrededor un perro, un gato, una cabra, un cordero y un loro; al pie, dos versos en latín y la firma. Se muestra la lámina entera, sin retocar ni cubrir.

| Archivo | Página de Commons (título del archivo) |
|---|---|
| `lilith_media.webp` | Zondeval met vrouwelijke slang.jpeg |

Como las otras figuras, es la lámina entera dentro del marco de Cranach (ver «Marco (T-115)»). El texto alternativo dice lo que se ve, no que represente a Lilith.

## Marco (T-115)

Todas las imágenes de esta carpeta son la lámina entera (o un encuadre rectangular que contiene la figura entera) dentro de un marco xilográfico: la portada de Lucas Cranach el Viejo y taller con la historia de Salomé y san Juan Bautista, Metropolitan Museum of Art, archivo de Wikimedia Commons `Title-Border with the Story of Salome and St. John the Baptist MET DP843409.jpg` (https://commons.wikimedia.org/wiki/File:Title-Border_with_the_Story_of_Salome_and_St._John_the_Baptist_MET_DP843409.jpg).

Lo que dice Commons, textual (API, 2026-11-28): licencia «CC0»; UsageTerms «Creative Commons Zero, Public Domain Dedication»; autor «Lucas Cranach the Elder and workshop»; Credit «This file was donated to Wikimedia Commons as part of a project by the Metropolitan Museum of Art»; Permission «This file is made available under the Creative Commons CC0 1.0 Universal Public Domain Dedication». Commons no da fecha. Sin riesgo de licencia.

Qué se ve en el marco: arriba, una escena de banquete (dos hombres sentados a una mesa con un plato y una copa, un sirviente que lleva una pila de fuentes y otras figuras, ante una puerta en arco); abajo, un cortejo de personajes con trajes de época (uno con flauta y tambor, parejas, un hombre con escudo) sobre un piso embaldosado; a la izquierda, en cada tramo, una mujer con sombrero de plumas que sostiene una bandeja con una cabeza cortada; a la derecha, un hombre con una espada. La decapitación en sí no aparece. Como las columnas se repiten, la mujer con la bandeja se ve varias veces.

Cómo se arma: `webApp/scripts/astro-figuras/enmarcar.mjs`, con las medidas del marco en `orla.json` (medidas sobre la lámina completa). Las escenas de arriba y de abajo van enteras, sin espejar, a todo el ancho, con su alto reducido al 60 % del que tendrían con escala pareja (con escala pareja las dos escenas ocupaban ~50 % del alto en las apaisadas); las columnas repiten el tramo entero (figura con su arco), ajustado apenas al alto. El color del papel es un parámetro (`--papel=f7f5f0` por defecto, o `original`).

Historial: hasta T-114 el marco fue una portada de Ambrosius Holbein (1517) del British Museum, cuya ficha dice «released as CC BY-NC-SA 4.0»; se reemplazó por esta.
