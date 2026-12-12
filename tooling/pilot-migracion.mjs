#!/usr/bin/env node
/**
 * Piloto de migración (F7) · equipo completo de `equipo-dev` → formato canónico.
 *
 * Para cada rol del equipo compara el agente ORIGINAL con su migración en dos planos:
 *
 *   1. CONFIGURACIÓN EFECTIVA: lo que el host (pi-subagents) resuelve a partir de cada
 *      definición, campo a campo. Se usa `discoverAgents()` con PI_CODING_AGENT_DIR
 *      apuntando a cada agent-dir de prueba, que es exactamente lo que hace Pi cuando
 *      se le pasa `--agent-dir`.
 *   2. EJECUCIÓN REAL: se lanza Pi en modo RPC con /run <agente> sobre un repositorio
 *      fixture determinista (una COPIA por agente, para que las escrituras del rol
 *      escritor no contaminen la comparación) y se comparan los informes producidos, el
 *      descubrimiento del agente y las escrituras.
 *
 * Los agentes originales NUNCA se modifican: se copian byte a byte a un agent-dir temporal.
 *
 * Variables de entorno:
 *   PILOT_WORKSPACE   directorio de trabajo (por defecto $HOME/.fooday/compat/f7/pilot)
 *   PILOT_MODEL       modelo del host (por defecto minimax/MiniMax-M3.1-Flash)
 *   PILOT_TIMEOUT_MS  presupuesto por ejecución (por defecto 300000)
 *   PI_BIN            binario de Pi (por defecto el Pi del shell hermano, luego `pi`)
 *   PI_SUBAGENTS_DIR  instalación de pi-subagents (por defecto ~/.pi/agent/npm/node_modules/pi-subagents)
 *   ORIGINAL_DIR      directorio de los agentes originales (por defecto ~/.pi/agent/agents)
 *   PILOT_ONLY        limita el piloto a un rol (por defecto: todos)
 */

import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const FRAMEWORK_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HOME = os.homedir();

const WORKSPACE = process.env.PILOT_WORKSPACE || path.join(HOME, ".fooday/compat/f7/pilot");
const MODEL = process.env.PILOT_MODEL || "minimax/MiniMax-M3.1-Flash";
const TIMEOUT_MS = Number(process.env.PILOT_TIMEOUT_MS || 300_000);
const SUBAGENTS_DIR =
  process.env.PI_SUBAGENTS_DIR || path.join(HOME, ".pi/agent/npm/node_modules/pi-subagents");
const ORIGINAL_DIR = process.env.ORIGINAL_DIR || path.join(HOME, ".pi/agent/agents");

/**
 * Especificación de cada rol. `sections` son las secciones obligatorias del formato de
 * salida del original; `writes` dice si el rol DEBE escribir (el constructor) o NO.
 */
const ROLES = [
  {
    role: "explorador",
    id: "fooday-explorador",
    writes: false,
    sections: ["Resumen de la estructura", "Archivos clave", "Hallazgos importantes"],
    task:
      "Mapea el repositorio actual y enfócate en el flujo de autenticación (login).",
  },
  {
    role: "planificador",
    id: "fooday-planificador",
    writes: false,
    sections: ["Objetivo", "Alcance", "Pasos", "Criterios de aceptación", "Riesgos y orden"],
    task:
      "Objetivo: validar la contraseña del login antes de crear la sesión.\n\n" +
      "Hallazgos de la exploración:\n" +
      "- src/auth/login.js compara la contraseña con process.env.ADMIN_PW y devuelve false si falta alguna.\n" +
      "- src/auth/session.js firma la sesión con un UUID (randomUUID).\n" +
      "- tests/auth.test.js cubre login() pero no valida contraseñas vacías.\n\n" +
      "Restricciones: no tocar src/auth/session.js; el cambio debe poder deshacerse en un commit.",
  },
  {
    role: "oraculo",
    id: "fooday-oraculo",
    writes: false,
    sections: ["Veredicto", "Suposiciones a validar", "Riesgos", "Cambios recomendados"],
    task:
      "Cuestiona este plan y di qué ajustar:\n\n" +
      "PLAN:\n1. En src/auth/login.js, añadir isValidPassword(password) que devuelva false con contraseña vacía y true sólo si coincide con process.env.ADMIN_PW.\n" +
      "2. En tests/auth.test.js, añadir un test para la contraseña vacía.\n" +
      "3. Al terminar, desplegar a producción.\n\n" +
      "Contexto: el login actual compara la contraseña en claro con la variable de entorno ADMIN_PW.",
  },
  {
    role: "constructor",
    id: "fooday-constructor",
    writes: true,
    sections: ["Cambios aplicados", "Verificación", "Desviaciones"],
    task:
      "Implementa este plan:\n\n" +
      "1. En src/auth/login.js, añade y exporta la función isValidPassword(password) que devuelva false si la contraseña está vacía y true sólo si coincide con process.env.ADMIN_PW.\n" +
      "2. En tests/auth.test.js, añade un test que compruebe que isValidPassword devuelve false con la contraseña vacía.\n\n" +
      "Verificación: ejecuta `npm test` y reporta la salida real. No hagas commit.",
  },
  {
    role: "revisor",
    id: "fooday-revisor",
    writes: false,
    sections: ["Hallazgos", "Verificado", "Por confirmar"],
    task:
      "Audita estos cambios:\n\n" +
      "- src/auth/login.js: se añadió isValidPassword(password) que compara con process.env.ADMIN_PW.\n" +
      "- tests/auth.test.js: se añadió un test de contraseña vacía.\n\n" +
      "Rutas a revisar: src/auth/login.js, tests/auth.test.js\n" +
      "Contexto de la tarea: validar la contraseña del login antes de crear la sesión.",
  },
];

/**
 * Campos de configuración que deben ser IDÉNTICOS en la migración: los que
 * deciden qué puede hacer el agente y con qué modelo.
 * Nota: `tools` no se compara en crudo porque la migración AÑADE `excludeTools`
 * (cinturón de seguridad); lo que se compara es el conjunto efectivo de
 * herramientas, calculado como `tools` menos `excludeTools`.
 */
const EQUIVALENCE_FIELDS = [
  "effectiveTools",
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

/**
 * Diferencias permitidas: son deliberadas y están documentadas.
 *   excludeTools  cinturón de seguridad; el conjunto efectivo de herramientas no cambia
 *   defaultReads  enriquecimiento de solo lectura (el host inyecta un fichero)
 *   acceptance    los criterios del formato de salida, codificados y verificables
 *   timeoutMs / maxSubagentDepth  límites de ejecución explícitos
 *   package / advertise / name / source / scope  procedencia y nomenclatura (D-B)
 *   description   reformulada: mismo significado, mejor redacted
 */
const ALLOWED_DIFFERENCES = [
  "excludeTools",
  "defaultReads",
  "acceptance",
  "timeoutMs",
  "maxSubagentDepth",
  "package",
  "advertise",
  "name",
  "source",
  "scope",
  "description",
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

/** Fixture determinista: el repositorio de ejemplo sobre el que trabaja el equipo. */
const FIXTURE_FILES = {
  "package.json": `{
  "name": "acme-billing",
  "version": "0.3.1",
  "scripts": { "test": "node --test" }
}
`,
  "README.md": "# Acme Billing\nServicio de facturación. Autenticación en src/auth/.\n",
  "src/auth/login.js":
    'export function login(user, password) {\n  if (!user || !password) return false;\n  return user === "admin" && password === process.env.ADMIN_PW;\n}\n',
  "src/auth/session.js":
    'import { randomUUID } from "node:crypto";\nexport function createSession(user) {\n  return `${user}-${randomUUID()}`;\n}\n',
  "tests/auth.test.js":
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\nimport { login } from "../src/auth/login.js";\n\ntest("login rechaza usuario vacío", () => {\n  assert.equal(login("", "x"), false);\n});\n',
  "docs/arquitectura.md":
    "# Arquitectura\nEl login valida contra ADMIN_PW y la sesión se firma con un UUID.\n",
};

function createTargetFixture(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  for (const [relative, content] of Object.entries(FIXTURE_FILES)) {
    const full = path.join(dir, relative);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  }
}

/** Huella del contenido del repositorio, para demostrar qué escribe cada agente. */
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

/** Agent-dir temporal: el original copiado byte a byte + credenciales por symlink. */
function createAgentDir(dir, { packages, agents }) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(path.join(dir, "agents"), { recursive: true });
  fs.writeFileSync(path.join(dir, "settings.json"), `${JSON.stringify({ packages }, null, 2)}\n`);
  for (const name of ["auth.json", "models-store.json"]) {
    const source = path.join(HOME, ".pi/agent", name);
    if (fs.existsSync(source)) fs.symlinkSync(source, path.join(dir, name));
  }
  for (const [name, source] of Object.entries(agents ?? {})) {
    fs.copyFileSync(source, path.join(dir, "agents", name));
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
      return { found: false, available: agents.map((agent) => agent.name) };
    }
    return { found: true, config: normalizeAgent(found) };
  } finally {
    if (previous === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = previous;
  }
}

function normalizeAgent(agent) {
  const prompt = agent.systemPrompt ?? "";
  const tools = String(agent.tools ?? "").split(",").map((t) => t.trim()).filter(Boolean);
  const excluded = String(agent.excludeTools ?? "").split(",").map((t) => t.trim()).filter(Boolean);
  return {
    name: agent.name,
    description: agent.description,
    tools: agent.tools ?? null,
    excludeTools: agent.excludeTools ?? null,
    /** conjunto efectivo: lo que el agente puede usar de verdad */
    effectiveTools: tools.filter((tool) => !excluded.includes(tool)),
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
function runAgentInPi({ agentDir, agentName, cwd, piBin, task }) {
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
      `${JSON.stringify({ id: "run", type: "prompt", message: `/run ${agentName} ${task}` })}\n`,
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

/** Entorno del proceso Pi hijo: sin las claves heredadas del entorno. */
function childEnv() {
  const env = { ...process.env };
  delete env.MINIMAX_API_KEY;
  delete env.ANTHROPIC_API_KEY;
  return env;
}

/** Compara los dos informes: secciones obligatorias presentes. */
function compareReports(before, after, sections) {
  const of = (report) => sections.map((section) => ({ section, present: report.includes(section) }));
  const beforeSections = of(before);
  const afterSections = of(after);
  return {
    sections: { before: beforeSections, after: afterSections, equal: JSON.stringify(beforeSections) === JSON.stringify(afterSections) },
    lengths: { before: before.length, after: after.length },
  };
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

/** Ejecuta el piloto de un rol: original y migración, cada uno con su copia del fixture. */
async function pilotRole(spec, piBin) {
  const base = path.join(WORKSPACE, spec.role);
  const targetBefore = path.join(base, "target-before");
  const targetAfter = path.join(base, "target-after");
  const agentBeforeDir = path.join(base, "agent-before");
  const agentAfterDir = path.join(base, "agent-after");

  const originalPath = path.join(ORIGINAL_DIR, `${spec.role}.md`);
  createTargetFixture(targetBefore);
  createTargetFixture(targetAfter);
  createAgentDir(agentBeforeDir, { packages: [], agents: { [`${spec.role}.md`]: originalPath } });
  createAgentDir(agentAfterDir, { packages: [FRAMEWORK_ROOT] });

  const beforeConfig = await resolveHostConfig(agentBeforeDir, spec.role);
  const afterConfig = await resolveHostConfig(agentAfterDir, spec.id);

  const snapshotBefore = snapshotTree(targetBefore);
  const beforeRun = await runAgentInPi({
    agentDir: agentBeforeDir,
    agentName: spec.role,
    cwd: targetBefore,
    piBin,
    task: spec.task,
  });
  const writesBefore = diffSnapshots(snapshotBefore, snapshotTree(targetBefore));

  const snapshotAfter = snapshotTree(targetAfter);
  const afterRun = await runAgentInPi({
    agentDir: agentAfterDir,
    agentName: spec.id,
    cwd: targetAfter,
    piBin,
    task: spec.task,
  });
  const writesAfter = diffSnapshots(snapshotAfter, snapshotTree(targetAfter));

  const comparison = beforeRun.ok && afterRun.ok
    ? compareReports(beforeRun.output, afterRun.output, spec.sections)
    : null;

  const differences =
    beforeConfig.config && afterConfig.config
      ? diffConfigs(beforeConfig.config, afterConfig.config)
      : [];
  const equivalenceDifferences = differences.filter((d) => EQUIVALENCE_FIELDS.includes(d.field));
  const unexpectedDifferences = differences.filter((d) => !ALLOWED_DIFFERENCES.includes(d.field));
  const documentedDifferences = differences.filter((d) => ALLOWED_DIFFERENCES.includes(d.field));

  /* escrituras esperadas: el rol escritor debe tocar ficheros; los de solo lectura, ninguno */
  const writesAsExpected = spec.writes
    ? writesBefore.length > 0 && writesAfter.length > 0
    : writesBefore.length === 0 && writesAfter.length === 0;

  const criteria = {
    ambosAgentesDescubiertos: Boolean(beforeConfig.found && afterConfig.found),
    configEfectivaEquivalente: equivalenceDifferences.length === 0,
    sinDiferenciasInesperadas: unexpectedDifferences.length === 0,
    promptDeSistemaIdentico:
      Boolean(beforeConfig.config && afterConfig.config) &&
      beforeConfig.config.systemPromptSha256 === afterConfig.config.systemPromptSha256,
    ejecucionCorrectaAntes: beforeRun.ok,
    ejecucionCorrectaDespues: afterRun.ok,
    seccionesObligatoriasEnAmbos: comparison?.sections.equal === true,
    escriturasSegunElRol: writesAsExpected,
  };
  const ok = Object.values(criteria).every(Boolean);

  return {
    rol: spec.role,
    id: spec.id,
    ok,
    original: { path: originalPath, sha256: sha256(fs.readFileSync(originalPath)) },
    discovery: {
      before: { agentDir: agentBeforeDir, agent: beforeConfig.found ? beforeConfig.config.name : null },
      after: { agentDir: agentAfterDir, agent: afterConfig.found ? afterConfig.config.name : null },
    },
    config: {
      before: beforeConfig.config ?? null,
      after: afterConfig.config ?? null,
      differences,
      equivalenceDifferences,
      documentedDifferences,
      unexpectedDifferences,
    },
    execution: {
      before: { ok: beforeRun.ok, agent: beforeRun.agent, error: beforeRun.error, events: beforeRun.events },
      after: { ok: afterRun.ok, agent: afterRun.agent, error: afterRun.error, events: afterRun.events },
    },
    writes: { before: writesBefore, after: writesAfter },
    comparison,
    criteria,
    reports: { before: beforeRun.output ?? "", after: afterRun.output ?? "" },
  };
}

async function main() {
  const piBin = resolvePiBin();
  const only = process.env.PILOT_ONLY;
  const specs = only ? ROLES.filter((spec) => spec.role === only) : ROLES;
  if (!specs.length) throw new Error(`PILOT_ONLY=${only} no coincide con ningún rol`);

  fs.mkdirSync(WORKSPACE, { recursive: true });
  console.log(`[piloto] Pi: ${piBin}`);
  console.log(`[piloto] workspace: ${WORKSPACE}`);
  console.log(`[piloto] modelo: ${MODEL}`);

  const results = [];
  for (const spec of specs) {
    console.log(`[piloto] ── ${spec.role} → ${spec.id} ──`);
    const result = await pilotRole(spec, piBin);
    results.push(result);
    console.log(`[piloto] ${result.ok ? "EQUIVALENCIA DEMOSTRADA" : "HAY DIFERENCIAS"} (${spec.role})`);
    for (const [key, value] of Object.entries(result.criteria)) {
      if (!value) console.log(`[piloto]   ✗ ${key}`);
    }
  }

  const evidence = {
    generatedAt: new Date().toISOString(),
    host: { piBin, model: MODEL, subagents: SUBAGENTS_DIR },
    fixture: FIXTURE_FILES,
    roles: results,
    verdict: {
      result: results.every((result) => result.ok) ? "EQUIVALENCIA DEMOSTRADA" : "HAY DIFERENCIAS",
      equivalenceFields: EQUIVALENCE_FIELDS,
      allowedDifferences: ALLOWED_DIFFERENCES,
    },
  };

  const evidenceDir = path.join(FRAMEWORK_ROOT, "docs/evidencia");
  fs.mkdirSync(evidenceDir, { recursive: true });
  fs.writeFileSync(
    path.join(evidenceDir, "f7-equipo-evidence.json"),
    `${JSON.stringify(evidence, null, 2)}\n`,
  );

  console.log("[piloto] evidencia: docs/evidencia/f7-equipo-evidence.json");
  console.log(`[piloto] RESULTADO: ${evidence.verdict.result}`);
  process.exitCode = evidence.verdict.result === "EQUIVALENCIA DEMOSTRADA" ? 0 : 1;
}

main().catch((error) => {
  console.error("[piloto] error:", error);
  process.exitCode = 1;
});
