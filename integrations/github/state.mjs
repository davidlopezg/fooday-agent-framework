/**
 * fooday-agent-framework · integraciones/github · estado y recuperación.
 *
 * Cada ejecución deja un rastro en disco:
 *
 *   <stateRoot>/<owner>-<repo>/issue-<n>/state.json   estado de la ejecución
 *   <stateRoot>/<owner>-<repo>/issue-<n>/journal.jsonl bitácora de eventos
 *   <stateRoot>/<owner>-<repo>/issue-<n>/lock.json     cerrojo de la issue
 *
 * El estado es lo que permite reanudar una ejecución interrumpida sin
 * perder trabajo: los artefactos de cada fase (informe de exploración, plan,
 * informe del constructor, informe del revisor) se guardan y se reutilizan.
 *
 * El cerrojo impide que dos ejecuciones de la MISMA issue compitan por el
 * mismo worktree. Las issues distintas no se bloquean entre sí: cada una
 * tiene su rama y su worktree.
 */

import fs from "node:fs";
import path from "node:path";

/** Versión del formato de estado en disco. */
export const STATE_VERSION = 1;

/** Estado inicial de una ejecución. */
export function initialState({ repo, issue, issueTitle = null, base = "main" }) {
  const now = new Date().toISOString();
  return {
    version: STATE_VERSION,
    repo,
    issue,
    issueTitle,
    branch: null,
    worktree: null,
    base,
    status: "running",
    phase: null,
    completed: [],
    artifacts: {},
    pr: null,
    tests: null,
    startedAt: now,
    updatedAt: now,
    history: [],
  };
}

/**
 * Almacén de estado de una ejecución.
 */
export function createStateStore({ dir }) {
  const statePath = path.join(dir, "state.json");
  const journalPath = path.join(dir, "journal.jsonl");
  const lockPath = path.join(dir, "lock.json");

  function ensureDir() {
    fs.mkdirSync(dir, { recursive: true });
  }

  /** Lee el estado; devuelve null si no hay ejecución previa. */
  function load() {
    if (!fs.existsSync(statePath)) return null;
    try {
      const data = JSON.parse(fs.readFileSync(statePath, "utf8"));
      if (data?.version !== STATE_VERSION) return null;
      return data;
    } catch {
      return null;
    }
  }

  /** Guarda el estado de forma atómica (fichero temporal + rename). */
  function save(state) {
    ensureDir();
    const payload = { ...state, updatedAt: new Date().toISOString() };
    const tmp = `${statePath}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(payload, null, 2)}\n`, { mode: 0o600 });
    fs.renameSync(tmp, statePath);
    return payload;
  }

  /** Añade una entrada a la bitácora y al historial del estado. */
  function record(state, { phase, event, detail = null }) {
    const entry = { ts: new Date().toISOString(), phase, event, detail };
    ensureDir();
    fs.appendFileSync(journalPath, `${JSON.stringify(entry)}\n`, { mode: 0o600 });
    state.history = [...(state.history ?? []), entry];
    return state;
  }

  /** Lee la bitácora. */
  function journal() {
    if (!fs.existsSync(journalPath)) return [];
    return fs
      .readFileSync(journalPath, "utf8")
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        try {
          return JSON.parse(line);
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  }

  /** Intenta tomar el cerrojo de la issue. */
  function acquireLock({ pid = process.pid, host = null } = {}) {
    ensureDir();
    if (fs.existsSync(lockPath)) {
      let holder = null;
      try {
        holder = JSON.parse(fs.readFileSync(lockPath, "utf8"));
      } catch {
        holder = null;
      }
      // Un cerrojo vivo bloquea, aunque sea de este mismo proceso: dos
      // ejecuciones simultáneas de la MISMA issue no pueden competir por el
      // mismo worktree.
      if (holder?.pid && isAlive(holder.pid)) {
        return { ok: false, holder };
      }
      // Cerrojo de un proceso muerto: se puede recuperar.
    }
    fs.writeFileSync(
      lockPath,
      `${JSON.stringify({ pid, host, acquiredAt: new Date().toISOString() }, null, 2)}\n`,
      { mode: 0o600 },
    );
    return { ok: true, holder: { pid } };
  }

  /** Libera el cerrojo (sólo si lo tiene este proceso). */
  function releaseLock({ pid = process.pid } = {}) {
    if (!fs.existsSync(lockPath)) return { ok: true };
    try {
      const holder = JSON.parse(fs.readFileSync(lockPath, "utf8"));
      if (holder?.pid && holder.pid !== pid) return { ok: false, holder };
    } catch {
      /* cerrojo ilegible: se retira */
    }
    fs.rmSync(lockPath, { force: true });
    return { ok: true };
  }

  /** ¿Hay una ejecución en curso? */
  function lockInfo() {
    if (!fs.existsSync(lockPath)) return null;
    try {
      const holder = JSON.parse(fs.readFileSync(lockPath, "utf8"));
      return holder?.pid && isAlive(holder.pid) ? holder : null;
    } catch {
      return null;
    }
  }

  /** Limpia ficheros temporales; conserva estado y bitácora (auditoría). */
  function cleanupTemp() {
    if (!fs.existsSync(dir)) return [];
    const removed = [];
    for (const entry of fs.readdirSync(dir)) {
      if (!entry.endsWith(".tmp")) continue;
      fs.rmSync(path.join(dir, entry), { force: true });
      removed.push(entry);
    }
    return removed;
  }

  return {
    dir,
    statePath,
    journalPath,
    lockPath,
    load,
    save,
    record,
    journal,
    acquireLock,
    releaseLock,
    lockInfo,
    cleanupTemp,
  };
}

/** ¿El proceso sigue vivo? */
export function isAlive(pid) {
  if (!pid || typeof pid !== "number") return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === "EPERM";
  }
}
