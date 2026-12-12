/**
 * Pruebas del diagnóstico del framework (/fooday-doctor) y del modo cero-config.
 *
 * La lógica se prueba sin host (`tooling/doctor.mjs`, JavaScript puro) y el
 * cableado con Pi se prueba de extremo a extremo con la variante M5 del probe
 * (Pi real, sin red, sin modelos y sin credenciales).
 *
 *   node --test tests/doctor.test.mjs
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  alreadyRegistered,
  capabilityPaths,
  compareVersions,
  diagnose,
  findGlobalCopies,
  formatReport,
  satisfiesRange,
} from "../tooling/doctor.mjs";
import { runVariant } from "../tooling/probe.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");
const TMP_ROOT = process.env.TMPDIR || (process.env.PREFIX ? join(process.env.PREFIX, "tmp") : "/tmp");
if (!existsSync(TMP_ROOT)) mkdirSync(TMP_ROOT, { recursive: true });

function makeTmp(prefix) {
  return mkdtempSync(join(TMP_ROOT, prefix));
}

function piAvailable() {
  return spawnSync("pi", ["--version"], { encoding: "utf8" }).status === 0;
}
const HAS_PI = piAvailable();
const SKIP = HAS_PI ? false : "el binario `pi` no está disponible en el PATH";

describe("doctor · lógica pura", () => {
  test("compareVersions ordena versiones correctamente", () => {
    assert.equal(compareVersions("1.9.0", "1.9.0"), 0);
    assert.equal(compareVersions("1.10.0", "1.9.0"), 1);
    assert.equal(compareVersions("1.8.9", "1.9.0"), -1);
    assert.equal(compareVersions("v2.0.0", "2.0.0"), 0);
    assert.equal(compareVersions("2.0", "2.0.0"), 0);
  });

  test("satisfiesRange resuelve los rangos del adaptador", () => {
    assert.equal(satisfiesRange("1.9.0", ">=1.9.0"), true);
    assert.equal(satisfiesRange("1.10.0", ">=1.9.0"), true);
    assert.equal(satisfiesRange("1.8.0", ">=1.9.0"), false);
    assert.equal(satisfiesRange("1.9.0", ">=1.9.1"), false);
    assert.equal(satisfiesRange(null, ">=1.9.0"), null);
    assert.equal(satisfiesRange("1.9.0", null), null);
    assert.equal(satisfiesRange("1.9.0", "no-es-un-rango"), null);
  });

  test("capabilityPaths devuelve las rutas que el host puede cargar", () => {
    const { skillPaths, promptPaths } = capabilityPaths(REPO);
    // F7 · el paquete sirve dos skills: fooday-repo-map y fooday-equipo.
    assert.equal(skillPaths.length, 2);
    assert.equal(promptPaths.length, 1);
    assert.ok(skillPaths.some((p) => p.endsWith(join("capabilities", "skills", "fooday-repo-map", "SKILL.md"))));
    assert.ok(skillPaths.some((p) => p.endsWith(join("capabilities", "skills", "fooday-equipo", "SKILL.md"))));
    assert.ok(promptPaths[0].endsWith(join("capabilities", "prompts", "fooday-plan.md")));
    for (const p of [...skillPaths, ...promptPaths]) {
      assert.ok(existsSync(p), `${p} no existe`);
    }
  });

  test("alreadyRegistered detecta si otro mecanismo ya sirvió los recursos", () => {
    const { skillPaths } = capabilityPaths(REPO);
    const fake = { getCommands: () => [{ sourceInfo: { path: skillPaths[0] } }] };
    assert.equal(alreadyRegistered(fake, skillPaths), true);
    assert.equal(alreadyRegistered({ getCommands: () => [] }, skillPaths), false);
    assert.equal(alreadyRegistered({}, skillPaths), false);
  });

  test("findGlobalCopies ve una copia en el entorno global", () => {
    const globalDir = makeTmp("fooday-global-");
    try {
      const { skillPaths } = capabilityPaths(REPO);
      const copyDir = join(globalDir, "skills", "fooday-repo-map");
      mkdirSync(copyDir, { recursive: true });
      writeFileSync(join(copyDir, "SKILL.md"), readFileSync(skillPaths[0]));
      const copies = findGlobalCopies(globalDir, ["fooday-repo-map"], REPO);
      assert.equal(copies.length, 1);
      assert.ok(copies[0].endsWith("fooday-repo-map"));
    } finally {
      rmSync(globalDir, { recursive: true, force: true });
    }
  });
});

describe("doctor · informe", () => {
  test("el repositorio sano se diagnostica en verde", () => {
    const report = diagnose({ root: REPO, mode: "cero-config", hostVersion: "1.9.0" });
    assert.equal(report.status, "ok");
    assert.equal(report.framework, "fooday-agent-framework");
    assert.equal(report.version, "0.4.0");
    const errores = report.checks.filter((c) => c.status === "error");
    assert.deepEqual(errores.map((c) => c.id), [], `checks con error: ${errores.map((c) => c.message)}`);
    const text = formatReport(report);
    assert.ok(text.includes("fooday-agent-framework"));
    assert.ok(!text.includes("✘"));
  });

  test("un paquete roto se diagnostica con errores", () => {
    const dir = makeTmp("fooday-roto-");
    try {
      const report = diagnose({ root: dir, mode: "cero-config", hostVersion: "1.9.0" });
      assert.equal(report.status, "error");
      const ids = report.checks.filter((c) => c.status === "error").map((c) => c.id);
      assert.ok(ids.includes("manifiesto"));
      assert.ok(formatReport(report).includes("✘"));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("una versión de host incompatible se detecta", () => {
    const report = diagnose({ root: REPO, mode: "paquete", hostVersion: "1.0.0" });
    assert.equal(report.status, "error");
    const host = report.checks.find((c) => c.id === "host");
    assert.equal(host.status, "error");
    assert.equal(report.host.compatible, false);
  });

  test("las copias en el entorno global degradan a aviso, no a error", () => {
    const globalDir = makeTmp("fooday-global-");
    try {
      const { skillPaths } = capabilityPaths(REPO);
      const copyDir = join(globalDir, "skills", "fooday-repo-map");
      mkdirSync(copyDir, { recursive: true });
      writeFileSync(join(copyDir, "SKILL.md"), readFileSync(skillPaths[0]));
      const report = diagnose({ root: REPO, globalDir, mode: "cero-config", hostVersion: "1.9.0" });
      assert.equal(report.status, "warn");
      const copias = report.checks.find((c) => c.id === "copias-globales");
      assert.equal(copias.status, "warn");
    } finally {
      rmSync(globalDir, { recursive: true, force: true });
    }
  });
});

describe("doctor · integración con Pi (modo cero-config)", { skip: SKIP }, () => {
  test("M5 · cero-config: recursos servidos desde el repo y comando disponible", async () => {
    const result = await runVariant("m5", { root: REPO });
    const failed = result.checks.filter((c) => !c.ok);
    assert.deepEqual(
      failed.map((c) => `${c.id}: ${c.message}`),
      [],
      "la variante M5 falló"
    );
    assert.equal(result.ok, true);
  });

  test("M5 · /fooday-doctor emite un informe sin errores", async () => {
    const result = await runVariant("m5", { root: REPO });
    const doctor = result.checks.find((c) => c.id === "doctor-respondio");
    assert.ok(doctor?.ok, "el doctor no respondió");
    const informe = result.detail?.doctor ?? "";
    assert.ok(informe.includes("fooday-agent-framework"), `informe inesperado: ${informe}`);
    assert.ok(!informe.includes("✘"), `el informe contiene errores: ${informe}`);
  });
});
