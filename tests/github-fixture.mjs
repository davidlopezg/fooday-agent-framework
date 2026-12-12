/**
 * fooday-agent-framework · tests · fixtures de la integración de GitHub.
 *
 * Dos piezas de laboratorio, sin red y sin GitHub real:
 *
 *   1. `makeGitRepo()`  · un repositorio git local con un remoto "origin"
 *      que es un repositorio bare también local. Sirve para probar ramas,
 *      worktrees, fusiones simuladas y borrado de ramas sin tocar GitHub.
 *
 *   2. `makeFakeGh()`   · un binario `gh` simulado (un script Node) que
 *      habla con un fichero de estado JSON. Permite ejercitar el cliente de
 *      GitHub real (parseo, errores, códigos de salida) y simular errores de
 *      autenticación y de permisos.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** Ejecuta git en un directorio. */
export function git(args, cwd) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "Test",
      GIT_AUTHOR_EMAIL: "test@example.invalid",
      GIT_COMMITTER_NAME: "Test",
      GIT_COMMITTER_EMAIL: "test@example.invalid",
    },
  });
}

/**
 * Crea un repositorio git local con remoto local.
 * @returns {{dir: string, remoteDir: string, cleanup: () => void}}
 */
export function makeGitRepo({ testScript = null } = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "fooday-repo-"));
  const dir = path.join(base, "repo");
  const remoteDir = path.join(base, "remote.git");
  fs.mkdirSync(dir, { recursive: true });

  git(["init", "--bare", remoteDir], base);
  git(["init", "-b", "main"], dir);
  git(["config", "user.name", "Test"], dir);
  git(["config", "user.email", "test@example.invalid"], dir);
  fs.writeFileSync(path.join(dir, "README.md"), "# fixture\n");
  const pkg = { name: "fixture", version: "0.0.0" };
  if (testScript) pkg.scripts = { test: testScript };
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify(pkg, null, 2));
  if (testScript) {
    fs.writeFileSync(path.join(dir, "package-lock.json"), JSON.stringify({ name: "fixture", lockfileVersion: 3 }, null, 2));
  }
  git(["add", "."], dir);
  git(["commit", "-m", "base"], dir);
  git(["remote", "add", "origin", remoteDir], dir);
  git(["push", "-u", "origin", "main"], dir);

  return {
    dir,
    remoteDir,
    cleanup: () => fs.rmSync(base, { recursive: true, force: true }),
  };
}

/** Script del `gh` simulado. */
const FAKE_GH_SOURCE = `#!/usr/bin/env node
import fs from "node:fs";

const args = process.argv.slice(2);
const file = process.env.FAKE_GH_FILE;
let state = {};
if (file && fs.existsSync(file)) {
  try { state = JSON.parse(fs.readFileSync(file, "utf8")); } catch { state = {}; }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lockFile = file ? file + ".lock" : null;

// Cerrojo entre procesos: el fichero de estado se lee y se escribe de forma
// atómica, pero dos llamadas simultáneas (issues concurrentes) no deben
// pisarse.
async function acquire() {
  if (!lockFile) return;
  for (let attempt = 0; attempt < 400; attempt += 1) {
    try {
      fs.writeFileSync(lockFile, String(process.pid), { flag: "wx" });
      return;
    } catch {
      await sleep(25);
    }
  }
}
function release() {
  if (lockFile) { try { fs.unlinkSync(lockFile); } catch {} }
}

function save() {
  if (!file) return;
  const tmp = file + ".tmp-" + process.pid;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
  fs.renameSync(tmp, file);
}
const flag = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] ?? null : null; };

const [cmd, sub] = args;

function handle() {
  if (cmd === "auth" && sub === "status") {
    if (state.auth && state.auth.ok === false) {
      return { code: 1, err: "not logged into any GitHub hosts. Run: gh auth login" };
    }
    return { code: 0, out: "github.com\\n  \\u2713 Logged in to github.com account " + (state.auth?.account ?? "testuser") + "\\n" };
  }

  if (cmd === "issue" && sub === "view") {
    const number = args[2];
    if (state.issueError) return { code: 1, err: state.issueError };
    const issue = state.issues?.[number];
    if (!issue) return { code: 1, err: "no issue found for #" + number };
    return { code: 0, out: JSON.stringify(issue) };
  }

  if (cmd === "issue" && sub === "edit") {
    const number = args[2];
    const issue = state.issues?.[number];
    if (!issue) return { code: 1, err: "no issue found for #" + number };
    const body = flag("--body");
    if (body !== null) issue.body = body;
    state.editedIssues = [...(state.editedIssues ?? []), { number: Number(number), body: issue.body }];
    save();
    return { code: 0, out: "https://github.com/" + (state.repo ?? "owner/repo") + "/issues/" + number + "\\n" };
  }

  if (cmd === "label" && sub === "list") {
    return { code: 0, out: JSON.stringify((state.labels ?? []).map((name) => ({ name }))) };
  }

  if (cmd === "pr" && sub === "list") {
    const head = flag("--head");
    const list = (state.prs ?? []).filter((pr) => !head || pr.headRefName === head);
    return { code: 0, out: JSON.stringify(list) };
  }

  if (cmd === "pr" && sub === "view") {
    const number = Number(args[2]);
    const pr = (state.prs ?? []).find((item) => item.number === number);
    if (!pr) return { code: 1, err: "no pull request found for #" + number };
    return { code: 0, out: JSON.stringify(pr) };
  }

  if (cmd === "pr" && sub === "create") {
    if (state.createError) return { code: 1, err: state.createError };
    const number = (state.prs?.length ?? 0) + 1;
    const pr = {
      number,
      url: "https://github.com/" + (state.repo ?? "owner/repo") + "/pull/" + number,
      title: flag("--title"),
      body: flag("--body"),
      state: "OPEN",
      mergedAt: null,
      baseRefName: flag("--base"),
      headRefName: flag("--head"),
      isDraft: false,
    };
    state.prs = [...(state.prs ?? []), pr];
    save();
    return { code: 0, out: pr.url + "\\n" };
  }

  if (cmd === "pr" && sub === "edit") {
    const number = Number(args[2]);
    const pr = (state.prs ?? []).find((item) => item.number === number);
    if (!pr) return { code: 1, err: "no pull request found for #" + number };
    const title = flag("--title");
    const body = flag("--body");
    if (title) pr.title = title;
    if (body) pr.body = body;
    save();
    return { code: 0, out: "https://github.com/" + (state.repo ?? "owner/repo") + "/pull/" + number + "\\n" };
  }

  if (cmd === "api") {
    const target = args.find((a) => a.startsWith("repos/"));
    const branch = decodeURIComponent((target ?? "").split("/").pop() ?? "");
    const protectedBranches = state.protectedBranches ?? [];
    return { code: 0, out: (protectedBranches.includes(branch) ? "true" : "false") + "\\n" };
  }

  return { code: 1, err: "fake-gh: comando no soportado: " + args.join(" ") };
}

await acquire();
let result;
try {
  result = handle();
} finally {
  release();
}
if (result.out) process.stdout.write(result.out);
if (result.err) process.stderr.write(result.err + "\\n");
process.exit(result.code);
`;

/**
 * Crea un `gh` simulado.
 *
 * @param {object} [options]
 * @param {object} [options.state] estado inicial (issues, prs, labels…)
 * @returns {{binDir: string, statePath: string, state: object, env: Function, cleanup: () => void}}
 */
export function makeFakeGh({ state = {} } = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "fooday-gh-"));
  const binDir = path.join(base, "bin");
  fs.mkdirSync(binDir, { recursive: true });

  const scriptPath = path.join(base, "fake-gh.mjs");
  fs.writeFileSync(scriptPath, FAKE_GH_SOURCE);
  const binPath = path.join(binDir, "gh");
  fs.writeFileSync(binPath, `#!/bin/sh\nexec node "${scriptPath}" "$@"\n`);
  fs.chmodSync(binPath, 0o755);

  const statePath = path.join(base, "gh-state.json");
  const current = {
    repo: "owner/repo",
    auth: { ok: true, account: "testuser" },
    issues: {},
    prs: [],
    labels: [],
    protectedBranches: [],
    ...state,
  };
  fs.writeFileSync(statePath, JSON.stringify(current, null, 2));

  return {
    binDir,
    statePath,
    state: current,
    /** Lee el estado actual del `gh` simulado. */
    read() {
      return JSON.parse(fs.readFileSync(statePath, "utf8"));
    },
    /** Escribe el estado del `gh` simulado. */
    write(next) {
      fs.writeFileSync(statePath, JSON.stringify(next, null, 2));
    },
    /** Entorno con el `gh` simulado en el PATH. */
    env(extra = {}) {
      return {
        ...process.env,
        PATH: `${binDir}${path.delimiter}${process.env.PATH}`,
        FAKE_GH_FILE: statePath,
        ...extra,
      };
    },
    cleanup: () => fs.rmSync(base, { recursive: true, force: true }),
  };
}

/**
 * Crea un `npm` simulado (para la fase de pruebas) que devuelve el código
 * de salida indicado.
 */
export function makeFakeNpm({ exitCode = 0, output = "" } = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "fooday-npm-"));
  const binDir = path.join(base, "bin");
  fs.mkdirSync(binDir, { recursive: true });
  const binPath = path.join(binDir, "npm");
  fs.writeFileSync(binPath, `#!/bin/sh\necho "${output}"\nexit ${exitCode}\n`);
  fs.chmodSync(binPath, 0o755);
  return {
    binDir,
    env(extra = {}) {
      return {
        ...process.env,
        PATH: `${binDir}${path.delimiter}${process.env.PATH}`,
        ...extra,
      };
    },
    cleanup: () => fs.rmSync(base, { recursive: true, force: true }),
  };
}

/**
 * Ejecutor de agentes simulado: devuelve una salida por agente y registra
 * las llamadas (qué agente, qué brief, qué cwd).
 */
export function makeFakeAgentRunner({ outputs = {}, onCall = null } = {}) {
  const calls = [];
  const runAgent = async ({ agent, task, cwd }) => {
    calls.push({ agent, task, cwd });
    if (onCall) await onCall({ agent, task, cwd });
    const output = outputs[agent];
    if (output === undefined) return { ok: false, agent, output: "", error: "no-output" };
    if (typeof output === "function") return output({ agent, task, cwd });
    return { ok: true, agent, output };
  };
  return { runAgent, calls };
}

/** Issue de ejemplo en el formato que devuelve `gh issue view --json`. */
export function sampleIssue(overrides = {}) {
  return {
    number: 42,
    title: "Añade el flujo de issues",
    body: "## Descripción\n\nNecesitamos convertir una issue en un PR.\n\n## Criterios de aceptación\n- [ ] La issue arranca el flujo\n- [ ] El PR referencia la issue",
    state: "OPEN",
    url: "https://github.com/owner/repo/issues/42",
    labels: [{ name: "enhancement" }],
    assignees: [],
    comments: [
      {
        author: { login: "reviewer" },
        body: "Empieza por el cliente de GitHub",
        createdAt: "2026-01-01T00:00:00Z",
      },
    ],
    ...overrides,
  };
}

/** Salidas simuladas del equipo de agentes. */
export function sampleAgentOutputs(overrides = {}) {
  return {
    "fooday-explorador":
      "## Resumen de la estructura\n- src/index.js: punto de entrada\n- package.json: dependencias\n\n## Hallazgos importantes\n- Riesgo bajo en acoplamiento",
    "fooday-planificador":
      "## Objetivo\nImplementar la issue #42\n\n## Pasos\n1. Leer la issue\n2. Implementar el cambio\n\n## Criterios de aceptación\n- La issue arranca el flujo\n- El PR referencia la issue\n\n## Riesgos\n- Bajo",
    "fooday-constructor":
      "## Cambios aplicados\n- src/feature.js: nuevo módulo con la lógica\n- src/index.js: se llama al módulo\n\n## Verificación\n- PASS: node --test",
    "fooday-revisor":
      "## Hallazgos\n- No hay hallazgos bloqueantes.\n\n## Verificado\n- Los criterios de aceptación están cubiertos",
    ...overrides,
  };
}
