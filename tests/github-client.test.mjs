/**
 * fooday-agent-framework · tests · cliente de GitHub.
 *
 * El cliente se ejercita contra un `gh` simulado: se comprueba el parseo de
 * la salida real de `gh`, la clasificación de errores (autenticación,
 * permisos, inexistente) y que ningún mensaje de error arrastra credenciales.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { createExec } from "../integrations/github/exec.mjs";
import { createGitHubClient } from "../integrations/github/gh-client.mjs";
import { makeFakeGh, sampleIssue } from "./github-fixture.mjs";

/** Monta un cliente sobre un `gh` simulado. */
function setup(state = {}) {
  const gh = makeFakeGh({ state });
  const exec = createExec({ env: gh.env() });
  return { gh, api: createGitHubClient({ exec, repo: "owner/repo" }) };
}

describe("cliente de GitHub", () => {
  it("informa de la cuenta autenticada", async () => {
    const { api } = setup({ auth: { ok: true, account: "davidlopezg" } });
    const res = await api.auth();
    assert.equal(res.ok, true);
    assert.equal(res.account, "davidlopezg");
  });

  it("falla con código 'auth' cuando gh no está autenticado", async () => {
    const { api } = setup({ auth: { ok: false } });
    const res = await api.auth();
    assert.equal(res.ok, false);
    assert.equal(res.error, "auth");
    assert.match(res.message, /gh auth login/);
  });

  it("lee una issue y normaliza etiquetas y comentarios", async () => {
    const { api } = setup({ issues: { 42: sampleIssue() } });
    const res = await api.issue(42);
    assert.equal(res.ok, true);
    assert.equal(res.issue.number, 42);
    assert.equal(res.issue.title, "Añade el flujo de issues");
    assert.deepEqual(res.issue.labels, ["enhancement"]);
    assert.equal(res.issue.comments.length, 1);
    assert.equal(res.issue.comments[0].author, "reviewer");
    assert.equal(res.issue.state, "OPEN");
  });

  it("informa de una issue inexistente sin filtrar nada", async () => {
    const { api } = setup({ issues: {} });
    const res = await api.issue(99);
    assert.equal(res.ok, false);
    assert.equal(res.error, "not-found");
  });

  it("clasifica un error de permisos", async () => {
    const { api } = setup({ issueError: "HTTP 403: Resource not accessible by integration" });
    const res = await api.issue(42);
    assert.equal(res.ok, false);
    assert.equal(res.error, "permission");
  });

  it("no filtra credenciales en los mensajes de error", async () => {
    const token = "ghp_ABCDEFGHIJKLMNOPQRSTUVWX";
    const { api } = setup({ issueError: `could not authenticate: token ${token} is invalid` });
    const res = await api.issue(42);
    assert.equal(res.ok, false);
    assert.equal(res.message.includes(token), false);
    assert.match(res.message, /gh_\*\*\*/);
  });

  it("lista los Pull Requests de una rama", async () => {
    const { api } = setup({
      prs: [{ number: 7, url: "https://github.com/owner/repo/pull/7", headRefName: "feat/42-x", state: "OPEN" }],
    });
    const res = await api.prsForBranch("feat/42-x");
    assert.equal(res.ok, true);
    assert.equal(res.prs.length, 1);
    assert.equal(res.prs[0].number, 7);
    assert.equal(res.prs[0].headRefName, "feat/42-x");
  });

  it("crea un Pull Request y devuelve su URL", async () => {
    const { gh, api } = setup();
    const res = await api.createPR({ branch: "feat/42-x", base: "main", title: "feat: #42", body: "Closes #42" });
    assert.equal(res.ok, true);
    assert.match(res.url, /\/pull\/1$/);
    const state = gh.read();
    assert.equal(state.prs.length, 1);
    assert.equal(state.prs[0].headRefName, "feat/42-x");
    assert.equal(state.prs[0].baseRefName, "main");
    assert.match(state.prs[0].body, /Closes #42/);
  });

  it("actualiza un Pull Request existente en lugar de duplicarlo", async () => {
    const { gh, api } = setup({
      prs: [{ number: 3, url: "https://github.com/owner/repo/pull/3", headRefName: "feat/42-x", title: "viejo", body: "viejo" }],
    });
    const res = await api.updatePR(3, { title: "nuevo", body: "Closes #42" });
    assert.equal(res.ok, true);
    const state = gh.read();
    assert.equal(state.prs.length, 1);
    assert.equal(state.prs[0].title, "nuevo");
    assert.match(state.prs[0].body, /Closes #42/);
  });

  it("consulta si una rama está protegida", async () => {
    const { api } = setup({ protectedBranches: ["main"] });
    const main = await api.branchProtected("main");
    assert.equal(main.ok, true);
    assert.equal(main.protected, true);
    const feature = await api.branchProtected("feat/42-x");
    assert.equal(feature.protected, false);
  });

  it("devuelve las etiquetas del repositorio", async () => {
    const { api } = setup({ labels: ["bug", "enhancement"] });
    const res = await api.labels();
    assert.equal(res.ok, true);
    assert.deepEqual(res.labels, ["bug", "enhancement"]);
  });

  it("no expone ninguna operación de fusión", () => {
    const source = readFileSync(new URL("../integrations/github/gh-client.mjs", import.meta.url), "utf8");
    assert.equal(/["']merge["']/.test(source), false);
    assert.equal(/pr\s+merge/.test(source), false);
  });
});
