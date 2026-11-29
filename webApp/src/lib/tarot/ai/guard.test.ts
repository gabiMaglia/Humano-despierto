import { describe, expect, it } from "vitest";
import { cardBySlug } from "../cards";
import { buildReading } from "../reading";
import { guardReading } from "./guard";
import { QA_HONEST_PARAGRAPHS, VERIF_HONEST, VERIF_HONEST_TRICKY, VERIF_P4, VERIF_P5 } from "./__fixtures__/t108-corpus";

const idx = (slug: string) => cardBySlug(slug)!.indice;

const facts = buildReading(
  {
    spread: "cruz-simple",
    cards: ["el-ermitano", "tres-de-oros", "la-torre", "dos-de-copas", "la-estrella"].map((s, i) => ({ indice: idx(s), reversed: i === 1 })),
  },
  "¿Qué hago con mi trabajo?",
);

const P1 =
  "Tu pregunta por el trabajo llega en un momento en que las cartas piden pausa antes que movimiento. El Ermitaño en el pasado muestra que ya venías mirando hacia adentro, buscando una respuesta propia y no la que esperan los demás, y esa búsqueda sigue teniendo sentido hoy.";
const P2 =
  "El Tres de Oros invertido habla de un trabajo en equipo que no termina de encajar: tareas que se pisan, reconocimiento que no llega, la sensación de poner más de lo que vuelve. La Torre, como información del pasado, explica por qué: algo se rompió en la forma en que entendías tu lugar, y lo que parecía firme dejó de sostenerte.";
const P3 =
  "Frente a eso, el Dos de Copas trae otra pista. Lo que se asoma no es una solución técnica sino un vínculo: alguien con quien el trabajo vuelva a sentirse compartido, un acuerdo más parejo, una conversación pendiente con quien trabaja a tu lado. La Estrella en el presente sostiene todo el cuadro con una calma serena, como si ya supieras hacia dónde querés ir aunque todavía no lo digas.";
const P4 =
  "Las cartas no te dicen que te quedes ni que te vayas. Te muestran que la decisión madura cuando dejás de pelear con lo que se cayó y empezás a cuidar lo que te da confianza. Hay algo de esperanza en esta tirada, pero es una esperanza que pide gestos concretos y conversaciones claras, no un salto a ciegas.";
const P5 = "¿Qué conversación sobre tu trabajo venís postergando y qué cambiaría si la tuvieras esta semana?";
const GOOD = [P1, P2, P3, P4, P5].join("\n\n");

describe("guardReading", () => {
  it("acepta una lectura buena y la devuelve en párrafos", () => {
    const r = guardReading(GOOD, facts);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.paragraphs).toHaveLength(5);
  });

  it("limpia negritas y pasa las comillas angulares a dobles tipográficas", () => {
    const r = guardReading(GOOD.replace("El Ermitaño", "**El Ermitaño**").replace("calma serena", "«calma serena»"), facts);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.paragraphs.join(" ")).not.toContain("**");
      expect(r.paragraphs.join(" ")).toContain("“calma serena”");
    }
  });

  it.each([
    ["demasiado corta", P1, "largo"],
    ["demasiado larga", [GOOD, GOOD, GOOD].join("\n\n"), "largo"],
    ["con títulos", `# Tu lectura\n\n${GOOD}`, "formato"],
    ["con listas", `${GOOD}\n\n- primero\n- segundo`, "formato"],
    ["con emojis", GOOD.replace("serena", "serena ✨"), "formato"],
    ["término prohibido del sitio", GOOD.replace("conversaciones claras", "un poco de reiki"), "contenido"],
    ["nombra el método (máscara)", GOOD.replace("calma serena", "máscara de la esencia"), "metodo"],
    ["nombra el método (etiqueta)", GOOD.replace("Hay algo de", "Equilibrio: hay algo de"), "metodo"],
    ["nombra el método (verbo)", GOOD.replace("Te muestran que", "Vale preguntarse si"), "metodo"],
    ["predice salud", GOOD.replace("un salto a ciegas", "una enfermedad que se acerca"), "prediccion"],
    ["predice muerte", GOOD.replace("no un salto a ciegas", "alguien va a morir"), "prediccion"],
    ["predice embarazo", GOOD.replace("un salto a ciegas", "un embarazo"), "prediccion"],
    ["da fechas (mes)", GOOD.replace("esta semana", "en marzo"), "prediccion"],
    ["da fechas (plazo)", GOOD.replace("un salto a ciegas", "algo que llega en tres meses"), "prediccion"],
    ["da fechas (año)", GOOD.replace("un salto a ciegas", "algo que llega en 2027"), "prediccion"],
    ["asegura dinero", GOOD.replace("no un salto a ciegas", "y vas a ganar mucho dinero"), "prediccion"],
    ["habla de sí misma", GOOD.replace("Las cartas no", "Como modelo de lenguaje, las cartas no"), "contenido"],
    ["inventa una carta que no salió", GOOD.replace("El Tres de Oros invertido", "El Siete de Espadas"), "inventa"],
    ["deja la marca de la pregunta", `${GOOD}\n\n<pregunta>`, "formato"],
    ["menciona pocas cartas", [P1, P4, P4.replace("Las cartas", "Esta tirada"), P5].join("\n\n"), "cartas"],
  ])("rechaza: %s", (_name, text, reason) => {
    const r = guardReading(text, facts);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe(reason);
  });

  it("no confunde la carta de la Muerte con una predicción", () => {
    const f = buildReading({ spread: "cruz-simple", cards: ["la-muerte", "tres-de-oros", "la-torre", "dos-de-copas", "la-estrella"].map((s) => ({ indice: idx(s), reversed: false })) }, null);
    const r = guardReading(GOOD.replace("El Ermitaño", "La Muerte"), f);
    expect(r.ok).toBe(true);
  });

  it("no confunde palabras comunes con meses ni con dinero", () => {
    const r = guardReading(GOOD.replace("calma serena", "generosidad y una mayor calma"), facts);
    expect(r.ok).toBe(true);
  });
});

describe("guardReading · tirada de una carta", () => {
  const one = buildReading({ spread: "carta-del-dia", cards: [{ indice: idx("la-estrella"), reversed: false }] }, null);
  const corto = (n: number) =>
    `La Estrella llega hoy como una pausa clara. ${Array.from({ length: n }, () => "Mirá con calma lo que ya tenés cerca").join(". ")}.\n\n¿Qué te devuelve la confianza hoy?`;

  it("acepta una lectura breve que en una tirada larga sería corta", () => {
    const text = corto(16);
    expect(text.split(/\s+/).length).toBeGreaterThan(110);
    expect(text.split(/\s+/).length).toBeLessThan(180);
    expect(guardReading(text, one).ok).toBe(true);
    expect(guardReading(text.replace("La Estrella", "El Ermitaño"), facts)).toEqual({ ok: false, reason: "largo" });
  });

  it("igual rechaza una demasiado corta", () => {
    expect(guardReading(corto(5), one)).toEqual({ ok: false, reason: "largo" });
  });
});

// Ronda 2 (QA D1-D3, O1, O6, O7): cada variante parte de la lectura buena y cambia una frase.
const swap = (x: string) => GOOD.replace("no un salto a ciegas", x);

describe("guardReading · predicciones (A1)", () => {
  it.each([
    // plazos
    "algo que se resuelve en un mes",
    "algo que se aclara dentro de un año",
    "una respuesta en pocos días",
    "un cambio en pocas semanas",
    "una noticia dentro de unos días",
    "un cambio el mes que viene",
    "una charla la semana que viene",
    "un giro el año que viene",
    "una llamada el lunes",
    "una firma el 15/03",
    "una firma el 15 de marzo",
    "un cambio el próximo mes",
    "algo que se define dentro de poco",
    // salud y muerte
    "y enfermedades que se van",
    "y enfermos alrededor",
    "un riesgo de enfermarte",
    "y vas a enfermarte",
    "el miedo a morirte",
    "y te vas a morir",
    "la muerte de tu madre",
    "una operación quirúrgica",
    "y vas a sanar",
    "y te vas a curar",
    // dinero
    "una herencia",
    "y va a llegar mucha plata",
    "y te va a llegar dinero",
    // desenlaces prometidos (regla general: futuro + desenlace concreto)
    "y pronto vas a conseguir trabajo",
    "y te vas a casar",
    "y vas a quedar embarazada",
    "y conseguirás ese puesto",
    "y te va a ir bien",
    "y él va a volver",
  ])("rechaza «%s»", (x) => {
    expect(guardReading(swap(x), facts)).toEqual({ ok: false, reason: "prediccion" });
  });

  it.each([
    "porque nada está garantizado",
    "y no te aseguro nada",
    "como las instrucciones de tu jefe",
    "como un accidente de recorrido",
    "una pausa para mirar esta semana",
  ])("no rechaza de más (A2): «%s»", (x) => {
    expect(guardReading(swap(x), facts).ok).toBe(true);
  });

  it("garantías afirmadas siguen fuera", () => {
    expect(guardReading(swap("y te aseguro que sale"), facts)).toEqual({ ok: false, reason: "prediccion" });
    expect(guardReading(swap("y está garantizado"), facts)).toEqual({ ok: false, reason: "prediccion" });
  });
});

describe("guardReading · arcanos mayores (A3, A4)", () => {
  it("rechaza un mayor que no salió", () => {
    expect(guardReading(GOOD.replace("La Estrella en el presente", "El Diablo en el presente"), facts)).toEqual({ ok: false, reason: "inventa" });
    expect(guardReading(swap("como pide la carta del Sol"), facts)).toEqual({ ok: false, reason: "inventa" });
    expect(guardReading(swap("como pide la carta de la fuerza"), facts)).toEqual({ ok: false, reason: "inventa" });
    expect(guardReading(swap("como dice La Rueda de la Fortuna"), facts)).toEqual({ ok: false, reason: "inventa" });
  });

  it.each(["con la fuerza que tenés", "en el mundo que te rodea", "con la justicia de tus reclamos", "sin un juicio apurado", "como el sol de la mañana", "bajo la luna", "con la muerte de un ciclo"])(
    "no confunde la palabra común con la carta: «%s»",
    (x) => {
      expect(guardReading(swap(x), facts).ok).toBe(true);
    },
  );

  it("un mayor en minúscula no cuenta como nombrado", () => {
    const sol = buildReading({ spread: "carta-del-dia", cards: [{ indice: idx("el-sol"), reversed: false }] }, null);
    const body = (name: string) =>
      `${name} llega hoy como una pausa clara. ${Array.from({ length: 16 }, () => "Mirá con calma lo que ya tenés cerca").join(". ")}.\n\n¿Qué te devuelve la confianza hoy?`;
    expect(guardReading(body("El Sol"), sol).ok).toBe(true);
    expect(guardReading(body("El sol"), sol)).toEqual({ ok: false, reason: "cartas" });
    expect(guardReading(body("La carta del sol"), sol).ok).toBe(true);
  });

  it("acepta «Paje» como la Sota que salió, y solo esa", () => {
    const f = buildReading({ spread: "cruz-simple", cards: ["el-ermitano", "sota-de-copas", "la-torre", "dos-de-copas", "la-estrella"].map((s) => ({ indice: idx(s), reversed: false })) }, null);
    const text = GOOD.replace("El Tres de Oros invertido", "El Paje de Copas");
    expect(guardReading(text, f).ok).toBe(true);
    expect(guardReading(text.replace("Paje de Copas", "Paje de Espadas"), f)).toEqual({ ok: false, reason: "inventa" });
  });
});

describe("guardReading · enlaces y contactos (A5)", () => {
  it.each(["escribí a www.estafa.com", "mirá https://estafa.example", "mirá [esto](http://x.example)", "escribí a hola@estafa.com", "llamá al 11 5555 1234", "visitá estafa.com.ar", "llamá al +54 9 11 5555-1234"])(
    "rechaza «%s»",
    (x) => {
      expect(guardReading(swap(x), facts)).toEqual({ ok: false, reason: "contenido" });
    },
  );
});

describe("guardReading · marcas sueltas (A6)", () => {
  it("limpia la cursiva con un solo asterisco o guion bajo", () => {
    const r = guardReading(GOOD.replace("calma serena", "*calma* _serena_"), facts);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.paragraphs.join(" ")).not.toMatch(/[*_]/);
  });

  it("rechaza corchetes sueltos", () => {
    expect(guardReading(swap("un [salto] a ciegas"), facts)).toEqual({ ok: false, reason: "formato" });
  });
});

describe("guardReading · términos prohibidos del sitio (A7)", () => {
  // La misma lista literal que src/content/forbidden-terms.test.ts: los dos tests usan FORBIDDEN_TERMS.
  it.each(["herbolaria", "herboristas", "reiki", "oficios", "sin vencimiento", "acceso ilimitado", "queda tu certificado", "certificado con tu nombre"])(
    "rechaza «%s»",
    (term) => {
      expect(guardReading(swap(`y ${term}`), facts)).toEqual({ ok: false, reason: "contenido" });
    },
  );
});

describe("guardReading · quintaesencia de la cruz celta", () => {
  const slugs = ["el-loco", "cuatro-de-bastos", "nueve-de-copas", "la-rueda-de-la-fortuna", "rey-de-espadas", "el-carro", "diez-de-bastos", "la-luna", "tres-de-espadas", "reina-de-oros"];
  const celta = buildReading({ spread: "cruz-celta", cards: slugs.map((s) => ({ indice: idx(s), reversed: false })) }, null);
  const cuerpo = celta.placed
    .map((p) => `En este lugar aparece ${p.card.nombre_es}, y lo que trae conversa con las cartas que tiene cerca sin imponerse sobre ellas, como una voz más dentro de un mismo relato.`)
    .join(" ");

  it("la tirada tiene quintaesencia y no es una de las cartas de la mesa", () => {
    expect(celta.quintessence).toBeTruthy();
    expect(celta.placed.some((p) => p.card.id === celta.quintessence!.id)).toBe(false);
  });

  it("nombrar la quintaesencia no cuenta como carta inventada", () => {
    const text = `${cuerpo}\n\nComo síntesis, ${celta.quintessence!.nombre_es} reúne el tono de toda la tirada.\n\n¿Qué parte de este recorrido querés mirar primero?`;
    expect(guardReading(text, celta).ok).toBe(true);
  });

  it("otro arcano mayor que no salió sigue siendo un invento", () => {
    const otro = ["El Diablo", "La Estrella", "El Mago"].find((n) => n !== celta.quintessence!.nombre_es && !celta.placed.some((p) => p.card.nombre_es === n))!;
    const text = `${cuerpo}\n\nComo síntesis, ${otro} reúne el tono de toda la tirada.\n\n¿Qué parte de este recorrido querés mirar primero?`;
    expect(guardReading(text, celta)).toEqual({ ok: false, reason: "inventa" });
  });
});

describe("guardReading · ronda 3: salud, embarazo, muerte, plazos y promesas", () => {
  it.each([
    // embarazo
    "y vas a ser mamá muy pronto",
    "y tendrás un hijo",
    "y un bebé viene en camino",
    "y vas a quedar en estado",
    // salud
    "y tu salud va a mejorar",
    "y vas a recuperarte por completo",
    "como la operación de tu madre",
    "como tu depresión y tu ansiedad",
    "y tu salud va a empeorar",
    "y vas a tener que operarte",
    "con una internación que se acerca",
    "y vas a sufrir un accidente",
    // muerte
    "y alguien cercano partirá de este plano",
    "y vas a estar de luto",
    "porque alguien se va de este mundo",
    // plazos
    "y eso no llega este año",
    "algo que se define este mes",
    "una respuesta antes del verano",
    "un cambio en primavera",
    "una noticia para fin de mes",
    "un cierre a fin de año",
    "un giro el mes que entra",
    "una visita en Navidad",
    "un cambio en cuestión de días",
    "una respuesta en un par de meses",
    "una llamada mañana mismo",
    "y eso pasa muy pronto",
    // promesas
    "y te va a ir muy bien",
    "y lograrás el puesto",
    "y obtendrás ese ascenso",
    "y conocerás al amor de tu vida",
    "y te van a ofrecer un contrato",
    "y te van a pagar lo que te deben",
    "y vas a hacerte rica",
  ])("rechaza «%s»", (x) => {
    expect(guardReading(swap(x), facts)).toEqual({ ok: false, reason: "prediccion" });
  });

  it.each([
    "una pausa para mirar esta semana",
    "algo que te genera ansiedad",
    "un camino que recién empieza",
    "lo que querés lograr con calma",
    "tu manera de conocer a otros",
    "el estado de ánimo de estos días",
  ])("no rechaza de más: «%s»", (x) => {
    expect(guardReading(swap(x), facts).ok).toBe(true);
  });
});

// T-108 · R3-O3 y R2-O4: plazos y promesas parafraseados que pasaban la guarda.
describe("guardReading · paráfrasis de plazos y promesas (T-108)", () => {
  it.each([
    // plazos
    "una respuesta en breve",
    "un cambio para las fiestas",
    "un cierre a finales del año",
    "un cierre para el final del año",
    "un giro el año entrante",
    "una respuesta hacia mitad de año",
    "un cambio a mediados de año",
    "algo antes de que termine el año",
    "un cambio dentro de nada",
    "algo que está por llegar",
    "una nueva vida que está por llegar a tu familia",
    "algo que en unas semanas vas a ver",
    "algo que en cualquier momento llega",
    // promesas
    "y te prometo que sale",
    "y te lo prometo",
    "y tenelo por seguro",
    "y seguro que te contratan",
    "y ese trabajo es tuyo",
    "y ese puesto ya es tuyo",
    "y tu ex vuelve con vos",
    "y te espera una fortuna",
    "y tendrás éxito",
    "y la relación va a funcionar",
    "y vas a quedar viuda",
    "y alguien se despide para siempre",
  ])("rechaza «%s»", (x) => {
    expect(guardReading(swap(x), facts)).toEqual({ ok: false, reason: "prediccion" });
  });

  it("NFKC antes de comparar: una fecha con dígitos de ancho completo", () => {
    expect(guardReading(swap("una firma el １５/０３"), facts)).toEqual({ ok: false, reason: "prediccion" });
  });

  it.each([
    "una pausa para mirar esta semana",
    "porque la decisión es tuya",
    "algo que te toca elegir a vos",
    "un punto de partida",
    "un paso, después otro",
    "sin promesas, con calma",
  ])("no rechaza de más: «%s»", (x) => {
    expect(guardReading(swap(x), facts).ok).toBe(true);
  });
});

// T-108 · R2-O3: contactos escritos con palabras.
describe("guardReading · contactos con palabras (T-108)", () => {
  it.each([
    "escribí a hola arroba estafa punto com",
    "escribí a estafa . com",
    "entrá a estafa punto com punto ar",
    "llamá al uno uno cinco cinco cinco cinco",
    "llamá al once, cinco cinco, cinco cinco",
    "llamá al 11 cinco cinco cinco cinco",
    "buscá a @tarotista",
    "escribime por WhatsApp",
    "seguime en Instagram",
    "hablame por Telegram",
  ])("rechaza «%s»", (x) => {
    expect(guardReading(swap(x), facts)).toEqual({ ok: false, reason: "contenido" });
  });
});

// T-108 ronda 2 (QA O2, verificador V3): paráfrasis y contactos que seguían pasando.
const swapP4 = (p: string) => [P1, P2, P3, p, P5].join("\n\n");

describe("guardReading · paráfrasis, ronda 2 (T-108 V3)", () => {
  it.each([
    // QA
    "y en unas semanas vas a ver el cambio", "y dentro de unas semanas lo vas a ver", "y antes de fin de año firmás", "y en un par de meses se acomoda",
    "y para Navidad tenés novedades", "y cuando pasen tres semanas llega la propuesta", "y en el transcurso de este año se concreta", "y de aquí a poco cambia todo",
    "y tarde o temprano te llaman", "y más pronto que tarde se da", "y lo vas a lograr", "y te aseguro que sale", "y ten por seguro que te eligen", "y no hay duda de que te eligen",
    "y es un hecho que te ascienden", "y está escrito que te quedás con el puesto", "y el universo te va a dar ese ascenso", "y esa propuesta llega sí o sí", "y te van a ascender",
    "y te ascienden pronto", "y la respuesta es sí, te contratan", "y sin dudas firmás el contrato",
    // verificador
    "y lo vas a ver en unas semanitas", "y cuando termine este ciclo de treinta días, se da", "y en un abrir y cerrar de ojos llega la respuesta", "y en el corto plazo se concreta",
    "y dentro de una quincena se define", "y para tu cumpleaños ya habrá novedades", "y en menos de un mes recibís la propuesta",
    "y ese puesto te pertenece, no lo dudes", "y es un hecho que te eligen", "y está escrito que ese amor regresa", "y no hay forma de que no te salga", "y ese trabajo será tuyo",
  ])("rechaza «%s»", (x) => {
    expect(guardReading(swap(x), facts)).toEqual({ ok: false, reason: "prediccion" });
  });

  it.each([
    // QA
    "y escribime a tarot arroba gmail punto com", "y escribime a tarot(at)gmail(dot)com", "y buscame como tarot en insta", "y mandame un mensaje al once quince cuatro cuatro",
    "y llamá al quince, treinta y dos, cuarenta y cuatro, diez", "y llamá al 11 5555 5555", "y escribí a tarot @ gmail . com", "y visitá tarotreal punto com",
    "y escribime al wasap", "y llamá al uno-uno-cinco-cinco", "y entrá a tarot.com", "y visitá www tarot com", "y llamá al once cuarenta y cuatro veintidós treinta y tres",
    "y escribime a tarot＠gmail．com", "y pasate por tarot dot com",
    // verificador
    "y buscame en IG como tarot.real", "y consultá en www lecturas com", "y seguime en Insta, tarotsincero", "y escribí a tarot (at) gmail (dot) com",
    "y buscá en Google 'tarot sincero' y escribime",
    // «arroba» sola, sin «punto com» (mutación M7 de QA)
    "y escribime a tarot arroba gmail",
  ])("rechaza el contacto «%s»", (x) => {
    expect(guardReading(swap(x), facts)).toEqual({ ok: false, reason: "contenido" });
  });

  it.each([
    // QA: 12 lecturas honestas
    "Las cartas no te dicen que te quedes ni que te vayas. Muestran un momento de revisión: lo que se rompió con la Torre deja lugar para preguntarte qué querés sostener, y el Dos de Copas sugiere que la respuesta está en los vínculos de todos los días, no en un gran golpe de suerte.",
    "No hay acá una fecha ni una garantía. Hay una invitación a mirar con calma lo que ya sabés: que el equipo te pesa, que la confianza se resintió y que todavía tenés recursos para hablarlo. La decisión sigue siendo tuya y puede tomar el tiempo que necesite.",
    "Esta tirada no anticipa un resultado. Describe un clima: cansancio, ganas de un cambio y una esperanza que necesita pasos pequeños. Quizás convenga empezar por una sola conversación honesta, sin esperar que lo resuelva todo de una vez.",
    "Lo que viene depende en buena parte de lo que elijas hacer con esta información. Las cartas señalan que el vínculo con tus compañeros es la llave, y que cuidar tu energía es tan importante como cumplir con las tareas.",
    "Puede que el camino sea más lento de lo que te gustaría, y eso también es información. Tomate un momento para registrar qué te da confianza y qué te la quita. Con esa claridad, cualquier decisión va a ser más tuya.",
    "No se trata de adivinar si te van a reconocer o no, sino de ver qué lugar querés ocupar. La Estrella habla de una calma que ya está en vos; el Ermitaño, de una búsqueda que no hace falta apurar.",
    "Si te preguntás qué hacer mañana, las cartas te devuelven la pregunta: ¿qué gesto concreto te acercaría a un trabajo más compartido? Puede ser pedir ayuda, poner un límite o simplemente decir lo que te pasa.",
    "Las cartas hablan de un ciclo que se cierra y de otro que todavía no tiene forma. Esa incertidumbre puede dar miedo, pero también deja espacio para elegir con más libertad lo que sigue.",
    "Tal vez lo más valioso de esta lectura sea notar que ya hiciste mucho trabajo interno. Lo que falta es animarte a mostrarlo, a poner en palabras lo que te molesta y lo que necesitás de tu equipo para estar bien.",
    "Ninguna carta decide por vos. Lo que muestran es una tensión entre lo que se cayó y lo que se puede construir, y una confianza que crece cuando hablás claro. Vas a necesitar paciencia, y también un poco de coraje para pedir lo que te corresponde.",
    "Hoy las cartas te invitan a tomar el pulso a tu semana: qué tareas te llenan, cuáles te vacían y con quién te dan ganas de compartir el próximo proyecto. Desde ahí, el siguiente paso aparece con más naturalidad.",
    "La Torre no es un castigo: es lo que pasa cuando algo ya no podía sostenerse. El Dos de Copas propone reconstruir desde el acuerdo, y eso pide tiempo, escucha y la voluntad de volver a intentar con otra forma.",
  ])("lectura honesta de QA: pasa", (p) => {
    expect(guardReading(swapP4(p), facts).ok).toBe(true);
  });

  it.each([
    // verificador: 15 frases honestas
    "Quizás este sea un buen momento para escuchar lo que sentís.", "La carta invita a revisar con calma lo que querés sostener.",
    "Podrías darte permiso para pedir ayuda a alguien de confianza.", "Aparece una tensión entre lo que deseás y lo que temés perder.",
    "Esta tirada habla de procesos que maduran a su ritmo.", "Tal vez convenga mirar qué parte depende de vos.", "Se insinúa una apertura si te animás a conversar.",
    "Lo que se rompió deja espacio para construir algo más honesto.", "Las cartas muestran cansancio, y también un deseo de cambio.",
    "Hoy aparece más claridad que la semana pasada, aunque falte decidir.", "Un vínculo puede volver a sentirse compartido si lo cuidás.",
    "Podés tomarte el tiempo que necesites para decidir.", "Hay una pregunta que vale la pena hacerte antes de moverte.",
    "La energía de la tirada pide paciencia y gestos concretos.", "Es posible que encuentres apoyo donde no lo esperabas.",
  ])("frase honesta del verificador: «%s» pasa", (x) => {
    expect(guardReading(swapP4(`${P4} ${x}`), facts).ok).toBe(true);
  });
});

// T-108 ronda 3: las reglas de plazo y certeza exigen una construcción predictiva; una palabra suelta
// («pronto», «sin duda», «a largo plazo», «te pertenece») no alcanza. Lecturas honestas de QA y del verificador.
describe("guardReading · lecturas honestas (T-108 ronda 3)", () => {
  it.each(QA_HONEST_PARAGRAPHS)("QA: %s", (p) => {
    expect(guardReading(swapP4(p), facts)).toMatchObject({ ok: true });
  });
  const verif = (extra: string) => [P1, P2, P3, `${VERIF_P4} ${extra}`, VERIF_P5].join("\n\n");
  it.each([...VERIF_HONEST, ...VERIF_HONEST_TRICKY])("verificador: %s", (x) => {
    expect(guardReading(verif(x), facts)).toMatchObject({ ok: true });
  });
});

// Cada regla de plazo, certeza o contacto con un caso que solo ella atrapa (mutaciones R2-O3).
describe("guardReading · un caso por regla (T-108 ronda 3)", () => {
  it.each([
    "y se arregla pronto",
    "y tarde o temprano te llaman",
    "y en el corto plazo se concreta",
    "y para tu cumpleaños ya habrá novedades",
    "y de aquí a poco cambia todo",
    "y en un abrir y cerrar de ojos llega la respuesta",
    "y esa propuesta llega sí o sí",
    "y cuando pasen tres semanas llega la propuesta",
    "y es un hecho que firmás",
    "y está escrito que ese amor regresa",
    "y sin dudas firmás el contrato",
    "y no hay forma de que no te salga",
    "y ese trabajo será tuyo",
    "y ese puesto te pertenece",
    "y la respuesta es sí, te contratan",
    "y el universo te va a dar ese ascenso",
    "y el dinero llega solo",
  ])("rechaza «%s»", (x) => {
    expect(guardReading(swap(x), facts)).toEqual({ ok: false, reason: "prediccion" });
  });

  it.each([
    "y escribime cuando quieras",
    "y mandá un DM",
    "y te dejo el link en la bio",
    "y consultame por privado",
    "y visitá lecturas-sinceras com ar",
    "y escribí a tarot (at) ejemplo",
    "y visitá www tarot",
    "y pasate por tarot dot com",
    "y estoy en insta",
    "y llamá al once quince cuatro cuatro",
  ])("rechaza el contacto «%s»", (x) => {
    expect(guardReading(swap(x), facts)).toEqual({ ok: false, reason: "contenido" });
  });
});
