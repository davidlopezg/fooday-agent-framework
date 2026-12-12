/**
 * fooday-agent-framework · integraciones/github · configuración.
 *
 * Resuelve, sin leer ni escribir credenciales, todo lo que la integración
 * necesita saber para trabajar sobre un repositorio:
 *
 *   · dónde está el repositorio (`git rev-parse --show-toplevel`),
 *   · qué repositorio es en GitHub (remote `origin` → `owner/name`),
 *   · cuál es la rama base (`main` por defecto; se detecta el HEAD remoto),
 *   · dónde viven los estados de ejecución y los worktrees,
 *   · qué binarios usar (`git`, `gh`, `pi`) y con qué presupuestos.
 *
 * Todo se puede sobrescribir por entorno, lo que permite tests aislados
 * (directorios temporales) y despliegues con rutas distintas.
 */

import os from "node:os";
import path from "node:path";

/** Variables de entorno reconocidas (documentadas en README de la integración). */
export const ENV_KEYS = {
  base: "FOODAY_GITHUB_BASE",
  repo: "FOODAY_GITHUB_REPO",
  stateDir: "FOODAY_GITHUB_STATE_DIR",
  worktreeRoot: "FOODAY_GITHUB_WORKTREE_ROOT",
  model: "FOODAY_GITHUB_MODEL",
  piBin: "PI_BIN",
  subagentsDir: "PI_SUBAGENTS_DIR",
  agentDir: "PI_CODING_AGENT_DIR",
  timeoutMs: "FOODAY_GITHUB_TIMEOUT_MS",
  disabled: "FOODAY_GITHUB_DISABLE",
};

/** Valores por defecto (sin Effect en la máquina que aloja la integración). */
export const DEFAULTS = {
  base: "main",
  model: "minimax/MiniMax-M3.1-Flash",
  timeoutMs: 300_000,
  stateDirName: "github",
  worktreeDirName: "worktrees",
};

/**
 * Raíz del repositorio git que contiene `cwd`.
 * @returns {Promise<string|null>}
 */
export async function resolveRepoRoot(exec, cwd) {
  const res = await exec.run("git", ["rev-parse", "--show-toplevel"], { cwd });
  if (!res.ok) return null;
  const root = res.stdout.trim();
  return root.length > 0 ? root : null;
}

/**
 * Extrae `owner/name` de una URL de remoto de GitHub.
 * Acepta https, ssh y rutas con `.git`.
 */
export function parseRepoSlug(remoteUrl) {
  const url = String(remoteUrl ?? "").trim();
  if (!url) return null;
  const ssh = /^ssh:\/\/git@([^/]+)\/(.+?)(?:\.git)?$/.exec(url) ?? /^git@([^:]+):(.+?)(?:\.git)?$/.exec(url);
  const https = /^https?:\/\/[^/]+\/(.+?)(?:\.git)?$/.exec(url);
  const raw = ssh ? `${ssh[1]}/${ssh[2]}` : https ? https[1] : null;
  if (!raw) return null;
  const parts = raw.split("/").filter(Boolean);
  if (parts.length < 2) return null;
  const owner = parts[0];
  const name = parts.slice(1).join("/");
  return { owner, name, full: `${owner}/${name}` };
}

/**
 * Repositorio explícito (`owner/name` o una URL de remoto).
 *
 * Permite trabajar sobre un repositorio distinto del remoto `origin`
 * (forks, réplicas, o un repositorio de pruebas) sin tocar la configuración
 * del repositorio local.
 *
 * @param {string} value
 * @returns {{owner: string, name: string, full: string}|null}
 */
export function parseRepoOverride(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  if (/^(https?:|ssh:|git@)/.test(raw)) return parseRepoSlug(raw);
  const parts = raw.replace(/\.git$/, "").split("/").filter(Boolean);
  if (parts.length < 2) return null;
  const owner = parts[0];
  const name = parts.slice(1).join("/");
  return { owner, name, full: `${owner}/${name}` };
}

/**
 * Rama base: opción explícita → variable de entorno → HEAD remoto → `main`.
 */
export async function resolveBaseBranch(exec, repoRoot, explicit, env = process.env) {
  if (explicit) return explicit;
  const fromEnv = env[ENV_KEYS.base];
  if (fromEnv) return fromEnv;
  const head = await exec.run("git", ["symbolic-ref", "--quiet", "refs/remotes/origin/HEAD"], {
    cwd: repoRoot,
  });
  if (head.ok) {
    const ref = head.stdout.trim();
    const name = ref.replace(/^refs\/remotes\/origin\//, "");
    if (name) return name;
  }
  return DEFAULTS.base;
}

/**
 * Configuración completa de la integración.
 *
 * @param {object} options
 * @param {object} options.exec          ejecutor (createExec)
 * @param {string} [options.repoRoot]     raíz del repositorio (si se conoce)
 * @param {string} [options.cwd]          directorio desde el que resolverla
 * @param {string} [options.base]         rama base explícita
 * @param {object} [options.env]
 */
export async function resolveConfig({ exec, repoRoot, cwd = process.cwd(), base, env = process.env } = {}) {
  const root = repoRoot ?? (await resolveRepoRoot(exec, cwd));
  const remote = root
    ? await exec.run("git", ["remote", "get-url", "origin"], { cwd: root })
    : { ok: false, stdout: "" };
  const slug = env[ENV_KEYS.repo]
    ? parseRepoOverride(env[ENV_KEYS.repo])
    : remote.ok
      ? parseRepoSlug(remote.stdout.trim())
      : null;
  const baseBranch = root ? await resolveBaseBranch(exec, root, base, env) : base ?? DEFAULTS.base;

  const home = env.HOME ?? os.homedir();
  const stateRoot = env[ENV_KEYS.stateDir] ?? path.join(home, ".fooday", DEFAULTS.stateDirName);
  const worktreeRoot =
    env[ENV_KEYS.worktreeRoot] ??
    path.join(home, ".fooday", DEFAULTS.worktreeDirName, slug ? `${slug.owner}-${slug.name}` : "repo");

  return {
    repoRoot: root,
    owner: slug?.owner ?? null,
    name: slug?.name ?? null,
    repo: slug?.full ?? null,
    base: baseBranch,
    stateRoot,
    worktreeRoot,
    model: env[ENV_KEYS.model] ?? DEFAULTS.model,
    piBin: env[ENV_KEYS.piBin] ?? "pi",
    subagentsDir:
      env[ENV_KEYS.subagentsDir] ?? path.join(home, ".pi", "agent", "npm", "node_modules", "pi-subagents"),
    agentDir: env[ENV_KEYS.agentDir] ?? path.join(home, ".pi", "agent"),
    timeoutMs: Number(env[ENV_KEYS.timeoutMs] ?? DEFAULTS.timeoutMs),
    disabled: env[ENV_KEYS.disabled] === "1" || env[ENV_KEYS.disabled] === "true",
  };
}

/** Clave de estado estable por repositorio + issue. */
export function issueKey(owner, name, issueNumber) {
  return `${owner ?? "local"}-${name ?? "repo"}/issue-${issueNumber}`;
}

/** Directorio donde vive el estado de una ejecución. */
export function issueStateDir(config, issueNumber) {
  return path.join(config.stateRoot, issueKey(config.owner, config.name, issueNumber));
}
