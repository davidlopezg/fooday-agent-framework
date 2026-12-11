/**
 * Pruebas de distribución (F2.1).
 *
 * Comprueban que el artefacto que se comparte (npm pack) lleva todo lo
 * necesario, no arrastra artefactos de trabajo y que la copia descomprimida
 * es autosuficiente: se valida con su propio verificador.
 *
 * Sin red, sin credenciales, sin tocar el entorno global de Pi: todo ocurre
 * en un directorio temporal.
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, mkdirSync, existsSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  packTarball,
  unpackTarball,
  filesEntryMatcher,
  requiredPackagedFiles,
  FORBIDDEN_PREFIXES,
} from "../tooling/package.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");

const TMP_ROOT = process.env.TMPDIR || (process.env.PREFIX ? join(process.env.PREFIX, "tmp") : "/tmp");
if (!existsSync(TMP_ROOT)) mkdirSync(TMP_ROOT, { recursive: true });

/** Empaquetado único para toda la suite (npm pack es lento). */
let packed = null;
function pack() {
  if (packed) return packed;
  const work = mkdtempSync(join(TMP_ROOT, "fooday-pack-"));
  packed = { work, ...packTarball({ root: REPO, destDir: work }) };
  if (packed.ok) {
    const unpacked = unpackTarball({ tarball: packed.tarball, destDir: join(work, "unpacked") });
    packed.unpacked = unpacked;
  }
  return packed;
}

describe("fooday-agent-framework · distribución", () => {
  test("npm pack genera un tarball con todo el contenido obligatorio", () => {
    const p = pack();
    assert.equal(p.ok, true, `npm pack falló: ${p.error ?? ""}`);
    assert.ok(p.filename.endsWith(".tgz"), `nombre inesperado: ${p.filename}`);
    const included = new Set(p.files.map((f) => f.path));
    const required = requiredPackagedFiles(REPO);
    const missing = required.filter((f) => !included.has(f) && !["package.json", "README.md", "LICENSE"].includes(f));
    assert.deepEqual(missing, [], `el tarball no lleva: ${missing.join(", ")}`);
  });

  test("el tarball no arrastra artefactos de trabajo ni de revisión", () => {
    const p = pack();
    const offenders = p.files
      .map((f) => f.path)
      .filter((path) =>
        FORBIDDEN_PREFIXES.some((prefix) => path === prefix.replace(/\/$/, "") || path.startsWith(prefix))
      );
    assert.deepEqual(offenders, [], `el tarball incluye: ${offenders.join(", ")}`);
  });

  test("el tarball no incluye el directorio de pruebas ni el de documentación", () => {
    const p = pack();
    const paths = p.files.map((f) => f.path);
    assert.equal(
      paths.some((path) => path.startsWith("tests/")),
      false,
      "tests/ no debe viajar en el paquete"
    );
    assert.equal(
      paths.some((path) => path.startsWith("docs/")),
      false,
      "docs/ no debe viajar en el paquete"
    );
  });

  test("la copia descomprimida pasa su propio verificador", () => {
    const p = pack();
    assert.equal(p.unpacked.ok, true, p.unpacked.error);
    const res = spawnSync(
      process.execPath,
      [join(p.unpacked.root, "tooling", "verify.mjs"), "--root", p.unpacked.root, "--schemas", join(p.unpacked.root, "schemas")],
      { encoding: "utf8", cwd: p.unpacked.root }
    );
    assert.equal(res.status, 0, `verify falló en la copia descomprimida:\n${res.stdout}\n${res.stderr}`);
  });

  test("la copia descomprimida conserva el contrato de capacidades", () => {
    const p = pack();
    assert.equal(p.unpacked.ok, true, p.unpacked.error);
    const original = JSON.parse(readFileSync(join(REPO, "MANIFEST.json"), "utf8"));
    const copia = JSON.parse(readFileSync(join(p.unpacked.root, "MANIFEST.json"), "utf8"));
    assert.deepEqual(copia, original, "el MANIFEST del tarball difiere del del repo");
  });

  test("la copia descomprimida conserva los ficheros de tooling", () => {
    const p = pack();
    assert.equal(p.unpacked.ok, true, p.unpacked.error);
    for (const f of ["tooling/verify.mjs", "tooling/frontmatter.mjs", "tooling/package.mjs", "tooling/probe.mjs"]) {
      assert.ok(existsSync(join(p.unpacked.root, f)), `falta ${f} en la copia descomprimida`);
    }
  });

  test("filesEntryMatcher cubre prefijos de directorio y globs", () => {
    const dir = filesEntryMatcher("capabilities");
    assert.equal(dir("capabilities/prompts/fooday-plan.md"), true);
    assert.equal(dir("schemas/agent.schema.json"), false);

    const glob = filesEntryMatcher("capabilities/prompts/*.md");
    assert.equal(glob("capabilities/prompts/fooday-plan.md"), true);
    assert.equal(glob("capabilities/prompts/sub/otro.md"), false);
    assert.equal(glob("capabilities/prompts/fooday-plan.txt"), false);

    const deep = filesEntryMatcher("adapters/**");
    assert.equal(deep("adapters/pi/adapter.json"), true);
    assert.equal(deep("adapters/README.md"), true);
    assert.equal(deep("adapters/pi/nested/deep.json"), true);
    assert.equal(deep("adaptersx/pi/adapter.json"), false);
  });

  test("requiredPackagedFiles incluye lo que un consumidor necesita", () => {
    const required = requiredPackagedFiles(REPO);
    for (const must of [
      "MANIFEST.json",
      "tooling/verify.mjs",
      "tooling/frontmatter.mjs",
      "capabilities/prompts/fooday-plan.md",
      "capabilities/skills/fooday-repo-map/SKILL.md",
      "capabilities/agents/fooday-explorer.md",
      "adapters/pi/adapter.json",
    ]) {
      assert.ok(required.includes(must), `requiredPackagedFiles no incluye ${must}`);
    }
  });

  test("el empaquetado deja el repositorio sin residuos", () => {
    const p = pack();
    assert.equal(p.ok, true);
    assert.ok(p.tarball.startsWith(p.work), `el tarball debe vivir fuera del repo: ${p.tarball}`);
    assert.equal(existsSync(join(REPO, "node_modules")), false, "npm pack no debe crear node_modules en el repo");
    assert.equal(existsSync(join(REPO, "package-lock.json")), false, "npm pack no debe crear un lockfile en el repo");
  });
});
