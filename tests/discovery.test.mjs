/**
 * Descubrimiento de recursos SIN COPIA — prueba de integración.
 *
 * Levanta Pi en un `--agent-dir` temporal y comprueba que las capacidades
 * del framework se sirven directamente desde el repositorio (no se copian al
 * agent-dir ni al entorno global).
 *
 * Requiere el binario `pi` en el PATH. No usa red, ni modelos, ni credenciales.
 *
 *   node --test tests/discovery.test.mjs
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, statSync, rmSync } from "node:fs";
import { join, dirname, resolve, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { runVariant } from "../tooling/probe.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");

function piAvailable() {
  const res = spawnSync("pi", ["--version"], { encoding: "utf8" });
  return res.status === 0;
}

const HAS_PI = piAvailable();
const SKIP = HAS_PI ? false : "el binario `pi` no está disponible en el PATH";

/** Devuelve el check del probe con ese nombre. */
function check(result, name) {
  return result.checks.find((c) => c.id === name);
}

function assertPassed(result, name) {
  const c = check(result, name);
  assert.ok(c, `no se ejecutó el check "${name}"`);
  assert.ok(c.ok, `falló el check "${name}": ${c.message} ${JSON.stringify(c.detail ?? "")}`);
}

/** Lista recursivamente los ficheros de un directorio. */
function walk(dir) {
  const out = [];
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

describe("descubrimiento sin copia (integración con Pi)", { skip: SKIP }, () => {
  test("M1 · la skill y el prompt se sirven desde el repo, sin copia", async () => {
    const result = await runVariant("m1", { root: REPO, keep: true });
    try {
      assert.ok(result.ok, `la variante M1 falló: ${JSON.stringify(result.failed ?? result.checks.filter((c) => !c.ok))}`);
      assertPassed(result, "skill-descubierta");
      assertPassed(result, "prompt-descubierto");
      assertPassed(result, "descubre-todos-los-tipos");
      assertPassed(result, "agent-dir-sin-copias");
      assertPassed(result, "entorno-global-intacto");
      assertPassed(result, "repo-intacto");

      // Los comandos se sirven desde el repositorio, con origen "package".
      const fooday = result.commands.filter((c) => c.name.includes("fooday"));
      assert.ok(fooday.length >= 2, "se esperaban al menos la skill y el prompt");
      for (const cmd of fooday) {
        assert.equal(cmd.origin, "package", `${cmd.name} debería venir de un paquete`);
        const rel = relative(REPO, cmd.path ?? "");
        assert.ok(rel && !rel.startsWith(".."), `${cmd.name} no se sirve desde el repo: ${cmd.path}`);
      }

      // El agent-dir temporal no contiene ninguna copia de las capacidades.
      const files = walk(result.agentDir).map((f) => relative(result.agentDir, f));
      const copies = files.filter((f) => f.endsWith("SKILL.md") || f.endsWith(".md"));
      assert.deepEqual(copies, [], "el agent-dir no debe contener copias de los recursos");
    } finally {
      if (result.agentDir) rmSync(result.agentDir, { recursive: true, force: true });
    }
  });

  test("M0 · los flags exponen los mismos recursos sin instalar nada", async () => {
    const result = await runVariant("m0", { root: REPO });
    assert.ok(result.ok, `la variante M0 falló: ${JSON.stringify(result.checks.filter((c) => !c.ok))}`);
    assertPassed(result, "origen-no-paquete");
    assertPassed(result, "skill-descubierta");
    assertPassed(result, "prompt-descubierto");
    assertPassed(result, "entorno-global-intacto");
  });

  test("M2 · instalar y desinstalar no deja copias ni toca el entorno global", async () => {
    const result = await runVariant("m2", { root: REPO });
    assert.ok(result.ok, `la variante M2 falló: ${JSON.stringify(result.checks.filter((c) => !c.ok))}`);
    assertPassed(result, "install-ok");
    assertPassed(result, "install-registra-paquete");
    assertPassed(result, "install-ruta-relativa");
    assertPassed(result, "install-ruta-resuelve-al-repo");
    assertPassed(result, "remove-ok");
    assertPassed(result, "remove-revierte");
    assertPassed(result, "remove-no-deja-copias");
    assertPassed(result, "install-solo-ajustes-propios");
    assertPassed(result, "entorno-global-intacto");
  });
});
