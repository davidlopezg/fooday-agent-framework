/**
 * fooday-agent-framework · lógica de diagnóstico (host-agnóstico).
 *
 * Este módulo NO depende de Pi: es JavaScript puro para que se pueda probar
 * con `node --test` en cualquier Node (>=20) sin arrancar el host. La
 * extensión de Pi (`adapters/pi/extensions/fooday-manifest.ts`) solo lo
 * llama y lo presenta.
 *
 * Todo es de solo lectura: no escribe, no red, no credenciales.
 */

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { parseFrontmatter } from "./frontmatter.mjs";

/** @typedef {"ok" | "warn" | "error"} Status */

/**
 * ¿Está `child` dentro de `parent`?
 * @param {string} child
 * @param {string} parent
 */
export function isInside(child, parent) {
  const rel = relative(resolve(parent), resolve(child));
  if (rel === "") return false;
  return !rel.startsWith("..") && !rel.startsWith(`${sep}..`) && !isAbsolutePath(rel);
}

function isAbsolutePath(p) {
  return /^[A-Za-z]:[\\/]/.test(p) || p.startsWith("/");
}

/**
 * Lee un JSON sin lanzar excepción.
 * @param {string} path
 * @returns {{ok: boolean, data: any, error?: string}}
 */
export function readJsonSafe(path) {
  try {
    return { ok: true, data: JSON.parse(readFileSync(path, "utf8")) };
  } catch (err) {
    return { ok: false, data: null, error: err?.message ?? String(err) };
  }
}

/**
 * Comparación de versiones "x.y.z": -1, 0 o 1. Sin dependencias.
 * @param {string} a
 * @param {string} b
 */
export function compareVersions(a, b) {
  const parse = (v) =>
    String(v)
      .replace(/^[^0-9]*/, "")
      .split(".")
      .map((n) => parseInt(n, 10) || 0);
  const left = parse(a);
  const right = parse(b);
  const len = Math.max(left.length, right.length);
  for (let i = 0; i < len; i += 1) {
    const l = left[i] ?? 0;
    const r = right[i] ?? 0;
    if (l !== r) return l < r ? -1 : 1;
  }
  return 0;
}

/**
 * ¿La versión cumple un rango del tipo ">=1.9.0"?
 * @param {string|null} version
 * @param {string|null} range
 * @returns {boolean|null} null si no se puede decidir
 */
export function satisfiesRange(version, range) {
  if (!version || !range) return null;
  const m = /^\s*(>=|>|<=|<|=)?\s*([0-9][0-9.]*)\s*$/.exec(range);
  if (!m) return null;
  const op = m[1] ?? "=";
  const cmp = compareVersions(version, m[2]);
  if (op === ">=") return cmp >= 0;
  if (op === ">") return cmp > 0;
  if (op === "<=") return cmp <= 0;
  if (op === "<") return cmp < 0;
  return cmp === 0;
}

/**
 * Versión del host Pi, si se puede averiguar sin red.
 * @param {string} bin
 * @returns {string|null}
 */
export function hostVersion(bin = "pi") {
  try {
    const out = execFileSync(bin, ["--version"], {
      encoding: "utf8",
      timeout: 10_000,
      stdio: ["ignore", "pipe", "ignore"],
    });
    const m = /(\d+\.\d+\.\d+)/.exec(out);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

/**
 * Rutas de los recursos del framework, tal y como las resuelve el gestor de
 * paquetes de Pi: un `SKILL.md` por skill y un `.md` por prompt.
 * Coincidir exactamente evita que una capacidad se registre dos veces.
 * @param {string} root
 */
export function capabilityPaths(root) {
  const skillPaths = [];
  const promptPaths = [];
  const skillsDir = join(root, "capabilities", "skills");
  if (existsSync(skillsDir)) {
    for (const entry of readdirSync(skillsDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const skillFile = join(skillsDir, entry.name, "SKILL.md");
      if (existsSync(skillFile)) skillPaths.push(skillFile);
    }
  }
  const promptsDir = join(root, "capabilities", "prompts");
  if (existsSync(promptsDir)) {
    for (const entry of readdirSync(promptsDir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
      promptPaths.push(join(promptsDir, entry.name));
    }
  }
  return { skillPaths: skillPaths.sort(), promptPaths: promptPaths.sort() };
}

/**
 * ¿Están ya registrados estos recursos? Si es así, otro mecanismo (el
 * manifiesto `pi` del paquete) los aporta y la extensión no debe repetirlos.
 * @param {any} pi
 * @param {string[]} paths
 */
export function alreadyRegistered(pi, paths) {
  try {
    const commands = pi?.getCommands?.() ?? [];
    const registered = new Set();
    for (const cmd of commands) {
      const p = cmd?.sourceInfo?.path;
      if (typeof p === "string") registered.add(p);
    }
    return paths.some((p) => registered.has(p));
  } catch {
    return false;
  }
}

/**
 * Ficheros del entorno global de Pi que colisionan con las capacidades del framework.
 * @param {string} globalDir
 * @param {string[]} ids
 * @param {string} frameworkRootDir
 */
export function findGlobalCopies(globalDir, ids, frameworkRootDir) {
  if (!globalDir || !existsSync(globalDir)) return [];
  const out = [];
  const walk = (dir, depth) => {
    if (depth > 4) return;
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = join(dir, entry.name);
      if (isInside(full, frameworkRootDir)) continue;
      const base = entry.name.replace(/\.(md|json)$/, "");
      if (ids.includes(base) || ids.includes(entry.name)) {
        out.push(full);
        continue;
      }
      if (entry.isDirectory()) walk(full, depth + 1);
    }
  };
  walk(globalDir, 0);
  return out.sort();
}

/**
 * Diagnóstico completo del framework. Solo lee.
 *
 * @param {object} options
 * @param {string} options.root raíz del paquete (obligatoria)
 * @param {string} [options.globalDir] entorno global de Pi (~/.pi/agent)
 * @param {string} [options.host] binario del host
 * @param {string|null} [options.hostVersion]
 * @param {string|null} [options.require]
 * @param {"cero-config"|"paquete"|"desconocido"} [options.mode]
 */
export function diagnose(options) {
  const root = options.root;
  const globalDir = options.globalDir ?? join(process.env.HOME ?? "", ".pi", "agent");
  const checks = [];

  /* 1 · manifiesto */
  const manifestRes = readJsonSafe(join(root, "MANIFEST.json"));
  const manifest = manifestRes.data;
  checks.push(
    manifestRes.ok
      ? {
          id: "manifiesto",
          status: "ok",
          message: `MANIFEST.json válido (${manifest.name ?? "?"} ${manifest.version ?? "?"})`,
        }
      : {
          id: "manifiesto",
          status: "error",
          message: `MANIFEST.json ilegible: ${manifestRes.error}`,
        }
  );

  /* 2 · versión coherente entre manifiesto y paquete */
  const pkgRes = readJsonSafe(join(root, "package.json"));
  const pkgVersion = pkgRes.ok ? (pkgRes.data?.version ?? null) : null;
  const manifestVersion = manifestRes.ok ? (manifest?.version ?? null) : null;
  if (!pkgRes.ok) {
    checks.push({
      id: "version",
      status: "error",
      message: `package.json ilegible: ${pkgRes.error}`,
    });
  } else if (manifestVersion && pkgVersion && manifestVersion !== pkgVersion) {
    checks.push({
      id: "version",
      status: "error",
      message: `las versiones no coinciden: MANIFEST ${manifestVersion} vs package.json ${pkgVersion}`,
    });
  } else {
    checks.push({
      id: "version",
      status: "ok",
      message: `versión ${manifestVersion ?? pkgVersion ?? "?"}`,
    });
  }

  /* 3 · capacidades en disco */
  const capabilities = [];
  const families = ["skills", "agents", "prompts"];
  for (const family of families) {
    const list = Array.isArray(manifest?.capabilities?.[family]) ? manifest.capabilities[family] : [];
    for (const cap of list) {
      const abs = join(root, cap.path ?? "");
      let ok = false;
      let reason;
      if (!cap.path) {
        reason = "sin ruta";
      } else if (!existsSync(abs)) {
        reason = "la ruta no existe";
      } else if (family === "skills") {
        if (!statSync(abs).isDirectory()) reason = "no es un directorio";
        else if (!existsSync(join(abs, "SKILL.md"))) reason = "falta SKILL.md";
        else ok = true;
      } else if (!cap.path.endsWith(".md")) {
        reason = "no es un .md";
      } else {
        ok = true;
      }
      capabilities.push({ type: family, id: cap.id ?? "?", path: cap.path ?? "?", ok, reason });
    }
  }
  const presentes = capabilities.filter((c) => c.ok).length;
  const faltantes = capabilities.filter((c) => !c.ok);
  checks.push({
    id: "capacidades",
    status: capabilities.length === 0 ? "error" : faltantes.length === 0 ? "ok" : "error",
    message: `${presentes}/${capabilities.length} capacidades presentes en disco`,
    detail: faltantes.map((c) => `${c.id}: ${c.reason}`),
  });

  /* 4 · coherencia de nombres (id <-> nombre de fichero) */
  const nombresMalos = capabilities.filter((c) => {
    const base = c.path.split("/").pop() ?? "";
    const expected = c.type === "skills" ? base : base.replace(/\.md$/, "");
    return c.id !== expected;
  });
  checks.push({
    id: "nombres",
    status: nombresMalos.length === 0 ? "ok" : "error",
    message:
      nombresMalos.length === 0
        ? "los ids coinciden con los nombres de fichero"
        : `ids que no coinciden con su fichero: ${nombresMalos.map((c) => c.id).join(", ")}`,
  });

  /* 5 · frontmatter utilizable por el host */
  const frontmatterProblems = [];
  for (const cap of capabilities) {
    if (!cap.ok) continue;
    const file = cap.type === "skills" ? join(root, cap.path, "SKILL.md") : join(root, cap.path);
    try {
      const parsed = parseFrontmatter(readFileSync(file, "utf8"));
      if (!parsed.ok) {
        frontmatterProblems.push(`${cap.id}: ${parsed.error}`);
        continue;
      }
      const name = typeof parsed.data.name === "string" ? parsed.data.name : cap.id;
      const description =
        typeof parsed.data.description === "string" ? parsed.data.description.trim() : "";
      if (!description) frontmatterProblems.push(`${cap.id}: sin descripción`);
      if (name !== cap.id) frontmatterProblems.push(`${cap.id}: el frontmatter declara "${name}"`);
    } catch (err) {
      frontmatterProblems.push(`${cap.id}: frontmatter ilegible (${err?.message ?? err})`);
    }
  }
  checks.push({
    id: "frontmatter",
    status: frontmatterProblems.length === 0 ? "ok" : "error",
    message:
      frontmatterProblems.length === 0
        ? "el frontmatter de cada capacidad es utilizable por el host"
        : `frontmatter con problemas: ${frontmatterProblems.join("; ")}`,
  });

  /* 6 · adaptador */
  const adapterRes = readJsonSafe(join(root, "adapters", "pi", "adapter.json"));
  if (!adapterRes.ok) {
    checks.push({
      id: "adaptador",
      status: "error",
      message: `adapter.json ilegible: ${adapterRes.error}`,
    });
  } else {
    const exposes = adapterRes.data?.exposes ?? [];
    const commands = adapterRes.data?.commands ?? [];
    const ids = capabilities.map((c) => c.id);
    const sinExponer = ids.filter((id) => !exposes.includes(id));
    checks.push({
      id: "adaptador",
      status: sinExponer.length === 0 ? "ok" : "error",
      message:
        sinExponer.length === 0
          ? `el adaptador pi expone ${exposes.length} capacidades y ${commands.length} comando(s)`
          : `el adaptador no expone: ${sinExponer.join(", ")}`,
    });
  }

  /* 7 · la extensión está declarada en el paquete */
  const piManifest = pkgRes.ok ? (pkgRes.data?.pi ?? {}) : {};
  const declaredExtensions = piManifest.extensions ?? [];
  const extensionFile = join(root, "adapters", "pi", "extensions", "fooday-manifest.ts");
  checks.push({
    id: "extension",
    status: declaredExtensions.length === 0 ? "error" : existsSync(extensionFile) ? "ok" : "error",
    message:
      declaredExtensions.length === 0
        ? "el paquete no declara `pi.extensions`: la extensión no se cargaría"
        : existsSync(extensionFile)
          ? `la extensión está declarada (${declaredExtensions.join(", ")})`
          : "la extensión declarada no existe en disco",
  });

  /* 8 · compatibilidad con el host */
  const required = options.require ?? manifest?.requires?.pi ?? null;
  const hv =
    options.hostVersion !== undefined ? options.hostVersion : hostVersion(options.host ?? "pi");
  const compatible = satisfiesRange(hv, required);
  checks.push({
    id: "host",
    status: compatible === null ? "warn" : compatible ? "ok" : "error",
    message:
      compatible === null
        ? `versión del host desconocida${required ? ` (se requiere ${required})` : ""}`
        : compatible
          ? `host pi ${hv} cumple ${required ?? "sin requisito"}`
          : `host pi ${hv} NO cumple ${required}`,
  });

  /* 9 · copias en el entorno global (eclipsan al paquete) */
  const ids = capabilities.map((c) => c.id);
  const copies = findGlobalCopies(globalDir, ids, root);
  checks.push({
    id: "copias-globales",
    status: copies.length === 0 ? "ok" : "warn",
    message:
      copies.length === 0
        ? "no hay copias de las capacidades en el entorno global"
        : `${copies.length} capacidad(es) copiada(s) en el entorno global (pueden eclipsar al paquete)`,
    detail: copies,
  });

  /* 10 · modo de carga */
  const mode = options.mode ?? "desconocido";
  checks.push({
    id: "modo",
    status: "ok",
    message:
      mode === "cero-config"
        ? "modo cero-config: la extensión aporta los recursos sin tocar settings.json"
        : mode === "paquete"
          ? "modo paquete: el framework está registrado como paquete"
          : "modo de carga no determinado",
  });

  const status = checks.some((c) => c.status === "error")
    ? "error"
    : checks.some((c) => c.status === "warn")
      ? "warn"
      : "ok";

  return {
    framework: manifest?.name ?? "fooday-agent-framework",
    root,
    version: manifestVersion ?? pkgVersion,
    host: { name: "pi", version: hv, required: required ?? null, compatible },
    mode,
    status,
    checks,
  };
}

/**
 * Informe legible para el usuario.
 * @param {any} report
 */
export function formatReport(report) {
  const mark = { ok: "✔", warn: "⚠", error: "✘" };
  const lines = [];
  lines.push(
    `${report.framework} · diagnóstico (${report.status === "ok" ? "todo en verde" : report.status})`
  );
  lines.push(`raíz: ${report.root}`);
  lines.push(
    `versión: ${report.version ?? "?"} · host: pi ${report.host.version ?? "?"} · modo: ${report.mode}`
  );
  for (const check of report.checks) {
    lines.push(`${mark[check.status]} ${check.message}`);
    if (Array.isArray(check.detail) && check.detail.length > 0) {
      for (const item of check.detail) lines.push(`   · ${item}`);
    }
  }
  return lines.join("\n");
}
