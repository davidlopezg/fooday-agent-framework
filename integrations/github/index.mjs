/**
 * fooday-agent-framework · integraciones/github · API pública.
 *
 * Punto de entrada único para usar la integración desde código. Todo lo que
 * se exporta aquí es estable; el resto de módulos son detalles de
 * implementación.
 *
 * Uso mínimo (desde un agente principal o desde otro programa):
 *
 *   import { runIssue } from "./integrations/github/index.mjs";
 *   const result = await runIssue({ issueNumber: 42, cwd: process.cwd() });
 *
 * Y la modalidad de refinamiento, que es independiente del flujo anterior:
 *
 *   import { refineIssue, applyRefinement } from "./integrations/github/index.mjs";
 *   const propuesta = await refineIssue({ issueNumber: 42, cwd: process.cwd() });
 *   // tras la aprobación humana:
 *   await applyRefinement({ issueNumber: 42, body: propuesta.proposal.body });
 *
 * La integración es OPCIONAL: el núcleo del framework (capacidades,
 * adaptadores, tooling) no la importa en ningún punto. Si no hay GitHub
 * configurado, el framework sigue funcionando igual.
 */

import { createAgentRunner } from "./agents.mjs";
import { resolveConfig } from "./config.mjs";
import { createExec } from "./exec.mjs";
import { createGitHubClient } from "./gh-client.mjs";
import { createOrchestrator, cleanupIntegrated } from "./orchestrator.mjs";
import { createStateStore } from "./state.mjs";
import { issueStateDir } from "./config.mjs";
import { applyRefinement, refineIssue, REFINE_AGENT } from "./refine.mjs";

export { createAgentRunner, PIPELINE } from "./agents.mjs";
export { resolveConfig, resolveRepoRoot, parseRepoSlug, issueStateDir } from "./config.mjs";
export { createExec, which } from "./exec.mjs";
export { createGitHubClient } from "./gh-client.mjs";
export { createOrchestrator, cleanupIntegrated, PHASES } from "./orchestrator.mjs";
export { createStateStore, initialState } from "./state.mjs";
export { buildIssueBrief, briefToMarkdown, extractAcceptanceCriteria, slugify } from "./issues.mjs";
export { buildPrBody, buildPrTitle } from "./pr.mjs";
export { branchNameFor, ensureBranch } from "./branches.mjs";
export { ensureWorktree, worktreePathFor } from "./worktrees.mjs";
export { redact, redactText, containsSecret } from "./redact.mjs";
export { refineIssue, applyRefinement, REFINE_AGENT } from "./refine.mjs";
export { analyzeIssue, readRepositoryContext } from "./refine-analysis.mjs";
export { buildProposal, validateProposal } from "./refine-proposal.mjs";
export { buildRefineTask } from "./refine-briefs.mjs";
export { diffLines, formatDiff } from "./refine-diff.mjs";
export { SPEC_SECTIONS, detectSections, matchSection } from "./refine-sections.mjs";

/**
 * Ejecuta el flujo completo de una issue de GitHub.
 *
 * @param {object} options
 * @param {number} options.issueNumber
 * @param {string} [options.cwd]         directorio del repositorio
 * @param {string} [options.repoRoot]
 * @param {string} [options.base]        rama base
 * @param {boolean} [options.resume]
 * @param {boolean} [options.skipTests]
 * @param {object} [options.env]
 * @param {Function} [options.runAgent]  ejecutor de agentes (inyectable)
 * @param {Function} [options.logger]
 */
export async function runIssue({
  issueNumber,
  cwd = process.cwd(),
  repoRoot,
  base,
  resume = false,
  skipTests = false,
  env = process.env,
  runAgent = null,
  logger = () => {},
} = {}) {
  const exec = createExec({ env });
  const config = await resolveConfig({ exec, repoRoot, cwd, base, env });
  const gh = createGitHubClient({ exec, repo: config.repo });
  const store = createStateStore({ dir: issueStateDir(config, issueNumber) });
  // El ejecutor de agentes es inyectable: por defecto el de Pi en modo RPC,
  // pero los tests (y cualquier integración) pueden pasar el suyo.
  const agentRunner = runAgent
    ? { runAgent }
    : createAgentRunner({
        piBin: config.piBin,
        agentDir: config.agentDir,
        subagentsDir: config.subagentsDir,
        model: config.model,
        timeoutMs: config.timeoutMs,
        env,
      });
  const orchestrator = createOrchestrator({ exec, config, gh, store, runAgent: agentRunner.runAgent, logger });
  return orchestrator.run({ issueNumber, resume, skipTests });
}

/**
 * Limpia la rama y el worktree de una issue cuyo Pull Request consta como
 * fusionado. Si el PR no está fusionado, no se toca nada.
 */
export async function cleanupIssue({ issueNumber, cwd = process.cwd(), env = process.env } = {}) {
  const exec = createExec({ env });
  const config = await resolveConfig({ exec, cwd, env });
  const gh = createGitHubClient({ exec, repo: config.repo });
  const store = createStateStore({ dir: issueStateDir(config, issueNumber) });
  const state = store.load();
  if (!state) return { ok: false, error: "no-state", message: "No hay ejecución registrada." };
  return cleanupIntegrated({ exec, gh, config, store, state });
}
