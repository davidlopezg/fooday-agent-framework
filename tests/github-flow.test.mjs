/**
 * fooday-agent-framework · tests · flujo completo issue → Pull Request.
 *
 * El flujo se ejercita entero contra un `gh` simulado y un repositorio git
 * local: no hay red, ni GitHub real, ni agentes reales (el ejecutor del
 * equipo se inyecta). Se comprueba el ciclo de vida completo: fases, rama,
 * worktree, reutilización, recuperación, concurrencia, limpieza y las dos
 * prohibiciones: no fusionar y no filtrar credenciales.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { cleanupIssue, runIssue } from "../integrations/github/index.mjs";
import { git, makeFakeAgentRunner, makeFakeGh, makeFakeNpm, makeGitRepo, sampleAgentOutputs, sampleIssue } from "./github-fixture.mjs";

/** Monta el laboratorio completo. */
function setup({ state = {}, outputs = null, repoOpts = {}, npmExit = null } = {}) {
  const repo = makeGitRepo(repoOpts);
  const gh = makeFakeGh({
    state: {
      issues: {
        42: sampleIssue(),
        43: sampleIssue({ number: 43, title: "Segunda issue", body: "## Criterios\n- [ ] Segunda cosa" }),
      },
      ...state,
    },
  });
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "fooday-home-"));
  let env = gh.env({
    FOODAY_GITHUB_STATE_DIR: path.join(home, "state"),
    FOODAY_GITHUB_WORKTREE_ROOT: path.join(home, "worktrees"),
  });
  let npmFake = null;
  if (npmExit !== null) {
    npmFake = makeFakeNpm({ exitCode: npmExit, output: npmExit === 0 ? "ok" : "npm ERR! test failed" });
    env = { ...env, PATH: `${npmFake.binDir}${path.delimiter}${env.PATH}` };
  }
  const runner = makeFakeAgentRunner({
    outputs: outputs ?? sampleAgentOutputs(),
    // El constructor deja cambios reales en su worktree: así se comprueba de
    // verdad que la rama se publica con un commit.
    onCall: ({ agent, cwd }) => {
      if (agent !== "fooday-constructor" || !cwd) return;
      fs.mkdirSync(path.join(cwd, "src"), { recursive: true });
      fs.writeFileSync(path.join(cwd, "src", "feature.js"), "// cambio del constructor\n");
    },
  });
  return {
    repo,
    gh,
    home,
    env,
    runner,
    cleanup: () => {
      repo.cleanup();
      gh.cleanup();
      npmFake?.cleanup();
      fs.rmSync(home, { recursive: true, force: true });
    },
  };
}

describe("flujo completo", () => {
  it("lleva la issue desde GitHub hasta un Pull Request listo", async () => {
    const lab = setup();
    try {
      const result = await runIssue({ issueNumber: 42, cwd: lab.repo.dir, env: lab.env, runAgent: lab.runner.runAgent });

      assert.equal(result.ok, true, `el flujo debe terminar bien: ${result.message ?? ""}`);
      assert.equal(result.state.branch, "feat/42-anade-el-flujo-de-issues");
      assert.ok(result.state.worktree.endsWith("issue-42"));
      assert.equal(fs.existsSync(result.state.worktree), true);
      assert.equal(result.state.pr.number, 1);
      assert.match(result.state.pr.url, /\/pull\/1$/);

      // El Pull Request existe, referencia la issue y no se ha fusionado.
      const ghState = lab.gh.read();
      assert.equal(ghState.prs.length, 1);
      assert.match(ghState.prs[0].body, /Closes #42/);
      assert.match(ghState.prs[0].body, /issues\/42/);
      assert.equal(ghState.prs[0].state, "OPEN");
      assert.equal(ghState.prs[0].mergedAt, null);

      // La rama se publicó y el worktree tiene el commit del constructor.
      const remote = git(["ls-remote", "--heads", "origin"], lab.repo.dir);
      assert.match(remote, /refs\/heads\/feat\/42-anade-el-flujo-de-issues/);
      assert.equal(git(["rev-list", "--count", "main..HEAD"], result.state.worktree).trim(), "1");

      // El estado quedó persistido y la bitácora registrada.
      const stateDir = path.join(lab.home, "state", "local-repo", "issue-42");
      const state = JSON.parse(fs.readFileSync(path.join(stateDir, "state.json"), "utf8"));
      assert.equal(state.status, "completed");
      assert.equal(state.issue, 42);
      assert.ok(fs.existsSync(path.join(stateDir, "journal.jsonl")));
    } finally {
      lab.cleanup();
    }
  });

  it("todos los agentes trabajan sobre la misma rama y el mismo worktree", async () => {
    const lab = setup();
    try {
      const result = await runIssue({ issueNumber: 42, cwd: lab.repo.dir, env: lab.env, runAgent: lab.runner.runAgent });
      const agents = lab.runner.calls.map((call) => call.agent);
      assert.deepEqual(agents, [
        "fooday-explorador",
        "fooday-planificador",
        "fooday-constructor",
        "fooday-revisor",
      ]);
      const cwds = new Set(lab.runner.calls.map((call) => call.cwd));
      assert.equal(cwds.size, 1, "un solo worktree para toda la cadena");
      assert.equal([...cwds][0], result.state.worktree);
      const branch = git(["rev-parse", "--abbrev-ref", "HEAD"], result.state.worktree).trim();
      assert.equal(branch, result.state.branch);
    } finally {
      lab.cleanup();
    }
  });

  it("no crea el Pull Request si el revisor encuentra hallazgos bloqueantes", async () => {
    const lab = setup({
      outputs: sampleAgentOutputs({
        "fooday-revisor": "## Hallazgos\n- BLOQUEANTE: falta la prueba de integración",
      }),
    });
    try {
      const result = await runIssue({ issueNumber: 42, cwd: lab.repo.dir, env: lab.env, runAgent: lab.runner.runAgent });
      assert.equal(result.ok, false);
      assert.equal(result.blocked, true);
      assert.match(result.message, /hallazgos bloqueantes/);
      assert.equal(lab.gh.read().prs.length, 0, "no debe existir Pull Request");
      // El trabajo se conserva para poder corregirlo.
      assert.equal(fs.existsSync(result.state.worktree), true);
      assert.equal(result.state.branch, "feat/42-anade-el-flujo-de-issues");
    } finally {
      lab.cleanup();
    }
  });

  it("no crea el Pull Request si las pruebas fallan", async () => {
    const lab = setup({ repoOpts: { testScript: "node --test" }, npmExit: 1 });
    try {
      const result = await runIssue({ issueNumber: 42, cwd: lab.repo.dir, env: lab.env, runAgent: lab.runner.runAgent });
      assert.equal(result.ok, false);
      assert.equal(result.blocked, true);
      assert.match(result.message, /pruebas han fallado/);
      assert.equal(lab.gh.read().prs.length, 0);
      assert.equal(result.state.tests.ok, false);
    } finally {
      lab.cleanup();
    }
  });

  it("ejecuta las pruebas del repositorio y las refleja en el Pull Request", async () => {
    const lab = setup({ repoOpts: { testScript: "node --test" }, npmExit: 0 });
    try {
      const result = await runIssue({ issueNumber: 42, cwd: lab.repo.dir, env: lab.env, runAgent: lab.runner.runAgent });
      assert.equal(result.ok, true);
      assert.equal(result.state.tests.ok, true);
      assert.match(lab.gh.read().prs[0].body, /npm test/);
    } finally {
      lab.cleanup();
    }
  });

  it("falla en la comprobación previa si GitHub no está autenticado", async () => {
    const lab = setup({ state: { auth: { ok: false } } });
    try {
      const result = await runIssue({ issueNumber: 42, cwd: lab.repo.dir, env: lab.env, runAgent: lab.runner.runAgent });
      assert.equal(result.ok, false);
      assert.equal(result.error, "auth");
      assert.match(result.message, /gh auth login/);
      assert.equal(lab.runner.calls.length, 0, "no se ejecuta ningún agente sin autenticar");
      assert.equal(lab.gh.read().prs.length, 0);
    } finally {
      lab.cleanup();
    }
  });

  it("informa del error de permisos al crear el Pull Request y conserva el trabajo", async () => {
    const lab = setup({ state: { createError: "HTTP 403: Resource not accessible by integration" } });
    try {
      const result = await runIssue({ issueNumber: 42, cwd: lab.repo.dir, env: lab.env, runAgent: lab.runner.runAgent });
      assert.equal(result.ok, false);
      assert.equal(result.error, "permission");
      assert.equal(fs.existsSync(result.state.worktree), true, "el worktree no se pierde");
      assert.equal(result.state.branch, "feat/42-anade-el-flujo-de-issues");
    } finally {
      lab.cleanup();
    }
  });

  it("recupera una ejecución interrumpida sin repetir las fases ya hechas", async () => {
    const lab = setup({ outputs: sampleAgentOutputs({ "fooday-constructor": undefined }) });
    try {
      const first = await runIssue({ issueNumber: 42, cwd: lab.repo.dir, env: lab.env, runAgent: lab.runner.runAgent });
      assert.equal(first.ok, false);
      assert.equal(first.state.status, "failed");
      const callsBefore = lab.runner.calls.length;
      assert.deepEqual(
        lab.runner.calls.map((call) => call.agent),
        ["fooday-explorador", "fooday-planificador", "fooday-constructor"],
      );

      // Segunda ejecución: reanuda desde donde se quedó.
      lab.runner.calls.length = 0;
      const second = await runIssue({
        issueNumber: 42,
        cwd: lab.repo.dir,
        env: lab.env,
        runAgent: async ({ agent, task, cwd }) => {
          lab.runner.calls.push({ agent, task, cwd });
          return { ok: true, agent, output: sampleAgentOutputs()[agent] };
        },
      });
      assert.equal(second.ok, true, `la reanudación debe completar el flujo: ${second.message ?? ""}`);
      assert.deepEqual(
        lab.runner.calls.map((call) => call.agent),
        ["fooday-constructor", "fooday-revisor"],
        "sólo se repiten las fases pendientes",
      );
      assert.equal(callsBefore, 3);
      assert.equal(second.state.branch, first.state.branch, "la rama se conserva");
      assert.equal(second.state.worktree, first.state.worktree, "el worktree se conserva");
      assert.equal(lab.gh.read().prs.length, 1);
    } finally {
      lab.cleanup();
    }
  });

  it("evita dos ejecuciones simultáneas de la misma issue", async () => {
    const lab = setup();
    try {
      const [a, b] = await Promise.all([
        runIssue({ issueNumber: 42, cwd: lab.repo.dir, env: lab.env, runAgent: lab.runner.runAgent }),
        runIssue({ issueNumber: 42, cwd: lab.repo.dir, env: lab.env, runAgent: lab.runner.runAgent }),
      ]);
      const blocked = [a, b].filter((result) => result.error === "locked");
      assert.equal(blocked.length, 1, "una de las dos ejecuciones debe quedar bloqueada");
      assert.equal([a, b].filter((result) => result.ok).length, 1);
    } finally {
      lab.cleanup();
    }
  });

  it("permite varias issues en paralelo, cada una en su rama y su worktree", async () => {
    const lab = setup();
    try {
      const [a, b] = await Promise.all([
        runIssue({ issueNumber: 42, cwd: lab.repo.dir, env: lab.env, runAgent: lab.runner.runAgent }),
        runIssue({ issueNumber: 43, cwd: lab.repo.dir, env: lab.env, runAgent: lab.runner.runAgent }),
      ]);
      assert.equal(a.ok, true, a.message ?? "");
      assert.equal(b.ok, true, b.message ?? "");
      assert.notEqual(a.state.branch, b.state.branch);
      assert.notEqual(a.state.worktree, b.state.worktree);
      assert.match(a.state.branch, /42/);
      assert.match(b.state.branch, /43/);
      const prs = lab.gh.read().prs;
      assert.equal(prs.length, 2);
      assert.equal(new Set(prs.map((pr) => pr.headRefName)).size, 2, "un Pull Request por rama");
    } finally {
      lab.cleanup();
    }
  });

  it("sólo limpia la rama y el worktree cuando el Pull Request consta fusionado", async () => {
    const lab = setup();
    try {
      const result = await runIssue({ issueNumber: 42, cwd: lab.repo.dir, env: lab.env, runAgent: lab.runner.runAgent });
      const worktree = result.state.worktree;
      const branch = result.state.branch;

      // Pull Request abierto: no se limpia nada.
      const open = await cleanupIssue({ issueNumber: 42, cwd: lab.repo.dir, env: lab.env });
      assert.equal(open.ok, false);
      assert.equal(open.error, "not-merged");
      assert.equal(fs.existsSync(worktree), true, "el worktree se conserva");
      assert.match(git(["ls-remote", "--heads", "origin"], lab.repo.dir), new RegExp(`refs/heads/${branch}`));

      // Pull Request fusionado: ahora sí se limpia.
      const ghState = lab.gh.read();
      ghState.prs[0].state = "MERGED";
      ghState.prs[0].mergedAt = new Date().toISOString();
      lab.gh.write(ghState);
      const merged = await cleanupIssue({ issueNumber: 42, cwd: lab.repo.dir, env: lab.env });
      assert.equal(merged.ok, true, merged.message ?? "");
      assert.equal(fs.existsSync(worktree), false, "el worktree se elimina");
      assert.equal(
        git(["ls-remote", "--heads", "origin"], lab.repo.dir).includes(`refs/heads/${branch}`),
        false,
        "la rama remota se elimina",
      );
      // Se conserva la información de auditoría.
      const stateDir = path.join(lab.home, "state", "local-repo", "issue-42");
      assert.ok(fs.existsSync(path.join(stateDir, "state.json")));
    } finally {
      lab.cleanup();
    }
  });

  it("conserva la rama si el Pull Request se cerró sin fusionar", async () => {
    const lab = setup();
    try {
      const result = await runIssue({ issueNumber: 42, cwd: lab.repo.dir, env: lab.env, runAgent: lab.runner.runAgent });
      const ghState = lab.gh.read();
      ghState.prs[0].state = "CLOSED";
      lab.gh.write(ghState);

      const cleanup = await cleanupIssue({ issueNumber: 42, cwd: lab.repo.dir, env: lab.env });
      assert.equal(cleanup.ok, false);
      assert.equal(cleanup.error, "not-merged");
      assert.match(cleanup.message, /cerró sin fusionar/);
      assert.equal(fs.existsSync(result.state.worktree), true);
      assert.match(git(["ls-remote", "--heads", "origin"], lab.repo.dir), new RegExp(`refs/heads/${result.state.branch}`));
    } finally {
      lab.cleanup();
    }
  });

  it("no publica la rama si el constructor ha dejado ficheros que parecen credenciales", async () => {
    const lab = setup();
    try {
      const runner = makeFakeAgentRunner({
        outputs: sampleAgentOutputs(),
        onCall: ({ agent, cwd }) => {
          if (agent !== "fooday-constructor" || !cwd) return;
          fs.mkdirSync(path.join(cwd, "src"), { recursive: true });
          fs.writeFileSync(path.join(cwd, "src", "feature.js"), "// cambio del constructor\n");
          fs.writeFileSync(path.join(cwd, ".env"), "GITHUB_TOKEN=ghp_ABCDEFGHIJKLMNOPQRSTUVWX\n");
        },
      });

      const result = await runIssue({ issueNumber: 42, cwd: lab.repo.dir, env: lab.env, runAgent: runner.runAgent });

      assert.equal(result.ok, false, "no debe terminar como si estuviera todo bien");
      assert.match(result.message, /credenciales/);
      assert.equal(lab.gh.read().prs.length, 0, "no debe crearse Pull Request");
      assert.equal(
        /feat\/42/.test(git(["ls-remote", "--heads", "origin"], lab.repo.dir)),
        false,
        "la rama no debe subirse al remoto",
      );
    } finally {
      lab.cleanup();
    }
  });

  it("no filtra credenciales ni al estado ni al Pull Request", async () => {
    const token = "ghp_ABCDEFGHIJKLMNOPQRSTUVWX";
    const lab = setup({
      outputs: sampleAgentOutputs({
        "fooday-constructor": `## Cambios aplicados\n- src/feature.js: usa ${token} para autenticar\n\n## Verificación\n- PASS: node --test`,
      }),
    });
    try {
      await runIssue({ issueNumber: 42, cwd: lab.repo.dir, env: lab.env, runAgent: lab.runner.runAgent });
      const stateDir = path.join(lab.home, "state", "local-repo", "issue-42");
      const state = fs.readFileSync(path.join(stateDir, "state.json"), "utf8");
      const journal = fs.readFileSync(path.join(stateDir, "journal.jsonl"), "utf8");
      const pr = lab.gh.read().prs[0].body;
      assert.equal(state.includes(token), false, "el estado no guarda credenciales");
      assert.equal(journal.includes(token), false, "la bitácora no guarda credenciales");
      assert.equal(pr.includes(token), false, "el Pull Request no publica credenciales");
      assert.match(pr, /gh_\*\*\*/);
    } finally {
      lab.cleanup();
    }
  });

  it("no existe ninguna operación de fusión en el código de la integración", () => {
    const dir = new URL("../integrations/github/", import.meta.url);
    const files = fs.readdirSync(dir).filter((name) => name.endsWith(".mjs"));
    assert.ok(files.length > 0);
    for (const name of files) {
      const source = fs.readFileSync(new URL(name, dir), "utf8");
      assert.equal(/["']merge["']/.test(source), false, `${name} no debe invocar merge`);
      assert.equal(/pr\s+merge/.test(source), false, `${name} no debe fusionar Pull Requests`);
    }
  });
});
