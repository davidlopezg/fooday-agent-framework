/**
 * fooday-agent-framework · tests · ramas y worktrees.
 *
 * Se usa un repositorio git local (con remoto local) para comprobar el
 * ciclo de vida real: crear rama, reutilizarla, no sobrescribir trabajo
 * divergente, crear y reutilizar worktrees, no borrar worktrees con cambios
 * y mantener el aislamiento entre issues concurrentes.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { createExec } from "../integrations/github/exec.mjs";
import {
  baseStatus,
  branchNameFor,
  deleteRemoteBranch,
  ensureBranch,
  localBranchExists,
  remoteBranchExists,
} from "../integrations/github/branches.mjs";
import { ensureWorktree, listWorktrees, removeWorktree, worktreeStatus } from "../integrations/github/worktrees.mjs";
import { ENV_KEYS, parseRepoOverride, resolveConfig } from "../integrations/github/config.mjs";
import { git, makeGitRepo } from "./github-fixture.mjs";

/** Repo temporal + ejecutor. */
function setup() {
  const repo = makeGitRepo();
  const exec = createExec({});
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "fooday-wt-"));
  return {
    repo,
    exec,
    base,
    cleanup: () => {
      repo.cleanup();
      fs.rmSync(base, { recursive: true, force: true });
    },
  };
}

describe("ramas", () => {
  it("acepta el repositorio explícito por variable de entorno", async () => {
    assert.deepEqual(parseRepoOverride("davidlopezg/fooday-agent-framework"), {
      owner: "davidlopezg",
      name: "fooday-agent-framework",
      full: "davidlopezg/fooday-agent-framework",
    });
    assert.deepEqual(parseRepoOverride("https://github.com/davidlopezg/fooday-agent-framework.git"), {
      owner: "davidlopezg",
      name: "fooday-agent-framework",
      full: "davidlopezg/fooday-agent-framework",
    });
    assert.equal(parseRepoOverride(""), null);
    assert.equal(parseRepoOverride("solo"), null);

    const { repo, exec } = setup();
    try {
      const config = await resolveConfig({
        exec,
        repoRoot: repo.path,
        env: { [ENV_KEYS.repo]: "otro/usuario" },
      });
      assert.equal(config.repo, "otro/usuario");
      assert.equal(config.owner, "otro");
      assert.equal(config.name, "usuario");
    } finally {
      repo.cleanup();
    }
  });
  it("crea la rama de la issue a partir de la rama base", async () => {
    const { repo, exec, cleanup } = setup();
    try {
      const branch = branchNameFor({ issue: { number: 42, title: "Añade el flujo", labels: ["enhancement"] } });
      const res = await ensureBranch({ exec, repoRoot: repo.dir, branch, base: "main" });
      assert.equal(res.ok, true);
      assert.equal(res.created, true);
      assert.equal(await localBranchExists(exec, repo.dir, branch), true);
      const main = git(["rev-parse", "main"], repo.dir).trim();
      const created = git(["rev-parse", branch], repo.dir).trim();
      assert.equal(created, main, "la rama debe partir de la base");
    } finally {
      cleanup();
    }
  });

  it("reutiliza la rama si ya existe en lugar de crear otra", async () => {
    const { repo, exec, cleanup } = setup();
    try {
      const branch = "feat/42-reuso";
      await ensureBranch({ exec, repoRoot: repo.dir, branch, base: "main" });
      git(["checkout", branch], repo.dir);
      git(["commit", "--allow-empty", "-m", "trabajo"], repo.dir);
      const sha = git(["rev-parse", branch], repo.dir).trim();
      git(["checkout", "main"], repo.dir);

      const res = await ensureBranch({ exec, repoRoot: repo.dir, branch, base: "main" });
      assert.equal(res.ok, true);
      assert.equal(res.created, false);
      assert.equal(res.reused, true);
      assert.equal(git(["rev-parse", branch], repo.dir).trim(), sha, "la rama no se toca");
    } finally {
      cleanup();
    }
  });

  it("no sobrescribe una rama remota divergida", async () => {
    const { repo, exec, cleanup } = setup();
    try {
      const branch = "feat/42-divergida";
      // Rama local con un commit propio.
      git(["branch", branch, "main"], repo.dir);
      fs.writeFileSync(path.join(repo.dir, "local.txt"), "local\n");
      git(["add", "."], repo.dir);
      git(["commit", "-m", "local"], repo.dir);
      git(["checkout", branch], repo.dir);
      const localSha = git(["rev-parse", branch], repo.dir).trim();
      // Rama remota con otro commit.
      git(["checkout", "main"], repo.dir);
      git(["push", "origin", `${branch}:${branch}`], repo.dir);
      git(["commit", "--allow-empty", "-m", "remoto"], repo.dir);
      git(["push", "origin", `main:${branch}`], repo.dir);
      assert.notEqual(git(["rev-parse", "origin/feat/42-divergida"], repo.dir).trim(), localSha);

      const res = await ensureBranch({ exec, repoRoot: repo.dir, branch, base: "main" });
      assert.equal(res.ok, false);
      assert.equal(res.error, "diverged");
      assert.equal(git(["rev-parse", branch], repo.dir).trim(), localSha, "el trabajo local no se toca");
    } finally {
      cleanup();
    }
  });

  it("recupera una rama que sólo existe en el remoto", async () => {
    const { repo, exec, cleanup } = setup();
    try {
      const branch = "feat/42-remota";
      git(["branch", branch, "main"], repo.dir);
      git(["push", "origin", branch], repo.dir);
      const sha = git(["rev-parse", branch], repo.dir).trim();
      git(["branch", "-D", branch], repo.dir);
      assert.equal(await remoteBranchExists(exec, repo.dir, branch), true);

      const res = await ensureBranch({ exec, repoRoot: repo.dir, branch, base: "main" });
      assert.equal(res.ok, true);
      assert.equal(res.reused, true);
      assert.equal(git(["rev-parse", branch], repo.dir).trim(), sha);
    } finally {
      cleanup();
    }
  });

  it("detecta que la rama base ha avanzado", async () => {
    const { repo, exec, cleanup } = setup();
    const other = fs.mkdtempSync(path.join(os.tmpdir(), "fooday-otro-"));
    try {
      // Otro repositorio empuja un commit nuevo a la rama base:
      // la copia local se queda atrás y hay que avisar de ello.
      const otro = path.join(other, "otro");
      git(["init", "-b", "main"], other);
      git(["remote", "add", "origin", repo.remoteDir], other);
      git(["fetch", "origin", "main"], other);
      git(["reset", "--hard", "FETCH_HEAD"], other);
      git(["commit", "--allow-empty", "-m", "avance"], other);
      git(["push", "origin", "HEAD:main"], other);

      const status = await baseStatus(exec, repo.dir, "main");
      assert.equal(status.remoteAhead, true);
      assert.notEqual(status.remote, status.local, "el remoto debe estar por delante");
    } finally {
      fs.rmSync(other, { recursive: true, force: true });
      cleanup();
    }
  });

  it("elimina la rama remota sólo cuando se le pide", async () => {
    const { repo, exec, cleanup } = setup();
    try {
      const branch = "feat/42-borrable";
      git(["branch", branch, "main"], repo.dir);
      git(["push", "origin", branch], repo.dir);
      assert.equal(await remoteBranchExists(exec, repo.dir, branch), true);
      const res = await deleteRemoteBranch({ exec, repoRoot: repo.dir, branch });
      assert.equal(res.ok, true);
      assert.equal(await remoteBranchExists(exec, repo.dir, branch), false);
    } finally {
      cleanup();
    }
  });
});

describe("worktrees", () => {
  it("crea el worktree de la issue en su rama", async () => {
    const { repo, exec, base, cleanup } = setup();
    try {
      const branch = "feat/42-wt";
      await ensureBranch({ exec, repoRoot: repo.dir, branch, base: "main" });
      const wtPath = path.join(base, "issue-42");
      const res = await ensureWorktree({ exec, repoRoot: repo.dir, worktreePath: wtPath, branch, base: "main" });
      assert.equal(res.ok, true);
      assert.equal(res.created, true);
      assert.equal(fs.existsSync(wtPath), true);
      assert.equal(git(["rev-parse", "--abbrev-ref", "HEAD"], wtPath).trim(), branch);
      // El worktree principal no cambia de rama.
      assert.equal(git(["rev-parse", "--abbrev-ref", "HEAD"], repo.dir).trim(), "main");
    } finally {
      cleanup();
    }
  });

  it("reutiliza el worktree si ya existe, sin perder sus cambios", async () => {
    const { repo, exec, base, cleanup } = setup();
    try {
      const branch = "feat/42-reuso-wt";
      await ensureBranch({ exec, repoRoot: repo.dir, branch, base: "main" });
      const wtPath = path.join(base, "issue-42");
      await ensureWorktree({ exec, repoRoot: repo.dir, worktreePath: wtPath, branch, base: "main" });
      fs.writeFileSync(path.join(wtPath, "trabajo.txt"), "sin terminar\n");

      const res = await ensureWorktree({ exec, repoRoot: repo.dir, worktreePath: wtPath, branch, base: "main" });
      assert.equal(res.ok, true);
      assert.equal(res.reused, true);
      assert.equal(res.dirty, true);
      assert.equal(fs.existsSync(path.join(wtPath, "trabajo.txt")), true, "los cambios se conservan");
    } finally {
      cleanup();
    }
  });

  it("no pisa un directorio que no es un worktree", async () => {
    const { repo, exec, base, cleanup } = setup();
    try {
      const branch = "feat/42-conflicto";
      await ensureBranch({ exec, repoRoot: repo.dir, branch, base: "main" });
      const wtPath = path.join(base, "issue-42");
      fs.mkdirSync(wtPath, { recursive: true });
      fs.writeFileSync(path.join(wtPath, "importante.txt"), "no tocar\n");

      const res = await ensureWorktree({ exec, repoRoot: repo.dir, worktreePath: wtPath, branch, base: "main" });
      assert.equal(res.ok, false);
      assert.equal(res.error, "conflict");
      assert.equal(fs.existsSync(path.join(wtPath, "importante.txt")), true);
    } finally {
      cleanup();
    }
  });

  it("no borra un worktree con cambios locales", async () => {
    const { repo, exec, base, cleanup } = setup();
    try {
      const branch = "feat/42-sucio";
      await ensureBranch({ exec, repoRoot: repo.dir, branch, base: "main" });
      const wtPath = path.join(base, "issue-42");
      await ensureWorktree({ exec, repoRoot: repo.dir, worktreePath: wtPath, branch, base: "main" });
      fs.writeFileSync(path.join(wtPath, "sin-commit.txt"), "trabajo pendiente\n");

      const res = await removeWorktree({ exec, repoRoot: repo.dir, worktreePath: wtPath });
      assert.equal(res.ok, false);
      assert.equal(res.reason, "cambios-locales");
      assert.equal(fs.existsSync(path.join(wtPath, "sin-commit.txt")), true, "el trabajo no se pierde");
    } finally {
      cleanup();
    }
  });

  it("borra el worktree limpio", async () => {
    const { repo, exec, base, cleanup } = setup();
    try {
      const branch = "feat/42-limpio";
      await ensureBranch({ exec, repoRoot: repo.dir, branch, base: "main" });
      const wtPath = path.join(base, "issue-42");
      await ensureWorktree({ exec, repoRoot: repo.dir, worktreePath: wtPath, branch, base: "main" });
      const res = await removeWorktree({ exec, repoRoot: repo.dir, worktreePath: wtPath });
      assert.equal(res.ok, true);
      assert.equal(res.removed, true);
      assert.equal(fs.existsSync(wtPath), false);
    } finally {
      cleanup();
    }
  });

  it("mantiene aislados los worktrees de dos issues concurrentes", async () => {
    const { repo, exec, base, cleanup } = setup();
    try {
      const branchA = "feat/42-a";
      const branchB = "feat/43-b";
      await ensureBranch({ exec, repoRoot: repo.dir, branch: branchA, base: "main" });
      await ensureBranch({ exec, repoRoot: repo.dir, branch: branchB, base: "main" });
      const pathA = path.join(base, "issue-42");
      const pathB = path.join(base, "issue-43");
      await ensureWorktree({ exec, repoRoot: repo.dir, worktreePath: pathA, branch: branchA, base: "main" });
      await ensureWorktree({ exec, repoRoot: repo.dir, worktreePath: pathB, branch: branchB, base: "main" });

      assert.notEqual(pathA, pathB);
      fs.writeFileSync(path.join(pathA, "solo-a.txt"), "a\n");
      assert.equal(fs.existsSync(path.join(pathB, "solo-a.txt")), false, "las tareas no se ven entre sí");
      assert.equal(git(["rev-parse", "--abbrev-ref", "HEAD"], pathB).trim(), branchB);

      const worktrees = await listWorktrees(exec, repo.dir);
      assert.ok(worktrees.length >= 3, "deben listarse el worktree principal y los dos de las issues");
    } finally {
      cleanup();
    }
  });
});
