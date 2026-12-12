/**
 * fooday-agent-framework · tests · refinamiento de issues (modo `/fooday-issue-refine`).
 *
 * La modalidad se ejercita entera contra un `gh` simulado y un repositorio git
 * local: no hay red, ni GitHub real, ni agentes reales (el ejecutor se
 * inyecta). Se comprueba lo que el modo promete:
 *
 *  · lee la issue y sus comentarios;
 *  · produce una propuesta estructurada (diez secciones canónicas);
 *  · detecta la información pendiente;
 *  · NO modifica GitHub mientras no haya aprobación humana;
 *  · NO crea ramas ni worktrees;
 *  · NO ejecuta los agentes de implementación;
 *  · NO crea Pull Requests.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { applyRefinement, refineIssue, SPEC_SECTIONS } from "../integrations/github/index.mjs";
import { grantApproval } from "../tooling/approvals.mjs";
import { git, makeFakeAgentRunner, makeFakeGh, makeGitRepo, sampleIssue } from "./github-fixture.mjs";

/** Salida simulada del agente refinador: las diez secciones canónicas. */
const REFINER_OUTPUT = [
  "## Contexto y problema",
  "",
  "Hoy una issue se convierte en código sin pasar por una especificación escrita.",
  "",
  "## Objetivo",
  "",
  "Dejar una issue preparada para que el equipo de desarrollo pueda ejecutarla sin preguntas.",
  "",
  "## Comportamiento esperado",
  "",
  "El refinamiento devuelve un cuerpo con secciones y preguntas pendientes, sin tocar GitHub.",
  "",
  "## Requisitos funcionales",
  "",
  "- Leer la issue con sus comentarios.",
  "- Proponer un cuerpo con las diez secciones.",
  "",
  "## Requisitos técnicos",
  "",
  "- Node 20 o superior.",
  "- El cliente de GitHub se reutiliza, no se duplica.",
  "",
  "## Criterios de aceptación verificables",
  "",
  "- [ ] La propuesta contiene las diez secciones.",
  "- [ ] Las preguntas pendientes aparecen señaladas.",
  "",
  "## Casos límite y tratamiento de errores",
  "",
  "- Si `gh` no está autenticado, el refinamiento se detiene con un mensaje claro.",
  "",
  "## Restricciones",
  "",
  "- No crear ramas ni worktrees.",
  "",
  "## Fuera de alcance",
  "",
  "- Implementar el cambio.",
  "",
  "## Dependencias",
  "",
  "- La CLI `gh` autenticada.",
].join("\n");

/** Monta el laboratorio: repo git local + `gh` simulado + agente simulado. */
function setup({ issue = null, outputs = null } = {}) {
  const repo = makeGitRepo();
  const gh = makeFakeGh({
    state: { issues: { 42: issue ?? sampleIssue() } },
  });
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "fooday-refine-"));
  const env = gh.env({
    FOODAY_GITHUB_REPO: "owner/repo",
    FOODAY_GITHUB_STATE_DIR: path.join(home, "state"),
    FOODAY_GITHUB_WORKTREE_ROOT: path.join(home, "worktrees"),
  });
  const runner = makeFakeAgentRunner({
    outputs: outputs ?? { "fooday-refinador": REFINER_OUTPUT },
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
      fs.rmSync(home, { recursive: true, force: true });
    },
  };
}

/** Ramas del repositorio. */
function branches(dir) {
  return git(["branch", "--format=%(refname:short)"], dir)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

/** Worktrees registrados en el repositorio. */
function worktrees(dir) {
  return git(["worktree", "list"], dir)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

describe("modo refinamiento de issues", () => {
  it("lee la issue con sus comentarios y construye el brief", async () => {
    const lab = setup();
    try {
      const result = await refineIssue({
        issueNumber: 42,
        cwd: lab.repo.dir,
        env: lab.env,
        runAgent: lab.runner.runAgent,
      });

      assert.equal(result.ok, true, `el refinamiento debe terminar bien: ${result.message ?? ""}`);
      assert.equal(result.brief.number, 42);
      assert.equal(result.brief.title, "Añade el flujo de issues");
      assert.equal(result.brief.comments.length, 1);
      assert.equal(result.brief.comments[0].author, "reviewer");
      assert.ok(
        result.brief.acceptanceCriteria.includes("La issue arranca el flujo"),
        "los criterios de aceptación de la issue deben extraerse",
      );
      assert.equal(result.agent.ok, true, "el agente refinador debe responder");
    } finally {
      lab.cleanup();
    }
  });

  it("produce una propuesta estructurada con las diez secciones canónicas", async () => {
    const lab = setup();
    try {
      const result = await refineIssue({
        issueNumber: 42,
        cwd: lab.repo.dir,
        env: lab.env,
        runAgent: lab.runner.runAgent,
      });

      assert.equal(result.proposal.sections.length, SPEC_SECTIONS.length);
      assert.deepEqual(
        result.proposal.sections.map((section) => section.id),
        SPEC_SECTIONS.map((section) => section.id),
      );
      for (const section of result.proposal.sections) {
        assert.ok(section.title, "cada sección lleva su título");
        assert.ok(String(section.content ?? "").trim().length > 0, `la sección ${section.id} no puede estar vacía`);
      }
      for (const section of SPEC_SECTIONS) {
        assert.ok(
          result.proposal.body.includes(`## ${section.title}`),
          `el cuerpo debe incluir la sección «${section.title}»`,
        );
      }
      assert.equal(result.validation.ok, true, `la propuesta debe ser válida: ${result.validation.errors.join(", ")}`);
      assert.match(result.proposal.body, /## Hechos verificados/);
      assert.match(result.proposal.body, /## Preguntas pendientes/);
    } finally {
      lab.cleanup();
    }
  });

  it("detecta la información pendiente y la marca como pendiente", async () => {
    const vague = sampleIssue({
      body: [
        "## Descripción",
        "",
        "El flujo debe ser rápido y simple de usar.",
        "",
        "¿Qué formato quiero para el resultado?",
        "",
        "## Criterios de aceptación",
        "- [ ] El flujo funciona",
      ].join("\n"),
      comments: [{ author: "reviewer", body: "Que sea robusto, por favor." }],
    });
    const lab = setup({ issue: vague });
    try {
      const result = await refineIssue({
        issueNumber: 42,
        cwd: lab.repo.dir,
        env: lab.env,
        runAgent: lab.runner.runAgent,
      });

      assert.ok(result.analysis.ambiguities.length > 0, "debe detectar términos no verificables");
      assert.ok(result.analysis.questions.length > 0, "debe detectar preguntas abiertas");
      assert.ok(result.analysis.gaps.length > 0, "debe detectar secciones ausentes");
      assert.ok(result.proposal.pending.length > 0, "la propuesta debe listar los puntos pendientes");
      assert.ok(
        result.proposal.body.includes("Preguntas pendientes"),
        "el cuerpo debe incluir el bloque de preguntas pendientes",
      );
      assert.ok(
        result.proposal.body.includes("Puntos pendientes de decisión"),
        "el cuerpo debe separar los huecos y contradicciones de las preguntas",
      );
      assert.ok(
        result.validation.warnings.some((warning) => /pendient/.test(warning)),
        "la validación debe avisar de los puntos pendientes",
      );
    } finally {
      lab.cleanup();
    }
  });

  it("no modifica GitHub mientras no haya aprobación humana", async () => {
    const lab = setup();
    try {
      const before = lab.gh.read().issues["42"].body;

      await refineIssue({
        issueNumber: 42,
        cwd: lab.repo.dir,
        env: lab.env,
        runAgent: lab.runner.runAgent,
      });

      const after = lab.gh.read();
      assert.equal(after.issues["42"].body, before, "el cuerpo de la issue no puede cambiar sin aprobación");
      assert.equal(after.editedIssues ?? undefined, undefined, "no debe registrarse ninguna edición");
      assert.deepEqual(after.prs ?? [], [], "no debe crearse ningún Pull Request");
    } finally {
      lab.cleanup();
    }
  });

  it("no crea ramas ni worktrees", async () => {
    const lab = setup();
    try {
      await refineIssue({
        issueNumber: 42,
        cwd: lab.repo.dir,
        env: lab.env,
        runAgent: lab.runner.runAgent,
      });

      assert.deepEqual(branches(lab.repo.dir), ["main"], "no debe aparecer ninguna rama nueva");
      assert.equal(worktrees(lab.repo.dir).length, 1, "no debe aparecer ningún worktree nuevo");
      const worktreeRoot = path.join(lab.home, "worktrees");
      const created = fs.existsSync(worktreeRoot) ? fs.readdirSync(worktreeRoot) : [];
      assert.deepEqual(created, [], "no debe crearse ningún directorio de worktree");
    } finally {
      lab.cleanup();
    }
  });

  it("no ejecuta los agentes de implementación", async () => {
    const lab = setup();
    try {
      await refineIssue({
        issueNumber: 42,
        cwd: lab.repo.dir,
        env: lab.env,
        runAgent: lab.runner.runAgent,
      });

      assert.ok(lab.runner.calls.length > 0, "debe llamarse al agente refinador");
      for (const call of lab.runner.calls) {
        assert.equal(call.agent, "fooday-refinador", `agente inesperado: ${call.agent}`);
      }
      for (const prohibido of [
        "fooday-explorador",
        "fooday-planificador",
        "fooday-constructor",
        "fooday-revisor",
      ]) {
        assert.equal(
          lab.runner.calls.some((call) => call.agent === prohibido),
          false,
          `no debe ejecutarse ${prohibido}`,
        );
      }
    } finally {
      lab.cleanup();
    }
  });

  it("no crea Pull Requests ni toca el repositorio", async () => {
    const lab = setup();
    try {
      const before = fs.readFileSync(path.join(lab.repo.dir, "README.md"), "utf8");
      const status = git(["status", "--porcelain"], lab.repo.dir).trim();

      await refineIssue({
        issueNumber: 42,
        cwd: lab.repo.dir,
        env: lab.env,
        runAgent: lab.runner.runAgent,
      });

      assert.deepEqual(lab.gh.read().prs ?? [], [], "no debe crearse ningún Pull Request");
      assert.equal(fs.readFileSync(path.join(lab.repo.dir, "README.md"), "utf8"), before);
      assert.equal(git(["status", "--porcelain"], lab.repo.dir).trim(), status, "el repositorio no puede cambiar");
    } finally {
      lab.cleanup();
    }
  });

  it("no actualiza GitHub sin una aprobación humana explícita", async () => {
    const lab = setup();
    try {
      const proposal = await refineIssue({
        issueNumber: 42,
        cwd: lab.repo.dir,
        env: lab.env,
        runAgent: lab.runner.runAgent,
      });

      const sinAprobacion = await applyRefinement({
        issueNumber: 42,
        body: proposal.proposal.body,
        cwd: lab.repo.dir,
        env: lab.env,
      });

      assert.equal(sinAprobacion.ok, false, "sin aprobación no se puede escribir");
      assert.equal(sinAprobacion.error, "approval-required");
      assert.equal(
        lab.gh.read().issues["42"].body,
        sampleIssue(42).body,
        "el cuerpo de la issue no puede cambiar sin aprobación"
      );

      // Un token de otro ámbito tampoco sirve.
      const tokenAjeno = grantApproval({ scope: "issue:99:body" });
      const conTokenAjeno = await applyRefinement({
        issueNumber: 42,
        body: proposal.proposal.body,
        cwd: lab.repo.dir,
        env: lab.env,
        approvalToken: tokenAjeno,
      });
      assert.equal(conTokenAjeno.ok, false, "un token de otro ámbito no autoriza");
      assert.equal(lab.gh.read().issues["42"].body, sampleIssue(42).body);
    } finally {
      lab.cleanup();
    }
  });

  it("aplica el cuerpo aprobado y sólo toca el cuerpo de la issue", async () => {
    const lab = setup();
    try {
      const proposal = await refineIssue({
        issueNumber: 42,
        cwd: lab.repo.dir,
        env: lab.env,
        runAgent: lab.runner.runAgent,
      });

      const applied = await applyRefinement({
        issueNumber: 42,
        body: proposal.proposal.body,
        cwd: lab.repo.dir,
        env: lab.env,
        approvalToken: grantApproval({ scope: "issue:42:body" }),
      });

      assert.equal(applied.ok, true, `debe aplicar la propuesta: ${applied.message ?? ""}`);
      const state = lab.gh.read();
      assert.equal(state.issues["42"].body, proposal.proposal.body, "el cuerpo debe ser el propuesto");
      assert.equal(state.issues["42"].title, "Añade el flujo de issues", "el título no puede cambiar");
      assert.deepEqual(state.issues["42"].labels, [{ name: "enhancement" }], "las etiquetas no pueden cambiar");
      assert.equal(state.issues["42"].state, "OPEN", "el estado no puede cambiar");
      assert.deepEqual(state.prs ?? [], [], "no debe crearse ningún Pull Request");
    } finally {
      lab.cleanup();
    }
  });

  it("funciona sin agente: borrador determinista, sin inventar", async () => {
    const lab = setup();
    try {
      const result = await refineIssue({ issueNumber: 42, cwd: lab.repo.dir, env: lab.env });

      assert.equal(result.ok, true);
      assert.equal(result.proposal.sections.length, SPEC_SECTIONS.length);
      assert.equal(
        result.proposal.sections.every((section) => section.source !== "agente"),
        true,
        "sin agente no puede haber secciones del agente",
      );
      assert.ok(
        result.proposal.body.includes("Pendiente"),
        "lo que no se sabe debe quedar marcado como pendiente",
      );
      assert.equal(result.validation.ok, true);
    } finally {
      lab.cleanup();
    }
  });
});
