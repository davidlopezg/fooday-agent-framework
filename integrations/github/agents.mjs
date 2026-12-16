/**
 * fooday-agent-framework · integraciones/github · ejecución de agentes.
 *
 * Los agentes del framework (`fooday-explorador`, `fooday-planificador`,
 * `fooday-constructor`, `fooday-revisor`) se ejecutan igual que los ejecuta
 * el usuario en Pi: el host `pi` en modo RPC con el comando `/run <agente>`
 * de `pi-subagents`, cuyo mensaje `custom` de tipo `message_end` lleva el
 * payload JSON `{"ok":…,"output":…}`.
 *
 * Es el mismo mecanismo que usa `tooling/pilot-migracion.mjs` (evidencia de
 * la migración F7). El piloto queda congelado como prueba de la migración,
 * así que aquí se reproduce el protocolo en vez de tocarlo.
 *
 * El proceso hijo se lanza con `cwd` = worktree de la issue: los agentes
 * leen y escriben dentro del directorio asignado y nowhere más. El prompt se
 * redacta antes de enviarse (nada de credenciales en prompts).
 */

import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { redactText } from "./redact.mjs";
import { resolveEffectiveMode } from "../../tooling/guardrails.mjs";
import {
  guardrailsExtensionPath,
  verifyGuardrailsExtension,
} from "../../tooling/guardrails-extension.mjs";

/** Agentes del framework que intervienen en el flujo, en orden. */
export const PIPELINE = [
  { phase: "exploracion", agent: "fooday-explorador", writes: false },
  { phase: "plan", agent: "fooday-planificador", writes: false },
  { phase: "implementacion", agent: "fooday-constructor", writes: true },
  { phase: "revision", agent: "fooday-revisor", writes: false },
];

/**
 * Herramientas que el host puede dejar disponibles en un subagente de sólo
 * lectura. `edit` y `write` no están: el bloqueo lo impone el propio Pi
 * (la herramienta no existe para el hijo), no una instrucción al modelo.
 *
 * `bash` sí está, pero sólo es seguro con la extensión de guardarraíles
 * cargada y verificada: su allowlist deja pasar sólo comandos de lectura.
 * Sin esa protección el hijo NO arranca (ver `verificarGuardarrailes`).
 */
export const READ_ONLY_TOOLS = ["read", "find", "grep", "ls", "bash"];

/**
 * Raíz del framework (donde vive `adapters/pi/extensions`).
 *
 * @param {string} [moduleUrl]
 * @returns {string}
 */
export function frameworkRoot(moduleUrl = import.meta.url) {
  return path.resolve(path.dirname(fileURLToPath(moduleUrl)), "../..");
}

/**
 * Crea un ejecutor de agentes respaldado por Pi en modo RPC.
 *
 * @param {object} options
 * @param {string} options.piBin        binario de Pi
 * @param {string} options.agentDir     directorio de configuración de Pi
 * @param {string} options.subagentsDir instalación de pi-subagents
 * @param {string} options.model        modelo del host (los agentes declaran el suyo)
 * @param {number} options.timeoutMs    presupuesto por agente
 * @param {(options: {extensionPath: string, mode: string}) => Promise<{ok: boolean, reason?: string, detail?: string}>} [options.verifyExtension]
 *        verificación de la extensión de guardarraíles (inyectable para pruebas)
 * @param {string} [options.guardrailsPath] ruta de la extensión a verificar
 */
export function createAgentRunner({
  piBin = "pi",
  agentDir = path.join(process.env.HOME ?? "", ".pi", "agent"),
  subagentsDir = path.join(process.env.HOME ?? "", ".pi", "agent", "npm", "node_modules", "pi-subagents"),
  model = "minimax/MiniMax-M3.1-Flash",
  timeoutMs = 300_000,
  env = process.env,
  spawnImpl = spawn,
  verifyExtension = verifyGuardrailsExtension,
  guardrailsPath = guardrailsExtensionPath(frameworkRoot()),
} = {}) {
  /**
   * Ejecuta un agente y devuelve su informe.
   * @returns {Promise<{ok: boolean, agent: string, output: string, error?: string}>}
   */
  async function runAgent({ agent, task, cwd }) {
    const cleanTask = redactText(String(task ?? ""));
    // El subagente hereda el modo del padre. Si el padre no está en `execute`,
    // el hijo se lanza SIN herramientas de escritura (`--tools`), y además
    // carga la extensión de guardarraíles para que su propio bucle bloquee
    // cualquier operación no permitida.
    //
    // El modo se resuelve sobre el entorno REAL del hijo (el del proceso más
    // lo que se pase por `env`): si no, un runner con un entorno propio
    // perdería el modo del padre y lanzaría al hijo sin restricciones.
    const childEnv = { ...process.env, ...env };
    const modo = resolveEffectiveMode({ env: childEnv }).mode;
    const args = [
      "--agent-dir",
      agentDir,
      "--mode",
      "rpc",
      "--no-session",
      "--approve",
      "--model",
      model,
      "-e",
      path.join(subagentsDir, "index.js"),
    ];

    if (modo !== "execute") {
      // FAIL-CLOSED: un hijo PLAN o REFINE conserva `bash`, así que la
      // extensión de guardarraíles es su única barrera contra la escritura.
      // Si no se puede demostrar que la extensión está, se carga y bloquea,
      // el hijo NO arranca: es preferible no ejecutar a ejecutar sin
      // protección.
      const verificacion = await verifyExtension({ extensionPath: guardrailsPath, mode: modo });
      if (!verificacion?.ok) {
        const motivo = [verificacion?.reason, verificacion?.detail].filter(Boolean).join(": ");
        return {
          ok: false,
          agent,
          output: "",
          error: `guardrails-unavailable: ${motivo || "no se ha podido verificar la extensión de guardarraíles"}`,
        };
      }
      args.push("--tools", READ_ONLY_TOOLS.join(","));
      args.push("-e", guardrailsPath);
    }

    return new Promise((resolve) => {
      let stdout = "";
      let stderr = "";
      let pending = "";
      let settled = false;

      const finish = (result) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          child.kill("SIGTERM");
        } catch {
          /* ya terminó */
        }
        resolve(result);
      };

      let child;
      try {
        // El modo del padre viaja al hijo por el entorno: si el padre no está
        // en `execute`, el hijo no puede escribir ni escalar el modo.
        if (!childEnv.FOODAY_MODE && process.env.FOODAY_MODE) {
          childEnv.FOODAY_MODE = process.env.FOODAY_MODE;
        }
        if (!childEnv.FOODAY_TASK && process.env.FOODAY_TASK) {
          childEnv.FOODAY_TASK = process.env.FOODAY_TASK;
        }
        child = spawnImpl(piBin, args, { cwd, env: childEnv, stdio: ["pipe", "pipe", "pipe"] });
      } catch {
        resolve({ ok: false, agent, output: "", error: "not-found" });
        return;
      }

      const timer = setTimeout(() => {
        finish({ ok: false, agent, output: stdout, error: "timeout" });
      }, timeoutMs);

      child.stdout.on("data", (chunk) => {
        stdout += chunk.toString();
        pending += chunk.toString();
        const lines = pending.split("\n");
        pending = lines.pop() ?? "";
        for (const line of lines) {
          const event = tryParse(line);
          if (!event) continue;
          if (event.type !== "message_end" || event.message?.role !== "custom") continue;
          const payload = extractPayload(event.message.content);
          if (!payload) continue;
          finish({
            ok: payload.ok === true,
            agent: payload.agent ?? agent,
            output: redactText(String(payload.output ?? "")),
            error: payload.ok === true ? undefined : "subagent-error",
          });
        }
      });
      child.stderr.on("data", (chunk) => {
        stderr += chunk.toString();
      });
      child.on("error", () => finish({ ok: false, agent, output: stdout, error: "not-found" }));
      child.on("close", () => {
        const unknownAgent = /unknown agent/i.test(stdout);
        finish({
          ok: false,
          agent,
          output: redactText(stdout),
          error: unknownAgent ? "unknown-agent" : "process-exit",
          stderr: redactText(stderr).slice(0, 2000),
        });
      });

      // stdin debe permanecer abierto: al cerrarlo, Pi aborta el turno en vuelo.
      child.stdin.write(
        `${JSON.stringify({ id: "run", type: "prompt", message: `/run ${agent} ${cleanTask}` })}\n`,
      );
      const keepAlive = setInterval(() => {}, 1000);
      child.on("close", () => clearInterval(keepAlive));
    });
  }

  return { runAgent };
}

/** Parsea una línea JSON; si no lo es, devuelve null. */
export function tryParse(line) {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}

/**
 * Extrae el payload JSON que pi-subagents adjunta al mensaje del slash
 * command (`Return: {...}`).
 */
export function extractPayload(content) {
  const text =
    typeof content === "string"
      ? content
      : Array.isArray(content)
        ? content.map((part) => part.text ?? "").join("\n")
        : JSON.stringify(content);
  const marker = text.indexOf("Return:");
  if (marker === -1) return null;
  const start = text.indexOf("{", marker);
  if (start === -1) return null;
  const json = balancedJson(text, start);
  if (!json) return null;
  try {
    return JSON.parse(json);
  } catch {
    return null;
  }
}

/** Extrae un objeto JSON respetando cadenas y escapes. */
export function balancedJson(text, start) {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (inString) {
      if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
      continue;
    }
    if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (depth === 0) return text.slice(start, index + 1);
    }
  }
  return null;
}
