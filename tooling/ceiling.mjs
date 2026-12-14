/**
 * fooday-agent-framework · tooling · techo de capacidades de subagentes.
 *
 * Segunda capa de protección, por debajo de la del propio agente:
 * `pi-subagents` permite registrar un "capability ceiling" por sesión, que
 * TODOS los subagentes heredan. En plan y refine el techo deja al subagente
 * únicamente con herramientas de lectura, de modo que un subagente no puede
 * escribir ni ejecutar comandos aunque el modelo se lo pida.
 *
 * REGISTRO POR SESIÓN: cada sesión tiene su propio registro y su propio
 * handle. Compartir un único handle global rompe el aislamiento: al cambiar
 * de sesión se actualizaba (o se liberaba) el techo de OTRA sesión, y un
 * subagente heredaba el techo que no le tocaba. Aquí cada sesión es
 * independiente: sincronizar una no toca las demás, y cerrar una no afecta a
 * las otras.
 *
 * FALLO REAL: si el techo no se puede aplicar (pi-subagents no está, o el
 * registro falla), el estado devuelto lo dice (`unavailable` / `error`, con
 * `applied: false`) y el fallo queda registrado. Un fallo nunca se
 * interpreta como "techo aplicado".
 *
 * Esta capa depende de que `pi-subagents` esté instalado: si no lo está, la
 * protección real la sigue dando el bloqueo de herramientas de la extensión
 * (`adapters/pi/extensions/fooday-guardrails.ts`), que no depende de nadie.
 */

import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { recordAudit } from "./guardrails.mjs";

/** Herramientas permitidas a un subagente en plan y refine. */
export const READ_ONLY_TOOLS = ["read", "grep", "find", "ls"];

/** Identificador del registro global (comparte estado entre extensiones). */
const SLOT = Symbol.for("fooday.guardrails.ceiling");

/** Tope de fallos guardados en memoria (sólo para diagnóstico). */
const MAX_FAILURES = 50;

/**
 * @typedef {object} SessionCeiling
 * @property {any} handle        handle de `pi-subagents` (o `null`).
 * @property {string|null} mode  modo vigente de la sesión ("plan", "refine", "execute").
 * @property {string|null} ceiling techo de herramientas ("read,grep,find,ls" u "open").
 * @property {string} status      "none" | "restricted" | "open" | "unavailable" | "error".
 * @property {boolean} applied    `true` sólo si el techo está realmente aplicado.
 * @property {string|null} error  motivo del último fallo.
 */

/**
 * Estado global: un registro por sesión.
 *
 * @returns {{sessions: Map<string, SessionCeiling>, failures: any[]}}
 */
function slot() {
  const scope = /** @type {any} */ (globalThis);
  const current = scope[SLOT];
  if (!current || !(current.sessions instanceof Map)) {
    scope[SLOT] = { sessions: new Map(), failures: [] };
  }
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

/** Texto de un error, sin filtrar la pila. */
function motivo(error) {
  if (!error) return "error desconocido";
  return error instanceof Error ? error.message : String(error);
}

/**
 * Registra un fallo de techo: la sesión queda marcada como NO protegida y
 * el motivo se escribe en la auditoría (nunca se interpreta como aplicado).
 *
 * @param {string} sessionId
 * @param {string} mode
 * @param {"unavailable"|"error"} status
 * @param {string} error
 * @returns {{sessionId: string, status: string, applied: false, mode: string, error: string}}
 */
function fallar(sessionId, mode, status, error, ceiling = null) {
  const state = slot();
  const previous = state.sessions.get(sessionId);
  state.sessions.set(sessionId, {
    // El handle anterior se conserva: si sigue vivo, la sesión CONTINÚA
    // restringida (más restrictivo es seguro). Lo que no se hace es fingir
    // que el techo pedido está aplicado.
    handle: previous?.handle ?? null,
    mode,
    ceiling: ceiling ?? previous?.ceiling ?? null,
    status,
    applied: false,
    error,
  });
  state.failures.push({ ts: new Date().toISOString(), sessionId, mode, status, error });
  if (state.failures.length > MAX_FAILURES) state.failures.shift();
  recordAudit({
    source: "fooday-ceiling",
    session: sessionId,
    mode,
    action: "ceiling-error",
    reason: error,
  });
  return { sessionId, status, applied: false, mode, error };
}

/**
 * Sincroniza el techo de capacidades de UNA sesión con el modo actual.
 *
 * No toca ninguna otra sesión: cada una tiene su registro y su handle.
 *
 * @param {string} sessionId
 * @param {string} mode `plan` o `refine` restringen; `execute` lo retira.
 * @param {{loadApi?: () => Promise<any|null>}} [options]
 * @returns {Promise<{sessionId: string, status: string, applied: boolean, mode: string, error: string|null}>}
 */
export async function syncCapabilityCeiling(sessionId, mode, options = {}) {
  const key = String(sessionId ?? "default");
  const wantedMode = mode === "execute" ? "execute" : mode === "refine" ? "refine" : "plan";
  const wanted = wantedMode === "execute" ? null : READ_ONLY_TOOLS;
  const wantedKey = wanted ? wanted.join(",") : "open";
  const state = slot();
  const previous = state.sessions.get(key);

  // Ya está aplicado con el mismo techo: no se vuelve a tocar nada. Sólo se
  // aplica el atajo si la aplicación anterior fue real (`applied`).
  if (previous?.applied && previous.mode === wantedMode) {
    return {
      sessionId: key,
      status: wanted ? "restricted" : "open",
      applied: true,
      mode: wantedMode,
      ceiling: wantedKey,
      error: null,
    };
  }

  const loader = typeof options.loadApi === "function" ? options.loadApi : loadApi;
  let api = null;
  try {
    api = await loader();
  } catch (error) {
    return fallar(
      key,
      wantedMode,
      "error",
      `no se pudo cargar la API de techos: ${motivo(error)}`,
      wantedKey,
    );
  }
  if (!api?.registerSubagentCapabilityCeiling) {
    return fallar(
      key,
      wantedMode,
      "unavailable",
      "pi-subagents no expone el registro de techos",
      wantedKey,
    );
  }

  try {
    if (!wanted) {
      // `execute`: se retira el techo de ESTA sesión (y sólo de esta).
      previous?.handle?.dispose?.();
      state.sessions.set(key, {
        handle: null,
        mode: wantedMode,
        ceiling: wantedKey,
        status: "open",
        applied: true,
        error: null,
      });
      return {
        sessionId: key,
        status: "open",
        applied: true,
        mode: wantedMode,
        ceiling: wantedKey,
        error: null,
      };
    }

    if (previous?.handle) {
      previous.handle.update({ allowedTools: wanted });
      state.sessions.set(key, {
        ...previous,
        mode: wantedMode,
        ceiling: wantedKey,
        status: "restricted",
        applied: true,
        error: null,
      });
    } else {
      const handle = api.registerSubagentCapabilityCeiling({
        sessionId: key,
        source: "fooday-guardrails",
        ceiling: { allowedTools: wanted },
      });
      state.sessions.set(key, {
        handle,
        mode: wantedMode,
        ceiling: wantedKey,
        status: "restricted",
        applied: true,
        error: null,
      });
    }
    return {
      sessionId: key,
      status: "restricted",
      applied: true,
      mode: wantedMode,
      ceiling: wantedKey,
      error: null,
    };
  } catch (error) {
    return fallar(
      key,
      wantedMode,
      "error",
      `no se pudo aplicar el techo: ${motivo(error)}`,
      wantedKey,
    );
  }
}

/**
 * Cierra el techo de UNA sesión: libera su handle y borra su registro.
 *
 * Las demás sesiones no se tocan.
 *
 * @param {string} sessionId
 * @returns {{sessionId: string, closed: boolean, status: string, applied: false, error: string|null}}
 */
export function closeCapabilityCeiling(sessionId) {
  const key = String(sessionId ?? "default");
  const state = slot();
  const record = state.sessions.get(key);
  if (!record) {
    return { sessionId: key, closed: false, status: "none", applied: false, error: null };
  }
  let error = null;
  try {
    record.handle?.dispose?.();
  } catch (failure) {
    error = `no se pudo cerrar el techo: ${motivo(failure)}`;
    recordAudit({
      source: "fooday-ceiling",
      session: key,
      mode: record.mode ?? null,
      action: "ceiling-error",
      reason: error,
    });
  }
  // Sólo se borra el registro de esta sesión.
  state.sessions.delete(key);
  return { sessionId: key, closed: true, status: "closed", applied: false, error };
}

/**
 * Estado actual del techo (para diagnóstico).
 *
 * Sin `sessionId` devuelve el resumen de todas las sesiones; con `sessionId`,
 * el estado de esa sesión.
 *
 * @param {string} [sessionId]
 * @returns {any}
 */
export function ceilingStatus(sessionId) {
  const state = slot();
  if (sessionId !== undefined && sessionId !== null) {
    const key = String(sessionId);
    const record = state.sessions.get(key);
    return {
      sessionId: key,
      mode: record?.mode ?? null,
      ceiling: record?.ceiling ?? null,
      status: record?.status ?? "none",
      applied: record?.applied === true,
      available: record?.handle != null,
      error: record?.error ?? null,
    };
  }
  return {
    sessions: [...state.sessions.entries()].map(([key, record]) => ({
      sessionId: key,
      mode: record.mode ?? null,
      ceiling: record.ceiling ?? null,
      status: record.status,
      applied: record.applied === true,
      available: record.handle != null,
      error: record.error ?? null,
    })),
    failures: state.failures.slice(-10),
  };
}

/** Fallos de techo registrados (diagnóstico). */
export function ceilingFailures() {
  return slot().failures.slice();
}
