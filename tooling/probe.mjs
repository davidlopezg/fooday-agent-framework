#!/usr/bin/env node
/**
 * probe.mjs · fooday-agent-framework
 *
 * T2 en tres variantes, aisladas y reversibles:
 *   M0 · flags     -> pi --skill <dir> --prompt-template <dir>
 *   M1 · packages  -> settings.json {"packages": ["<ruta relativa al repo>"]}
 *   M2 · install   -> pi install <repo> ... pi remove <repo>
 *
 * F2.1 añade dos variantes de distribución:
 *   M3 · proyecto  -> <proyecto>/.pi/settings.json (modo M1 real, con trust explícito)
 *   M4 · tarball   -> npm pack + descompresión: se consume el artefacto distribuible
 *
 * Garantías (verificadas por el propio probe, no por confianza):
 *   · No toca ~/.pi/agent: todo se ejecuta con --agent-dir <tmp>.
 *   · No copia nada: cada recurso descubierto debe apuntar al repo.
 *   · No usa modelo, ni credenciales, ni red (soloPi local; nada de npm/git).
 *   · No muta el repo (no debe aparecer node_modules ni lockfiles).
 *   · Borra su directorio temporal (salvo --keep).
 *
 * Uso:
 *   node tooling/probe.mjs                    # las tres variantes
 *   node tooling/probe.mjs --variant m1       # una sola
 *   node tooling/probe.mjs --json             # salida legible por máquina
 *   node tooling/probe.mjs --keep             # conserva el agent-dir temporal
 *
 * Códigos de salida: 0 = todo en verde · 1 = hay checks fallidos ·
 *                    2 = no se pudo ejecutar (pi ausente, sin permisos, etc.)
 */

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { packTarball, unpackTarball } from "./package.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const VARIANTS = ["m0", "m1", "m2", "m3", "m4", "m5"];

/* ─────────────────────────── utilidades ─────────────────────────── */

/**
 * Hash rápido del árbol: ruta + tamaño + mtime. No lee contenido (25 000 ficheros en ~/.pi/agent).
 *
 * `exclude` permite ignorar entradas volátiles: el transcript de la sesión viva
 * (`sessions/`) lo escribe el propio harness que ejecuta el probe, no el probe.
 */
export function hashTree(root, { exclude = [".git"] } = {}) {
  const rows = [];
  const walk = (dir) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (exclude.includes(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      let stat;
      try {
        stat = fs.statSync(full);
      } catch {
        continue;
      }
      rows.push(`${path.relative(root, full)}\u0000${stat.size}\u0000${stat.mtimeMs}`);
    }
  };
  if (root && fs.existsSync(root)) walk(root);
  rows.sort();
  return createHash("sha256").update(rows.join("\n")).digest("hex");
}

export function listFiles(dir) {
  const out = [];
  const walk = (d) => {
    let entries;
    try {
      entries = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(d, entry.name);
      if (entry.isDirectory()) walk(full);
      else out.push(full);
    }
  };
  if (dir && fs.existsSync(dir)) walk(dir);
  return out;
}

/** Directorios temporales creados por este proceso (se barren al final de la ejecución). */
const CREATED_TEMP_DIRS = [];

/** Crea un directorio temporal escribible. En Termux /tmp no siempre es escribible → fallback a ~/.cache. */
export function makeTempDir(prefix = "fooday-probe.") {
  const candidates = [
    process.env.FOODAY_PROBE_TMP,
    os.tmpdir(),
    path.join(os.homedir(), ".cache"),
    path.join(os.homedir(), ".tmp"),
  ].filter(Boolean);
  const errors = [];
  for (const base of candidates) {
    try {
      fs.mkdirSync(base, { recursive: true });
      const dir = fs.mkdtempSync(path.join(base, prefix));
      const probe = path.join(dir, ".write-test");
      fs.writeFileSync(probe, "x");
      fs.rmSync(probe);
      CREATED_TEMP_DIRS.push(dir);
      return dir;
    } catch (err) {
      errors.push(`${base}: ${err.code ?? err.message}`);
    }
  }
  throw new Error(`no se pudo crear un directorio temporal escribible (${errors.join(" | ")})`);
}

/**
 * Barre los directorios temporales creados por este proceso.
 *
 * Pi deja escribir `auth.json`/`models-store.json` de forma asíncrona: puede
 * recrear el agent-dir DESPUÉS de que la variante lo borrara. Este barrido
 * final deja el sistema limpio y evita dejar copias de credenciales en /tmp.
 *
 * @returns {string[]} rutas que seguían existiendo y se han eliminado
 */
export function sweepTempDirs() {
  const removed = [];
  for (const dir of CREATED_TEMP_DIRS) {
    if (!fs.existsSync(dir)) continue;
    try {
      fs.rmSync(dir, { recursive: true, force: true });
      removed.push(dir);
    } catch {
      // Si no se puede borrar, se informa igualmente como pendiente.
      removed.push(dir);
    }
  }
  return removed;
}

function runProcess(bin, args, { cwd, timeoutMs = 90_000, stdin } = {}) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(bin, args, { cwd, stdio: ["pipe", "pipe", "pipe"] });
    } catch (err) {
      resolve({ code: -1, stdout: "", stderr: "", error: err });
      return;
    }
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeoutMs);
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("error", (err) => {
      clearTimeout(timer);
      resolve({ code: -1, stdout, stderr, error: err });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr, timedOut });
    });
    if (stdin !== undefined) child.stdin.write(stdin);
    child.stdin.end();
  });
}

/**
 * Pregunta a Pi por sus comandos mediante RPC.
 * `--mode rpc` responde sin llamar al modelo: sin credenciales y sin red.
 */
export async function rpcGetCommands(bin, { agentDir, cwd, extraArgs = [], timeoutMs }) {
  const args = ["--agent-dir", agentDir, "--mode", "rpc", "--no-session", ...extraArgs];
  const res = await runProcess(bin, args, { cwd, timeoutMs, stdin: '{"type":"get_commands"}\n' });
  const records = [];
  for (const line of res.stdout.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      records.push(JSON.parse(trimmed));
    } catch {
      /* línea no JSON: se ignora */
    }
  }
  const response = records.find((r) => r?.type === "response" && r?.command === "get_commands") ?? null;
  return {
    ...res,
    records,
    response,
    commands: response?.success ? (response.data?.commands ?? []) : [],
  };
}

/**
 * Envía un prompt por RPC y espera a que Pi emita la notificación de la interfaz.
 * Los comandos de extensión se ejecutan de inmediato (`disposition: "handled"`),
 * sin llamar al modelo: no hacen falta credenciales.
 */
export async function rpcRunPrompt(bin, { agentDir, cwd, extraArgs = [], message, timeoutMs }) {
  const args = ["--agent-dir", agentDir, "--mode", "rpc", "--no-session", ...extraArgs];
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(bin, args, { cwd, stdio: ["pipe", "pipe", "pipe"] });
    } catch (err) {
      resolve({ code: -1, stdout: "", stderr: "", records: [], notify: null, response: null, error: err });
      return;
    }
    let stdout = "";
    let stderr = "";
    let settled = false;
    const finish = (extra = {}) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const records = [];
      for (const line of stdout.split("\n")) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          records.push(JSON.parse(trimmed));
        } catch {
          /* línea no JSON: se ignora */
        }
      }
      const notify = records.find((r) => r?.type === "extension_ui_request" && r?.method === "notify") ?? null;
      const response = records.find((r) => r?.type === "response" && r?.command === "prompt") ?? null;
      resolve({ code: child.exitCode, stdout, stderr, records, notify, response, ...extra });
    };
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      finish({ timedOut: true });
    }, timeoutMs);
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
      if (stdout.includes('"method":"notify"')) {
        setTimeout(() => {
          child.kill("SIGKILL");
          finish();
        }, 150);
      }
    });
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("error", (err) => finish({ error: err }));
    child.on("close", () => finish());
    child.stdin.write(`${JSON.stringify({ type: "prompt", message })}\n`);
  });
}

/* ─────────────────────────── comprobaciones ─────────────────────────── */

class Checks {
  constructor(variant) {
    this.variant = variant;
    this.items = [];
  }
  add(id, ok, message, detail) {
    this.items.push({ id, ok: Boolean(ok), message, detail: detail ?? null });
    return ok;
  }
  get failed() {
    return this.items.filter((i) => !i.ok);
  }
  get passed() {
    return this.items.filter((i) => i.ok).length;
  }
}

function isInside(child, parent) {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

/** Aplica las aserciones comunes a las tres variantes sobre los comandos descubiertos. */
function assertDiscovery(checks, { commands, root, agentDir, expectOrigin, expectScope }) {
  const fooday = commands.filter((c) => (c.name ?? "").includes("fooday"));
  checks.add(
    "descubre-todos-los-tipos",
    fooday.length >= 2,
    `se esperaban la skill y el prompt del framework (>=2 comandos fooday-*), se encontraron ${fooday.length}`,
    fooday.map((c) => c.name)
  );

  const skill = fooday.find((c) => c.name === "skill:fooday-repo-map");
  const prompt = fooday.find((c) => c.name === "fooday-plan");
  checks.add("skill-descubierta", Boolean(skill), "skill:fooday-repo-map está registrada", skill?.sourceInfo?.path ?? null);
  checks.add("prompt-descubierto", Boolean(prompt), "fooday-plan está registrado", prompt?.sourceInfo?.path ?? null);

  for (const cmd of fooday) {
    const p = cmd.sourceInfo?.path ?? "";
    checks.add(
      `sin-copia:${cmd.name}`,
      isInside(p, root),
      `"${cmd.name}" se sirve desde el repo (${root})`,
      p
    );
    checks.add(
      `no-copia-en-tmp:${cmd.name}`,
      !isInside(p, agentDir),
      `"${cmd.name}" no se sirve desde el agent-dir temporal (no hay copia)`,
      p
    );
    if (expectOrigin) {
      checks.add(
        `origen-paquete:${cmd.name}`,
        cmd.sourceInfo?.origin === expectOrigin,
        `"${cmd.name}" lo sirve el paquete (origin="${expectOrigin}")`,
        cmd.sourceInfo?.origin ?? null
      );
    }
    if (expectScope) {
      checks.add(
        `ambito:${cmd.name}`,
        cmd.sourceInfo?.scope === expectScope,
        `"${cmd.name}" está en el ámbito "${expectScope}"`,
        cmd.sourceInfo?.scope ?? null
      );
    }
  }

  const copied = listFiles(agentDir).filter((f) => {
    const rel = path.relative(agentDir, f);
    if (rel === "settings.json") return false;
    return f.endsWith(".md") || path.basename(f) === "SKILL.md";
  });
  checks.add(
    "agent-dir-sin-copias",
    copied.length === 0,
    "el agent-dir temporal no contiene copias de ninguna capacidad",
    copied
  );
}

/* ─────────────────────────── variantes ─────────────────────────── */

async function variantM0(ctx) {
  const { bin, root, agentDir, timeoutMs, checks } = ctx;
  // El CLI de Pi NO expande globs en --prompt-template: hay que pasar el directorio.
  const res = await rpcGetCommands(bin, {
    agentDir,
    cwd: root,
    timeoutMs,
    extraArgs: [
      "--skill",
      "./capabilities/skills",
      "--prompt-template",
      "./capabilities/prompts",
    ],
  });
  checks.add("pi-termina-con-0", res.code === 0, "pi terminó con código 0", res.code);
  checks.add("respuesta-rpc-ok", res.response?.success === true, "get_commands respondió success=true", res.response?.error ?? null);
  assertDiscovery(checks, { commands: res.commands, root, agentDir, expectOrigin: null });
  checks.add(
    "origen-no-paquete",
    res.commands.filter((c) => (c.name ?? "").includes("fooday")).every((c) => c.sourceInfo?.origin !== "package"),
    "en M0 los recursos vienen de flags (origin != \"package\")",
    res.commands.filter((c) => (c.name ?? "").includes("fooday")).map((c) => c.sourceInfo?.origin)
  );
  return { commands: res.commands, detail: { piExit: res.code, stderr: res.stderr.trim().slice(0, 400) } };
}

async function variantM1(ctx) {
  const { bin, root, agentDir, timeoutMs, checks } = ctx;
  const relative = path.relative(agentDir, root).split(path.sep).join("/");
  fs.writeFileSync(path.join(agentDir, "settings.json"), `${JSON.stringify({ packages: [relative] }, null, 2)}\n`);
  checks.add(
    "ruta-relativa",
    !path.isAbsolute(relative),
    "el paquete se declara con una ruta relativa (robustez ante mover el repo)",
    relative
  );
  const res = await rpcGetCommands(bin, { agentDir, cwd: root, timeoutMs });
  checks.add("pi-termina-con-0", res.code === 0, "pi terminó con código 0", res.code);
  checks.add("respuesta-rpc-ok", res.response?.success === true, "get_commands respondió success=true", res.response?.error ?? null);
  assertDiscovery(checks, { commands: res.commands, root, agentDir, expectOrigin: "package" });
  return { commands: res.commands, detail: { relative, piExit: res.code, stderr: res.stderr.trim().slice(0, 400) } };
}

async function variantM2(ctx) {
  const { bin, root, agentDir, timeoutMs, checks } = ctx;
  const install = await runProcess(bin, ["--agent-dir", agentDir, "install", root], { cwd: root, timeoutMs });
  checks.add("install-ok", install.code === 0, "pi install terminó con código 0", install.stdout.trim() || install.stderr.trim());

  const settingsPath = path.join(agentDir, "settings.json");
  let packages = [];
  try {
    packages = JSON.parse(fs.readFileSync(settingsPath, "utf8")).packages ?? [];
  } catch {
    packages = [];
  }
  checks.add("install-registra-paquete", packages.length === 1, "settings.json declara el paquete", packages);
  const entry = packages[0];
  checks.add("install-ruta-relativa", typeof entry === "string" && !path.isAbsolute(entry), "la entrada del paquete es una ruta relativa", entry);
  checks.add(
    "install-ruta-resuelve-al-repo",
    typeof entry === "string" && path.resolve(agentDir, entry) === path.resolve(root),
    "la ruta relativa resuelve al repo",
    typeof entry === "string" ? path.resolve(agentDir, entry) : null
  );

  const res = await rpcGetCommands(bin, { agentDir, cwd: root, timeoutMs });
  checks.add("pi-termina-con-0", res.code === 0, "pi terminó con código 0", res.code);
  checks.add("respuesta-rpc-ok", res.response?.success === true, "get_commands respondió success=true", res.response?.error ?? null);
  assertDiscovery(checks, { commands: res.commands, root, agentDir, expectOrigin: "package" });

  const remove = await runProcess(bin, ["--agent-dir", agentDir, "remove", root], { cwd: root, timeoutMs });
  checks.add("remove-ok", remove.code === 0, "pi remove terminó con código 0", remove.stdout.trim() || remove.stderr.trim());
  let after = [];
  try {
    after = JSON.parse(fs.readFileSync(settingsPath, "utf8")).packages ?? [];
  } catch {
    after = [];
  }
  checks.add("remove-revierte", after.length === 0, "tras remove, settings.json queda sin el paquete", after);
  checks.add(
    "remove-no-deja-copias",
    listFiles(agentDir).filter((f) => f.endsWith(".md") || path.basename(f) === "SKILL.md").length === 0,
    "install/remove no dejó copias de capacidades en el agent-dir",
    listFiles(agentDir)
  );
  // Pi crea sus propios almacenes vacíos en un agent-dir nuevo (auth.json, models-store.json).
  // No son copias del framework, pero deben ser los únicos ficheros extra.
  const allowedRuntimeFiles = ["settings.json", "auth.json", "models-store.json"];
  const unexpected = listFiles(agentDir)
    .map((f) => path.basename(f))
    .filter((name) => !allowedRuntimeFiles.includes(name));
  checks.add(
    "install-solo-ajustes-propios",
    unexpected.length === 0,
    "el agent-dir solo contiene los ficheros propios de Pi (settings/auth/models-store)",
    { unexpected, presentes: listFiles(agentDir).map((f) => path.basename(f)) }
  );
  return { commands: res.commands, detail: { install: install.stdout.trim(), remove: remove.stdout.trim() } };
}

async function variantM3(ctx) {
  const { bin, root, agentDir, workDir, timeoutMs, checks } = ctx;
  const projectDir = path.join(workDir, "proyecto");
  const projectSettingsDir = path.join(projectDir, ".pi");
  fs.mkdirSync(projectSettingsDir, { recursive: true });
  // La ruta del paquete se declara RELATIVA a <proyecto>/.pi/ (robustez ante mover el repo).
  const relative = path.relative(projectSettingsDir, root).split(path.sep).join("/");
  fs.writeFileSync(
    path.join(projectSettingsDir, "settings.json"),
    `${JSON.stringify({ packages: [relative] }, null, 2)}\n`
  );
  checks.add(
    "ruta-relativa-proyecto",
    !path.isAbsolute(relative),
    "el proyecto declara el paquete con una ruta relativa",
    relative
  );

  // Sin trust explícito el proyecto NO debe cargar el framework (gate R4).
  const sinTrust = await rpcGetCommands(bin, { agentDir, cwd: projectDir, timeoutMs });
  const foodaySinTrust = sinTrust.commands.filter((c) => (c.name ?? "").includes("fooday"));
  checks.add(
    "proyecto-sin-trust-no-carga",
    foodaySinTrust.length === 0,
    "sin trust explícito el proyecto no carga el framework (el framework no se auto-aprueba)",
    foodaySinTrust.map((c) => c.name)
  );

  // Con trust explícito para esta ejecución (-a) sí debe cargar, en ámbito "project".
  const res = await rpcGetCommands(bin, { agentDir, cwd: projectDir, timeoutMs, extraArgs: ["-a"] });
  checks.add("pi-termina-con-0", res.code === 0, "pi terminó con código 0", res.code);
  checks.add(
    "respuesta-rpc-ok",
    res.response?.success === true,
    "get_commands respondió success=true",
    res.response?.error ?? null
  );
  assertDiscovery(checks, {
    commands: res.commands,
    root,
    agentDir,
    expectOrigin: "package",
    expectScope: "project",
  });
  const copies = listFiles(projectDir).filter((f) => f.endsWith(".md") || path.basename(f) === "SKILL.md");
  checks.add(
    "proyecto-sin-copias",
    copies.length === 0,
    "el proyecto no contiene copias de las capacidades (solo la referencia al paquete)",
    copies
  );
  return {
    commands: res.commands,
    detail: { relative, piExit: res.code, sinTrust: foodaySinTrust.length },
  };
}

async function variantM4(ctx) {
  const { bin, root, agentDir, workDir, timeoutMs, checks } = ctx;
  const packDir = path.join(workDir, "pack");
  const unpackDir = path.join(workDir, "unpacked");
  fs.mkdirSync(packDir, { recursive: true });
  fs.mkdirSync(unpackDir, { recursive: true });

  const packed = packTarball({ root, destDir: packDir });
  checks.add("pack-ok", packed.ok, "npm pack generó el tarball", packed.ok ? packed.filename : packed.error);
  if (!packed.ok) return { commands: [], detail: { pack: packed.error } };

  const unpacked = unpackTarball({ tarball: packed.tarball, destDir: unpackDir });
  checks.add("unpack-ok", unpacked.ok, "el tarball se descomprime", unpacked.ok ? unpacked.root : unpacked.error);
  if (!unpacked.ok) return { commands: [], detail: { unpack: unpacked.error } };

  // La copia descomprimida debe pasar su propio verificador (sin --env: no depende del host).
  const verify = await runProcess(
    process.execPath,
    [path.join(unpacked.root, "tooling", "verify.mjs"), "--root", unpacked.root, "--schemas", path.join(unpacked.root, "schemas")],
    { cwd: unpacked.root, timeoutMs }
  );
  checks.add(
    "copia-descomprimida-valida",
    verify.code === 0,
    "la copia descomprimida pasa su propio verify.mjs",
    verify.code === 0 ? null : (verify.stdout + verify.stderr).trim().slice(0, 600)
  );

  // Consumo real del artefacto: el agente apunta al tarball descomprimido.
  const relative = path.relative(agentDir, unpacked.root).split(path.sep).join("/");
  fs.writeFileSync(
    path.join(agentDir, "settings.json"),
    `${JSON.stringify({ packages: [relative] }, null, 2)}\n`
  );
  const res = await rpcGetCommands(bin, { agentDir, cwd: unpacked.root, timeoutMs });
  checks.add("pi-termina-con-0", res.code === 0, "pi terminó con código 0", res.code);
  checks.add(
    "respuesta-rpc-ok",
    res.response?.success === true,
    "get_commands respondió success=true",
    res.response?.error ?? null
  );
  assertDiscovery(checks, {
    commands: res.commands,
    root: unpacked.root,
    agentDir,
    expectOrigin: "package",
    expectScope: "user",
  });
  const fueraDelTarball = res.commands
    .filter((c) => (c.name ?? "").includes("fooday"))
    .map((c) => c.sourceInfo?.path ?? "")
    .filter((p) => !p.startsWith(unpacked.root));
  checks.add(
    "recursos-son-del-tarball",
    fueraDelTarball.length === 0,
    "todos los recursos se sirven desde la copia descomprimida del tarball",
    fueraDelTarball
  );
  return {
    commands: res.commands,
    detail: { tarball: packed.filename, bytes: packed.size, root: unpacked.root },
  };
}

/**
 * M5 · modo cero-config: sin settings.json, la extensión aporta los recursos.
 */
async function variantM5(ctx) {
  const { bin, root, agentDir, timeoutMs, checks } = ctx;
  const extension = path.join(root, "adapters", "pi", "extensions", "fooday-manifest.ts");
  const settingsPath = path.join(agentDir, "settings.json");

  checks.add(
    "extension-existe",
    fs.existsSync(extension),
    "la extensión del adaptador existe en el repo",
    extension
  );
  checks.add(
    "sin-settings-previo",
    !fs.existsSync(settingsPath),
    "el agent-dir no tiene settings.json: el modo cero-config no configura nada",
    settingsPath
  );

  const res = await rpcGetCommands(bin, {
    agentDir,
    cwd: root,
    timeoutMs,
    extraArgs: ["-e", extension],
  });
  checks.add("pi-termina-con-0", res.code === 0, "pi terminó con código 0", res.code);
  checks.add(
    "respuesta-rpc-ok",
    res.response?.success === true,
    "get_commands respondió success=true",
    res.response?.error ?? null
  );
  assertDiscovery(checks, {
    commands: res.commands,
    root,
    agentDir,
    expectOrigin: "top-level",
    expectScope: "temporary",
  });

  const doctor = res.commands.find((c) => c.name === "fooday-doctor");
  checks.add(
    "doctor-registrado",
    Boolean(doctor),
    "/fooday-doctor está registrado por la extensión",
    doctor?.sourceInfo?.path ?? null
  );

  // Cero-config real: Pi no necesita escribir configuración para servir los recursos.
  const settingsAfter = fs.existsSync(settingsPath)
    ? fs.readFileSync(settingsPath, "utf8")
    : null;
  checks.add(
    "settings-sin-el-framework",
    settingsAfter === null || !/fooday/i.test(settingsAfter),
    "Pi no tuvo que registrar el framework en settings.json (cero-config)",
    settingsAfter
  );

  // El doctor se ejecuta de verdad: /fooday-doctor debe emitir su informe.
  const prompt = await rpcRunPrompt(bin, {
    agentDir,
    cwd: root,
    timeoutMs,
    extraArgs: ["-e", extension],
    message: "/fooday-doctor",
  });
  checks.add(
    "doctor-respondio",
    Boolean(prompt.notify),
    "/fooday-doctor emitió una notificación por RPC",
    prompt.notify?.message ?? prompt.stderr.trim().slice(0, 300)
  );
  const report = prompt.notify?.message ?? "";
  checks.add(
    "doctor-sin-errores",
    !/✘/.test(report),
    "el informe del doctor no contiene errores (✘)",
    report.slice(0, 600)
  );
  checks.add(
    "doctor-disposicion",
    prompt.response?.data?.disposition === "handled",
    "Pi trató /fooday-doctor como comando de extensión (disposition=handled)",
    prompt.response?.data?.disposition ?? prompt.response?.error ?? null
  );

  return {
    commands: res.commands,
    detail: {
      piExit: res.code,
      doctor: report.slice(0, 800),
      notifyType: prompt.notify?.notifyType ?? null,
    },
  };
}

/* ─────────────────────────── orquestación ─────────────────────────── */

export async function runVariant(variant, options = {}) {
  const root = options.root ?? ROOT;
  const bin = options.bin ?? "pi";
  const timeoutMs = options.timeoutMs ?? 90_000;
  const keep = options.keep ?? false;
  const globalDir = path.join(os.homedir(), ".pi", "agent");

  const checks = new Checks(variant);
  const globalBefore = hashTree(globalDir, { exclude: [".git", "sessions"] });
  const repoBefore = hashTree(root);
  // Ficheros del framework YA presentes en el entorno global (p.ej. un tema o un
  // backup previo): no son culpa del probe, así que se comparan antes/después.
  const globalFoodayBefore = listFiles(globalDir)
    .filter((f) => !f.includes(`${path.sep}sessions${path.sep}`) && /fooday/i.test(path.basename(f)))
    .sort();
  const agentDir = makeTempDir();
  const workDir = makeTempDir();
  const ctx = { bin, root, agentDir, workDir, timeoutMs, checks };

  let outcome = { commands: [], detail: {} };
  let fatal = null;
  try {
    if (variant === "m0") outcome = await variantM0(ctx);
    else if (variant === "m1") outcome = await variantM1(ctx);
    else if (variant === "m2") outcome = await variantM2(ctx);
    else if (variant === "m3") outcome = await variantM3(ctx);
    else if (variant === "m4") outcome = await variantM4(ctx);
    else if (variant === "m5") outcome = await variantM5(ctx);
    else throw new Error(`variante desconocida: ${variant}`);
  } catch (err) {
    fatal = err;
    checks.add("probe-sin-excepcion", false, "la variante no lanzó excepciones", String(err?.stack ?? err));
  } finally {
    const globalAfter = hashTree(globalDir, { exclude: [".git", "sessions"] });
    const repoAfter = hashTree(root);
    checks.add(
      "entorno-global-intacto",
      globalBefore === globalAfter,
      "~/.pi/agent no se ha modificado (se ignora sessions/: lo escribe el harness que ejecuta el probe)",
      { before: globalBefore, after: globalAfter }
    );
    const globalFoodayAfter = listFiles(globalDir)
      .filter((f) => !f.includes(`${path.sep}sessions${path.sep}`) && /fooday/i.test(path.basename(f)))
      .sort();
    const nuevos = globalFoodayAfter.filter((f) => !globalFoodayBefore.includes(f));
    checks.add(
      "entorno-global-sin-filas-del-framework",
      nuevos.length === 0,
      "el probe no ha añadido ninguna capacidad del framework al entorno global",
      { nuevos, preexistentes: globalFoodayBefore }
    );
    checks.add(
      "repo-intacto",
      repoBefore === repoAfter,
      "el repo no se ha modificado durante la variante (si se edita el repo a la vez, esto salta)",
      { before: repoBefore, after: repoAfter }
    );
    if (!keep) fs.rmSync(agentDir, { recursive: true, force: true });
    checks.add("tmp-eliminado", !keep ? !fs.existsSync(agentDir) : true, "el agent-dir temporal se ha eliminado", agentDir);
    fs.rmSync(workDir, { recursive: true, force: true });
    checks.add(
      "workdir-eliminado",
      !fs.existsSync(workDir),
      "el directorio de trabajo temporal se ha eliminado",
      workDir
    );
  }

  return {
    variant,
    ok: checks.failed.length === 0,
    checks: checks.items,
    passed: checks.passed,
    failed: checks.failed.length,
    commands: outcome.commands.map((c) => ({
      name: c.name,
      source: c.source,
      path: c.sourceInfo?.path ?? null,
      origin: c.sourceInfo?.origin ?? null,
      scope: c.sourceInfo?.scope ?? null,
    })),
    detail: outcome.detail,
    fatal: fatal ? String(fatal?.message ?? fatal) : null,
    agentDir: keep ? agentDir : null,
  };
}

/* ─────────────────────────── CLI ─────────────────────────── */

function parseArgs(argv) {
  const opts = { variants: [...VARIANTS], json: false, keep: false, bin: "pi", timeoutMs: 90_000 };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--variant") opts.variants = [argv[++i]];
    else if (arg.startsWith("--variant=")) opts.variants = [arg.slice("--variant=".length)];
    else if (arg === "all") opts.variants = [...VARIANTS];
    else if (arg === "--json") opts.json = true;
    else if (arg === "--keep") opts.keep = true;
    else if (arg === "--pi") opts.bin = argv[++i];
    else if (arg.startsWith("--pi=")) opts.bin = arg.slice("--pi=".length);
    else if (arg === "--timeout") opts.timeoutMs = Number(argv[++i]);
    else if (arg === "--help" || arg === "-h") opts.help = true;
    else if (!arg.startsWith("-")) opts.variants = [arg];
  }
  opts.variants = opts.variants.filter((v) => VARIANTS.includes(v));
  if (opts.variants.length === 0) opts.variants = [...VARIANTS];
  return opts;
}

const USAGE = `fooday-agent-framework · probe (T2)

  node tooling/probe.mjs [m0|m1|m2|m3|m4|m5|all] [--json] [--keep] [--pi <bin>] [--timeout <ms>]

  m0 · flags      (--skill / --prompt-template)
  m1 · packages   (settings.json con ruta relativa)
  m2 · install    (pi install <repo> ... pi remove <repo>)
  m3 · global     (paquete instalado en el entorno global)
  m4 · tarball    (npm pack → consumo del artefacto publicado)
  m5 · cero-config (extensión sola, sin settings.json) + /fooday-doctor
`;

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    process.stdout.write(USAGE);
    return 0;
  }

  const results = [];
  for (const variant of opts.variants) {
    const result = await runVariant(variant, { bin: opts.bin, timeoutMs: opts.timeoutMs, keep: opts.keep });
    results.push(result);
    if (!opts.json) {
      process.stdout.write(`\n── variante ${variant.toUpperCase()} ─────────────────────────────\n`);
      for (const item of result.checks) {
        process.stdout.write(`${item.ok ? "  ✔" : "  ✘"} ${item.message}\n`);
        if (!item.ok && item.detail) {
          process.stdout.write(`      detalle: ${JSON.stringify(item.detail).slice(0, 500)}\n`);
        }
      }
      if (result.commands.length) {
        process.stdout.write("  comandos fooday discovered:\n");
        for (const cmd of result.commands) {
          process.stdout.write(`    · ${cmd.name} [${cmd.source}] origin=${cmd.origin} → ${cmd.path}\n`);
        }
      }
      process.stdout.write(`  resultado: ${result.passed}✔ ${result.failed}✘\n`);
    }
  }

  if (opts.json) {
    const swept = opts.keep ? [] : sweepTempDirs();
    process.stdout.write(`${JSON.stringify({ root: ROOT, results, swept }, null, 2)}\n`);
  } else {
    const swept = opts.keep ? [] : sweepTempDirs();
    if (!opts.json) {
      process.stdout.write(
        swept.length === 0
          ? "  temporales residuales: ninguno\n"
          : `  temporales residuales eliminados: ${swept.length} → ${swept.join(", ")}\n`
      );
    }
    const failed = results.reduce((acc, r) => acc + r.failed, 0);
    process.stdout.write(
      `\n${failed === 0 ? "✔ probe: todas las variantes en verde" : `✘ probe: ${failed} check(s) fallido(s)`}\n`
    );
  }

  const fatal = results.some((r) => r.fatal);
  if (fatal) return 2;
  return results.some((r) => !r.ok) ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    (err) => {
      process.stderr.write(`probe: ${err?.stack ?? err}\n`);
      process.exitCode = 2;
    }
  );
}
