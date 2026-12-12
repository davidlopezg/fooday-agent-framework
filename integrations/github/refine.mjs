/**
 * fooday-agent-framework · integraciones/github · refinamiento de issues.
 *
 * Segunda modalidad de trabajo, independiente del flujo de implementación.
 *
 *   issue → brief → análisis → propuesta → aprobación humana → issue
 *
 * Garantías del módulo (las mismas que exige el encargo):
 *
 *   · No crea ramas, ni worktrees, ni Pull Requests.
 *   · No ejecuta el constructor ni ningún agente que escriba.
 *   · No modifica ningún fichero del repositorio analizado.
 *   · No toca GitHub hasta que una persona aprueba el cuerpo propuesto.
 *   · No inventa: lo que no se sabe queda marcado como pendiente.
 *
 * El flujo de implementación (orchestrator.mjs) no se toca: las dos
 * modalidades comparten el cliente de GitHub y el ejecutor de agentes, y nada
 * más.
 */

import fs from "node:fs/promises";
import path from "node:path";

import { createAgentRunner } from "./agents.mjs";
import { issueStateDir, resolveConfig } from "./config.mjs";
import { createExec } from "./exec.mjs";
import { createGitHubClient } from "./gh-client.mjs";
import { buildIssueBrief } from "./issues.mjs";
import { analyzeIssue, readRepositoryContext } from "./refine-analysis.mjs";
import { buildRefineTask } from "./refine-briefs.mjs";
import { buildProposal, validateProposal } from "./refine-proposal.mjs";
import { redactText } from "./redact.mjs";
import { consumeApproval } from "../../tooling/approvals.mjs";

/** Agente que redacta la especificación. Es de sólo lectura. */
export const REFINE_AGENT = "fooday-refinador";

/**
 * Analiza una issue y devuelve una propuesta de especificación.
 *
 * No modifica nada: ni en GitHub ni en el repositorio. Devuelve el material
 * para que una persona revise y apruebe.
 *
 * @param {object} options
 * @param {number} options.issueNumber
 * @param {string} [options.cwd]
 * @param {string} [options.repoRoot]
 * @param {string} [options.base]
 * @param {object} [options.env]
 * @param {Function} [options.runAgent] ejecutor de agentes (`agents.mjs`)
 * @param {Function} [options.logger]
 * @returns {Promise<object>}
 */
export async function refineIssue({
  issueNumber,
  cwd,
  repoRoot,
  base,
  env = process.env,
  runAgent,
  logger = () => {},
} = {}) {
  const exec = createExec({ env });
  const workdir = cwd ?? process.cwd();
  const config = await resolveConfig({ exec, cwd: workdir, repoRoot, base, env });
  const gh = createGitHubClient({ exec, repo: config.repo });

  const auth = await gh.auth();
  if (!auth.ok) {
    return {
      ok: false,
      error: "auth",
      message: auth.message ?? auth.error ?? "gh no está autenticado.",
    };
  }

  logger({ phase: "issue", event: "read", detail: `issue #${issueNumber}` });
  const issueResult = await gh.issue(issueNumber);
  if (!issueResult.ok) {
    return {
      ok: false,
      error: "issue",
      message: issueResult.message ?? `No se pudo leer la issue #${issueNumber}.`,
    };
  }

  const brief = buildIssueBrief(issueResult.issue);
  logger({ phase: "analisis", event: "start", detail: "analizando la issue" });
  const analysis = analyzeIssue(brief);
  const repoContext = await readRepositoryContext(config.repoRoot);
  logger({
    phase: "analisis",
    event: "done",
    detail: `${analysis.pending} puntos pendientes, ${analysis.missingSections.length} secciones ausentes`,
  });

  let agentOutput = "";
  let agentError = null;
  if (runAgent) {
    logger({ phase: "refinador", event: "start", detail: REFINE_AGENT });
    const result = await runAgent({
      agent: REFINE_AGENT,
      task: buildRefineTask({ brief, analysis, repoContext }),
      cwd: config.repoRoot ?? workdir,
    });
    if (result?.ok) {
      agentOutput = redactText(String(result.output ?? ""));
    } else {
      agentError = result?.error ?? "agent-error";
      logger({ phase: "refinador", event: "fail", detail: agentError });
    }
  }

  const proposal = buildProposal({ brief, analysis, repoContext, agentOutput });
  const validation = validateProposal(proposal);
  const artifacts = await saveArtifacts({
    config,
    issueNumber,
    brief,
    analysis,
    repoContext,
    proposal,
    validation,
    agentError,
  });

  return {
    ok: true,
    issue: brief,
    brief,
    analysis,
    repoContext,
    proposal,
    validation,
    artifacts,
    agent: { ok: agentError === null, error: agentError, ran: Boolean(runAgent) },
  };
}

/**
 * Actualiza el cuerpo de la issue con la propuesta aprobada.
 *
 * Sólo se llama con una aprobación humana explícita: quien llama decide si
 * se aplica o no.
 *
 * @param {object} options
 * @param {number} options.issueNumber
 * @param {string} options.body cuerpo aprobado
 * @param {string} [options.cwd]
 * @param {object} [options.env]
 * @returns {Promise<object>}
 */
export async function applyRefinement({
  issueNumber,
  body,
  cwd,
  env = process.env,
  approvalToken,
} = {}) {
  const text = String(body ?? "").trim();
  if (!text) {
    return { ok: false, error: "empty", message: "No hay cuerpo propuesto que aplicar." };
  }

  // Actualizar GitHub exige una aprobación humana explícita y de un solo uso:
  // la emite quien confirma (la interfaz o el flag `--apply`) y se consume
  // aquí. Sin ese token, la escritura no llega a intentarse.
  const scope = `issue:${issueNumber}:body`;
  if (!consumeApproval({ scope, token: approvalToken })) {
    return {
      ok: false,
      error: "approval-required",
      message:
        `Actualizar la issue #${issueNumber} requiere una aprobación humana explícita ` +
        "(token de un solo uso).",
    };
  }

  const exec = createExec({ env });
  const workdir = cwd ?? process.cwd();
  const config = await resolveConfig({ exec, cwd: workdir, env });
  const gh = createGitHubClient({ exec, repo: config.repo });
  const result = await gh.updateIssueBody(issueNumber, text);
  if (!result.ok) {
    return {
      ok: false,
      error: result.error ?? "update",
      message: result.message ?? `No se pudo actualizar la issue #${issueNumber}.`,
    };
  }
  return { ok: true, issueNumber, repo: config.repo ?? null };
}

/**
 * Guarda los artefactos del refinamiento junto al estado de la issue.
 *
 * @returns {Promise<{dir: string, files: string[]}>}
 */
async function saveArtifacts({
  config,
  issueNumber,
  brief,
  analysis,
  repoContext,
  proposal,
  validation,
  agentError,
}) {
  const dir = path.join(issueStateDir(config, issueNumber), "refine");
  await fs.mkdir(dir, { recursive: true });

  const files = [];
  const analysisPath = path.join(dir, "analysis.json");
  await fs.writeFile(
    analysisPath,
    `${JSON.stringify({ issue: brief.number, analysis, repoContext, agentError }, null, 2)}\n`,
    { mode: 0o600 },
  );
  files.push(analysisPath);

  const proposalPath = path.join(dir, "proposal.md");
  await fs.writeFile(proposalPath, `${proposal.body}\n`, { mode: 0o600 });
  files.push(proposalPath);

  const jsonPath = path.join(dir, "proposal.json");
  await fs.writeFile(
    jsonPath,
    `${JSON.stringify(
      { issue: brief.number, sections: proposal.sections, pending: proposal.pending, validation },
      null,
      2,
    )}\n`,
    { mode: 0o600 },
  );
  files.push(jsonPath);

  return { dir, files };
}
