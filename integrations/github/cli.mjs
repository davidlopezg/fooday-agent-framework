#!/usr/bin/env node
/**
 * fooday-agent-framework · integraciones/github · interfaz de línea de comandos.
 *
 *   node integrations/github/cli.mjs issue 42
 *   node integrations/github/cli.mjs issue 42 --resume
 *   node integrations/github/cli.mjs status 42
 *   node integrations/github/cli.mjs cleanup 42
 *   node integrations/github/cli.mjs doctor
 *
 * Y la modalidad de refinamiento, que es independiente del flujo anterior:
 *
 *   node integrations/github/cli.mjs issue-refine 42          # propuesta (no escribe en GitHub)
 *   node integrations/github/cli.mjs issue-refine 42 --apply  # aplica la propuesta guardada
 *   node integrations/github/cli.mjs issue-refine 42 --no-agent # borrador determinista
 *
 * Es la misma lógica que usa el comando `/fooday-issue` de Pi: la CLI no
 * duplica nada, llama al orquestador.
 *
 * Códigos de salida: 0 correcto · 1 error · 2 trabajo bloqueado (no hay PR).
 */

import process from "node:process";
import fs from "node:fs/promises";
import path from "node:path";

import { createAgentRunner } from "./agents.mjs";
import { resolveConfig } from "./config.mjs";
import { createExec } from "./exec.mjs";
import { createGitHubClient } from "./gh-client.mjs";
import { createOrchestrator, cleanupIntegrated } from "./orchestrator.mjs";
import { issueStateDir } from "./config.mjs";
import { createStateStore } from "./state.mjs";
import { which } from "./exec.mjs";
import { applyRefinement, refineIssue } from "./refine.mjs";

/** Analiza los argumentos de la CLI. Acepta un array o una cadena. */
export function parseArgs(argv) {
  const args = Array.isArray(argv)
    ? [...argv]
    : String(argv ?? "")
        .split(/\s+/)
        .filter(Boolean);
  const flags = {};
  const positional = [];
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg.startsWith("--")) {
      const [name, inline] = arg.slice(2).split("=");
      if (inline !== undefined) {
        flags[name] = inline;
      } else if (["repo-root", "base", "model", "timeout"].includes(name)) {
        index += 1;
        flags[name] = args[index];
      } else {
        flags[name] = true;
      }
      continue;
    }
    positional.push(arg);
  }
  return { flags, positional };
}

/** Número de issue válido. */
export function parseIssueNumber(value) {
  const text = String(value ?? "").trim();
  if (!/^\d+$/.test(text)) return null;
  const number = Number(text);
  return Number.isInteger(number) && number > 0 ? number : null;
}

/** Punto de entrada. */
export async function main(argv = process.argv.slice(2), { env = process.env, cwd = process.cwd() } = {}) {
  const { flags, positional } = parseArgs(argv);
  const command = positional[0] ?? "issue";
  const json = Boolean(flags.json);

  const exec = createExec({ env });
  const config = await resolveConfig({
    exec,
    repoRoot: flags["repo-root"] ?? undefined,
    cwd: flags["repo-root"] ?? cwd,
    base: flags.base ?? undefined,
    env,
  });

  if (command === "doctor") return doctor({ exec, config, json });
  if (command === "status") return status({ config, positional, json });
  if (command === "cleanup") return cleanup({ exec, config, positional, flags, json });
  if (command === "issue-refine") return issueRefine({ config, positional, flags, json, env });
  if (command !== "issue") {
    print(json, { ok: false, error: "unknown-command", message: `Comando desconocido: ${command}` }, "Uso: issue | issue-refine | status | cleanup | doctor");
    return 1;
  }

  const issueNumber = parseIssueNumber(positional[1]);
  if (!issueNumber) {
    print(
      json,
      { ok: false, error: "invalid-issue", message: `Número de issue inválido: "${positional[1] ?? ""}"` },
      "Número de issue inválido. Uso: fooday-issue <número>",
    );
    return 1;
  }

  const gh = createGitHubClient({ exec, repo: config.repo });
  const store = createStateStore({ dir: issueStateDir(config, issueNumber) });
  const runAgent = createAgentRunner({
    piBin: flags["pi-bin"] ?? config.piBin,
    agentDir: config.agentDir,
    subagentsDir: config.subagentsDir,
    model: flags.model ?? config.model,
    timeoutMs: config.timeoutMs,
    env,
  });
  const orchestrator = createOrchestrator({
    exec,
    config,
    gh,
    store,
    runAgent,
    logger: ({ phase, event, detail }) => {
      if (json) return;
      const label = { start: "▶", done: "✓", fail: "✗", skip: "·", resume: "↻" }[event] ?? "·";
      process.stderr.write(`${label} ${phase}${detail ? ` · ${detail}` : ""}\n`);
    },
  });

  const result = await orchestrator.run({
    issueNumber,
    resume: Boolean(flags.resume),
    skipTests: Boolean(flags["skip-tests"]),
  });

  print(
    json,
    {
      ok: result.ok,
      blocked: Boolean(result.blocked),
      error: result.error ?? null,
      message: result.message ?? null,
      issue: issueNumber,
      branch: result.state?.branch ?? null,
      worktree: result.state?.worktree ?? null,
      pr: result.state?.pr ?? null,
      tests: result.state?.tests ?? null,
      phases: result.phases ?? [],
      summary: result.summary ?? null,
    },
    result.summary ?? result.message ?? "Flujo terminado.",
  );

  if (!result.ok) return result.blocked ? 2 : 1;
  return 0;
}

/** `doctor`: comprobaciones previas sin ejecutar nada. */
async function doctor({ exec, config, json }) {
  const gh = createGitHubClient({ exec, repo: config.repo });
  const auth = await gh.auth();
  const report = {
    ok: auth.ok,
    repoRoot: config.repoRoot,
    repo: config.repo,
    base: config.base,
    stateRoot: config.stateRoot,
    worktreeRoot: config.worktreeRoot,
    model: config.model,
    binaries: {
      git: Boolean(which("git", process.env)),
      gh: Boolean(which("gh", process.env)),
      pi: Boolean(which(config.piBin, process.env)),
    },
    auth: { ok: auth.ok, account: auth.account ?? null, message: auth.message ?? null },
  };
  print(json, report, formatDoctor(report));
  return report.ok ? 0 : 1;
}

/** `status`: estado y bitácora de una ejecución. */
async function status({ config, positional, json }) {
  const issueNumber = parseIssueNumber(positional[1]);
  if (!issueNumber) {
    print(json, { ok: false, error: "invalid-issue", message: "Número de issue inválido" }, "Número de issue inválido.");
    return 1;
  }
  const store = createStateStore({ dir: issueStateDir(config, issueNumber) });
  const state = store.load();
  const report = { ok: Boolean(state), state, journal: store.journal() };
  const text = state
    ? [
        `Issue #${state.issue}: ${state.issueTitle ?? ""}`.trim(),
        `Estado: ${state.status}${state.phase ? ` (fase: ${state.phase})` : ""}`,
        `Rama: ${state.branch ?? "-"}`,
        `Worktree: ${state.worktree ?? "-"}`,
        `PR: ${state.pr?.url ?? "-"}`,
        `Pruebas: ${state.tests ? (state.tests.skipped ? state.tests.reason ?? "omitidas" : state.tests.ok ? "pass" : "FAIL") : "-"}`,
      ].join("\n")
    : `No hay ejecución registrada para la issue #${issueNumber}.`;
  print(json, report, text);
  return state ? 0 : 1;
}

/** `cleanup`: limpieza de una issue ya fusionada. */
async function cleanup({ exec, config, positional, flags, json }) {
  const issueNumber = parseIssueNumber(positional[1]);
  if (!issueNumber) {
    print(json, { ok: false, error: "invalid-issue", message: "Número de issue inválido" }, "Número de issue inválido.");
    return 1;
  }
  const store = createStateStore({ dir: issueStateDir(config, issueNumber) });
  const state = store.load();
  if (!state) {
    print(json, { ok: false, error: "no-state", message: `No hay ejecución registrada para la issue #${issueNumber}.` }, "No hay ejecución registrada.");
    return 1;
  }
  const gh = createGitHubClient({ exec, repo: config.repo });
  const result = await cleanupIntegrated({ exec, gh, config, store, state });
  print(
    json,
    { ok: result.ok, error: result.error ?? null, message: result.message ?? null, actions: result.actions ?? [] },
    result.ok ? (result.actions ?? []).join("\n") : (result.message ?? "No se pudo limpiar."),
  );
  void flags;
  return result.ok ? 0 : 1;
}

/** `issue-refine`: análisis de una issue y propuesta de especificación.
 *
 * Modalidad independiente del flujo de implementación: no crea ramas, ni
 * worktrees, ni Pull Requests, ni ejecuta el constructor. Sin `--apply` no
 * escribe nada en GitHub.
 */
async function issueRefine({ config, positional, flags, json, env }) {
  const issueNumber = parseIssueNumber(positional[1]);
  if (!issueNumber) {
    print(
      json,
      { ok: false, error: "invalid-issue", message: `Número de issue inválido: "${positional[1] ?? ""}"` },
      "Número de issue inválido. Uso: fooday-issue issue-refine <número>",
    );
    return 1;
  }

  if (flags.apply) {
    const file = path.join(issueStateDir(config, issueNumber), "refine", "proposal.md");
    let body;
    try {
      body = await fs.readFile(file, "utf8");
    } catch {
      print(
        json,
        { ok: false, error: "no-proposal", message: `No hay propuesta guardada para la issue #${issueNumber}.` },
        `No hay propuesta guardada para la issue #${issueNumber}.`,
      );
      return 1;
    }
    const applied = await applyRefinement({ issueNumber, body, cwd: config.repoRoot, env });
    print(
      json,
      { ok: applied.ok, issue: issueNumber, error: applied.error ?? null, message: applied.message ?? null },
      applied.ok ? `Cuerpo de la issue #${issueNumber} actualizado.` : (applied.message ?? "No se pudo actualizar."),
    );
    return applied.ok ? 0 : 1;
  }

  const runAgent = flags["no-agent"]
    ? undefined
    : createAgentRunner({
        piBin: flags["pi-bin"] ?? config.piBin,
        agentDir: config.agentDir,
        subagentsDir: config.subagentsDir,
        model: flags.model ?? config.model,
        timeoutMs: config.timeoutMs,
        env,
      });

  const result = await refineIssue({
    issueNumber,
    cwd: config.repoRoot,
    env,
    runAgent,
    logger: ({ phase, event, detail }) => {
      if (json) return;
      const label = { start: "▶", done: "✓", fail: "✗", read: "·", skip: "·", resume: "↻" }[event] ?? "·";
      process.stderr.write(`${label} ${phase}${detail ? ` · ${detail}` : ""}\n`);
    },
  });

  if (!result.ok) {
    print(json, { ok: false, error: result.error, message: result.message }, result.message ?? "No se pudo refinar.");
    return 1;
  }

  print(
    json,
    {
      ok: true,
      issue: issueNumber,
      sections: result.proposal.sections.length,
      pending: result.proposal.pending.length,
      warnings: result.validation.warnings,
      agent: result.agent,
      artifacts: result.artifacts.dir,
      body: result.proposal.body,
    },
    result.proposal.body,
  );
  return 0;
}

/** Imprime el resultado en JSON o en texto. */
function print(json, payload, text) {
  if (json) {
    process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
    return;
  }
  process.stdout.write(`${text}\n`);
}

/** Formatea el informe del doctor. */
function formatDoctor(report) {
  const lines = [];
  lines.push(`Repositorio: ${report.repoRoot ?? "(ninguno)"}`);
  lines.push(`GitHub: ${report.repo ?? "(sin remote origin)"}`);
  lines.push(`Rama base: ${report.base}`);
  lines.push(`Estado: ${report.stateRoot}`);
  lines.push(`Worktrees: ${report.worktreeRoot}`);
  lines.push(
    `Binarios: git=${report.binaries.git ? "ok" : "falta"} gh=${report.binaries.gh ? "ok" : "falta"} pi=${report.binaries.pi ? "ok" : "falta"}`,
  );
  lines.push(`Autenticación: ${report.auth.ok ? `ok (${report.auth.account ?? "cuenta desconocida"})` : `ERROR · ${report.auth.message ?? ""}`}`);
  return lines.join("\n");
}

// Ejecución directa (no cuando se importa como módulo).
if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  main().then((code) => {
    process.exitCode = code;
  });
}
