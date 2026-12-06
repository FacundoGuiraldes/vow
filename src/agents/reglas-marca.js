// Reglas duras de la marca, en código. Salen de docs/marca/cerebro-de-marca.md.
// Si una pieza rompe una regla, el plan se rechaza: no dependemos de que la IA "se acuerde".

// Cada regla es "dura" (verdad, ley, voseo: el plan se rechaza si la rompe) o "blanda" (estilo de marca: se avisa al editor crítico
// y al revisor, pero no frena una pieza que los datos respaldan). La marca pone el tono; los datos ponen el formato.
const REGLAS = [
  // Motivación vacía
  { regla: "motivación vacía", blanda: true, patron: /sin excusas|tu mejor versi[oó]n|la mejor versi[oó]n de vos|nada es imposible/i },
  // Promesas de resultados físicos o de salud
  {
    regla: "promesa de resultados físicos",
    patron: /quem[aá]\w* grasa|gan[aá]\w* m[uú]sculo|baj[aá]\w* de peso|evit[aá]\w* (las )?lesion\w*|te hace m[aá]s fuerte|cuerpo so[nñ]ado/i,
  },
  // Urgencia o escasez falsa
  { regla: "urgencia falsa", patron: /[uú]ltimas unidades|solo hoy|no te lo pierdas|[uú]ltima chance|se agota ya/i },
  // Presumir
  { regla: "presumir", blanda: true, patron: /mostr[aá] tu f[ií]sico|modo bestia|\bcrack\b|\bbestia\b/i },
  // Inglés innecesario ("Drop" solo vale como "Drop 01", se revisa aparte)
  { regla: "inglés innecesario", blanda: true, patron: /\bgains?\b|\bgrind\b|no pain,? no gain|\baesthetic\b/i },
  // Voz que no es de vos: tú/usted y conjugaciones de "tú". Se usan límites con \p{L} porque \b
  // no reconoce letras con tilde (ú, é).
  {
    regla: "no está en voseo",
    patron: /(?<!\p{L})(tú|usted|ustedes|ud|tienes|puedes|eres|quieres|debes|hazlo)(?!\p{L})/iu,
  },
  // Anunciar lo que falta (descartado por Facundo): una marca no muestra que no tiene producto
  { regla: "anuncia lo que falta", blanda: true, patron: /todav[ií]a no (hay|tenemos|llega|lleg[oó]|existe)|no hay (prenda|producto|stock)\b/i },
  // Elementos del gimnasio (descartado por Facundo): nombrarlos suena forzado. Grips y straps son el producto y sí se pueden nombrar. "pesa" (el verbo) no se marca: solo "pesas".
  {
    regla: "nombra elementos del gimnasio", blanda: true,
    patron: /(?<!\p{L})(barras?|mancuernas?|pesas|kettlebells?|fierros?|hierros?|discos? de peso)(?!\p{L})/iu,
  },
  // La promesa es de uno consigo mismo, no un papel (corregido por Facundo)
  { regla: "promesa en papel", blanda: true, patron: /\ba mano\b|lapicera|birome|l[aá]piz|cartulina/i },
  // Tono de eslogan o de teaser (el cerebro de marca, "Calidad del texto"): intriga sin dato, coaching, "no es X, es Y"
  {
    regla: "teaser vacío o frase de eslogan", blanda: true,
    patron:
      /algo (llega|se viene|viene)|muy pronto|pr[oó]ximamente|(?<!\p{L})pronto(?!\p{L})|hay un antes|mir[aá] bien|prep[aá]rate|ya falta poco|cuenta regresiva|lo dem[aá]s,? en silencio|cada (d[ií]a|paso|rep\w*) (cuenta|suma)|un paso a la vez|tu (viaje|historia)(?!\p{L})|el camino(?!\p{L})|no te rindas|nunca te rindas|(?<!\p{L})no es [^.,;!?\n]{1,40}[,;.]\s*es (?=\p{L})/iu,
  },
  // Cadenas de signos de exclamación
  { regla: "exceso de exclamaciones", blanda: true, patron: /!{2,}/ },
  // "Drop" suelto: solo se acepta "Drop 01"
  { regla: '"drop" fuera de "Drop 01"', patron: /\bdrops?\b(?!\s*0?1\b)/i },
];

// Los nombres de las reglas, para que las evals comprueben que cada una tiene al menos un caso que la dispara
export const NOMBRES_DE_REGLAS = REGLAS.map((r) => r.regla);
// Las que frenan un flujo (el Revisor solo aplica estas): cada una necesita un caso fijo en las evals
export const NOMBRES_DE_REGLAS_DURAS = REGLAS.filter((r) => !r.blanda).map((r) => r.regla);

const MAXIMO_EMOJIS = 1;

// Lo que ve la gente no explica la marca por dentro (paleta, tipografías, manual): le habla a quien mira.
// Estas palabras sí pueden aparecer en el guion, que son instrucciones de producción, pero no en lo que se publica.
const MARCA_POR_DENTRO = /paleta|tipograf[ií]a|unbounded|space (mono|grotesk)|manual de marca|gu[ií]a de estilo|identidad visual/i;

// Devuelve problemas para un texto que va a ver el público (gancho, texto en pantalla, epígrafe).
export function revisarTextoAlPublico(texto) {
  if (typeof texto !== "string") return [];
  const coincidencia = texto.match(MARCA_POR_DENTRO);
  return coincidencia ? [{ regla: "explica la marca por dentro", fragmento: coincidencia[0] }] : [];
}

// Devuelve una lista de problemas (vacía si el texto cumple las reglas).
// `soloDuras: true` deja afuera las reglas de estilo (blandas); `soloBlandas: true` devuelve solo esas.
export function revisarReglas(texto, { soloDuras = false, soloBlandas = false } = {}) {
  const problemas = [];
  if (typeof texto !== "string") return problemas;

  for (const { regla, patron, blanda = false } of REGLAS) {
    if ((soloDuras && blanda) || (soloBlandas && !blanda)) continue;
    const coincidencia = texto.match(patron);
    if (coincidencia) problemas.push({ regla, fragmento: coincidencia[0], blanda });
  }

  const emojis = texto.match(/\p{Extended_Pictographic}/gu) ?? [];
  if (emojis.length > MAXIMO_EMOJIS && !soloDuras) {
    problemas.push({ regla: "demasiados emojis", fragmento: emojis.join(""), blanda: true });
  }
  return problemas;
}

const NUMERACION_DE_PARTES = /(?<!\p{L})(l[aá]minas?|slides?|stor(?:y|ies)|paso|pasos|escenas?|planos?|tomas?|cuadros?|pantallas?|frames?|p[aá]ginas?)\s+\d+(?:\s*(?:y|a|-|–)\s*\d+)?/giu;

// Marcadores de lista de un guion: "1) Aparece el gancho. 2) Entra la frase" o "1. Primero" al empezar una línea
const MARCADORES_DE_LISTA = /(?<![\p{L}\p{N}.,])\d+\)(?=\s)|^[ \t]*\d+\.(?=\s)/gmu;

// Regla "toda cifra que aparece existe en los datos cargados": cualquier número del texto
// tiene que estar en la lista de cifras permitidas.
// Los datos reales (definidos por Facundo): "00" (Drop 00) y "01" (Drop 01, que se adelantó a fines de 2026) y el año "2026".
// 2027 ya no se dice: el Drop 01 no es una fecha futura. Los años van sin mes ni día.
export const CIFRAS_PERMITIDAS = ["00", "01", "2026"];

// Medidas de producción de una pieza ("carrusel de 6 láminas", "plano de 3 segundos", "8 a 10 tomas").
// Describen cómo se arma la pieza, no un dato de la marca. Solo se perdonan en el guion, que son instrucciones;
// "3 días" o "5 straps" siguen marcados, y el texto que ve el público (gancho, epígrafe) nunca usa esta excepción.
const MEDIDAS_DE_PRODUCCION = /(?<![\p{L}\p{N}.,])\d+(?:[.,]\d+)?(?:\s*(?:y|a|-|–)\s*\d+(?:[.,]\d+)?)?\s+(?:l[aá]minas?|slides?|escenas?|planos?|tomas?|cortes?|cuadros?|frames?|pantallas?|p[aá]ginas?|segundos?|fotos?|im[aá]gen(?:es)?|clips?)(?![\p{L}\p{N}])/giu;

// Un enlace o dominio ("https://vow-17x.pages.dev", "vow17.com.ar") no es una cifra de la marca:
// los números de una dirección web no se cuentan.
const ENLACES = /(?<![\p{L}\p{N}])(?:https?:\/\/|www\.)\S+|(?<![\p{L}\p{N}@])[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.(?:com|net|org|app|dev|io|ar|co|me|link|site|store|shop|ly)(?:\.[a-z]{2})?(?:\/\S*)?(?![\p{L}\p{N}])/giu;

export function cifrasNoPermitidas(texto, permitidas = CIFRAS_PERMITIDAS, { produccion = false } = {}) {
  if (typeof texto !== "string") return [];
  texto = texto.replace(ENLACES, " ");
  // Numerar las partes de una pieza ("Lámina 2", "Story 3", "Paso 1") no es una cifra de la marca
  let sinNumeracion = texto.replace(NUMERACION_DE_PARTES, "").replace(MARCADORES_DE_LISTA, "");
  if (produccion) sinNumeracion = sinNumeracion.replace(MEDIDAS_DE_PRODUCCION, "");
  const numeros = sinNumeracion.match(/\d+(?:[.,]\d+)?/g) ?? [];
  return numeros.filter((numero) => !permitidas.includes(numero));
}

// El pedacito de texto donde aparece una cifra, para que un error diga dónde está ("…plano de 3 segundos con…").
// Busca el número suelto (el "3" de "13" no cuenta) y lo deja en una sola línea, sin comillas dobles.
export function contextoDeCifra(texto, cifra, margen = 28) {
  const limpio = String(texto).replace(/\s+/g, " ").replace(/"/g, "'");
  const escapada = String(cifra).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const suelta = new RegExp(`(?<![\\d.,])${escapada}(?![\\d])`).exec(limpio);
  const inicio = suelta ? suelta.index : Math.max(0, limpio.indexOf(cifra));
  const desde = Math.max(0, inicio - margen);
  const hasta = Math.min(limpio.length, inicio + String(cifra).length + margen);
  return `${desde > 0 ? "…" : ""}${limpio.slice(desde, hasta).trim()}${hasta < limpio.length ? "…" : ""}`;
}

// En el guion (instrucciones de producción) es válido nombrar algo para descartarlo:
// "No aparece papel ni lapicera" o "no se habla de lo que todavía no hay" no son una infracción.
// Solo se perdona en estas reglas, y solo si la oración tiene una negación aparte del fragmento marcado.
const REGLAS_PERDONABLES_EN_GUION = new Set(["promesa en papel", "anuncia lo que falta"]);
const NEGACION = /(?<!\p{L})(no|ni|sin|nunca|evitar)(?!\p{L})/iu;

function oracionNegada(texto, fragmento) {
  const oracion = texto.split(/(?<=[.!?;:])\s+/).find((o) => o.toLowerCase().includes(fragmento.toLowerCase()));
  if (!oracion) return false;
  return NEGACION.test(oracion.replace(new RegExp(fragmento.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), ""));
}

export function revisarGuion(texto, opciones) {
  return revisarReglas(texto, opciones).filter((p) => !(REGLAS_PERDONABLES_EN_GUION.has(p.regla) && oracionNegada(texto, p.fragmento)));
}
