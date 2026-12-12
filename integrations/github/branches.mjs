/**
 * fooday-agent-framework · integraciones/github · ramas.
 *
 * Regla de oro del ciclo de vida: **una issue = una rama = un Pull Request**.
 * Esta módulo decide el nombre de la rama, la crea si falta, la reutiliza si
 * ya existe y nunca la borra por su cuenta.
 *
 * Precedencia de la rama base: opción explícita → variable de entorno →
 * HEAD remoto (`origin/HEAD`) → `main`.
 *
 * Ninguna operación destructiva: borrar ramas es una tarea aparte
 * (`cleanup`) que sólo actúa sobre ramas cuyo Pull Request conste como
 * fusionado y que no estén protegidas.
 */

import { slugify } from "./issues.mjs";

/** Tipos de rama y las etiquetas que los sugieren. */
const TYPE_RULES = [
  { type: "fix", patterns: [/^(bug|bugs|defect|defecto|error|fix|hotfix|regression|incidente)/i] },
  { type: "refactor", patterns: [/^(refactor|refactoring|tech-?debt|deuda|cleanup|limpieza|chore)/i] },
  { type: "feat", patterns: [/^(feat|feature|enhancement|mejora|mejoras|new|nuevo|added)/i] },
];

/**
 * Nombre de la rama de una issue: `feat/42-slug`, `fix/42-slug`…
 * @param {object} options
 * @param {object} options.issue    issue normalizada
 * @param {string[]} [options.extraLabels] etiquetas adicionales (p. ej. las del repo)
 */
export function branchNameFor({ issue, extraLabels = [] }) {
  const labels = [...(issue?.labels ?? []), ...extraLabels];
  const type = TYPE_RULES.find((rule) => labels.some((label) => rule.patterns.some((p) => p.test(label))))?.type ?? "feat";
  const slug = slugify(issue?.title ?? `issue-${issue?.number ?? 0}`);
  return `${type}/${issue?.number ?? 0}-${slug || `issue-${issue?.number ?? 0}`}`;
}

/** ¿Existe la rama local? */
export async function localBranchExists(exec, repoRoot, branch) {
  const res = await exec.run("git", ["show-ref", "--verify", "--quiet", `refs/heads/${branch}`], {
    cwd: repoRoot,
    allowFail: true,
  });
  return res.ok === true && res.code === 0;
}

/** ¿Existe la rama en el remoto? */
export async function remoteBranchExists(exec, repoRoot, branch) {
  const res = await exec.run("git", ["ls-remote", "--heads", "origin", branch], {
    cwd: repoRoot,
    allowFail: true,
  });
  return res.ok === true && res.stdout.trim().length > 0;
}

/** SHA de una rama (local o remota). */
export async function branchSha(exec, repoRoot, ref) {
  const res = await exec.run("git", ["rev-parse", "--verify", "--quiet", ref], {
    cwd: repoRoot,
    allowFail: true,
  });
  return res.ok && res.code === 0 ? res.stdout.trim() : null;
}

/** SHA de la rama en el remoto (fuente de verdad: el servidor). */
export async function remoteBranchSha(exec, repoRoot, branch) {
  const res = await exec.run("git", ["ls-remote", "--heads", "origin", branch], {
    cwd: repoRoot,
    allowFail: true,
  });
  if (!res.ok) return null;
  const line = res.stdout.trim().split("\n")[0];
  if (!line) return null;
  const sha = line.split(/\s+/)[0];
  return /^[0-9a-f]{7,40}$/i.test(sha) ? sha : null;
}

/**
 * ¿Es `ancestor` antecesor de `descendant`?
 *
 * Si git no puede responder (el objeto no está en local) se devuelve `false`:
 * la duda se resuelve del lado conservador, nunca se sobrescribe trabajo.
 */
export async function isAncestor(exec, repoRoot, ancestor, descendant) {
  if (!ancestor || !descendant) return false;
  const res = await exec.run("git", ["merge-base", "--is-ancestor", ancestor, descendant], {
    cwd: repoRoot,
    allowFail: true,
  });
  return res.ok === true && res.code === 0;
}

/**
 * Estado de la rama base: SHA local, SHA remoto y si el remoto ha avanzado.
 * "La rama base ha avanzado" no es un error: se informa para que la persona
 * decida si hay que rebasar antes de fusionar.
 */
export async function baseStatus(exec, repoRoot, base) {
  const local = await branchSha(exec, repoRoot, base);
  // Actualiza la referencia remota: sin esto la comparación usaría un
  // "origin/<base>" obsoleto y no detectaría que la base avanzó.
  const fetch = await exec.run("git", ["fetch", "--quiet", "origin", `${base}:refs/remotes/origin/${base}`], {
    cwd: repoRoot,
    allowFail: true,
  });
  let remote = fetch.ok ? await branchSha(exec, repoRoot, `origin/${base}`) : null;
  if (!remote) remote = await remoteBranchSha(exec, repoRoot, base);

  let remoteAhead = false;
  if (local && remote && local !== remote) {
    const remoteHasLocal = await isAncestor(exec, repoRoot, local, remote);
    const localHasRemote = await isAncestor(exec, repoRoot, remote, local);
    // El remoto va por delante (o ha divergido): hay que avisar.
    remoteAhead = remoteHasLocal || !localHasRemote;
  }
  return { base, local, remote, remoteAhead };
}

/**
 * Prepara la rama de trabajo de una issue.
 *
 * - Si la rama ya existe (local o remota) se reutiliza: no se crea otra.
 * - Si existe sólo en el remoto se trae con `git fetch origin <branch>:refs/heads/<branch>`,
 *   que falla si el trabajo local y el remoto divergieron (protege el trabajo).
 * - Si no existe, se crea desde la rama base.
 *
 * @returns {Promise<{ok: boolean, branch: string, created: boolean, reused: boolean, base: string, error?: string, message?: string}>}
 */
export async function ensureBranch({ exec, repoRoot, branch, base }) {
  const localExists = await localBranchExists(exec, repoRoot, branch);
  if (localExists) {
    // La rama local ya existe: sólo se reutiliza si contiene el trabajo que
    // hay en el remoto. Si el remoto tiene commits que la local no tiene,
    // no se toca nada y se avisa (protege el trabajo de ambas partes).
    const remoteSha = await remoteBranchSha(exec, repoRoot, branch);
    if (remoteSha) {
      const localSha = await branchSha(exec, repoRoot, branch);
      const contains = await isAncestor(exec, repoRoot, remoteSha, localSha);
      if (!contains) {
        return {
          ok: false,
          branch,
          created: false,
          reused: false,
          base,
          error: "diverged",
          message:
            "La rama remota tiene commits que la rama local no contiene. No se sobrescribe nada: resuélvelo a mano (fetch, rebase o merge) antes de continuar.",
        };
      }
    }
    return { ok: true, branch, created: false, reused: true, base };
  }

  const remoteExists = await remoteBranchExists(exec, repoRoot, branch);
  if (remoteExists) {
    const fetch = await exec.run("git", ["fetch", "origin", `${branch}:refs/heads/${branch}`], {
      cwd: repoRoot,
      allowFail: true,
    });
    if (!fetch.ok) {
      return {
        ok: false,
        branch,
        created: false,
        reused: false,
        base,
        error: "diverged",
        message:
          "La rama remota existe y no se puede traer sin divergir (hay trabajo local). Resuélvelo a mano; no se sobrescribe nada.",
      };
    }
    return { ok: true, branch, created: false, reused: true, base };
  }

  // Rama nueva: se crea apuntando a la base (local si existe, si no la remota).
  const baseRef = (await branchSha(exec, repoRoot, base)) ? base : `origin/${base}`;
  if (!(await branchSha(exec, repoRoot, baseRef))) {
    return {
      ok: false,
      branch,
      created: false,
      reused: false,
      base,
      error: "no-base",
      message: `No se encuentra la rama base "${base}" (ni "${baseRef}").`,
    };
  }
  const create = await exec.run("git", ["branch", branch, baseRef], { cwd: repoRoot, allowFail: true });
  if (!create.ok) {
    return {
      ok: false,
      branch,
      created: false,
      reused: false,
      base: baseRef,
      error: create.error ?? "failed",
      message: create.stderr.trim() || `No se pudo crear la rama "${branch}".`,
    };
  }
  return { ok: true, branch, created: true, reused: false, base: baseRef };
}

/**
 * Elimina la rama remota. Sólo la usa `cleanup`, y sólo después de verificar
 * que el Pull Request está fusionado y que la rama no está protegida.
 */
export async function deleteRemoteBranch({ exec, repoRoot, branch }) {
  const res = await exec.run("git", ["push", "origin", "--delete", branch], {
    cwd: repoRoot,
    allowFail: true,
  });
  if (!res.ok) {
    return { ok: false, error: res.error ?? "failed", message: res.stderr.trim() };
  }
  return { ok: true };
}
