#!/usr/bin/env node
/**
 * package.mjs · fooday-agent-framework
 *
 * F2.1 · distribución y empaquetado.
 *
 * Comprueba que el framework se puede **distribuir como artefacto** y que el artefacto
 * es autosuficiente: se empaqueta con `npm pack`, se descomprime fuera del repo y se
 * valida con su propio verificador.
 *
 * Principios:
 *   · No toca ~/.pi/agent (no usa Pi en absoluto: es una comprobación de empaquetado).
 *   · No publica nada: el tarball se genera en un directorio temporal y se borra.
 *   · No copia el framework a ningún sitio: `npm pack` es la única copia, y es temporal.
 *   · Falla ruidosamente si el contenido del tarball no es el esperado.
 *
 * Uso:
 *   node tooling/package.mjs --check          # empaqueta, valida el contenido y descomprime
 *   node tooling/package.mjs --check --json   # salida legible por máquina
 *   node tooling/package.mjs --list           # solo lista el contenido del tarball
 */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/* ─────────────────────────── helpers ─────────────────────────── */

function run(cmd, args, { cwd, timeoutMs = 300_000 } = {}) {
  const r = spawnSync(cmd, args, {
    cwd,
    encoding: "utf8",
    timeout: timeoutMs,
    env: {
      ...process.env,
      npm_config_update_notifier: "false",
      npm_config_audit: "false",
      npm_config_fund: "false",
      npm_config_progress: "false",
    },
  });
  return {
    code: r.status,
    stdout: r.stdout ?? "",
    stderr: r.stderr ?? "",
    error: r.error ? String(r.error.message ?? r.error) : null,
  };
}

/** Convierte una entrada de `package.json#files` en predicado sobre rutas relativas POSIX. */
export function filesEntryMatcher(entry) {
  const clean = entry.replace(/^\.\//, "").replace(/\/+$/, "");
  if (clean.includes("*")) {
    const re = new RegExp(
      `^${clean
        .replace(/[.+^${}()|[\]\\]/g, "\\$&")
        .replace(/\*\*/g, "\u0000")
        .replace(/\*/g, "[^/]*")
        .replace(/\u0000/g, ".*")}$`
    );
    return (p) => re.test(p);
  }
  return (p) => p === clean || p.startsWith(`${clean}/`);
}

/** Rutas relativas (POSIX) que el tarball DEBE contener para ser distribuible. */
export function requiredPackagedFiles(root = ROOT) {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "MANIFEST.json"), "utf8"));
  const required = new Set([
    "package.json",
    "MANIFEST.json",
    "README.md",
    "LICENSE",
    "tooling/verify.mjs",
    "tooling/frontmatter.mjs",
  ]);
  for (const name of fs.readdirSync(path.join(root, "schemas"))) {
    required.add(`schemas/${name}`);
  }
  for (const type of ["skills", "agents", "prompts"]) {
    for (const cap of manifest.capabilities?.[type] ?? []) {
      const abs = path.join(root, cap.path);
      if (fs.existsSync(abs) && fs.statSync(abs).isDirectory()) {
        for (const f of walk(abs)) required.add(toPosix(path.relative(root, f)));
      } else {
        required.add(toPosix(cap.path));
      }
    }
  }
  const adaptersDir = path.join(root, "adapters");
  if (fs.existsSync(adaptersDir)) {
    for (const f of walk(adaptersDir)) required.add(toPosix(path.relative(root, f)));
  }
  void pkg;
  return [...required].sort();
}

/** Prefijos que el tarball NO debe contener (artefactos de trabajo o de revisión). */
export const FORBIDDEN_PREFIXES = ["docs/", "tests/", ".git/", "node_modules/", "tmp/"];

function toPosix(p) {
  return p.split(path.sep).join("/");
}

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

/* ─────────────────────────── acciones ─────────────────────────── */

/** Genera el tarball de distribución con `npm pack` (sin publicar). */
export function packTarball({ root = ROOT, destDir } = {}) {
  const res = run("npm", ["pack", "--json", "--pack-destination", destDir], { cwd: root });
  if (res.code !== 0) {
    return { ok: false, error: res.stderr.trim() || res.stdout.trim() || `npm pack exited ${res.code}` };
  }
  let parsed;
  try {
    parsed = JSON.parse(res.stdout);
  } catch (err) {
    return { ok: false, error: `no se pudo parsear la salida de npm pack: ${err.message}` };
  }
  const entry = Array.isArray(parsed) ? parsed[0] : parsed;
  if (!entry?.filename) return { ok: false, error: "npm pack no devolvió un nombre de tarball" };
  const tarball = path.join(destDir, entry.filename);
  return {
    ok: true,
    tarball,
    filename: entry.filename,
    size: entry.size ?? null,
    files: (entry.files ?? []).map((f) => ({ path: toPosix(f.path), size: f.size })),
    unpackedSize: entry.unpackedSize ?? null,
  };
}

/** Descomprime el tarball en `destDir` y devuelve la raíz descomprimida (`package/`). */
export function unpackTarball({ tarball, destDir }) {
  // `tar -C` exige que el destino exista: sin esto, spawn falla con cwd inexistente.
  fs.mkdirSync(destDir, { recursive: true });
  const res = run("tar", ["-xzf", tarball, "-C", destDir], { cwd: destDir });
  if (res.code !== 0) {
    return { ok: false, error: res.stderr.trim() || `tar exited ${res.code}` };
  }
  const root = path.join(destDir, "package");
  if (!fs.existsSync(root)) return { ok: false, error: "el tarball no extrajo un directorio package/" };
  return { ok: true, root };
}

/**
 * Comprobación completa de empaquetado:
 *   1. el tarball contiene todo lo obligatorio y nada prohibido;
 *   2. el tarball declara `files` coherente con el manifest;
 *   3. la copia descomprimida se valida con su propio `tooling/verify.mjs`.
 */
export function checkPack({ root = ROOT, workDir } = {}) {
  const checks = [];
  const add = (id, ok, message, detail) => checks.push({ id, ok: Boolean(ok), message, detail: detail ?? null });

  const dest = workDir ?? fs.mkdtempSync(path.join(process.env.HOME ?? ".", ".cache", "fooday-pack-"));
  const pack = packTarball({ root, destDir: dest });
  if (!pack.ok) {
    add("npm-pack-ok", false, "npm pack falló", pack.error);
    return { ok: false, checks, pack: null };
  }
  add("npm-pack-ok", true, `npm pack generó ${pack.filename}`, { size: pack.size, unpackedSize: pack.unpackedSize });

  const shipped = new Set(pack.files.map((f) => f.path.replace(/^package\//, "")));

  /* 1 · contenido obligatorio */
  const required = requiredPackagedFiles(root);
  const missing = required.filter((f) => !shipped.has(f));
  add(
    "contenido-obligatorio",
    missing.length === 0,
    `el tarball contiene los ${required.length} ficheros obligatorios`,
    missing.length ? { missing } : { total: required.length }
  );

  /* 2 · contenido prohibido */
  const forbidden = [...shipped].filter((f) => FORBIDDEN_PREFIXES.some((p) => f.startsWith(p)));
  add(
    "sin-contenido-prohibido",
    forbidden.length === 0,
    "el tarball no incluye artefactos de trabajo ni de revisión",
    forbidden.length ? { forbidden } : { prefixes: FORBIDDEN_PREFIXES }
  );

  /* 3 · coherencia de package.json#files con el manifest */
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  const entries = Array.isArray(pkg.files) ? pkg.files : [];
  const matchers = entries.map(filesEntryMatcher);
  // npm incluye siempre package.json, README.md y LICENSE aunque no estén en `files`.
  const implicitlyIncluded = new Set(["package.json", "README.md", "LICENSE"]);
  const notCovered = required.filter((f) => !implicitlyIncluded.has(f) && !matchers.some((m) => m(f)));
  add(
    "files-declara-todo",
    entries.length > 0 && notCovered.length === 0,
    "package.json#files declara todo lo que el tarball debe llevar",
    notCovered.length ? { notCovered, entries } : { entries }
  );

  /* 4 · la copia descomprimida se valida con su propio verificador */
  const unpacked = unpackTarball({ tarball: pack.tarball, destDir: dest });
  if (!unpacked.ok) {
    add("descomprime", false, "no se pudo descomprimir el tarball", unpacked.error);
    return { ok: false, checks, pack };
  }
  add("descomprime", true, "el tarball se descomprime sin errores", { root: unpacked.root });

  const verify = run("node", [path.join(unpacked.root, "tooling", "verify.mjs")], { cwd: unpacked.root });
  add(
    "copia-descomprimida-valida",
    verify.code === 0,
    "la copia descomprimida pasa su propio verify.mjs (autosuficiente)",
    { exit: verify.code, salida: verify.stdout.trim().split("\n").slice(-6).join("\n") }
  );

  const probe = run("node", [path.join(unpacked.root, "tooling", "verify.mjs"), "--env"], { cwd: unpacked.root });
  add(
    "copia-descomprimida-valida-entorno",
    probe.code === 0,
    "la copia descomprimida pasa verify.mjs --env contra el entorno real",
    { exit: probe.code, salida: probe.stdout.trim().split("\n").slice(-6).join("\n") }
  );

  return {
    ok: checks.every((c) => c.ok),
    checks,
    pack: { filename: pack.filename, size: pack.size, unpackedSize: pack.unpackedSize, files: pack.files },
    unpackedRoot: unpacked.root,
    required,
  };
}

/* ─────────────────────────── CLI ─────────────────────────── */

function main() {
  const argv = process.argv.slice(2);
  const asJson = argv.includes("--json");
  const listOnly = argv.includes("--list");
  const workDir = fs.mkdtempSync(path.join(process.env.HOME ?? ".", ".cache", "fooday-pack-"));

  try {
    if (listOnly) {
      const pack = packTarball({ root: ROOT, destDir: workDir });
      if (!pack.ok) {
        process.stderr.write(`package: ${pack.error}\n`);
        return 2;
      }
      if (asJson) {
        process.stdout.write(`${JSON.stringify(pack.files, null, 2)}\n`);
      } else {
        for (const f of pack.files) process.stdout.write(`${f.path}\t${f.size}\n`);
      }
      return 0;
    }

    const result = checkPack({ root: ROOT, workDir });
    if (asJson) {
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    } else {
      process.stdout.write("\n── empaquetado ─────────────────────────────\n");
      for (const c of result.checks) {
        process.stdout.write(`${c.ok ? "  ✔" : "  ✘"} ${c.message}\n`);
        if (!c.ok && c.detail) process.stdout.write(`      detalle: ${JSON.stringify(c.detail).slice(0, 400)}\n`);
      }
      if (result.pack) {
        process.stdout.write(`  tarball: ${result.pack.filename} (${result.pack.size} bytes)\n`);
      }
      process.stdout.write(
        `\n${result.ok ? "✔ empaquetado: todo en verde" : "✘ empaquetado: hay checks fallidos"}\n`
      );
    }
    return result.ok ? 0 : 1;
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main();
  } catch (err) {
    process.stderr.write(`package: ${err?.stack ?? err}\n`);
    process.exitCode = 2;
  }
}
