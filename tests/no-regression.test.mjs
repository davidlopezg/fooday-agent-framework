/**
 * Pruebas de no regresión (T3).
 *
 * Congelan el contrato público del framework (capacidades, adaptador, scripts)
 * y vigilan que el verificador no pierda dientes: cada código de diagnóstico
 * debe seguir teniendo al menos una mutación que lo provoque.
 *
 * Sin red, sin credenciales, sin escrituras fuera del repo.
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join, dirname, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { MUTATIONS } from "./mutations.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");

const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
const manifest = readJson(join(REPO, "MANIFEST.json"));
const pkg = readJson(join(REPO, "package.json"));
const adapter = readJson(join(REPO, "adapters", "pi", "adapter.json"));

/** Contrato público congelado: si cambia, es un cambio deliberado y mayor. */
const CONTRATO = {
  // F7 · se añade la skill del equipo (fooday-equipo).
  skills: [
    { id: "fooday-repo-map", path: "capabilities/skills/fooday-repo-map" },
    { id: "fooday-equipo", path: "capabilities/skills/fooday-equipo" },
  ],
  // F6 · piloto: se añade fooday-explorador (migración del agente «explorador» de equipo-dev).
  // F7 · se añaden los otros cuatro roles del equipo (oraculo, planificador, constructor, revisor).
  // F9 · se añade fooday-refinador (modo «/fooday-issue-refine»: analiza y propone la
  //      especificación de una issue; no escribe código ni toca GitHub sin aprobación).
  agents: [
    { id: "fooday-explorer", path: "capabilities/agents/fooday-explorer.md" },
    { id: "fooday-explorador", path: "capabilities/agents/fooday-explorador.md" },
    { id: "fooday-oraculo", path: "capabilities/agents/fooday-oraculo.md" },
    { id: "fooday-planificador", path: "capabilities/agents/fooday-planificador.md" },
    { id: "fooday-constructor", path: "capabilities/agents/fooday-constructor.md" },
    { id: "fooday-revisor", path: "capabilities/agents/fooday-revisor.md" },
    { id: "fooday-refinador", path: "capabilities/agents/fooday-refinador.md" },
  ],
  prompts: [{ id: "fooday-plan", path: "capabilities/prompts/fooday-plan.md" }],
};

describe("fooday-agent-framework · no regresión", () => {
  test("el contrato público de capacidades no cambia", () => {
    for (const [family, expected] of Object.entries(CONTRATO)) {
      const actual = (manifest.capabilities?.[family] ?? []).map((c) => ({
        id: c.id,
        path: c.path,
      }));
      assert.deepEqual(actual, expected, `la familia «${family}» ha cambiado`);
    }
  });

  test("cada capacidad conserva su fichero y su nombre interno", () => {
    for (const family of Object.keys(CONTRATO)) {
      for (const cap of manifest.capabilities[family]) {
        const abs = join(REPO, cap.path);
        assert.ok(existsSync(abs), `falta ${cap.path}`);
        const file = family === "skills" ? join(abs, "SKILL.md") : abs;
        const text = readFileSync(file, "utf8");
        if (family === "prompts") {
          assert.match(text, /fooday-plan/, "el prompt debe mencionar su nombre");
        } else {
          assert.match(
            text,
            new RegExp(`^name:\\s*${cap.id}\\s*$`, "m"),
            `${cap.path} debe declarar name: ${cap.id}`
          );
        }
      }
    }
  });

  test("el manifest y package.json declaran la misma versión", () => {
    assert.equal(manifest.version, pkg.version);
    assert.equal(manifest.name, pkg.name);
  });

  test("el adaptador expone exactamente las capacidades declaradas", () => {
    const ids = Object.values(manifest.capabilities)
      .flat()
      .map((c) => c.id)
      .sort();
    assert.deepEqual([...adapter.exposes].sort(), ids);
    assert.equal(adapter.host, "pi");
    assert.equal(adapter.hostVersion, ">=1.7.0");
  });

  test("manifest, adapter y skill declaran la misma versión mínima de Pi", () => {
    assert.equal(manifest.requires?.pi, ">=1.7.0");
    const skill = readFileSync(
      join(REPO, "capabilities", "skills", "fooday-repo-map", "SKILL.md"),
      "utf8"
    );
    const match = skill.match(/^compatibility:\s*pi(>=[\d.]+)\s*$/m);
    assert.ok(match, "la skill debe declarar compatibility: pi>=X.Y.Z");
    assert.equal(match[1], ">=1.7.0");
  });

  test("el contrato del adaptador sigue declarando las tres familias", () => {
    assert.deepEqual(Object.keys(adapter.contract).sort(), ["agents", "prompts", "skills"]);
  });

  test("cada código de diagnóstico del verificador tiene al menos una mutación", () => {
    const source = readFileSync(join(REPO, "tooling", "verify.mjs"), "utf8");
    const codes = new Set([...source.matchAll(/add\(\s*"(E-[A-Z-]+|W-[A-Z-]+)"/g)].map((m) => m[1]));
    assert.ok(codes.size >= 10, `se esperaban al menos 10 códigos de diagnóstico: ${[...codes].join(", ")}`);
    const mutationCodes = new Set(MUTATIONS.map((m) => m.id.split("/")[0]));
    const sinMutacion = [...codes].filter((c) => !mutationCodes.has(c));
    assert.deepEqual(sinMutacion, [], `estos códigos no tienen mutación que los provoque: ${sinMutacion.join(", ")}`);
  });

  test("cada mutación espera el código que dice provocar", () => {
    for (const m of MUTATIONS) {
      assert.match(m.id, /^(E|W)-[A-Z-]+\//, `id de mutación mal formado: ${m.id}`);
      assert.ok(m.expect?.code, `la mutación ${m.id} no declara el código esperado`);
      assert.equal(m.id.split("/")[0], m.expect.code, `la mutación ${m.id} no concuerda con su código esperado`);
    }
  });

  test("el repositorio no contiene artefactos de trabajo", () => {
    const culpables = [];
    const walk = (dir) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === ".git" || entry.name === "node_modules") continue;
        const full = join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
          continue;
        }
        if (/\.(tgz|tar|gz|log|tmp)$/.test(entry.name) || entry.name === "package-lock.json") {
          culpables.push(relative(REPO, full));
        }
      }
    };
    walk(REPO);
    assert.deepEqual(culpables, [], `artefactos de trabajo en el repo: ${culpables.join(", ")}`);
  });

  test("package.json declara los scripts públicos del framework", () => {
    for (const script of ["verify", "verify:env", "test", "test:mutation", "probe", "pack:check"]) {
      assert.ok(pkg.scripts?.[script], `falta el script "${script}"`);
    }
  });

  test("package.json declara `files` y el patrón de recursos de Pi", () => {
    assert.ok(Array.isArray(pkg.files) && pkg.files.length > 0, "falta `files`");
    assert.deepEqual(pkg.pi.skills, ["./capabilities/skills"]);
    assert.deepEqual(pkg.pi.prompts, ["./capabilities/prompts/*.md"]);
    assert.deepEqual(pkg.pi.subagents.agents, ["./capabilities/agents"]);
  });

  test("el manifest conserva las tres familias de capacidades", () => {
    for (const family of ["skills", "agents", "prompts"]) {
      assert.ok(
        Array.isArray(manifest.capabilities?.[family]) && manifest.capabilities[family].length >= 1,
        `la familia «${family}» está vacía`
      );
    }
  });

  test("el repositorio sigue siendo autosuficiente: no hay dependencias de runtime", () => {
    assert.equal(pkg.dependencies, undefined, "el framework no debe declarar dependencias de runtime");
    assert.ok(pkg.peerDependencies, "debe declarar peerDependencies");
  });
});
