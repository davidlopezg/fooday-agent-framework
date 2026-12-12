/**
 * fooday-agent-framework · integraciones/github · worktrees.
 *
 * Cada issue concurrente trabaja en su propio directorio. Dos tareas
 * independientes nunca comparten directorio, nunca comparten rama y nunca
 * tocan los ficheros de la otra.
 *
 * Reutilización: si el directorio ya existe y es un worktree registrado, se
 * reutiliza tal cual (con sus cambios locales intactos). Si existe pero no es
 * un worktree válido, no se pisa: se informa del conflicto.
 *
 * Eliminación: `removeWorktree()` se niega a borrar un worktree con cambios
 * locales mientras no se pase `force: true` de forma explícita. Nunca borra
 * ficheros fuera del worktree.
 */

import fs from "node:fs";
import path from "node:path";

/** Ruta del worktree de una issue. */
export function worktreePathFor(config, issueNumber) {
  return path.join(config.worktreeRoot, `issue-${issueNumber}`);
}

/** Lista los worktrees registrados del repositorio. */
export async function listWorktrees(exec, repoRoot) {
  const res = await exec.run("git", ["worktree", "list", "--porcelain"], { cwd: repoRoot, allowFail: true });
  if (!res.ok) return [];
  const entries = [];
  let current = null;
  for (const line of res.stdout.split(/\r?\n/)) {
    if (line.startsWith("worktree ")) {
      current = { path: line.slice("worktree ".length).trim(), branch: null, head: null, detached: false };
      entries.push(current);
    } else if (line.startsWith("branch ") && current) {
      current.branch = line.slice("branch ".length).trim().replace(/^refs\/heads\//, "");
    } else if (line.startsWith("HEAD ") && current) {
      current.head = line.slice("HEAD ".length).trim();
    } else if (line.trim() === "detached" && current) {
      current.detached = true;
    }
  }
  return entries;
}

/** Estado de un worktree: ¿existe, está registrado, tiene cambios? */
export async function worktreeStatus(exec, worktreePath) {
  if (!fs.existsSync(worktreePath)) {
    return { exists: false, registered: false, dirty: false, files: [], branch: null };
  }
  const status = await exec.run("git", ["status", "--porcelain"], { cwd: worktreePath, allowFail: true });
  const files = status.ok
    ? status.stdout
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
    : [];
  const branchRes = await exec.run("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
    cwd: worktreePath,
    allowFail: true,
  });
  return {
    exists: true,
    registered: status.ok,
    dirty: files.length > 0,
    files,
    branch: branchRes.ok ? branchRes.stdout.trim() : null,
  };
}

/**
 * Crea o reutiliza el worktree de una issue.
 *
 * @returns {Promise<{ok: boolean, path: string, created: boolean, reused: boolean, branch: string, error?: string, message?: string}>}
 */
export async function ensureWorktree({ exec, repoRoot, worktreePath, branch, base }) {
  const status = await worktreeStatus(exec, worktreePath);
  if (status.exists) {
    if (!status.registered) {
      return {
        ok: false,
        path: worktreePath,
        created: false,
        reused: false,
        branch,
        error: "conflict",
        message:
          "El directorio del worktree ya existe y no es un worktree válido de git. No se pisa: revísalo a mano.",
      };
    }
    return {
      ok: true,
      path: worktreePath,
      created: false,
      reused: true,
      branch: status.branch ?? branch,
      dirty: status.dirty,
    };
  }

  fs.mkdirSync(path.dirname(worktreePath), { recursive: true });
  const branchExists = await exec.run("git", ["show-ref", "--verify", "--quiet", `refs/heads/${branch}`], {
    cwd: repoRoot,
    allowFail: true,
  });
  const args = ["worktree", "add"];
  if (branchExists.ok && branchExists.code === 0) {
    args.push(worktreePath, branch);
  } else {
    args.push("-b", branch, worktreePath, base);
  }
  const res = await exec.run("git", args, { cwd: repoRoot, allowFail: true });
  if (!res.ok) {
    return {
      ok: false,
      path: worktreePath,
      created: false,
      reused: false,
      branch,
      error: res.error ?? "failed",
      message: res.stderr.trim() || res.stdout.trim(),
    };
  }
  return { ok: true, path: worktreePath, created: true, reused: false, branch };
}

/**
 * Elimina un worktree. Se niega a borrar si tiene cambios locales, salvo
 * que se pase `force: true` (decisión explícita de quien la invoca).
 */
export async function removeWorktree({ exec, repoRoot, worktreePath, force = false }) {
  const status = await worktreeStatus(exec, worktreePath);
  if (!status.exists) {
    return { ok: true, removed: false, reason: "no-existe" };
  }
  if (status.dirty && !force) {
    return {
      ok: false,
      removed: false,
      reason: "cambios-locales",
      message: `El worktree tiene cambios sin integrar (${status.files.length} ficheros). No se elimina.`,
      files: status.files,
    };
  }
  const args = ["worktree", "remove"];
  if (force) args.push("--force");
  args.push(worktreePath);
  const res = await exec.run("git", args, { cwd: repoRoot, allowFail: true });
  if (!res.ok) {
    return { ok: false, removed: false, reason: res.error ?? "failed", message: res.stderr.trim() };
  }
  return { ok: true, removed: true };
}

/** Limpia worktrees huérfanos (directorios ya inexistentes). */
export async function pruneWorktrees(exec, repoRoot) {
  const res = await exec.run("git", ["worktree", "prune"], { cwd: repoRoot, allowFail: true });
  return { ok: res.ok, output: res.stdout.trim() };
}
