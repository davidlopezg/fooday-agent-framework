/**
 * fooday-agent-framework · extensión del adaptador "pi".
 *
 * La lógica vive en `tooling/doctor.mjs` (JavaScript puro, sin dependencia de
 * Pi) para que se pueda probar en cualquier Node. Aquí solo se cablea con el
 * host. Tres responsabilidades, ninguna toca el entorno global:
 *
 *  1. Modo cero-config: en `resources_discover` se calculan en runtime las
 *     rutas de skills y prompts del paquete, de modo que baste con cargar la
 *     extensión (`pi -e ...`) sin escribir nada en `settings.json`.
 *
 *  2. Deduplicación inteligente: si el framework ya está registrado como
 *     paquete, sus recursos ya están cargados por el manifiesto `pi` del
 *     paquete. En ese caso la extensión NO vuelve a declararlos, para no
 *     degradar la procedencia (origin/scope) de los recursos.
 *
 *  3. `/fooday-doctor`: diagnóstico del framework (manifiesto, capacidades en
 *     disco, adaptador, compatibilidad con el host, copias globales y modo de
 *     carga). Es de solo lectura: no escribe nada.
 */

import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  alreadyRegistered,
  capabilityPaths,
  diagnose,
  formatReport,
} from "../../../tooling/doctor.mjs";
import { withMode } from "../../../tooling/guardrails.mjs";

export type Status = "ok" | "warn" | "error";

export interface DoctorCheck {
  id: string;
  status: Status;
  message: string;
  detail?: unknown;
}

export interface DoctorReport {
  framework: string;
  root: string;
  version: string | null;
  host: { name: string; version: string | null; required: string | null; compatible: boolean | null };
  mode: "cero-config" | "paquete" | "desconocido";
  status: Status;
  checks: DoctorCheck[];
}

/** Raíz del paquete: la extensión vive en `<raíz>/adapters/pi/extensions/`. */
export function frameworkRoot(moduleUrl: string = import.meta.url): string {
  return resolve(dirname(fileURLToPath(moduleUrl)), "../../..");
}

/**
 * Punto de entrada de la extensión.
 */
export default function foodayManifest(pi: any): void {
  const root = frameworkRoot();

  // Modo cero-config: los recursos se calculan en runtime, sin settings.json.
  // Si otro mecanismo ya los registró (el manifiesto `pi` del paquete), la
  // extensión se aparta para no degradar su procedencia.
  pi.on("resources_discover", async () => {
    const { skillPaths, promptPaths } = capabilityPaths(root);
    const yaRegistradas = alreadyRegistered(pi, [...skillPaths, ...promptPaths]);
    if (yaRegistradas) return {};
    return { skillPaths, promptPaths };
  });

  pi.registerCommand("fooday-doctor", {
    description:
      "Diagnóstico del framework fooday (manifiesto, capacidades, host y entorno). Modo: plan — sólo lectura, no escribe nada",
    handler: async (args: string, ctx: any) => {
      const wantsJson = String(args ?? "").includes("--json");
      const { skillPaths, promptPaths } = capabilityPaths(root);
      const modo = alreadyRegistered(pi, [...skillPaths, ...promptPaths]) ? "paquete" : "cero-config";
      // El diagnóstico es de sólo lectura: aunque la sesión estuviera en
      // `execute`, este comando se ejecuta en modo `plan`.
      const report = await withMode(
        {
          sessionId: ctx?.sessionManager?.getSessionId?.() ?? "default",
          mode: "plan",
          taskId: "fooday-doctor",
          source: "comando /fooday-doctor",
          reason: "el diagnóstico no escribe nada",
        },
        async () => diagnose({ root, mode: modo }),
      );
      const text = wantsJson ? JSON.stringify(report, null, 2) : formatReport(report);
      ctx.ui.notify(
        text,
        report.status === "error" ? "error" : report.status === "warn" ? "warning" : "info"
      );
    },
  });
}
