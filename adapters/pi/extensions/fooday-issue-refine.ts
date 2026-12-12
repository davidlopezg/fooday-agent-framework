/**
 * fooday-agent-framework · extensión del adaptador "pi" · comando `/fooday-issue-refine`.
 *
 * Segunda modalidad de trabajo con GitHub Issues, INDEPENDIENTE del flujo de
 * implementación que monta `/fooday-issue`.
 *
 *   /fooday-issue-refine 42            → analiza, propone y pide aprobación
 *   /fooday-issue-refine 42 --apply    → aplica la propuesta ya aprobada
 *
 * Qué hace este comando:
 *
 *  1. Lee la issue, sus comentarios y su contexto.
 *  2. Analiza el problema: ambigüedades, contradicciones, requisitos ausentes.
 *  3. Consulta el repositorio cuando hace falta (arquitectura, restricciones).
 *  4. Propone una descripción completa, distinguiendo hechos, propuestas y
 *     preguntas pendientes.
 *  5. Muestra la descripción original junto a la propuesta, con los cambios
 *     marcados.
 *  6. Pide aprobación humana antes de tocar GitHub.
 *
 * Qué NO hace (y por tanto este comando es seguro de usar en cualquier
 * momento):
 *
 *  · No crea ramas ni worktrees.
 *  · No modifica ningún fichero del repositorio.
 *  · No ejecuta el constructor ni el flujo de desarrollo.
 *  · No crea Pull Requests.
 *  · No cambia título, etiquetas, asignaciones ni estado de la issue.
 *
 * Toda la lógica vive en `integrations/github/` (JavaScript puro, sin
 * dependencia de Pi), igual que el flujo de implementación: la CLI y este
 * comando comparten el mismo código.
 */

import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { withMode, grantApproval, recordAudit } from "../../../tooling/guardrails.mjs";

export type NotifyLevel = "info" | "warning" | "error";

interface GithubIntegration {
  refineIssue: (options: any) => Promise<any>;
  applyRefinement: (options: any) => Promise<any>;
  createExec: (options: any) => any;
  createAgentRunner: (options: any) => any;
  resolveConfig: (options: any) => Promise<any>;
  createGitHubClient: (options: any) => any;
  formatDiff: (before: string, after: string) => string;
}

/** Raíz del paquete: la extensión vive en `<raíz>/adapters/pi/extensions/`. */
export function frameworkRoot(moduleUrl: string = import.meta.url): string {
  return resolve(dirname(fileURLToPath(moduleUrl)), "../../..");
}

/**
 * Carga la integración de GitHub.
 *
 * La importación es dinámica y con ruta en tiempo de ejecución: si el
 * paquete se instaló sin la carpeta `integrations/`, el comando debe avisar
 * con claridad en lugar de romper la carga de la extensión.
 */
export async function loadIntegration(root: string): Promise<GithubIntegration> {
  const href = new URL("integrations/github/index.mjs", `file://${root}/`).href;
  return (await import(href)) as GithubIntegration;
}

/** Analiza los argumentos: `/fooday-issue-refine 42 [--apply] [--no-agent] [--json]`. */
export function parseArgs(args: string): {
  number: number | null;
  apply: boolean;
  agent: boolean;
  json: boolean;
  raw: string;
} {
  const raw = String(args ?? "").trim();
  const tokens = raw.split(/\s+/).filter(Boolean);
  const flags = { apply: false, "no-agent": false, json: false };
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
  return { number, apply: flags.apply, agent: !flags["no-agent"], json: flags.json, raw };
}

/** Resumen de la propuesta, para el aviso y para `--json`. */
export function formatSummary(result: any): string {
  const lines: string[] = [];
  const proposal = result?.proposal ?? {};
  const analysis = result?.analysis ?? {};
  lines.push(`Issue #${result?.brief?.number ?? "?"}: ${result?.brief?.title ?? ""}`);
  lines.push(
    `Secciones completadas: ${(proposal.sections ?? []).filter((section: any) => section.source === "agente").length}/${(proposal.sections ?? []).length}`,
  );
  lines.push(`Puntos pendientes de decisión: ${(proposal.pending ?? []).length}`);
  if (analysis.missingSections?.length) {
    lines.push(`Secciones ausentes en la issue: ${analysis.missingSections.join(", ")}`);
  }
  for (const warning of result?.validation?.warnings ?? []) lines.push(`Aviso: ${warning}`);
  if (result?.artifacts?.dir) lines.push(`Propuesta guardada en: ${result.artifacts.dir}`);
  return lines.join("\n");
}

/** Avisa en la interfaz del host. */
function notify(ctx: any, message: string, level: NotifyLevel = "info"): void {
  ctx?.ui?.notify?.(message, level);
}

/**
 * Punto de entrada de la extensión.
 */
export default function foodayIssueRefine(pi: any): void {
  const root = frameworkRoot();

  pi.registerCommand("fooday-issue-refine", {
    description:
      "Analiza una issue de GitHub y propone su especificación completa (modo: refine — sólo lectura; sin ramas, sin worktrees, sin Pull Request; pide aprobación antes de actualizar)",
    handler: async (args: string, ctx: any) => {
      const parsed = parseArgs(args);
      if (!parsed.number) {
        notify(
          ctx,
          "Uso: /fooday-issue-refine <número de issue> [--apply] [--no-agent] [--json]\nEjemplo: /fooday-issue-refine 42",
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

      // 1 · Precondiciones: repositorio y autenticación (nada se toca antes).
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

      // 2 · Análisis y propuesta. Nada se escribe en GitHub aquí.
      //
      // Modo `refine`: el comando declara que sólo se lee (repositorio y
      // GitHub). El modo caduca al terminar la tarea.
      const runner = parsed.agent
        ? integration.createAgentRunner({
            piBin: config.piBin,
            agentDir: config.agentDir,
            subagentsDir: config.subagentsDir,
            model: config.model,
            timeoutMs: config.timeoutMs,
            env: process.env,
          }).runAgent
        : undefined;

      let result: any;
      try {
        result = await withMode(
          {
            sessionId: ctx?.sessionManager?.getSessionId?.() ?? "default",
            mode: "refine",
            taskId: `fooday-issue-refine:${parsed.number}`,
            source: "comando /fooday-issue-refine",
            reason: "el comando /fooday-issue-refine sólo puede leer y proponer",
          },
          async () =>
            integration.refineIssue({
              issueNumber: parsed.number,
              cwd,
              runAgent: runner,
              logger: ({ phase, event, detail }: any) => {
                if (event === "start") ctx?.ui?.setStatus?.("fooday-issue-refine", `${phase}…`);
                if (event === "done") notify(ctx, `✓ ${phase}${detail ? ` · ${detail}` : ""}`);
                if (event === "fail") notify(ctx, `✗ ${phase}${detail ? ` · ${detail}` : ""}`, "warning");
              },
            }),
        );
      } catch (error: any) {
        ctx?.ui?.setStatus?.("fooday-issue-refine", undefined);
        notify(ctx, `El refinamiento se ha interrumpido: ${error?.message ?? error}`, "error");
        return;
      }
      ctx?.ui?.setStatus?.("fooday-issue-refine", undefined);

      if (!result?.ok) {
        notify(ctx, result?.message ?? "No se ha podido refinar la issue.", "error");
        return;
      }

      const proposalBody: string = result?.proposal?.body ?? "";
      const originalBody: string = result?.brief?.body ?? "";

      if (parsed.json) {
        notify(
          ctx,
          JSON.stringify(
            {
              ok: true,
              issue: parsed.number,
              analysis: result?.analysis ?? null,
              sections: result?.proposal?.sections ?? [],
              pending: result?.proposal?.pending ?? [],
              validation: result?.validation ?? null,
              artifacts: result?.artifacts ?? null,
              body: proposalBody,
            },
            null,
            2,
          ),
          "info",
        );
        return;
      }

      // 3 · Mostrar la descripción original y la propuesta, con los cambios marcados.
      notify(ctx, formatSummary(result), "info");
      const diff = integration.formatDiff(originalBody, proposalBody);
      const shown = await ctx?.ui?.editor?.(`Issue #${parsed.number} · cambios propuestos`, diff);
      if (typeof shown === "string" && shown !== diff) {
        notify(
          ctx,
          "Has editado la vista de diferencias: esas ediciones no se aplican. El cuerpo que se publicaría es el guardado en la propuesta.",
          "warning",
        );
      }

      // 4 · Aprobación humana antes de tocar GitHub.
      //    La aprobación es explícita: o bien la confirma la persona en el
      //    diálogo, o bien escribe `--apply` en el comando. En los dos casos
      //    se emite un token de un solo uso, que es lo que habilita la
      //    escritura; sin él, la integración rechaza el cambio.
      let approved = parsed.apply;
      if (!approved) {
        approved = Boolean(
          await ctx?.ui?.confirm?.(
            `¿Actualizar el cuerpo de la issue #${parsed.number}?`,
            `Se escribirá el cuerpo propuesto (${(result?.proposal?.sections ?? []).length} secciones, ${(result?.proposal?.pending ?? []).length} puntos pendientes). No se toca título, etiquetas, asignaciones ni estado.`,
          ),
        );
      }

      if (!approved) {
        notify(
          ctx,
          `No se ha modificado la issue #${parsed.number}. La propuesta queda en ${result?.artifacts?.dir ?? "(artefactos)"}.`,
          "info",
        );
        return;
      }

      const scope = `issue:${parsed.number}:body`;
      const approvalToken = grantApproval({ scope });
      recordAudit({
        source: "fooday-issue-refine",
        session: ctx?.sessionManager?.getSessionId?.() ?? "default",
        mode: "refine",
        action: "approved",
        reason: parsed.apply ? "aprobación explícita (--apply)" : "aprobación explícita (confirmación)",
        scope,
      });

      const applied = await integration.applyRefinement({
        issueNumber: parsed.number,
        body: proposalBody,
        cwd,
        approvalToken,
      });
      if (!applied?.ok) {
        notify(
          ctx,
          `No se ha podido actualizar la issue #${parsed.number}: ${applied?.message ?? applied?.error ?? "error desconocido"}`,
          "error",
        );
        return;
      }
      notify(ctx, `✓ Cuerpo de la issue #${parsed.number} actualizado.`, "info");
    },
  });
}
