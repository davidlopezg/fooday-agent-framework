/**
 * fooday-agent-framework · integraciones/github · orquestador.
 *
 * Máquina de fases que lleva una issue desde GitHub hasta un Pull Request
 * listo para revisión humana:
 *
 *   preflight → issue → branch → worktree → exploracion → plan →
 *   implementacion → tests → revision → pr → finalize
 *
 * Propiedades que el diseño garantiza:
 *
 *   · Una issue = una rama = un Pull Request. Todos los agentes trabajan
 *     sobre la misma rama y el mismo worktree.
 *   · Nada se sobrescribe: si el worktree ya existe con cambios, se
 *     reutiliza; si una fase ya se completó, su artefacto se reaprovecha.
 *   · Nada se fusiona. El orquestador no tiene ninguna función de merge y
 *     el Pull Request se entrega "listo para revisión humana".
 *   · Nada se borra sin garantías: una rama con trabajo sin integrar no se
 *     elimina nunca de forma automática.
 *   · Todo queda registrado: estado + bitácora por ejecución.
 */

import fs from "node:fs";
import path from "node:path";

import { branchNameFor, baseStatus, deleteRemoteBranch, ensureBranch } from "./branches.mjs";
import { constructorBrief, explorerBrief, plannerBrief, reviewerBrief } from "./briefs.mjs";
import { buildIssueBrief } from "./issues.mjs";
import { buildPrBody, buildPrTitle } from "./pr.mjs";
import { ensureWorktree, removeWorktree, worktreePathFor, worktreeStatus } from "./worktrees.mjs";
import { redactText, looksLikeSecretFile } from "./redact.mjs";

/** Fases del flujo, en orden. */
export const PHASES = [
  "preflight",
  "issue",
  "branch",
  "worktree",
  "exploracion",
  "plan",
  "implementacion",
  "tests",
  "revision",
  "pr",
  "finalize",
];

/** Fases que ejecutan un agente del equipo. */
const AGENT_PHASES = {
  exploracion: "fooday-explorador",
  plan: "fooday-planificador",
  implementacion: "fooday-constructor",
  revision: "fooday-revisor",
};

/**
 * Crea el orquestador.
 *
 * @param {object} options
 * @param {object} options.exec    ejecutor de procesos
 * @param {object} options.config  configuración resuelta (config.mjs)
 * @param {object} options.gh      cliente de GitHub (gh-client.mjs)
 * @param {object} options.store   almacén de estado (state.mjs)
 * @param {Function} options.runAgent ejecutor de agentes (agents.mjs)
 * @param {Function} [options.logger]  callback de progreso: (evento) => void
 */
export function createOrchestrator({ exec, config, gh, store, runAgent, logger = () => {} }) {
  /**
   * Ejecuta (o reanuda) el flujo completo de una issue.
   *
   * @param {object} options
   * @param {number} options.issueNumber
   * @param {boolean} [options.resume]
   * @param {boolean} [options.skipTests]
   */
  async function run({ issueNumber, resume = false, skipTests = false } = {}) {
    const lock = store.acquireLock();
    if (!lock.ok) {
      return failure(`La issue #${issueNumber} ya tiene una ejecución en curso (pid ${lock.holder?.pid}).`, {
        error: "locked",
        holder: lock.holder,
      });
    }

    let state = store.load();
    const resuming = Boolean(state && state.status !== "completed");
    if (resuming) {
      logger({ phase: "preflight", event: "resume", detail: `reanudando desde "${state.phase ?? "inicio"}"` });
    }
    state = state ?? emptyState(config, issueNumber);
    state.status = "running";
    state.issue = issueNumber;
    store.save(state);

    const result = { phases: [], warnings: [], blocked: false, ok: false };

    try {
      for (const phase of PHASES) {
        if (phase !== "finalize" && state.completed.includes(phase) && resuming) {
          logger({ phase, event: "skip", detail: "ya completada" });
          result.phases.push({ phase, status: "skipped", detail: "fase ya completada (ejecución reanudada)" });
          continue;
        }
        logger({ phase, event: "start" });
        state.phase = phase;
        store.record(state, { phase, event: "start" });
        store.save(state);

        const outcome = await runPhase(phase, { state, issueNumber, skipTests, result });
        result.phases.push({ phase, ...outcome });

        if (outcome.ok === false) {
          state.status = outcome.blocked ? "blocked" : "failed";
          store.record(state, { phase, event: "fail", detail: outcome.message ?? outcome.error ?? null });
          store.save(state);
          return { ...failure(outcome.message ?? `La fase "${phase}" falló.`, { error: outcome.error ?? "failed" }), ...result, state };
        }

        state.completed = [...new Set([...(state.completed ?? []), phase])];
        store.record(state, { phase, event: "done" });
        store.save(state);
      }

      state.status = result.blocked ? "blocked" : "completed";
      store.record(state, { phase: "finalize", event: "done" });
      store.save(state);
      store.cleanupTemp();

      return { ...result, ok: !result.blocked, state, summary: buildSummary(state, result) };
    } catch (error) {
      state.status = "failed";
      store.record(state, { phase: state.phase, event: "error", detail: redactText(String(error?.message ?? error)) });
      store.save(state);
      return { ...failure(redactText(String(error?.message ?? error)), { error: "exception" }), ...result, state };
    } finally {
      store.releaseLock();
    }
  }

  /** Ejecuta una fase. */
  async function runPhase(phase, { state, issueNumber, skipTests, result }) {
    switch (phase) {
      case "preflight":
        return preflight(state);
      case "issue":
        return loadIssue(state, issueNumber);
      case "branch":
        return prepareBranch(state);
      case "worktree":
        return prepareWorktree(state);
      case "exploracion":
      case "plan":
      case "implementacion":
      case "revision":
        return runAgentPhase(phase, state);
      case "tests":
        return runTests(state, { skipTests });
      case "pr":
        return preparePullRequest(state, result);
      case "finalize":
        return { ok: true, status: "done" };
      default:
        return { ok: false, error: "unknown-phase", message: `Fase desconocida: ${phase}` };
    }
  }

  /** Comprobaciones previas: repositorio, autenticación y permisos. */
  async function preflight(state) {
    if (!config.repoRoot) {
      return { ok: false, error: "no-repo", message: "No hay un repositorio git en el directorio actual." };
    }
    if (config.disabled) {
      return { ok: false, error: "disabled", message: "La integración de GitHub está desactivada (FOODAY_GITHUB_DISABLE=1)." };
    }
    const auth = await gh.auth();
    if (!auth.ok) {
      return {
        ok: false,
        error: "auth",
        message: `GitHub no está autenticado: ${auth.message ?? "ejecuta `gh auth login`"}`,
      };
    }
    state.authAccount = auth.account ?? null;
    state.repo = config.repo ?? state.repo;
    return { ok: true, status: "done", detail: `autenticado como ${auth.account ?? "cuenta desconocida"}` };
  }

  /** Lee la issue y construye el brief. */
  async function loadIssue(state, issueNumber) {
    const res = await gh.issue(issueNumber);
    if (!res.ok) {
      return {
        ok: false,
        error: res.error === "not-found" ? "issue-not-found" : (res.error ?? "failed"),
        message: res.message ?? `No se pudo leer la issue #${issueNumber}.`,
      };
    }
    const brief = buildIssueBrief(res.issue);
    state.artifacts.brief = brief;
    state.issueTitle = brief.title;
    state.repo = config.repo ?? state.repo;
    store.save(state);
    return { ok: true, status: "done", detail: `issue #${brief.number}: ${brief.title}` };
  }

  /** Prepara (o reutiliza) la rama de la issue. */
  async function prepareBranch(state) {
    const brief = state.artifacts.brief;
    let extraLabels = [];
    try {
      const labels = await gh.labels();
      if (labels.ok) extraLabels = labels.labels;
    } catch {
      /* las etiquetas del repo son opcionales */
    }
    const branch = branchNameFor({ issue: { ...brief, number: brief.number }, extraLabels });
    const base = state.base ?? config.base;
    const res = await ensureBranch({ exec, repoRoot: config.repoRoot, branch, base });
    if (!res.ok) {
      return { ok: false, error: res.error ?? "failed", message: res.message ?? "No se pudo preparar la rama." };
    }
    state.branch = branch;
    state.base = base;
    const baseInfo = await baseStatus(exec, config.repoRoot, base);
    state.baseStatus = baseInfo;
    if (baseInfo.remoteAhead) {
      return {
        ok: true,
        status: "done",
        detail: `rama ${branch} (${res.created ? "creada" : "reutilizada"}) · la rama base ${base} ha avanzado: revisa antes de fusionar`,
      };
    }
    return { ok: true, status: "done", detail: `rama ${branch} (${res.created ? "creada" : "reutilizada"})` };
  }

  /** Prepara (o reutiliza) el worktree de la issue. */
  async function prepareWorktree(state) {
    const brief = state.artifacts.brief;
    const worktreePath = worktreePathFor(config, brief.number);
    const res = await ensureWorktree({
      exec,
      repoRoot: config.repoRoot,
      worktreePath,
      branch: state.branch,
      base: state.base ?? config.base,
    });
    if (!res.ok) {
      return { ok: false, error: res.error ?? "failed", message: res.message ?? "No se pudo preparar el worktree." };
    }
    state.worktree = res.path;
    store.save(state);
    return {
      ok: true,
      status: "done",
      detail: `worktree ${res.path} (${res.created ? "creado" : "reutilizado"})`,
    };
  }

  /** Ejecuta un agente del equipo y guarda su informe. */
  async function runAgentPhase(phase, state) {
    const agent = AGENT_PHASES[phase];
    const brief = state.artifacts.brief;
    const task = buildTask(phase, { brief, state });
    const res = await runAgent({ agent, task, cwd: state.worktree });
    if (!res.ok) {
      return {
        ok: false,
        error: res.error ?? "agent-error",
        message:
          res.error === "unknown-agent"
            ? `El host no conoce el agente "${agent}". Comprueba que el paquete fooday-agent-framework está instalado en Pi.`
            : `El agente "${agent}" no terminó correctamente (${res.error ?? "error"}).`,
      };
    }
    state.artifacts[phase] = redactText(res.output ?? "");
    store.save(state);
    return { ok: true, status: "done", detail: `${agent} informado (${(res.output ?? "").length} caracteres)` };
  }

  /** Ejecuta la batería de pruebas del repositorio en el worktree. */
  async function runTests(state, { skipTests }) {
    if (skipTests) {
      state.tests = { command: null, ok: null, skipped: true };
      return { ok: true, status: "done", detail: "pruebas omitidas (--skip-tests)" };
    }
    const detected = await detectTestCommand(exec, state.worktree);
    if (!detected) {
      state.tests = { command: null, ok: null, skipped: true, reason: "sin comando de pruebas" };
      return { ok: true, status: "done", detail: "el repositorio no define un comando de pruebas" };
    }
    const res = await exec.run(detected.command, detected.args, {
      cwd: state.worktree,
      timeoutMs: config.timeoutMs,
      env: { CI: "1" },
      allowFail: true,
    });
    const output = redactText(`${res.stdout}\n${res.stderr}`.trim());
    state.tests = { command: detected.command, args: detected.args, ok: res.ok === true, output: output.slice(-4000) };
    store.save(state);
    return {
      ok: true,
      status: res.ok ? "done" : "failed",
      detail: `pruebas: ${res.ok ? "pass" : "FAIL"} (${detected.command})`,
      testsOk: res.ok === true,
    };
  }

  /** Crea o actualiza el Pull Request si la puerta de calidad se abre. */
  async function preparePullRequest(state, result) {
    const brief = state.artifacts.brief;
    const review = state.artifacts.revision ?? "";
    const blocking = hasBlockingFindings(review);
    const testsFailed = state.tests && state.tests.ok === false;
    const constructorFailed = hasFailedVerification(state.artifacts.implementacion ?? "");

    if (blocking || testsFailed || constructorFailed) {
      result.blocked = true;
      const reasons = [];
      if (blocking) reasons.push("el revisor ha detectado hallazgos bloqueantes");
      if (testsFailed) reasons.push("las pruebas han fallado");
      if (constructorFailed) reasons.push("el constructor no pudo verificar los criterios de aceptación");
      return {
        ok: false,
        blocked: true,
        error: "blocked",
        message: `No se crea el Pull Request: ${reasons.join("; ")}.`,
      };
    }

    // Publicar la rama es paso previo e inseparable de "abrir un Pull
    // Request": el constructor nunca publica, pero un PR necesita commits en
    // el remoto. El orquestador (el "padre" del equipo) es quien autoriza
    // esta publicación. Fusionar sigue estando fuera de su alcance.
    const published = await publishBranch({ exec, state });
    if (!published.ok) {
      return {
        ok: false,
        error: published.error ?? "failed",
        message: published.message ?? "No se pudo publicar la rama de trabajo.",
      };
    }

    const title = buildPrTitle(brief);
    const body = buildPrBody({
      brief,
      plan: state.artifacts.plan,
      changes: state.artifacts.implementacion,
      review,
      tests: state.tests?.command ? state.tests : null,
      limitations: collectLimitations(state),
      risks: collectRisks(state),
    });

    const existing = await gh.prsForBranch(state.branch);
    if (existing.ok && existing.prs.length > 0) {
      const pr = existing.prs[0];
      const res = await gh.updatePR(pr.number, { title, body });
      if (!res.ok) {
        return { ok: false, error: res.error ?? "failed", message: res.message ?? "No se pudo actualizar el Pull Request." };
      }
      state.pr = { number: pr.number, url: pr.url, created: false, updated: true };
      store.save(state);
      return { ok: true, status: "done", detail: `Pull Request #${pr.number} actualizado: ${pr.url}` };
    }

    const res = await gh.createPR({ branch: state.branch, base: state.base ?? config.base, title, body });
    if (!res.ok) {
      return { ok: false, error: res.error ?? "failed", message: res.message ?? "No se pudo crear el Pull Request." };
    }
    const number = /\/pull\/(\d+)/.exec(res.url ?? "")?.[1];
    state.pr = { number: number ? Number(number) : null, url: res.url, created: true };
    store.save(state);
    return { ok: true, status: "done", detail: `Pull Request creado: ${res.url}` };
  }

  return { run, cleanupIntegrated };
}

/** Estado vacío para una ejecución nueva. */
function emptyState(config, issueNumber) {
  const now = new Date().toISOString();
  return {
    version: 1,
    repo: config.repo ?? null,
    issue: issueNumber,
    issueTitle: null,
    branch: null,
    worktree: null,
    base: config.base ?? "main",
    status: "running",
    phase: null,
    completed: [],
    artifacts: {},
    pr: null,
    tests: null,
    startedAt: now,
    updatedAt: now,
    history: [],
  };
}

/**
 * Ficheros pendientes de commit que parecen contener credenciales.
 *
 * Se usa `git status --porcelain` (sin `-uall`) para no bajar el listado de
 * ficheros sin seguimiento: sólo se miran los nombres, nunca su contenido.
 *
 * @returns {Promise<string[]>}
 */
async function pendingSecretFiles(exec, cwd) {
  const res = await exec.run("git", ["status", "--porcelain"], { cwd, allowFail: true });
  if (!res.ok) return [];
  const paths = res.stdout
    .split("\n")
    .map((line) => line.slice(3).trim())
    .filter(Boolean)
    .map((entry) => {
      const arrow = entry.indexOf(" -> ");
      return arrow >= 0 ? entry.slice(arrow + 4).trim() : entry;
    });
  return paths.filter((entry) => looksLikeSecretFile(entry));
}

/**
 * Publica la rama de trabajo: crea un commit con los cambios pendientes y
 * la sube al remoto. Sólo ocurre cuando se va a abrir (o actualizar) un
 * Pull Request; nunca hay fusión.
 *
 * @returns {Promise<{ok: boolean, commit?: string|null, pushed?: boolean, error?: string, message?: string}>}
 */
export async function publishBranch({ exec, state, title }) {
  const worktree = state.worktree;
  if (!worktree) {
    return { ok: false, error: "no-worktree", message: "No hay worktree donde publicar." };
  }
  const status = await worktreeStatus(exec, worktree);
  let commit = null;
  if (status.dirty) {
    // Guardia: si el constructor ha dejado ficheros que parecen credenciales
    // (.env, claves privadas, credenciales), no se commitean ni se suben.
    const suspects = await pendingSecretFiles(exec, worktree);
    if (suspects.length > 0) {
      return {
        ok: false,
        error: "secrets",
        message:
          `No se publica la rama: hay ficheros que parecen credenciales (${suspects.join(", ")}). ` +
          "Revísalos, retíralos del worktree y vuelve a lanzar el flujo.",
      };
    }
    const add = await exec.run("git", ["add", "-A"], { cwd: worktree, allowFail: true });
    if (!add.ok) {
      return { ok: false, error: "failed", message: `git add falló: ${add.stderr.trim()}` };
    }
    const message = `feat: #${state.issue} ${title ?? state.issueTitle ?? ""}`.trim();
    const commitRes = await exec.run("git", ["commit", "-m", message], { cwd: worktree, allowFail: true });
    if (!commitRes.ok) {
      return { ok: false, error: "failed", message: `git commit falló: ${commitRes.stderr.trim()}` };
    }
    const sha = await exec.run("git", ["rev-parse", "HEAD"], { cwd: worktree, allowFail: true });
    commit = sha.ok ? sha.stdout.trim() : null;
    state.commit = commit;
  }
  const push = await exec.run("git", ["push", "-u", "origin", state.branch], { cwd: worktree, allowFail: true });
  if (!push.ok) {
    return {
      ok: false,
      error: push.error ?? "failed",
      message: `No se pudo publicar la rama "${state.branch}": ${push.stderr.trim()}`,
    };
  }
  state.published = true;
  return { ok: true, commit, pushed: true };
}

/** Error de flujo. */
function failure(message, extra = {}) {
  return { ok: false, error: extra.error ?? "failed", message, ...extra };
}

/** Construye el brief (task) de cada fase. */
function buildTask(phase, { brief, state }) {
  switch (phase) {
    case "exploracion":
      return explorerBrief({ brief, worktreePath: state.worktree });
    case "plan":
      return plannerBrief({ brief, exploration: state.artifacts.exploracion, worktreePath: state.worktree });
    case "implementacion":
      return constructorBrief({
        brief,
        plan: state.artifacts.plan,
        exploration: state.artifacts.exploracion,
        worktreePath: state.worktree,
      });
    case "revision":
      return reviewerBrief({
        brief,
        plan: state.artifacts.plan,
        changes: state.artifacts.implementacion,
        diffSummary: state.artifacts.diffSummary ?? "",
        worktreePath: state.worktree,
      });
    default:
      return "";
  }
}

/**
 * ¿El informe del revisor contiene hallazgos bloqueantes?
 * Se ignoran las menciones explícitas de ausencia de bloqueos.
 */
export function hasBlockingFindings(review) {
  const text = String(review ?? "");
  if (!text.trim()) return true; // sin informe no se abre la puerta
  if (/(sin|no hay|ning[uú]n|no se detectan?)\s+(hallazgos\s+)?(bloqueantes?|blockers?|cr[ií]ticos?|cr[ií]ticos bloqueantes)/i.test(text)) {
    return false;
  }
  return /bloqueante|blocker|cr[ií]tico|critical|severity\s*[:=]\s*(blocker|critical)/i.test(text);
}

/**
 * ¿El constructor reportó una verificación fallida?
 */
export function hasFailedVerification(changes) {
  const text = String(changes ?? "");
  if (!text.trim()) return false;
  const section = /(?:verificaci[oó]n|verificacion|tests|pruebas)[\s\S]*$/i.exec(text)?.[0] ?? text;
  const failed = /(?:^|\s)(FAIL|FAILED|ERROR|ERRORS|fall[oó]|fallad[oa]s?|no pasa|red)\b/i.test(section);
  const passed = /(?:^|\s)(PASS|passed|ok|pass\b)/i.test(section);
  return failed && !passed;
}

/** Limitaciones conocidas a partir de los artefactos. */
function collectLimitations(state) {
  const items = [];
  if (state.tests?.skipped) {
    items.push(state.tests.reason ? `No se ejecutaron pruebas: ${state.tests.reason}.` : "No se ejecutaron pruebas automáticas.");
  }
  if (state.baseStatus?.remoteAhead) {
    items.push(`La rama base "${state.base}" avanzó durante el trabajo: conviene revisarlo antes de fusionar.`);
  }
  return items;
}

/** Riesgos pendientes a partir de la revisión. */
function collectRisks(state) {
  const review = String(state.artifacts.revision ?? "");
  const negation =
    /(no hay|ning[uú]n|sin|ninguna|nadie)\s+(hallazgos\s+|problemas\s+)?(bloqueantes?|blockers?|cr[ií]ticos?)/i;
  const risks = [];
  for (const line of review.split(/\r?\n/)) {
    for (const sentence of line.split(/(?<=[.;:])\s+/)) {
      const text = sentence.trim();
      if (!text) continue;
      if (!/\b(alta|media|baja|blocker|bloqueante)\b/i.test(text)) continue;
      if (negation.test(text)) continue;
      if (!risks.includes(text)) risks.push(text);
    }
  }
  return risks.slice(0, 10);
}

/**
 * Detecta el comando de pruebas del repositorio (worktree).
 * @returns {Promise<{command: string, args: string[]}|null>}
 */
export async function detectTestCommand(exec, worktreePath) {
  const packageJson = path.join(worktreePath, "package.json");
  if (!fs.existsSync(packageJson)) return null;
  let pkg;
  try {
    pkg = JSON.parse(fs.readFileSync(packageJson, "utf8"));
  } catch {
    return null;
  }
  const script = pkg?.scripts?.test;
  if (typeof script !== "string" || script.trim().length === 0) return null;

  const manager = detectPackageManager(worktreePath);
  if (!manager) return null;
  return { command: manager, args: ["test"] };
}

/** Gestor de paquetes según el lockfile. */
export function detectPackageManager(worktreePath) {
  const candidates = [
    ["pnpm-lock.yaml", "pnpm"],
    ["yarn.lock", "yarn"],
    ["package-lock.json", "npm"],
    ["bun.lockb", "bun"],
  ];
  for (const [file, manager] of candidates) {
    if (fs.existsSync(path.join(worktreePath, file))) return manager;
  }
  return "npm";
}

/**
 * Limpieza tras la integración: sólo si el Pull Request consta como
 * fusionado. Si el PR está cerrado sin merge, o abierto, se conserva todo.
 */
export async function cleanupIntegrated({ exec, gh, config, store, state }) {
  if (!state?.pr?.number) {
    return { ok: false, error: "no-pr", message: "No hay Pull Request registrado para esta issue." };
  }
  const res = await gh.pr(state.pr.number);
  if (!res.ok) {
    return { ok: false, error: res.error ?? "failed", message: res.message ?? "No se pudo leer el Pull Request." };
  }
  const pr = res.pr;
  if (pr.state !== "MERGED") {
    const reason =
      pr.state === "CLOSED"
        ? "El Pull Request se cerró sin fusionar: se conservan la rama y el worktree por si hay trabajo recuperable."
        : "El Pull Request sigue abierto: no se limpia nada.";
    return { ok: false, error: "not-merged", message: reason, pr };
  }

  const actions = [];
  if (state.worktree) {
    const status = await worktreeStatus(exec, state.worktree);
    const removal = await removeWorktree({ exec, repoRoot: config.repoRoot, worktreePath: state.worktree });
    if (removal.ok) {
      actions.push(`worktree eliminado: ${state.worktree}`);
    } else {
      actions.push(`worktree conservado (${removal.reason}): ${state.worktree}`);
    }
    void status;
  }
  if (state.branch) {
    const protectedBranch = await gh.branchProtected(state.branch);
    if (protectedBranch.ok && protectedBranch.protected) {
      actions.push(`rama remota conservada (protegida): ${state.branch}`);
    } else {
      const res2 = await deleteRemoteBranch({ exec, repoRoot: config.repoRoot, branch: state.branch });
      actions.push(
        res2.ok ? `rama remota eliminada: ${state.branch}` : `rama remota conservada (error: ${res2.message ?? res2.error})`,
      );
    }
  }
  store?.record(state, { phase: "cleanup", event: "done", detail: actions.join(" · ") });
  store?.save(state);
  store?.cleanupTemp();
  return { ok: true, pr, actions };
}

/** Resumen final en texto. */
export function buildSummary(state, result) {
  const lines = [];
  lines.push(`Issue #${state.issue}: ${state.issueTitle ?? ""}`.trim());
  lines.push(`Rama: ${state.branch ?? "(ninguna)"}`);
  lines.push(`Worktree: ${state.worktree ?? "(ninguno)"}`);
  lines.push(`Base: ${state.base ?? "?"}`);
  if (state.tests) {
    lines.push(
      `Pruebas: ${state.tests.skipped ? state.tests.reason ?? "omitidas" : state.tests.ok ? "pass" : "FAIL"}`,
    );
  }
  if (state.pr) {
    lines.push(`Pull Request: ${state.pr.url ?? `#${state.pr.number}`} (${state.pr.created ? "creado" : "actualizado"})`);
  }
  if (result?.blocked) {
    lines.push("Estado: BLOQUEADO — no se presenta el trabajo como terminado.");
  } else {
    lines.push("Estado: listo para revisión humana (el merge requiere autorización).");
  }
  for (const warning of result?.warnings ?? []) lines.push(`Aviso: ${warning}`);
  return lines.join("\n");
}
