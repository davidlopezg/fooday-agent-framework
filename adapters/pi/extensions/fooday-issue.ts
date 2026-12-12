/**
 * fooday-agent-framework · extensión del adaptador "pi" · comando `/fooday-issue`.
 *
 * El comando es una CAPA FINA sobre la integración de GitHub: valida la
 * entrada, comprueba las precondiciones, muestra el resumen de la issue y
 * lanza el orquestador. No reimplementa ninguna fase: toda la lógica vive en
 * `integrations/github/` (módulos JavaScript puro, sin dependencia de Pi),
 * de modo que la CLI (`node integrations/github/cli.mjs`) y este comando
 * comparten exactamente el mismo código.
 *
 * Garantías que este comando respeta:
 *
 *  · No fusiona nada. El Pull Request queda listo para revisión humana.
 *  · No publica nada por su cuenta: si la persona no lo pide, no hay merge.
 *  · No guarda ni muestra credenciales: la autenticación la resuelve `gh`
 *    en el entorno, y los mensajes que llegan aquí ya vienen redactados.
 *  · GitHub es opcional: si no hay repositorio, autenticación o la CLI `gh`,
 *    el comando explica qué falta y termina sin tocar nada.
 */

import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { withMode } from "../../../tooling/guardrails.mjs";
import { syncCapabilityCeiling } from "../../../tooling/ceiling.mjs";

export type NotifyLevel = "info" | "warning" | "error";

interface GithubIntegration {
  runIssue: (options: any) => Promise<any>;
  createExec: (options: any) => any;
  resolveConfig: (options: any) => Promise<any>;
  createGitHubClient: (options: any) => any;
  buildIssueBrief: (issue: any) => any;
}

/** Raíz del paquete: la extensión vive en `<raíz>/adapters/pi/extensions/`. */
export function frameworkRoot(moduleUrl: string = import.meta.url): string {
  return resolve(dirname(fileURLToPath(moduleUrl)), "../../..");
}

/**
 * Carga la integración de GitHub.
 *
 * La importación es dinámica y con ruta en tiempo de ejecución: si el
 * paquete se instaló sin la carpeta `integrations/`, el comando debe
 * avisar con claridad en lugar de romper la carga de la extensión.
 */
export async function loadIntegration(root: string): Promise<GithubIntegration> {
  const href = new URL("integrations/github/index.mjs", `file://${root}/`).href;
  return (await import(href)) as GithubIntegration;
}

/** Analiza los argumentos del comando: `/fooday-issue 42 [--resume] [--skip-tests] [--json]`. */
export function parseArgs(args: string): {
  number: number | null;
  resume: boolean;
  skipTests: boolean;
  json: boolean;
  raw: string;
} {
  const raw = String(args ?? "").trim();
  const tokens = raw.split(/\s+/).filter(Boolean);
  const flags = { resume: false, "skip-tests": false, json: false };
  let number: number | null = null;

  for (const token of tokens) {
    if (token.startsWith("--")) {
      const name = token.slice(2).split("=")[0];
      if (name in flags) (flags as any)[name] = true;
      continue;
    }
    if (number === null && /^\d+$/.test(token)) {
      const value = Number(token);
      if (Number.isInteger(value) && value > 0) number = value;
    }
  }
  return { number, resume: flags.resume, skipTests: flags["skip-tests"], json: flags.json, raw };
}

/** Resumen legible de la issue (para el aviso previo al flujo). */
export function formatBrief(brief: any): string {
  const lines: string[] = [];
  lines.push(`Issue #${brief?.number ?? "?"}: ${brief?.title ?? "(sin título)"}`);
  if (brief?.url) lines.push(brief.url);
  if (brief?.labels?.length) lines.push(`Etiquetas: ${brief.labels.join(", ")}`);
  if (brief?.summary) lines.push("", brief.summary);
  if (brief?.acceptanceCriteria?.length) {
    lines.push("", `Criterios de aceptación (${brief.acceptanceCriteria.length}):`);
    for (const criterion of brief.acceptanceCriteria) lines.push(`  · ${criterion}`);
  }
  return lines.join("\n");
}

/** Resumen final del flujo. */
export function formatResult(result: any): string {
  const lines: string[] = [];
  const state = result?.state ?? {};
  if (state.branch) lines.push(`Rama: ${state.branch}`);
  if (state.worktree) lines.push(`Worktree: ${state.worktree}`);
  if (state.tests) {
    lines.push(
      `Pruebas: ${state.tests.skipped ? state.tests.reason ?? "omitidas" : state.tests.ok ? "pass" : "FAIL"}`,
    );
  }
  if (state.pr?.url) {
    lines.push(`Pull Request: ${state.pr.url} (${state.pr.created ? "creado" : "actualizado"})`);
  }
  lines.push("");
  lines.push(result?.summary ?? result?.message ?? "Flujo terminado.");
  if (!result?.ok && result?.message) lines.push(`Motivo: ${result.message}`);
  return lines.join("\n");
}

/**
 * Identificador de sesión de Pi (el modo de ejecución se acota a la sesión).
 */
function sessionId(ctx: any): string {
  try {
    return ctx?.sessionManager?.getSessionId?.() ?? "default";
  } catch {
    return "default";
  }
}

/** Avisa en la interfaz del host. */
function notify(ctx: any, message: string, level: NotifyLevel = "info"): void {
  ctx?.ui?.notify?.(message, level);
}

/**
 * Punto de entrada de la extensión.
 */
export default function foodayIssue(pi: any): void {
  const root = frameworkRoot();

  pi.registerCommand("fooday-issue", {
    description:
      "Arranca el flujo de una issue de GitHub: brief → explorador → planificador → constructor → revisor → Pull Request (sin fusionar). Modo: execute (el comando autoriza implementar durante esta tarea)",
    handler: async (args: string, ctx: any) => {
      const parsed = parseArgs(args);
      if (!parsed.number) {
        notify(
          ctx,
          "Uso: /fooday-issue <número de issue> [--resume] [--skip-tests]\nEjemplo: /fooday-issue 42",
          "error",
        );
        return;
      }

      let integration: GithubIntegration;
      try {
        integration = await loadIntegration(root);
      } catch (error: any) {
        notify(
          ctx,
          `La integración de GitHub no está disponible en esta instalación (${error?.message ?? error}).`,
          "error",
        );
        return;
      }

      const cwd = ctx?.cwd ?? process.cwd();
      const exec = integration.createExec({ env: process.env });

      // 1 · Precondiciones: repositorio, base y autenticación.
      let config: any;
      try {
        config = await integration.resolveConfig({ exec, cwd, env: process.env });
      } catch (error: any) {
        notify(ctx, `No se ha podido resolver la configuración: ${error?.message ?? error}`, "error");
        return;
      }
      if (!config?.repo) {
        notify(
          ctx,
          "No se ha detectado un repositorio de GitHub: hace falta un remoto 'origin' con una URL de GitHub o la variable FOODAY_GITHUB_REPO.",
          "error",
        );
        return;
      }

      const gh = integration.createGitHubClient({ exec, repo: config.repo });
      const auth = await gh.auth();
      if (!auth.ok) {
        notify(
          ctx,
          `GitHub no está autenticado: ${auth.message ?? "error desconocido"}.\nAutentica con 'gh auth login' (o define GH_TOKEN en el entorno) y vuelve a intentarlo.`,
          "error",
        );
        return;
      }

      // 2 · Resumen de la issue antes de tocar nada.
      const read = await gh.issue(parsed.number);
      if (!read.ok) {
        notify(
          ctx,
          `No se ha podido leer la issue #${parsed.number}: ${read.message ?? read.error}`,
          "error",
        );
        return;
      }
      const brief = integration.buildIssueBrief(read.issue);
      notify(ctx, formatBrief(brief), "info");

      // 3 · El flujo: toda la lógica vive en el orquestador.
      //
      // El comando ES la autorización de implementación: durante esta tarea
      // el modo es `execute`. Al terminar, el modo anterior queda restaurado
      // (un EXECUTE nunca sobrevive a la tarea).
      const sid = sessionId(ctx);
      try {
        const result = await withMode(
          {
            sessionId: sid,
            mode: "execute",
            taskId: `fooday-issue:${parsed.number}`,
            source: "comando /fooday-issue",
            reason: "el comando /fooday-issue autoriza implementar durante esta tarea",
          },
          async () => {
            await syncCapabilityCeiling(sid, "execute");
            return integration.runIssue({
              issueNumber: parsed.number,
              cwd,
              resume: parsed.resume,
              skipTests: parsed.skipTests,
              logger: ({ phase, event, detail }: any) => {
                if (event === "start") {
                  ctx?.ui?.setStatus?.("fooday-issue", `${phase}…`);
                }
                if (event === "done") notify(ctx, `✓ ${phase}${detail ? ` · ${detail}` : ""}`);
                if (event === "fail") notify(ctx, `✗ ${phase}${detail ? ` · ${detail}` : ""}`, "warning");
                if (event === "skip") notify(ctx, `· ${phase} · ya completada`);
                if (event === "resume") notify(ctx, `↻ reanudando: ${detail ?? phase}`);
              },
            });
          },
        );
        ctx?.ui?.setStatus?.("fooday-issue", undefined);
        const blocked = Boolean(result?.blocked);
        if (parsed.json) {
          notify(
            ctx,
            JSON.stringify(
              {
                ok: Boolean(result?.ok),
                blocked,
                state: result?.state ?? null,
                summary: result?.summary ?? null,
                message: result?.message ?? null,
              },
              null,
              2,
            ),
            blocked || !result?.ok ? "warning" : "info",
          );
        } else {
          notify(ctx, formatResult(result), blocked || !result?.ok ? "warning" : "info");
        }
      } catch (error: any) {
        ctx?.ui?.setStatus?.("fooday-issue", undefined);
        notify(
          ctx,
          `El flujo se ha interrumpido: ${error?.message ?? error}.\nEl trabajo queda en su rama y su worktree: se puede reanudar con /fooday-issue ${parsed.number} --resume`,
          "error",
        );
      }
    },
  });
}
