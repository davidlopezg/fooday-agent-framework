/**
 * fooday-agent-framework · adaptador Pi · guardarraíles de ejecución.
 *
 * Esta extensión es la CAPA DE EJECUCIÓN del guardarraíl: intercepta las
 * llamadas a herramientas de Pi antes de que se ejecuten y las bloquea cuando
 * el modo de ejecución no las permite. No es una instrucción al modelo: el
 * bloqueo ocurre en el evento `tool_call` del bucle de agentes de Pi, de modo
 * que la herramienta nunca llega a ejecutarse.
 *
 * Modos (ver `tooling/guardrails.mjs`):
 *
 *   · plan    → sólo lectura. Se bloquea la escritura de ficheros y cualquier
 *               comando de shell que no esté en la lista explícita de
 *               permitidos (`tooling/ro-allowlist.mjs`).
 *   · refine  → como plan; además, actualizar el cuerpo de una issue exige
 *               una aprobación humana explícita (token de un solo uso).
 *   · execute → se permite implementar. Es el modo por defecto: una tarea
 *               nueva empieza en `execute` y al terminar vuelve a `execute`.
 *
 * El modo por defecto es `execute`: el framework no obliga a pedir permiso
 * para trabajar. Lo que sigue siendo restrictivo:
 *
 *   · `plan` y `refine` se activan de forma explícita (`/fooday-mode plan`,
 *     `fooday-mode: plan` al abrir el mensaje, o los comandos que declaran su
 *     propio modo) y bloquean la escritura;
 *   · una petición de sólo análisis (leer, resumir, preguntar) se degrada a
 *     `plan`;
 *   · un mensaje que menciona un marcador de modo sin declararlo se trata
 *     como material para analizar: `plan`;
 *   · un subagente nunca supera el modo de su padre.
 *
 * Quién puede cambiar el modo:
 *
 *   · el usuario, con un comando (`/fooday-mode execute`) o con el marcador
 *     `fooday-mode: execute` al principio de su mensaje (si el marcador no
 *     abre el mensaje, se exige el comando: puede ser contenido pegado);
 *   · un comando del framework, durante la tarea que ejecuta
 *     (`/fooday-issue` autoriza `execute`; `/fooday-issue-refine`, `refine`;
 *     `/fooday-doctor` y `/fooday-plan`, `plan`).
 *
 * Un subagente NUNCA se autoescala: hereda el modo del padre y, como mucho,
 * puede reducirlo.
 */

import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  MODES,
  DEFAULT_MODE,
  SAFE_MODE,
  beginTask,
  classifyIntent,
  readModeMarker,
  resolveEffectiveMode,
  setSessionMode,
  getSessionMode,
  clearSessionMode,
  evaluateToolCall,
  evaluateBashCommand,
  recordAudit,
  modeForAgentName,
} from "../../../tooling/guardrails.mjs";
import { loadDeclaredModes } from "../../../tooling/modes.mjs";
import { syncCapabilityCeiling } from "../../../tooling/ceiling.mjs";

/**
 * Evita registrar dos veces la misma extensión en el MISMO host.
 *
 * Se usa un `WeakSet` (y no un símbolo global) para que dos sesiones
 * distintas —por ejemplo, dos pruebas— puedan cargar la extensión de forma
 * independiente, mientras que dentro de una sesión el registro es único.
 */
const REGISTERED = new WeakSet<object>();

/** Identificador de la extensión para el registro de auditoría. */
const SOURCE = "fooday-guardrails";

type AnyRecord = Record<string, any>;

/**
 * Modo declarado por los comandos del framework.
 *
 * `/fooday-issue` es el comando que autoriza implementar: no hace falta
 * escribir `--mode=execute` en cada operación.
 */
const COMMAND_MODES: Record<string, string> = {
  "fooday-issue": "execute",
  "fooday-issue-refine": "refine",
  "fooday-doctor": "plan",
  "fooday-plan": "plan",
};

/** Raíz del paquete: la extensión vive en `<raíz>/adapters/pi/extensions/`. */
export function frameworkRoot(moduleUrl: string = import.meta.url): string {
  return resolve(dirname(fileURLToPath(moduleUrl)), "../../..");
}

/**
 * Extrae el identificador de sesión del contexto de Pi.
 */
function sessionKey(ctx: AnyRecord | undefined): string {
  try {
    return ctx?.sessionManager?.getSessionId?.() ?? "default";
  } catch {
    return "default";
  }
}

/**
 * Normaliza el nombre de un comando o prompt invocado (`/fooday-issue ...`).
 */
function invokedCommand(text: string): string | null {
  const match = String(text ?? "").trim().match(/^\/([a-z0-9_-]+)/i);
  return match ? match[1].toLowerCase() : null;
}

/**
 * Agente invocado con `/run <agente>` (equipo de subagentes).
 */
function invokedAgent(text: string): string | null {
  const match = String(text ?? "").trim().match(/^\/run\s+([a-z0-9_-]+)/i);
  return match ? match[1] : null;
}

export default function foodayGuardrails(pi: AnyRecord): void {
  if (REGISTERED.has(pi)) return;
  REGISTERED.add(pi);

  const root = frameworkRoot();
  const declared = loadDeclaredModes(root);
  const agentModes = { ...declared.agents };

  /**
   * Modo efectivo de la sesión. `FOODAY_MODE` (heredado por los subagentes)
   * tiene prioridad sobre la detección por texto: un hijo nunca se autoescala.
   */
  const effectiveMode = (ctx: AnyRecord | undefined): string =>
    resolveEffectiveMode({ sessionId: sessionKey(ctx), env: process.env }).mode;

  /**
   * Sincroniza el techo de capacidades de los subagentes con el modo.
   * En plan y refine, un subagente sólo recibe herramientas de lectura.
   *
   * La sincronización se ESPERA: si el techo se registrara más tarde que el
   * comando que lanza al subagente, el hijo arrancaría sin restricción
   * (la ventana de arranque es real: el comando `/run` se ejecuta en otro
   * proceso y hereda el techo del host).
   */
  const syncCeiling = async (ctx: AnyRecord | undefined, mode: string): Promise<void> => {
    await syncCapabilityCeiling(sessionKey(ctx), mode);
  };

  /* ---------------------------------------------------------------- */
  /* 0. Arranque de sesión: el techo se registra antes de que llegue   */
  /*    el primer comando, para que los subagentes lo hereden          */
  /* ---------------------------------------------------------------- */
  pi.on("session_start", async (_event: AnyRecord, ctx: AnyRecord) => {
    await syncCeiling(ctx, effectiveMode(ctx));
  });

  /* ---------------------------------------------------------------- */
  /* 1. Bloqueo real de herramientas                                   */
  /* ---------------------------------------------------------------- */
  pi.on("tool_call", (event: AnyRecord, ctx: AnyRecord) => {
    const mode = effectiveMode(ctx);
    if (mode === "execute") return;

    const decision = evaluateToolCall({
      mode,
      toolName: event?.toolName,
      input: event?.input,
    });
    if (decision.allowed) return;

    const input = event?.input ?? {};
    const command = typeof input?.command === "string" ? input.command : undefined;
    const target =
      typeof input?.path === "string"
        ? input.path
        : typeof input?.file_path === "string"
          ? input.file_path
          : undefined;

    recordAudit({
      source: SOURCE,
      session: sessionKey(ctx),
      mode,
      action: "blocked",
      tool: event?.toolName,
      code: decision.code,
      reason: decision.reason,
      command,
      target,
    });

    return { block: true, reason: decision.reason };
  });

  /* ---------------------------------------------------------------- */
  /* 1b. Canal bash del usuario (RPC y `!comando`)                      */
  /* ---------------------------------------------------------------- */
  // El `bash` de Pi tiene dos puertas: la herramienta que usa el modelo
  // (`tool_call`, bloqueada más arriba) y el bash que dispara el usuario
  // (`!comando` en el TUI, o el comando `bash` del protocolo RPC). Un hijo
  // en modo restrictivo se lanza con `bash` entre sus herramientas: si esta
  // segunda puerta no pasa por la misma allowlist, el bloqueo se puede
  // esquivar por el otro lado.
  pi.on("user_bash", async (event: AnyRecord, ctx: AnyRecord) => {
    const mode = effectiveMode(ctx);
    if (mode === "execute") return undefined;

    const command = String(event?.command ?? "");
    const decision = evaluateBashCommand(command, mode);
    // `undefined` = ejecución local: Pi la ejecuta.
    if (decision.allowed) return undefined;

    recordAudit({
      source: SOURCE,
      session: sessionKey(ctx),
      mode,
      action: "blocked",
      tool: "user_bash",
      code: decision.code,
      reason: decision.reason,
      command,
    });

    return {
      result: {
        output: `⛔ ${decision.reason}`,
        exitCode: 1,
        cancelled: false,
        truncated: false,
      },
    };
  });

  /* ---------------------------------------------------------------- */
  /* 2. Armado del modo según la petición del usuario                 */
  /* ---------------------------------------------------------------- */
  pi.on("input", async (event: AnyRecord, ctx: AnyRecord) => {
    // Un subagente hereda el modo del padre: nunca lo escala por su cuenta.
    if (process.env.FOODAY_MODE) return;

    const text = String(event?.text ?? "");
    const sessionId = sessionKey(ctx);
    const current = getSessionMode(sessionId);
    const command = invokedCommand(text);

    // El comando /fooday-mode lo resuelve su propio handler, que abre su
    // propia tarea: el texto del comando no debe armar nada por su cuenta.
    if (command === "fooday-mode") return;

    // Cada petición del usuario abre una Tarea. La autorización de EXECUTE
    // queda ligada a la tarea en la que se concedió: al abrir una tarea
    // nueva, una autorización anterior deja de valer (no se reutiliza).
    const task = beginTask(sessionId, text.slice(0, 120));

    /**
     * Arma el modo de la sesión para la tarea en curso.
     *
     * @param {string} mode
     * @param {string} source
     * @param {string} reason
     * @param {string|null} [taskId]
     */
    const armar = async (
      mode: string,
      source: string,
      reason: string,
      taskId: string | null = null,
    ): Promise<void> => {
      setSessionMode(sessionId, {
        mode,
        source,
        reason,
        taskId,
        grantTask: task.id,
        pinned: false,
      });
      recordAudit({
        source: SOURCE,
        session: sessionId,
        mode,
        action: "armed",
        reason,
      });
      await syncCeiling(ctx, mode);
    };

    // 2.1 · Comando del framework: declara su propio modo. Se comprueba ANTES
    //       que el marcador para que los argumentos de un comando (o el texto
    //       que arrastra) no autoricen por su cuenta.
    if (command && COMMAND_MODES[command]) {
      const mode = COMMAND_MODES[command];
      await armar(mode, `comando /${command}`, `el comando /${command} declara el modo ${mode}`, command);
      return;
    }

    // 2.2 · Prompt declarado en `capabilities/prompts` (p. ej. /fooday-plan).
    if (command && declared.prompts[command]) {
      const mode = declared.prompts[command];
      await armar(mode, `prompt /${command}`, `el prompt /${command} declara el modo ${mode}`, command);
      return;
    }

    // 2.3 · Marcador explícito: `fooday-mode: execute`. Sólo cuenta si ABRE
    //       el mensaje: es la única estructura que lo distingue de contenido
    //       pegado, citado o aportado para analizar. Si el marcador aparece
    //       en otro sitio, el mensaje es ambiguo y se queda en `plan`: hay
    //       que usar el comando explícito `/fooday-mode execute`.
    if (current?.pinned) return;
    const marcador = readModeMarker(text);
    if (marcador.status === "declared") {
      await armar(marcador.mode, "marcador", marcador.reason);
      return;
    }
    if (marcador.status === "ambiguous") {
      await armar("plan", "marcador ambiguo", marcador.reason);
      return;
    }

    // 2.4 · Equipo de agentes: `/run <agente>`. El hijo hereda el modo del
    // padre y nunca lo supera: si el padre no está en execute, el hijo
    // también queda en plan (o refine), aunque el agente sea el constructor.
    const agent = invokedAgent(text);
    if (agent) {
      // El padre conserva el modo con el que está trabajando: `/run` es un
      // comando DENTRO de la tarea actual, no una petición nueva. Si no hay
      // modo armado, se usa el efectivo (el del entorno o el por defecto).
      const parentMode = current?.mode ?? effectiveMode(ctx);
      const agentMode = modeForAgentName(agent, agentModes);
      const childMode =
        parentMode === "execute" ? agentMode : agentMode === "execute" ? SAFE_MODE : agentMode;
      process.env.FOODAY_MODE = childMode;
      process.env.FOODAY_TASK = `run:${agent}`;
      await syncCeiling(ctx, childMode);
      recordAudit({
        source: SOURCE,
        session: sessionId,
        mode: childMode,
        action: "child-mode",
        reason: `/run ${agent} (modo del agente: ${agentMode}; padre: ${parentMode})`,
      });
      return;
    }

    // 2.5 · Texto libre: el modo por defecto es `execute`. Sólo se degrada a
    // `plan` cuando la petición es de SÓLO análisis (leer, resumir,
    // preguntar, "no implementes") o cuando el mensaje menciona un marcador
    // de modo sin declararlo (puede ser contenido pegado).
    if (current?.pinned) return;
    const intent = classifyIntent(text);
    const mode = intent.readOnly ? "plan" : DEFAULT_MODE;
    await armar(
      mode,
      mode === "execute" ? "peticion" : "peticion-solo-lectura",
      mode === "execute"
        ? `modo por defecto (${intent.reason})`
        : `la petición es de sólo lectura: ${intent.reason}`,
    );
  });

  /* ---------------------------------------------------------------- */
  /* 3. Caducidad: EXECUTE no sobrevive a la tarea                     */
  /* ---------------------------------------------------------------- */
  pi.on("turn_end", async (_event: AnyRecord, ctx: AnyRecord) => {
    const sessionId = sessionKey(ctx);
    const current = getSessionMode(sessionId);
    if (current && !current.pinned) {
      clearSessionMode(sessionId);
      recordAudit({
        source: SOURCE,
        session: sessionId,
        mode: current.mode,
        action: "expired",
        reason: "fin de turno: el modo no persiste entre tareas",
      });
    }
    // El modo exportado a los subagentes caduca con el turno.
    delete process.env.FOODAY_MODE;
    delete process.env.FOODAY_TASK;
    await syncCeiling(ctx, DEFAULT_MODE);
  });

  /* ---------------------------------------------------------------- */
  /* 4. Comando explícito de modo                                     */
  /* ---------------------------------------------------------------- */
  pi.registerCommand("fooday-mode", {
    description:
      "Muestra o fija el modo de ejecución (plan, refine o execute). El modo por defecto es execute; plan y refine se activan aquí. El modo caduca al terminar la tarea.",
    handler: async (args: string, ctx: AnyRecord) => {
      const sessionId = sessionKey(ctx);
      const requested = String(args ?? "").trim().split(/\s+/)[0]?.toLowerCase() ?? "";
      const current = effectiveMode(ctx);

      if (!requested) {
        const state = getSessionMode(sessionId);
        ctx?.ui?.notify?.(
          `fooday · modo actual: ${current}${state?.source ? ` (origen: ${state.source})` : ""}`,
          "info",
        );
        return;
      }

      if (!MODES.includes(requested)) {
        ctx?.ui?.notify?.(
          `fooday · modo desconocido "${requested}". Usa: plan, refine o execute.`,
          "error",
        );
        return;
      }

      // El comando abre su propia tarea: su autorización vale para ella y no
      // se arrastra a la siguiente.
      const task = beginTask(sessionId, `fooday-mode ${requested}`);
      setSessionMode(sessionId, {
        mode: requested,
        source: "comando",
        reason: "comando /fooday-mode",
        taskId: null,
        grantTask: task.id,
        pinned: false,
      });
      recordAudit({
        source: SOURCE,
        session: sessionId,
        mode: requested,
        action: "armed",
        reason: "comando /fooday-mode",
      });
      await syncCeiling(ctx, requested);
      ctx?.ui?.notify?.(`fooday · modo ${requested} activo para esta tarea.`, "info");
    },
  });
}
