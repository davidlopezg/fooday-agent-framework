/**
 * fooday-agent-framework · tooling · techo de capacidades de subagentes.
 *
 * Segunda capa de protección, por debajo de la del propio agente:
 * `pi-subagents` permite registrar un "capability ceiling" por sesión, que
 * TODOS los subagentes heredan. En plan y refine el techo deja al subagente
 * únicamente con herramientas de lectura, de modo que un subagente no puede
 * escribir ni ejecutar comandos aunque el modelo se lo pida.
 *
 * Esta capa depende de que `pi-subagents` esté instalado: si no lo está, la
 * protección real la sigue dando el bloqueo de herramientas de la extensión
 * (`adapters/pi/extensions/fooday-guardrails.ts`), que no depende de nadie.
 */

import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

/** Herramientas permitidas a un subagente en plan y refine. */
export const READ_ONLY_TOOLS = ["read", "grep", "find", "ls"];

/** Identificador del registro global (comparte estado entre extensiones). */
const SLOT = Symbol.for("fooday.guardrails.ceiling");

/**
 * Estado global del techo.
 * @type {{handle: {update: (ceiling: any) => void, dispose: () => void}|null, mode: string|null}}
 */
function slot() {
  const scope = /** @type {any} */ (globalThis);
  if (!scope[SLOT]) scope[SLOT] = { handle: null, mode: null, sessionId: null };
  return scope[SLOT];
}

/**
 * Rutas candidatas del módulo de techos de `pi-subagents`.
 *
 * El import desnudo falla cuando el paquete vive en el árbol de paquetes de
 * Pi y no en el `node_modules` del repositorio, así que se prueban rutas
 * absolutas habituales como alternativa.
 *
 * @returns {string[]}
 */
function candidatePaths() {
  const agentDir = process.env.PI_CODING_AGENT_DIR ?? path.join(os.homedir(), ".pi", "agent");
  return [
    path.join(agentDir, "npm", "node_modules", "pi-subagents", "bundle", "capability-ceiling.js"),
    path.join(
      os.homedir(),
      ".pi",
      "agent",
      "npm",
      "node_modules",
      "pi-subagents",
      "bundle",
      "capability-ceiling.js"
    ),
  ];
}

/**
 * Carga la API de techos, si está disponible.
 *
 * @returns {Promise<any|null>}
 */
async function loadApi() {
  try {
    return await import("pi-subagents/capability-ceiling");
  } catch {
    /* se prueban rutas absolutas */
  }
  for (const candidate of candidatePaths()) {
    try {
      return await import(pathToFileURL(candidate).href);
    } catch {
      /* siguiente candidato */
    }
  }
  return null;
}

/**
 * Sincroniza el techo de capacidades de la sesión con el modo actual.
 *
 * @param {string} sessionId
 * @param {string} mode `plan` o `refine` restringen; `execute` lo retira.
 * @returns {Promise<"restricted"|"open"|"unavailable">}
 */
export async function syncCapabilityCeiling(sessionId, mode) {
  const state = slot();
  const wanted = mode === "execute" ? null : READ_ONLY_TOOLS;
  const wantedKey = wanted ? wanted.join(",") : "open";
  const sameSession = state.sessionId === String(sessionId ?? "default");
  if (state.mode === wantedKey && sameSession) return wanted ? "restricted" : "open";

  const api = await loadApi();
  if (!api?.registerSubagentCapabilityCeiling) {
    state.mode = wantedKey;
    return "unavailable";
  }

  try {
    if (!wanted) {
      state.handle?.dispose?.();
      state.handle = null;
    } else if (state.handle) {
      state.handle.update({ allowedTools: wanted });
    } else {
      state.handle = api.registerSubagentCapabilityCeiling({
        sessionId: String(sessionId ?? "default"),
        source: "fooday-guardrails",
        ceiling: { allowedTools: wanted },
      });
    }
  } catch {
    /* el techo no se puede aplicar: la extensión sigue bloqueando */
  }
  state.mode = wantedKey;
  state.sessionId = String(sessionId ?? "default");
  return wanted ? "restricted" : "open";
}

/**
 * Estado actual del techo (para diagnóstico).
 *
 * @returns {{mode: string|null, available: boolean}}
 */
export function ceilingStatus() {
  const state = slot();
  return { mode: state.mode, available: state.handle !== null };
}
