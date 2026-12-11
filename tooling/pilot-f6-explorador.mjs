#!/usr/bin/env node
/**
 * Piloto controlado F6 · «explorador» (equipo-dev) → «fooday-explorador» (formato canónico).
 *
 * Compara el agente original con su migración en dos planos:
 *
 *   1. CONFIGURACIÓN EFECTIVA: lo que el host (pi-subagents) resuelve a partir de cada
 *      definición, campo a campo. Se usa `discoverAgents()` con PI_CODING_AGENT_DIR
 *      apuntando a cada agente-dir de prueba, que es exactamente lo que hace Pi cuando
 *      se le pasa `--agent-dir`.
 *   2. EJECUCIÓN REAL: se lanza Pi en modo RPC con /run <agente> sobre un repositorio
 *      fixture determinista y se comparan los informes produced, el descubrimiento del
 *      agente y la garantía de cero escrituras.
 *
 * El agente original NUNCA se modifica: se copia byte a byte a un agente-dir temporal.
 *
 * Variables de entorno:
 *   PILOT_WORKSPACE   directorio de trabajo (por defecto $HOME/.fooday/compat/f6/pilot)
 *   PILOT_MODEL       modelo del host (por defecto minimax/MiniMax-M3.1-Flash)
 *   PILOT_TIMEOUT_MS  presupuesto por ejecución (por defecto 300000)
 *   PI_BIN            binario de Pi (por defecto el Pi del shell hermano, luego `pi`)
 *   PI_SUBAGENTS_DIR  instalación de pi-subagents (por defecto ~/.pi/agent/npm/node_modules/pi-subagents)
 *   ORIGINAL_AGENT    agente original (por defecto ~/.pi/agent/agents/explorador.md)
 */

import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const FRAMEWORK_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HOME = os.homedir();

const WORKSPACE = process.env.PILOT_WORKSPACE || path.join(HOME, ".fooday/compat/f6/pilot");
const MODEL = process.env.PILOT_MODEL || "minimax/MiniMax-M3.1-Flash";
const TIMEOUT_MS = Number(process.env.PILOT_TIMEOUT_MS || 300_000);
const SUBAGENTS_DIR =
  process.env.PI_SUBAGENTS_DIR || path.join(HOME, ".pi/agent/npm/node_modules/pi-subagents");
const ORIGINAL_AGENT = process.env.ORIGINAL_AGENT || path.join(HOME, ".pi/agent/agents/explorador.md");
const TASK =
  "Mapea el repositorio actual y enfócate en el flujo de autenticación (login).";

/** Secciones obligatorias según el prompt del agente original. */
const REQUIRED_SECTIONS = ["Resumen de la estructura", "Archivos clave", "Hallazgos importantes"];

/**
 * Campos de configuración que deben ser IDÉNTICOS en la migración: si alguno
 * difiere, el subagente se comporta de otra forma (otra lista de herramientas,
 * otro modelo, otro prompt, otra herencia…).
 */
const EQUIVALENCE_FIELDS = [
  "tools",
  "model",
  "modelProvider",
  "thinking",
  "systemPromptMode",
  "systemPromptSha256",
  "systemPromptLength",
  "inheritProjectContext",
  "inheritGlobalContext",
  "inheritSkills",
  "skills",
  "defaultContext",
  "acceptanceRole",
  "aliases",
];

function sha256(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

function resolvePiBin() {
  const candidates = [
    process.env.PI_BIN,
    path.join(HOME, "repos/fooday-shell/node_modules/.bin/pi"),
    path.join("/data/data/com.termux/files/usr/bin/pi"),
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error("No se encuentra el binario de Pi; define PI_BIN.");
}

/** Fixture determinista: el objetivo que ambos agentes deben mapear. */
function createTargetFixture(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(path.join(dir, "src/auth"), { recursive: true });
  fs.mkdirSync(path.join(dir, "docs"), { recursive: true });
  const files = {
    "package.json": `{\n  "name": "acme-billing",\n  "version": "0.3.1",\n  "scripts": { "test": "node --test" }\n}\n`,
    "README.md": "# Acme Billing\nServicio de facturación. Autenticación en src/auth/.\n",
    "src/auth/login.ts":
      "export function login(user: string, password: string): boolean {\n  if (!user || !password) return false;\n  return user === \"admin\" && password === process.env.ADMIN_PW;\n}\n",
    "src/auth/session.ts":
      'import { randomUUID } from "node:crypto";\nexport function createSession(user: string): string {\n  return `${user}-${randomUUID()}`;\n}\n',
    "docs/arquitectura.md":
      "# Arquitectura\nEl login valida contra ADMIN_PW y la sesión se firma con un UUID.\n",
  };
  for (const [relative, content] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, relative), content);
  }
}

/** Huella del contenido del repositorio, para demostrar que el agente no escribe. */
function snapshotTree(dir) {
  const result = new Map();
  const walk = (current) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.name === ".git" || entry.name === "node_modules") continue;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else result.set(path.relative(dir, full), sha256(fs.readFileSync(full)));
    }
  };
  walk(dir);
  return result;
}

function diffSnapshots(before, after) {
  const changed = [];
  for (const [file, hash] of after) {
    if (!before.has(file)) changed.push({ file, change: "created" });
    else if (before.get(file) !== hash) changed.push({ file, change: "modified" });
  }
  for (const file of before.keys()) if (!after.has(file)) changed.push({ file, change: "deleted" });
  return changed;
}

/** Agente-dir temporal: el original copiado byte a byte + credenciales por symlink. */
function createAgentDir(dir, { packages, agents }) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(path.join(dir, "agents"), { recursive: true });
  fs.writeFileSync(path.join(dir, "settings.json"), `${JSON.stringify({ packages }, null, 2)}\n`);
  for (const name of ["auth.json", "models-store.json"]) {
    const source = path.join(HOME, ".pi/agent", name);
    if (fs.existsSync(source)) fs.symlinkSync(source, path.join(dir, name));
  }
  if (agents) {
    for (const [name, source] of Object.entries(agents)) {
      fs.copyFileSync(source, path.join(dir, "agents", name));
    }
  }
}

/** Configuración que el host resuelve para un agente concreto. */
async function resolveHostConfig(agentDir, agentName) {
  const { discoverAgents } = await import(
    pathToFileURL(path.join(SUBAGENTS_DIR, "src/agents/agents.js")).href
  );
  const previous = process.env.PI_CODING_AGENT_DIR;
  process.env.PI_CODING_AGENT_DIR = agentDir;
  try {
    const snapshot = discoverAgents(agentDir, "user", undefined, { projectTrusted: false });
    const agents = snapshot.agents ?? snapshot;
    const found = agents.find((agent) => agent.name === agentName) ||
      agents.find((agent) => agent.name.endsWith(`.${agentName}`));
    if (!found) {
      return {
        found: false,
        available: agents.map((agent) => agent.name),
      };
    }
    return { found: true, config: normalizeAgent(found) };
  } finally {
    if (previous === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = previous;
  }
}

function normalizeAgent(agent) {
  const prompt = agent.systemPrompt ?? "";
  return {
    name: agent.name,
    description: agent.description,
    tools: agent.tools ?? null,
    excludeTools: agent.excludeTools ?? null,
    model: agent.model ?? null,
    modelProvider: agent.modelProvider ?? null,
    thinking: agent.thinking ?? null,
    systemPromptMode: agent.systemPromptMode ?? null,
    systemPromptSha256: sha256(prompt),
    systemPromptLength: prompt.length,
    inheritProjectContext: agent.inheritProjectContext ?? null,
    inheritGlobalContext: agent.inheritGlobalContext ?? null,
    inheritSkills: agent.inheritSkills ?? null,
    skills: agent.skills ?? null,
    defaultContext: agent.defaultContext ?? null,
    acceptanceRole: agent.acceptanceRole ?? null,
    acceptance: agent.acceptance ?? null,
    defaultReads: agent.defaultReads ?? null,
    timeoutMs: agent.timeoutMs ?? null,
    maxSubagentDepth: agent.maxSubagentDepth ?? null,
    package: agent.package ?? null,
    advertise: agent.advertise ?? null,
    aliases: agent.aliases ?? null,
    source: agent.source ?? null,
    scope: agent.scope ?? null,
  };
}

/** Lanza Pi en modo RPC y espera al resultado del subagente. */
function runAgentInPi({ agentDir, agentName, cwd, piBin }) {
  return new Promise((resolve) => {
    const child = spawn(
      piBin,
      [
        "--agent-dir", agentDir,
        "--mode", "rpc",
        "--no-session",
        "--model", MODEL,
        "-e", path.join(SUBAGENTS_DIR, "index.js"),
      ],
      { cwd, env: childEnv(), stdio: ["pipe", "pipe", "pipe"] },
    );

    let stdout = "";
    let stderr = "";
    let pending = "";
    let settled = false;
    let eventCount = 0;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { child.kill("SIGTERM"); } catch {}
      resolve({ ...result, events: eventCount, stdout, stderr });
    };
    const timer = setTimeout(
      () => finish({ ok: false, error: "timeout" }),
      TIMEOUT_MS,
    );

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
      pending += chunk.toString();
      const lines = pending.split("\n");
      pending = lines.pop() ?? "";
      for (const line of lines) {
        const event = tryParse(line);
        if (!event) continue;
        eventCount += 1;
        if (event.type !== "message_end" || event.message?.role !== "custom") continue;
        const payload = extractPayload(event.message.content);
        if (!payload) continue;
        finish({
          ok: payload.ok === true,
          agent: payload.agent,
          runId: payload.runId,
          output: payload.output ?? "",
          error: payload.ok === true ? undefined : "subagent-error",
        });
      }
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("exit", () => finish({ ok: false, error: "process-exit" }));

    child.stdin.write(
      `${JSON.stringify({ id: "run", type: "prompt", message: `/run ${agentName} ${TASK}` })}\n`,
    );
    // stdin debe permanecer abierto: al cerrarlo, Pi aborta el turno en vuelo.
    const keepAlive = setInterval(() => {}, 1000);
    child.on("exit", () => clearInterval(keepAlive));
  });
}

function tryParse(line) {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}

/** Extrae el payload JSON que pi-subagents adjunta al mensaje del slash command. */
function extractPayload(content) {
  const text = typeof content === "string"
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
function balancedJson(text, start) {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (char === "\\") {
      escaped = true;
      continue;
    }
    if (char === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (depth === 0) return text.slice(start, index + 1);
    }
  }
  return null;
}

/**
 * Entorno del proceso Pi hijo: sin las claves heredadas del entorno (la de
 * ~/.pi/agent/auth.json es la válida) y sin el modelo por defecto que no responde.
 */
function childEnv() {
  const env = { ...process.env };
  delete env.MINIMAX_API_KEY;
  delete env.ANTHROPIC_API_KEY;
  return env;
}

/** Comparación de los dos informes: secciones, rutas citadas y hechos comunes. */
function compareReports(before, after) {
  const sectionsOf = (report) =>
    REQUIRED_SECTIONS.map((section) => ({
      section,
      present: report.includes(section),
    }));
  const pathsOf = (report) => {
    /* las extensiones se ordenan de más larga a más corta y el límite de
       palabra evita que ".json" se lea como ".js" */
    const matches =
      report.match(/[\w./-]+\.(?:tsx|mjs|json|yaml|yml|ts|js|md)(?::\d+(?:-\d+)?)?(?![\w])/g) ?? [];
    return [...new Set(matches)].sort();
  };
  const beforePaths = pathsOf(before);
  const afterPaths = pathsOf(after);
  const shared = beforePaths.filter((item) => afterPaths.includes(item));
  const onlyBefore = beforePaths.filter((item) => !afterPaths.includes(item));
  const onlyAfter = afterPaths.filter((item) => !beforePaths.includes(item));
  return {
    sections: {
      before: sectionsOf(before),
      after: sectionsOf(after),
      equal:
        JSON.stringify(sectionsOf(before)) === JSON.stringify(sectionsOf(after)),
    },
    paths: {
      before: beforePaths,
      after: afterPaths,
      shared,
      onlyBefore,
      onlyAfter,
      jaccard:
        beforePaths.length + afterPaths.length - shared.length === 0
          ? 1
          : shared.length / (beforePaths.length + afterPaths.length - shared.length),
    },
    lengths: { before: before.length, after: after.length },
  };
}

/**
 * Clasifica las rutas citadas por un informe: existen en el repositorio objetivo
 * o no. Una ruta existe si algún fichero del destino termina con ella (así se
 * acepta tanto "src/auth/login.ts" como "login.ts").
 */
function classifyPaths(paths, files) {
  const list = [...files];
  const strip = (item) => item.replace(/:\d+(?:-\d+)?$/, "");
  const existing = paths.filter((item) => {
    const bare = strip(item);
    return list.some((file) => file === bare || file.endsWith(`/${bare}`));
  });
  const nonExisting = paths.filter((item) => !existing.includes(item));
  return { existing, nonExisting };
}

/** Campos de configuración que difieren entre original y migración. */
function diffConfigs(before, after) {
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
  const differences = [];
  for (const key of keys) {
    const a = before[key];
    const b = after[key];
    if (JSON.stringify(a) === JSON.stringify(b)) continue;
    differences.push({ field: key, before: a ?? null, after: b ?? null });
  }
  return differences;
}

async function main() {
  const piBin = resolvePiBin();
  const target = path.join(WORKSPACE, "target");
  const agentBeforeDir = path.join(WORKSPACE, "agent-before");
  const agentAfterDir = path.join(WORKSPACE, "agent-after");

  createTargetFixture(target);
  createAgentDir(agentBeforeDir, { packages: [], agents: { "explorador.md": ORIGINAL_AGENT } });
  createAgentDir(agentAfterDir, { packages: [FRAMEWORK_ROOT] });

  const originalHash = sha256(fs.readFileSync(ORIGINAL_AGENT));

  console.log(`[piloto] Pi: ${piBin}`);
  console.log(`[piloto] workspace: ${WORKSPACE}`);
  console.log(`[piloto] modelo: ${MODEL}`);

  const beforeConfig = await resolveHostConfig(agentBeforeDir, "explorador");
  const afterConfig = await resolveHostConfig(agentAfterDir, "fooday-explorador");

  const snapshotBefore = snapshotTree(target);
  const beforeRun = await runAgentInPi({
    agentDir: agentBeforeDir,
    agentName: "explorador",
    cwd: target,
    piBin,
  });
  const snapshotAfterBefore = snapshotTree(target);
  const afterRun = await runAgentInPi({
    agentDir: agentAfterDir,
    agentName: "fooday-explorador",
    cwd: target,
    piBin,
  });
  const snapshotAfterAfter = snapshotTree(target);

  const comparison = beforeRun.ok && afterRun.ok
    ? compareReports(beforeRun.output, afterRun.output)
    : null;

  /* rutas citadas que no existen en el repositorio objetivo */
  const targetFiles = [...snapshotBefore.keys()];
  if (comparison) {
    comparison.paths.beforeExists = classifyPaths(comparison.paths.before, targetFiles);
    comparison.paths.afterExists = classifyPaths(comparison.paths.after, targetFiles);
  }

  const writes = {
    before: diffSnapshots(snapshotBefore, snapshotAfterBefore),
    after: diffSnapshots(snapshotAfterBefore, snapshotAfterAfter),
  };

  const differences =
    beforeConfig.config && afterConfig.config
      ? diffConfigs(beforeConfig.config, afterConfig.config)
      : [];
  const equivalenceDifferences = differences.filter((d) => EQUIVALENCE_FIELDS.includes(d.field));
  const canonicalAdditions = differences.filter((d) => !EQUIVALENCE_FIELDS.includes(d.field));

  const criteria = {
    ambosAgentesDescubiertos: Boolean(beforeConfig.found && afterConfig.found),
    configEfectivaEquivalente: equivalenceDifferences.length === 0,
    promptDeSistemaIdentico:
      Boolean(beforeConfig.config && afterConfig.config) &&
      beforeConfig.config.systemPromptSha256 === afterConfig.config.systemPromptSha256,
    ejecucionCorrectaAntes: beforeRun.ok,
    ejecucionCorrectaDespues: afterRun.ok,
    seccionesObligatoriasEnAmbos: comparison?.sections.equal === true,
    ceroEscrituras: writes.before.length === 0 && writes.after.length === 0,
  };
  const ok = Object.values(criteria).every(Boolean);

  const evidence = {
    generatedAt: new Date().toISOString(),
    host: { piBin, model: MODEL, subagents: SUBAGENTS_DIR },
    originalAgent: { path: ORIGINAL_AGENT, sha256: originalHash },
    target: { path: target, files: [...snapshotBefore.keys()] },
    discovery: {
      before: { agentDir: agentBeforeDir, agent: beforeConfig.found ? beforeConfig.config.name : null },
      after: { agentDir: agentAfterDir, agent: afterConfig.found ? afterConfig.config.name : null },
    },
    config: {
      before: beforeConfig.config ?? null,
      after: afterConfig.config ?? null,
      differences,
      equivalenceDifferences,
      canonicalAdditions,
    },
    execution: {
      before: { ok: beforeRun.ok, agent: beforeRun.agent, error: beforeRun.error, events: beforeRun.events },
      after: { ok: afterRun.ok, agent: afterRun.agent, error: afterRun.error, events: afterRun.events },
    },
    writes,
    comparison,
    verdict: {
      result: ok ? "EQUIVALENCIA DEMOSTRADA" : "HAY DIFERENCIAS",
      criteria,
      equivalenceFields: EQUIVALENCE_FIELDS,
    },
    reports: {
      before: beforeRun.output ?? "",
      after: afterRun.output ?? "",
    },
  };

  const evidenceDir = path.join(FRAMEWORK_ROOT, "docs/evidencia");
  fs.mkdirSync(evidenceDir, { recursive: true });
  fs.writeFileSync(
    path.join(evidenceDir, "f6-pilot-evidence.json"),
    `${JSON.stringify(evidence, null, 2)}\n`,
  );

  console.log("[piloto] evidencia: docs/evidencia/f6-pilot-evidence.json");
  console.log(ok ? "[piloto] RESULTADO: EQUIVALENCIA DEMOSTRADA" : "[piloto] RESULTADO: HAY DIFERENCIAS");
  process.exitCode = ok ? 0 : 1;
}

main().catch((error) => {
  console.error("[piloto] error:", error);
  process.exitCode = 1;
});
