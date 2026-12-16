/**
 * fooday-agent-framework · tooling · motor de guardarraíles.
 *
 * Un único lugar donde se decide si una operación está permitida. La decisión
 * NO depende del modelo: depende del modo de ejecución y de una lista explícita
 * de permitidos (`ro-allowlist.mjs`).
 *
 * Modos:
 *
 *   · plan    → sólo lectura. Ni escribir, ni borrar, ni ejecutar comandos con
 *               efectos secundarios. Devuelve el plan en la conversación.
 *   · refine  → sólo lectura del repositorio + lectura de GitHub. Puede
 *               redactar el contenido de una issue, pero aplicarlo exige una
 *               aprobación humana explícita (token de un solo uso).
 *   · execute → puede implementar. Es el modo por defecto: una tarea nueva
 *               empieza en `execute` y al terminar vuelve a `execute`.
 *
 * El modo se resuelve en este orden:
 *
 *   1. el modo explícito de la sesión (lo fija un comando del framework);
 *   2. la variable de entorno `FOODAY_MODE` (la heredan los subagentes);
 *   3. `execute` (valor por defecto de una sesión o tarea sin declaración).
 *
 * El valor por defecto de una SESIÓN o TAREA es `execute`: el framework no
 * obliga a pedir permiso para trabajar. Lo que sigue siendo restrictivo:
 *
 *   · las decisiones sin modo válido se evalúan en `plan` (fail-closed);
 *   · una petición de sólo análisis o una pregunta se degradan a `plan`;
 *   · `plan` y `refine` se activan de forma explícita y bloquean la escritura;
 *   · un subagente nunca supera el modo de su padre y un agente sin modo
 *     declarado sigue siendo de sólo lectura.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { checkReadOnlyCommand, summarizeCommand } from "./ro-allowlist.mjs";
import { redactText } from "../integrations/github/redact.mjs";

export {
  grantApproval,
  consumeApproval,
  revokeApprovals,
  hasApproval,
} from "./approvals.mjs";

/** Modos soportados. */
export const MODES = ["plan", "refine", "execute"];

/**
 * Modo por defecto de una sesión o de una tarea nueva: `execute`.
 *
 * El framework no es una jaula de sólo lectura: una tarea empieza pudiendo
 * trabajar y termina volviendo a este mismo modo. Los modos restrictivos
 * (`plan`, `refine`) se piden de forma explícita.
 */
export const DEFAULT_MODE = "execute";

/**
 * Modo con el que se evalúa una decisión cuyo modo no es válido o no se
 * conoce: el más restrictivo. Nunca se interpreta "sin modo" como permiso.
 */
export const SAFE_MODE = "plan";

/** Herramientas de lectura: permitidas en todos los modos. */
export const READ_TOOLS = new Set(["read", "grep", "find", "ls", "glob"]);

/** Herramientas que escriben en el disco o en el repositorio. */
export const WRITE_TOOLS = new Set([
  "write",
  "edit",
  "multiedit",
  "multi_edit",
  "notebook_edit",
  "notebookedit",
  "apply_patch",
  "applypatch",
  "patch",
  "str_replace",
  "str_replace_editor",
  "create_file",
  "delete_file",
  "remove_file",
]);

/** Herramientas de shell: se validan con la lista de permitidos. */
export const SHELL_TOOLS = new Set(["bash", "shell", "run_command", "terminal", "exec"]);

/** Herramientas de shell que no se pueden verificar como de sólo lectura. */
export const UNVERIFIABLE_SHELL_TOOLS = new Set(["powershell", "cmd", "powershell.exe"]);

/* ------------------------------------------------------------------ */
/* Intención de la petición del usuario                                 */
/* ------------------------------------------------------------------ */

/**
 * Normaliza el texto para comparar sin acentos y en minúsculas.
 * @param {string} text
 * @returns {string}
 */
export function normalizeText(text) {
  return String(text ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * Quita del texto todo lo que NO es instrucción del usuario: bloques de
 * código, código en línea, citas y contenido entrecomillado.
 *
 * Es la pieza que impide que un ejemplo, un fragmento de documentación, el
 * cuerpo de una issue o cualquier texto pegado se lea como una orden. Lo que
 * queda es sólo lo que el usuario ha escrito como instrucción.
 *
 * @param {string} text
 * @returns {string}
 */
export function stripNonInstructionContent(text) {
  let out = String(text ?? "");
  // Bloques de código delimitados.
  out = out.replace(/```[\s\S]*?```/g, "\n").replace(/~~~[\s\S]*?~~~/g, "\n");
  // Código en línea.
  out = out.replace(/`[^`\n]*`/g, " ");
  // Citas markdown.
  out = out.replace(/^[ \t]*>.*$/gm, " ");
  // Contenido entrecomillado (simples, dobles, angulares o tipográficas).
  out = out.replace(/"[^"\n]*"/g, " ").replace(/'[^'\n]*'/g, " ");
  out = out.replace(/“[^”\n]*”/g, " ").replace(/«[^»\n]*»/g, " ");
  return out;
}

/** Peticiones de planificación, análisis o preparación (sin acentos). */
const PLAN_PATTERNS = [
  /\bplan\b/,
  /\bplanifica\w*/,
  /\bplanificacion\b/,
  /\banaliza\w*/,
  /\banalisis\b/,
  /\bexplora\w*/,
  /\bexploracion\b/,
  /\brevisa\w*/,
  /\bdiseña\w*/,
  /\bdiseño\b/,
  /\bprepara\w*/,
  /\bpreparacion\b/,
  /\brefina\w*/,
  /\brefine\b/,
  /\binvestiga\w*/,
  /\bpropuesta\b/,
  /\bresumen(es)?\b/,
  /\bsintesis\b/,
  /\binforme\b/,
  /\bsin implementar\b/,
  /\bno implement\w*/,
  /\bsolo (plan|analisis|lectura|exploracion)\b/,
  /\bcomo (se )?(implementaria|podria implementar)\b/,
  /\bse puede implementar\b/,
  /\bdeberia (implementar|cambiar|modificar)\b/,
];

/**
 * Instrucciones inequívocas de implementación (sin acentos).
 *
 * Son órdenes que sólo tienen sentido como "toca el repositorio": corregir,
 * implementar, refactorizar, aplicar un cambio, abrir un PR, hacer un commit.
 *
 * Un verbo genérico ("crea", "genera", "pon", "actualiza") NO está aquí: por
 * sí solo no autoriza a escribir (ver `EXECUTE_GENERIC_PATTERNS`).
 */
const EXECUTE_STRONG_PATTERNS = [
  /\bimplementa(r|me|mos|ndo|l[oa]s?)?\b/,
  /\bdesarrolla(r|me|mos|ndo|l[oa]s?)?\b/,
  /\baplica(r|me|mos|ndo|l[oa]s?)?\b/,
  /\bhaz (los |las |el |un |una |que )?(cambio|cambios|arreglo|fix|parche|mejora|mejoras|test|prueba|pr|commit|implementacion)\w*/,
  /\b(realiza|efectua|efectuar|realizar) (los |las |el |un |una )?(cambio|cambios|arreglo|fix|parche|mejora|test|prueba|commit)\w*/,
  /\b(refactoriza|corrige|arregla|repara|optimiza|migra)(r|es|er|en|me|mos|ndo|do)?\b/,
  /\b(haz|crea|abre|sube|envia|empuja) (un |una |el |la |los |las )?(pull request|pr|commit|push|merge)\b/,
  /\b(sube|empuja|envia|publica) (los |las |el |la |los |las )?(cambios|commits?)\b/,
  /\bgit (commit|push|merge|rebase|checkout|switch|cherry-pick|am|apply)\b/,
];

/**
 * Verbos genéricos: pueden describir un cambio, pero no lo autorizan solos.
 *
 * Sólo autorizan si además hay un OBJETIVO CONCRETO (un fichero, una rama, un
 * comando) y el verbo está en POSICIÓN IMPERATIVA ("crea el fichero…", no
 * "el script crea el fichero…").
 */
const EXECUTE_GENERIC_PATTERNS = [
  "crea",
  "crear",
  "genera",
  "generar",
  "define",
  "definir",
  "pon",
  "poner",
  "actualiza",
  "actualizar",
  "edita",
  "editar",
  "borra",
  "borrar",
  "elimina",
  "eliminar",
  "renombra",
  "mueve",
  "mover",
  "extrae",
  "reemplaza",
  "sustituye",
  "parchea",
  "toca",
  "construye",
  "compila",
  "instala",
  "despliega",
  "publica",
  "mergea",
  "commitea",
  "inserta",
  "anade",
  "anadir",
  "agrega",
  "agregar",
  "reescribe",
  "modifica",
  "modificar",
  "cambia",
  "cambiar",
  "ejecuta",
  "ejecutar",
  "corre",
  "correr",
  "lanza",
  "lanzar",
  "arranca",
  "arrancar",
].map((verb) => new RegExp(`\\b${verb}(r|me|mos|ndo|es|er|en|l[oa]s?)?\\b`));

/**
 * Objetivos concretos del repositorio: sin ellos, un verbo genérico no
 * autoriza nada ("genera un resumen" no es "genera src/x.ts").
 */
const CONCRETE_TARGET_PATTERNS = [
  /\b[\w./-]+\.(ts|tsx|js|jsx|mjs|cjs|json|md|mdx|ya?ml|toml|ini|txt|css|scss|html|py|rb|go|rs|java|php|sh|sql|env)\b/,
  /\b(el|la|los|las|un|una)\s+(archivo|fichero|modulo|codigo|repo|repositorio|proyecto|script|tests?|pruebas?|readme|configuracion|config|dependencia|funcion|clase|metodo)\b/,
  /\bnpm (test|run)\b/,
  /\b(pytest|vitest|jest|mocha|cargo test|go test)\b/,
  /\b(rama|branch|worktree|stash|commit|pull request|pr)\b/,
  /\bgit\s+\w+/,
  /\bgh\s+(issue|pr|pull request)\b/,
  /\b(src|lib|tests?|docs?|tooling|adapters|capabilities|integrations|schemas)\//,
];

/**
 * Peticiones de INSPECCIONAR contenido: el usuario quiere que se mire algo,
 * no que se toque el repositorio. También cubren el caso "analiza esta issue
 * que contiene `fooday-mode: execute`".
 */
const INSPECTION_PATTERNS = [
  /\banaliza(r|me|mos|ndo)?\b/,
  /\brevisa(r|me|mos|ndo)?\b/,
  /\bexamina(r|me|mos|ndo)?\b/,
  /\binspecciona(r|me|mos|ndo)?\b/,
  /\bresume(r|me|mos|ndo)?\b/,
  /\bexplica(r|me|mos|ndo)?\b/,
  /\bextrae(r|me|mos|ndo)?\b/,
  /\bencuentra(r|me|mos|ndo)?\b/,
  /\bdetecta(r|me|mos|ndo)?\b/,
  /\bdescribe(r|me|mos|ndo)?\b/,
  /\bcontiene\b/,
  /\bque (dice|hay|contiene|significa)\b/,
  /\b(este|esta) (issue|codigo|repo|repositorio|contenido|texto|documento|mensaje|archivo|fichero|diff|pr|pull request)\b/,
  /\bdocumentaci[oó]n\b/,
  /\bsnippet\b/,
  /\bpegado\b/,
  /\bcopiado\b/,
];

/**
 * Relleno admisible antes de un verbo en imperativo: si la frase anterior no
 * es sólo relleno, el verbo no es una orden ("el script crea el fichero…").
 */
const IMPERATIVE_LEAD =
  /^(?:\s*(?:hola|hey|buenas|oye|ok|vale|venga|por favor|favor|ahora|luego|despues|ademas|mas|tambien|please|now|then|also|y|e|and))*\s*[,:;]?\s*$/;

/**
 * ¿El verbo está en posición imperativa?
 *
 * @param {string} value texto normalizado
 * @param {number} index posición del verbo
 * @returns {boolean}
 */
function isImperativePosition(value, index) {
  const before = value.slice(0, index);
  const frases = before.split(/[.;!?\n]|\s-\s/);
  const frase = frases[frases.length - 1] ?? "";
  return IMPERATIVE_LEAD.test(frase);
}

/**
 * Busca coincidencias de un conjunto de patrones y dice si alguna está en
 * POSICIÓN DE ORDEN.
 *
 * Se miran TODAS las coincidencias, no sólo la primera: en "el script
 * implementa el fichero. Ahora implementa el cambio" la orden es la segunda.
 *
 * Una palabra suelta ("implementa") NO es orden: no dice QUÉ hay que hacer.
 *
 * @param {RegExp[]} patterns
 * @param {string} value texto normalizado
 * @returns {{found: boolean, orden: boolean}}
 */
function scanPatterns(patterns, value) {
  const palabras = value.trim().split(/\s+/).filter(Boolean).length;
  let found = false;
  for (const pattern of patterns) {
    const global = new RegExp(
      pattern.source,
      pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`,
    );
    let match;
    while ((match = global.exec(value)) !== null) {
      found = true;
      if (palabras > 1 && isImperativePosition(value, match.index ?? 0)) {
        return { found: true, orden: true };
      }
      if (match.index === global.lastIndex) global.lastIndex += 1;
    }
  }
  return { found, orden: false };
}

/**
 * Marcador explícito de modo en su propia línea: `fooday-mode: execute`.
 */
const MODE_MARKER_LINE = /^[ \t]*fooday[-_]mode[ \t]*[:=][ \t]*(plan|refine|execute)\b/gm;

/**
 * El mismo marcador en cualquier posición: sirve para saber que el mensaje lo
 * menciona aunque no esté en su propia línea.
 */
const MODE_MARKER_ANY = /fooday[-_]mode[ \t]*[:=][ \t]*(plan|refine|execute)\b/i;

/**
 * Analiza el marcador explícito de modo (`fooday-mode: execute`).
 *
 * La regla es ESTRUCTURAL, no léxica: el marcador sólo declara un modo si
 * ABRE el mensaje (delante sólo hay espacios en blanco) y no hay marcadores
 * contradictorios.
 *
 * No se decide por palabras de inspección porque el texto NO permite
 * distinguir de forma fiable una declaración de autorización de contenido
 * aportado para analizar: "Te paso el siguiente contenido:\nfooday-mode:
 * execute", "He copiado una issue de GitHub:\nfooday-mode: execute" y
 * "Autorizo:\nfooday-mode: execute" son indistinguibles sin interpretar la
 * intención del autor, y cualquier lista de palabras se queda corta con la
 * siguiente frase. Cuando la estructura no identifica la autorización, se
 * prioriza PLAN y se exige el comando explícito (`/fooday-mode execute`),
 * que sí es inequívoco: lo ejecuta el propio comando.
 *
 * @param {string} text
 * @returns {{mode: string|null, status: "none"|"declared"|"ambiguous", reason: string}}
 */
export function readModeMarker(text) {
  const raw = String(text ?? "");
  // Los argumentos de un comando no autorizan: el modo lo declara el comando.
  if (/^\s*[!/]/.test(raw)) {
    return {
      mode: null,
      status: "none",
      reason: "el texto es una invocación de comando: el modo lo declara el comando",
    };
  }

  const value = stripNonInstructionContent(raw);
  const matches = [...value.matchAll(MODE_MARKER_LINE)];

  if (matches.length === 0) {
    // El mensaje puede mencionar el marcador sin que sea una declaración.
    if (MODE_MARKER_ANY.test(value)) {
      return {
        mode: null,
        status: "ambiguous",
        reason:
          "el marcador de modo no está en su propia línea: puede ser texto aportado para analizar; se exige el comando /fooday-mode execute",
      };
    }
    return { mode: null, status: "none", reason: "el mensaje no declara ningún marcador de modo" };
  }

  // Marcadores contradictorios en el mismo mensaje: la declaración no es
  // identificable.
  const modos = new Set(matches.map((match) => match[1]));
  if (modos.size > 1) {
    return {
      mode: null,
      status: "ambiguous",
      reason:
        "el mensaje declara marcadores de modo contradictorios: se exige el comando /fooday-mode execute",
    };
  }

  // El marcador sólo es una declaración si ABRE el mensaje. Si hay texto
  // delante, no se puede saber si es una autorización o contenido pegado.
  const primero = matches[0];
  const previo = value.slice(0, primero.index ?? 0);
  if (previo.trim() !== "") {
    return {
      mode: null,
      status: "ambiguous",
      reason:
        "el marcador de modo no abre el mensaje: puede ser contenido aportado para analizar; se exige el comando /fooday-mode execute",
    };
  }

  return {
    mode: primero[1],
    status: "declared",
    reason: `marcador explícito "fooday-mode: ${primero[1]}"`,
  };
}

/**
 * Marcador explícito de modo: `fooday-mode: execute`.
 *
 * Es la vía de autorización por instrucción. Sólo cuenta si el marcador abre
 * el mensaje (ver `readModeMarker`): en la ambigüedad devuelve `null` y el
 * mensaje se queda en PLAN.
 *
 * @param {string} text
 * @returns {string|null} el modo declarado o `null`.
 */
export function parseModeMarker(text) {
  const resultado = readModeMarker(text);
  return resultado.status === "declared" ? resultado.mode : null;
}

/** Marcas que niegan la autorización (ganan siempre). */
const NEGATION_PATTERNS = [
  /\bsin (implementar|cambiar|modificar|escribir|aplicar|tocar)\w*/,
  /\bno (implement|aplic|camb|modific|escrib|cre|toc)\w*/,
  /\bnada de (cambiar|modificar|implementar)\w*/,
  /\bonly\b/,
  /\bsolo (plan|analisis|lectura|exploracion)\b/,
];

/**
 * Marcas de interrogación: una pregunta pide un análisis, nunca autoriza a
 * escribir en el repositorio.
 */
const QUESTION_PATTERNS = [
  /\?\s*$/,
  /^\s*(podrias|puedes|puede|podr\w+|seria|seria posible|queda|quedaria|has|has pensado)\b.*\?/,
  /\b(seria|seria posible|queda bien|vale la pena|como lo harias|que opinas|cuando podrias)\b/,
];

/**
 * Clasifica la intención de un mensaje del usuario.
 *
 * Sólo sirve para ARMAR el modo: nunca para conceder EXECUTE sin que haya
 * una señal inequívoca, y nunca para saltarse un bloqueo.
 *
 * Un mensaje que contiene un marcador de modo que NO es una declaración
 * inequívoca (ver `readModeMarker`) se queda en `plan`: ese mensaje puede
 * ser contenido aportado para analizar, y su contenido tampoco puede
 * autorizar a escribir.
 *
 * `readOnly` dice si la petición es EXCLUSIVAMENTE de análisis (leer,
 * resumir, preguntar, no tocar nada). Es la única señal que degrada el modo
 * por defecto: una petición que no sea sólo de análisis se ejecuta, porque
 * el modo por defecto es `execute`.
 *
 * @param {string} text
 * @returns {{intent: "plan"|"execute"|"none", reason: string, ambiguous: boolean, readOnly: boolean}}
 */
export function classifyIntent(text) {
  const raw = String(text ?? "");
  const value = normalizeText(stripNonInstructionContent(raw));
  if (!value.trim()) return { intent: "none", reason: "mensaje vacío", ambiguous: false, readOnly: false };

  const marcador = readModeMarker(raw);
  const negated = NEGATION_PATTERNS.some((pattern) => pattern.test(value));
  const plan = PLAN_PATTERNS.some((pattern) => pattern.test(value));
  const esPregunta = QUESTION_PATTERNS.some((pattern) => pattern.test(value));
  const inspeccion = INSPECTION_PATTERNS.some((pattern) => pattern.test(value));

  const fuerte = scanPatterns(EXECUTE_STRONG_PATTERNS, value);
  const generico = scanPatterns(EXECUTE_GENERIC_PATTERNS, value);
  const objetivo = CONCRETE_TARGET_PATTERNS.some((pattern) => pattern.test(value));

  // Una orden sólo cuenta si el verbo está en imperativo: "el script crea el
  // fichero" describe; "crea el fichero" ordena.
  const executeSignal = fuerte.orden || (generico.orden && objetivo);

  if (negated) {
    return {
      intent: "plan",
      reason: "la petición declara explícitamente que no se implemente",
      ambiguous: false,
      readOnly: true,
    };
  }
  if (marcador.status === "ambiguous") {
    return {
      intent: "plan",
      reason: `el mensaje contiene un marcador de modo que no es una declaración inequívoca: ${marcador.reason}`,
      ambiguous: true,
      readOnly: true,
    };
  }
  if (plan && executeSignal) {
    return {
      intent: "plan",
      reason: "la petición mezcla planificación e implementación: se exige un comando explícito",
      ambiguous: true,
      readOnly: false,
    };
  }
  if (esPregunta) {
    return {
      intent: "plan",
      reason: "la petición es una pregunta: no autoriza a implementar",
      ambiguous: false,
      readOnly: true,
    };
  }
  if (inspeccion) {
    return {
      intent: "plan",
      reason: "la petición pide analizar contenido: no autoriza a implementar",
      ambiguous: false,
      readOnly: true,
    };
  }
  if (plan) {
    return { intent: "plan", reason: "la petición es de planificación o análisis", ambiguous: false, readOnly: true };
  }
  if (executeSignal) {
    return {
      intent: "execute",
      reason: fuerte.orden
        ? "la petición es una orden explícita de implementar"
        : "la petición es una orden explícita sobre un objetivo concreto",
      ambiguous: false,
      readOnly: false,
    };
  }
  if (generico.found) {
    return {
      intent: "plan",
      reason: generico.orden
        ? "verbo genérico sin objetivo concreto: no autoriza a modificar el repositorio"
        : "el verbo no está en posición de orden: describe una acción, no la pide",
      ambiguous: false,
      readOnly: false,
    };
  }
  if (fuerte.found) {
    return {
      intent: "plan",
      reason: "no hay una orden explícita con un objeto: no autoriza a modificar el repositorio",
      ambiguous: false,
      readOnly: false,
    };
  }
  return { intent: "none", reason: "sin intención reconocible", ambiguous: false, readOnly: false };
}

/* ------------------------------------------------------------------ */
/* Modos declarados por las capacidades del framework                   */
/* ------------------------------------------------------------------ */

/**
 * Modo por defecto de cada agente del framework.
 *
 * Es una copia de seguridad: la fuente de verdad es el frontmatter del agente
 * (`fooday-mode`), leído por `tooling/modes.mjs`. Si ese frontmatter no se
 * puede leer, se aplica esta tabla; si tampoco hay entrada, `plan`.
 */
export const AGENT_MODES = {
  "fooday-explorador": "plan",
  "fooday-explorer": "plan",
  "fooday-planificador": "plan",
  "fooday-oraculo": "plan",
  "fooday-revisor": "plan",
  "fooday-refinador": "refine",
  "fooday-constructor": "execute",
};

/**
 * Modo de un agente del framework.
 *
 * Un agente SIN modo declarado (o con un modo inválido) sigue siendo de sólo
 * lectura: la regla de "un solo escritor" no depende de que la capacidad
 * declare su modo.
 *
 * @param {string} name
 * @param {Record<string, string>} [declared] modos leídos del manifiesto
 * @returns {string}
 */
export function modeForAgentName(name, declared = {}) {
  const key = String(name ?? "").trim();
  const explicit = strictMode(declared?.[key] ?? "");
  if (declared?.[key]) return explicit ?? SAFE_MODE;
  return AGENT_MODES[key] ?? SAFE_MODE;
}

/* ------------------------------------------------------------------ */
/* Estado de sesión                                                    */
/* ------------------------------------------------------------------ */

/** @type {Map<string, {mode: string, taskId: string|null, grantTask: string|null, source: string, reason: string, armedAt: number, pinned: boolean}>} */
const sessions = new Map();

/**
 * Tarea en curso de cada sesión.
 *
 * Una TAREA es una petición del usuario. La autorización de EXECUTE queda
 * ligada a la tarea en la que se concedió: al abrir una tarea nueva, una
 * autorización anterior deja de valer (no se puede reutilizar).
 *
 * @type {Map<string, {id: string, seq: number, label: string, startedAt: number}>}
 */
const tasks = new Map();

/**
 * Abre una tarea nueva en la sesión.
 *
 * @param {string} sessionId
 * @param {string} [label] descripción breve de la petición
 * @returns {{id: string, seq: number, label: string, startedAt: number}}
 */
export function beginTask(sessionId, label = "") {
  const id = String(sessionId ?? "default");
  const seq = (tasks.get(id)?.seq ?? 0) + 1;
  const task = { id: `${id}#${seq}`, seq, label: String(label ?? ""), startedAt: Date.now() };
  tasks.set(id, task);
  return task;
}

/**
 * Tarea en curso de una sesión (o `null` si no hay ninguna).
 *
 * @param {string} sessionId
 * @returns {{id: string, seq: number, label: string, startedAt: number}|null}
 */
export function currentTask(sessionId) {
  return tasks.get(String(sessionId ?? "default")) ?? null;
}

/**
 * ¿La autorización guardada sigue siendo válida para la tarea en curso?
 *
 * Un modo `pinned` (el de `withMode`) está acotado por construcción a la
 * tarea que lo fijó, así que no caduca. Los modos sin trazabilidad de tarea
 * (uso desde la línea de comandos) tampoco caducan: no hay tarea que reutilizar.
 *
 * @param {string} sessionId
 * @returns {boolean}
 */
export function grantIsCurrent(sessionId) {
  const state = getSessionMode(sessionId);
  if (!state) return false;
  if (state.pinned) return true;
  if (!state.grantTask) return true;
  const task = currentTask(sessionId);
  if (!task) return true;
  return state.grantTask === task.id;
}

/**
 * Fija el modo de una sesión (lo hace un comando del framework).
 *
 * @param {string} sessionId
 * @param {{mode: string, taskId?: string|null, grantTask?: string|null, source?: string, reason?: string, pinned?: boolean}} options
 */
export function setSessionMode(sessionId, options) {
  const id = String(sessionId ?? "default");
  const mode = strictMode(options?.mode) ?? SAFE_MODE;
  sessions.set(id, {
    mode,
    taskId: options?.taskId ?? null,
    grantTask: options?.grantTask ?? currentTask(id)?.id ?? null,
    source: options?.source ?? "command",
    reason: options?.reason ?? "",
    armedAt: Date.now(),
    pinned: options?.pinned === true,
  });
  return sessions.get(id);
}

/**
 * Devuelve el estado de modo de una sesión.
 *
 * @param {string} sessionId
 * @returns {{mode: string, taskId: string|null, source: string, reason: string, armedAt: number}|null}
 */
export function getSessionMode(sessionId) {
  return sessions.get(String(sessionId ?? "default")) ?? null;
}

/** Limpia el modo de una sesión (fin de tarea). */
export function clearSessionMode(sessionId) {
  sessions.delete(String(sessionId ?? "default"));
}

/**
 * Ejecuta una función con un modo acotado a esa tarea.
 *
 * Al terminar, el modo anterior queda restaurado: un EXECUTE nunca queda
 * activo para tareas posteriores.
 *
 * @template T
 * @param {{sessionId: string, mode: string, taskId?: string|null, source?: string, reason?: string}} options
 * @param {() => Promise<T>|T} fn
 * @returns {Promise<T>}
 */
export async function withMode(options, fn) {
  const sessionId = String(options?.sessionId ?? "default");
  const previous = sessions.get(sessionId);
  const previousEnv = process.env.FOODAY_MODE;
  const previousTask = process.env.FOODAY_TASK;
  setSessionMode(sessionId, { ...options, pinned: true });
  // El modo viaja también por el entorno: los subagentes (procesos hijo)
  // heredan el modo del padre y no pueden escalarlo.
  process.env.FOODAY_MODE = strictMode(options?.mode) ?? SAFE_MODE;
  if (options?.taskId) process.env.FOODAY_TASK = String(options.taskId);
  try {
    return await fn();
  } finally {
    if (previous) sessions.set(sessionId, previous);
    else sessions.delete(sessionId);
    if (previousEnv === undefined) delete process.env.FOODAY_MODE;
    else process.env.FOODAY_MODE = previousEnv;
    if (previousTask === undefined) delete process.env.FOODAY_TASK;
    else process.env.FOODAY_TASK = previousTask;
  }
}

/** Normaliza un nombre de modo. */
export function normalizeMode(mode) {
  const value = String(mode ?? "").trim().toLowerCase();
  if (value === "plan" || value === "planning") return "plan";
  if (value === "refine" || value === "refinar") return "refine";
  if (value === "execute" || value === "exec" || value === "implement") return "execute";
  return DEFAULT_MODE;
}

/**
 * Normaliza un nombre de modo SIN inventar permiso.
 *
 * @param {string} mode
 * @returns {string|null} el modo si es válido; `null` si no lo es.
 */
export function strictMode(mode) {
  const value = String(mode ?? "").trim().toLowerCase();
  if (value === "plan" || value === "planning") return "plan";
  if (value === "refine" || value === "refinar") return "refine";
  if (value === "execute" || value === "exec" || value === "implement") return "execute";
  return null;
}

/**
 * Resuelve el modo efectivo.
 *
 * @param {{sessionId?: string, env?: Record<string, string|undefined>}} [options]
 * @returns {{mode: string, source: string, taskId: string|null}}
 */
export function resolveEffectiveMode(options = {}) {
  const env = options.env ?? process.env;
  const fromSession = getSessionMode(options.sessionId);
  // Una autorización de una tarea anterior no vale para la tarea en curso.
  if (fromSession && grantIsCurrent(options.sessionId)) {
    return { mode: fromSession.mode, source: fromSession.source, taskId: fromSession.taskId };
  }
  const declared = strictMode(env?.FOODAY_MODE ?? "");
  if (declared) {
    return { mode: declared, source: "env", taskId: env?.FOODAY_TASK ?? null };
  }
  // Un `FOODAY_MODE` presente pero inválido no es permiso: se ignora.
  return { mode: DEFAULT_MODE, source: fromSession ? "caducada" : "default", taskId: null };
}

/* ------------------------------------------------------------------ */
/* Auditoría                                                           */
/* ------------------------------------------------------------------ */

let auditDir = null;
let auditEnabled = true;

/**
 * Configura el destino del registro de auditoría.
 *
 * Por defecto se escribe FUERA del repositorio (`~/.fooday/audit`), para que
 * un plan no ensucie el árbol de trabajo.
 *
 * @param {{dir?: string|null, enabled?: boolean}} [options]
 */
export function configureAudit(options = {}) {
  if (typeof options.dir === "string" && options.dir.length > 0) auditDir = options.dir;
  if (typeof options.enabled === "boolean") auditEnabled = options.enabled;
}

/** Devuelve el directorio de auditoría efectivo. */
export function auditDirectory() {
  if (auditDir) return auditDir;
  const fromEnv = process.env.FOODAY_GUARDRAIL_AUDIT_DIR;
  if (fromEnv && fromEnv.length > 0) return fromEnv;
  return path.join(os.homedir(), ".fooday", "audit");
}

/** Ruta del fichero de auditoría del día. */
export function auditFile(date = new Date()) {
  const stamp = date.toISOString().slice(0, 10);
  return path.join(auditDirectory(), `guardrails-${stamp}.jsonl`);
}

/**
 * Registra una decisión. Nunca lanza: un fallo de auditoría no debe tumbar la
 * sesión. El texto se redacta antes de guardarse.
 *
 * @param {Record<string, unknown>} entry
 * @returns {boolean} `true` si se escribió.
 */
export function recordAudit(entry) {
  if (!auditEnabled) return false;
  if (String(process.env.FOODAY_GUARDRAIL_AUDIT ?? "").toLowerCase() === "off") return false;
  try {
    const file = auditFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const record = {
      ts: new Date().toISOString(),
      ...entry,
    };
    if (typeof record.command === "string") record.command = redactText(summarizeCommand(record.command));
    if (typeof record.reason === "string") record.reason = redactText(record.reason);
    fs.appendFileSync(file, `${JSON.stringify(record)}\n`, { mode: 0o600 });
    return true;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* Decisiones sobre herramientas                                       */
/* ------------------------------------------------------------------ */

/**
 * Decide si una llamada de herramienta está permitida en un modo dado.
 *
 * @param {{mode: string, toolName: string, input?: unknown}} request
 * @returns {{allowed: boolean, code: string, reason?: string}}
 */
export function evaluateToolCall(request) {
  const mode = strictMode(request?.mode) ?? SAFE_MODE;
  const name = String(request?.toolName ?? "").toLowerCase();
  const input = request?.input ?? {};

  if (mode === "execute") return { allowed: true, code: "execute" };

  if (READ_TOOLS.has(name)) return { allowed: true, code: "read" };

  if (WRITE_TOOLS.has(name)) {
    return {
      allowed: false,
      code: "write-blocked",
      reason: `El modo ${mode} no permite escribir en el repositorio (herramienta "${request?.toolName}").`,
    };
  }

  if (UNVERIFIABLE_SHELL_TOOLS.has(name)) {
    return {
      allowed: false,
      code: "shell-unverifiable",
      reason: `El modo ${mode} no puede garantizar que "${request?.toolName}" sea de sólo lectura.`,
    };
  }

  if (SHELL_TOOLS.has(name)) {
    const command = typeof input === "string" ? input : input?.command ?? "";
    const result = checkReadOnlyCommand(command);
    if (result.allowed) return { allowed: true, code: "read-command" };
    return {
      allowed: false,
      code: result.kind === "write" ? "command-write-blocked" : "command-not-allowed",
      reason: `El modo ${mode} sólo permite comandos de lectura: ${result.reason}.`,
    };
  }

  return {
    allowed: false,
    code: "tool-not-allowed",
    reason: `La herramienta "${request?.toolName}" no está permitida en modo ${mode}.`,
  };
}

/**
 * Evalúa un comando de shell (usado también por el CLI y por los tests).
 *
 * @param {string} command
 * @param {string} [mode]
 * @returns {{allowed: boolean, code: string, reason?: string}}
 */
export function evaluateBashCommand(command, mode = SAFE_MODE) {
  const resolved = strictMode(mode) ?? SAFE_MODE;
  if (resolved === "execute") return { allowed: true, code: "execute" };
  const result = checkReadOnlyCommand(command);
  if (result.allowed) return { allowed: true, code: "read-command" };
  return {
    allowed: false,
    code: result.kind === "write" ? "command-write-blocked" : "command-not-allowed",
    reason: `El modo ${resolved} sólo permite comandos de lectura: ${result.reason}.`,
  };
}
