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
 *   · execute → puede implementar. Lo autoriza un comando o una instrucción
 *               inequívoca del usuario, y caduca con la tarea.
 *
 * El modo se resuelve en este orden:
 *
 *   1. el modo explícito de la sesión (lo fija un comando del framework);
 *   2. la variable de entorno `FOODAY_MODE` (la heredan los subagentes);
 *   3. `plan` (valor por defecto, el más restrictivo).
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

/** Modo por defecto: el más restrictivo. */
export const DEFAULT_MODE = "plan";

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
  /\bsin implementar\b/,
  /\bno implement\w*/,
  /\bsolo (plan|analisis|lectura|exploracion)\b/,
  /\bcomo (se )?(implementaria|podria implementar)\b/,
  /\bse puede implementar\b/,
  /\bdeberia (implementar|cambiar|modificar)\b/,
];

/** Instrucciones inequívocas de implementación (sin acentos). */
const EXECUTE_PATTERNS = [
  /\bimplementa\w*/,
  /\bimplementacion\b/,
  /\bdesarrolla\w*/,
  /\baplica\w*/,
  /\baplica(r|l|cion)? (los |las |el |un |una )?cambio\w*/,
  /\bhaz (los |las |el |un |una |que )?(cambio|arreglo|fix|parche|mejora|test|pr|commit)\w*/,
  /\b(refactoriza\w*|corrige\w*|arregla\w*|repara\w*|optimiza\w*|migra\w*|mejora\w*)\b/,
  /\b(anade|agrega|add|crea|crear|borra|elimina|remove|renombra|mueve|extrae|reemplaza|sustituye|edita|actualiza|parchea|toca|construye|compila|instal\w*|despliega|publica|mergea|commitea|inserta|pon|define|genera)\b/,
  /\b(commit|push|merge|pull request|pr)\b/,
];

/**
 * Marcador explícito de modo: `fooday-mode: execute`.
 *
 * Es la vía de autorización por instrucción: el usuario (o una capacidad del
 * framework) escribe el marcador y el modo queda fijado para esa tarea.
 * Un comando de Pi (que se ejecuta antes de la expansión de prompts) no
 * aparece en este texto, así que los comandos se resuelven aparte.
 *
 * @param {string} text
 * @returns {string|null} el modo declarado o `null`.
 */
export function parseModeMarker(text) {
  const value = normalizeText(text);
  const match = value.match(/\bfooday[-_]mode\s*[:=]\s*(plan|refine|execute)\b/);
  if (!match) return null;
  return match[1];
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
 * Sólo sirve para ARMAR el modo (fail-closed): nunca para conceder EXECUTE
 * sin que haya una señal inequívoca, y nunca para saltarse un bloqueo.
 *
 * @param {string} text
 * @returns {{intent: "plan"|"execute"|"none", reason: string, ambiguous: boolean}}
 */
export function classifyIntent(text) {
  const value = normalizeText(text);
  if (!value.trim()) return { intent: "none", reason: "mensaje vacío", ambiguous: false };

  const negated = NEGATION_PATTERNS.some((pattern) => pattern.test(value));
  const plan = PLAN_PATTERNS.some((pattern) => pattern.test(value));
  const execute = EXECUTE_PATTERNS.some((pattern) => pattern.test(value));

  // Una pregunta no es una autorización: "¿podrías implementarlo?" pide
  // análisis, no permiso para tocar el repositorio.
  const esPregunta = QUESTION_PATTERNS.some((pattern) => pattern.test(value));

  if (negated) {
    return { intent: "plan", reason: "la petición declara explícitamente que no se implemente", ambiguous: false };
  }
  if (plan && execute) {
    return { intent: "plan", reason: "la petición mezcla planificación e implementación: se exige un comando explícito", ambiguous: true };
  }
  if (esPregunta) {
    return { intent: "plan", reason: "la petición es una pregunta: no autoriza a implementar", ambiguous: false };
  }
  if (plan) return { intent: "plan", reason: "la petición es de planificación o análisis", ambiguous: false };
  if (execute) return { intent: "execute", reason: "la petición es una instrucción de implementación", ambiguous: false };
  return { intent: "none", reason: "sin intención reconocible", ambiguous: false };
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
 * @param {string} name
 * @param {Record<string, string>} [declared] modos leídos del frontmatter
 * @returns {string}
 */
export function modeForAgentName(name, declared = {}) {
  const key = String(name ?? "").trim();
  const explicit = normalizeMode(declared?.[key] ?? "");
  if (declared?.[key]) return explicit;
  return AGENT_MODES[key] ?? DEFAULT_MODE;
}

/* ------------------------------------------------------------------ */
/* Estado de sesión                                                    */
/* ------------------------------------------------------------------ */

/** @type {Map<string, {mode: string, taskId: string|null, source: string, reason: string, armedAt: number, pinned: boolean}>} */
const sessions = new Map();

/**
 * Fija el modo de una sesión (lo hace un comando del framework).
 *
 * @param {string} sessionId
 * @param {{mode: string, taskId?: string|null, source?: string, reason?: string}} options
 */
export function setSessionMode(sessionId, options) {
  const id = String(sessionId ?? "default");
  const mode = normalizeMode(options?.mode);
  sessions.set(id, {
    mode,
    taskId: options?.taskId ?? null,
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
  process.env.FOODAY_MODE = normalizeMode(options?.mode);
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
 * Resuelve el modo efectivo.
 *
 * @param {{sessionId?: string, env?: Record<string, string|undefined>}} [options]
 * @returns {{mode: string, source: string, taskId: string|null}}
 */
export function resolveEffectiveMode(options = {}) {
  const env = options.env ?? process.env;
  const fromSession = getSessionMode(options.sessionId);
  if (fromSession) {
    return { mode: fromSession.mode, source: fromSession.source, taskId: fromSession.taskId };
  }
  const fromEnv = normalizeMode(env?.FOODAY_MODE);
  if (env?.FOODAY_MODE) {
    return { mode: fromEnv, source: "env", taskId: env?.FOODAY_TASK ?? null };
  }
  return { mode: DEFAULT_MODE, source: "default", taskId: null };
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
  const mode = normalizeMode(request?.mode);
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
export function evaluateBashCommand(command, mode = DEFAULT_MODE) {
  const resolved = normalizeMode(mode);
  if (resolved === "execute") return { allowed: true, code: "execute" };
  const result = checkReadOnlyCommand(command);
  if (result.allowed) return { allowed: true, code: "read-command" };
  return {
    allowed: false,
    code: result.kind === "write" ? "command-write-blocked" : "command-not-allowed",
    reason: `El modo ${resolved} sólo permite comandos de lectura: ${result.reason}.`,
  };
}
