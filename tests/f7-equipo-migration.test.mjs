/**
 * F7 · migración del equipo de `equipo-dev` al formato canónico del framework.
 *
 * Los cuatro roles restantes (oráculo, planificador, constructor y revisor) se
 * migran con la misma disciplina que el explorador (F6):
 *
 *   1. La instantánea de referencia conserva byte a byte el original.
 *   2. El agente original NO se sobrescribe ni se elimina.
 *   3. El cuerpo (prompt de sistema) del migrado es byte-idéntico al original.
 *   4. El frontmatter migrado conserva los campos de comportamiento
 *      (herramientas, modelo, thinking, modo de prompt, herencia, rol) y sólo
 *      añade campos canónicos del framework.
 *   5. El formato de salida obligatorio de cada rol queda codificado como
 *      criterios de aceptación verificables.
 *   6. El manifiesto y el adapter declaran cada agente migrado.
 *
 *   node --test tests/f7-equipo-migration.test.mjs
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { parseFrontmatter } from "../tooling/frontmatter.mjs";
import { loadHostContract, loadUpstreamFrontmatterParser } from "../tooling/host-contract.mjs";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const MANIFEST = JSON.parse(readFileSync(join(REPO, "MANIFEST.json"), "utf8"));

const sha256 = (text) => createHash("sha256").update(text).digest("hex");

function split(text) {
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text);
  assert.ok(match, "el fichero debe tener frontmatter YAML seguido del cuerpo");
  return { frontmatter: match[1], body: match[2] };
}

/** Campos que cambian el comportamiento observable del subagente. */
const BEHAVIORAL_FIELDS = [
  "tools",
  "model",
  "thinking",
  "systemPromptMode",
  "defaultContext",
  "acceptanceRole",
  "aliases",
];

/**
 * Campos de herencia: el valor efectivo depende de si el frontmatter lo declara.
 * El cargador de definiciones de pi-subagents resuelve
 *   - inheritProjectContext: lo declarado; si no, `defaultInheritProjectContext(name)`
 *     (true sólo para «delegate») — src/agents/agents.js:1988-1991
 *   - inheritGlobalContext: true sólo si el frontmatter dice "true" — src/agents/agents.js:1991
 *   - inheritSkills: lo declarado; si no, `defaultInheritSkills()` (false) — src/agents/agents.js:1993-1997
 */
const INHERIT_FIELDS = ["inheritProjectContext", "inheritGlobalContext", "inheritSkills"];
const HOST_DEFAULTS = {
  inheritProjectContext: false,
  inheritGlobalContext: false,
  inheritSkills: false,
};

/** Campos que el formato canónico del framework añade a un agente. */
const CANONICAL_FIELDS = new Set([
  "package",
  "advertise",
  "excludeTools",
  "acceptance",
  "defaultReads",
  "timeoutMs",
  "maxSubagentDepth",
  "inheritGlobalContext",
]);

/**
 * Claves que el host (pi-subagents) lee como lista. Su parser de frontmatter
 * no entiende arrays YAML en línea: `skills: []` llega al host como la cadena
 * "[]" y se convierte en la lista ["[]"] (una skill fantasma).
 */
const HOST_LIST_KEYS = [
  "tools",
  "excludeTools",
  "allowedAgents",
  "defaultReads",
  "aliases",
  "alias",
  "skill",
  "skills",
  "skillPath",
];

function inlineArrayKeys(text) {
  const block = /^---\n([\s\S]*?)\n---/.exec(text);
  if (!block) return [];
  const found = [];
  for (const line of block[1].split("\n")) {
    const m = /^([A-Za-z][A-Za-z0-9_-]*)\s*:\s*\[/.exec(line);
    if (m && HOST_LIST_KEYS.includes(m[1]) && !found.includes(m[1])) found.push(m[1]);
  }
  return found;
}

/**
 * Cada rol migrado: original, instantánea, migrado, secciones obligatorias del
 * formato de salida y rol de aceptación.
 */
const ROLES = [
  {
    rol: "oraculo",
    id: "fooday-oraculo",
    sections: ["Veredicto", "Suposiciones a validar", "Riesgos", "Cambios recomendados"],
    acceptanceRole: "read-only",
    escribe: false,
  },
  {
    rol: "planificador",
    id: "fooday-planificador",
    sections: ["Objetivo", "Alcance", "Pasos", "Criterios de aceptación", "Riesgos y orden"],
    acceptanceRole: "read-only",
    escribe: false,
  },
  {
    rol: "constructor",
    id: "fooday-constructor",
    sections: ["Cambios aplicados", "Verificación", "Desviaciones"],
    acceptanceRole: "writer",
    escribe: true,
  },
  {
    rol: "revisor",
    id: "fooday-revisor",
    sections: ["Hallazgos", "Verificado", "Por confirmar"],
    acceptanceRole: "read-only",
    escribe: false,
  },
];

const originalPath = (rol) => join(process.env.HOME ?? "", ".pi", "agent", "agents", `${rol}.md`);
const snapshotPath = (rol) => join(REPO, "docs", "referencia", "equipo-dev", `${rol}.md`);
const migratedPath = (id) => join(REPO, "capabilities", "agents", `${id}.md`);

describe("F7 · migración del equipo de equipo-dev al formato canónico", () => {
  for (const spec of ROLES) {
    describe(`rol «${spec.rol}»`, () => {
      test("la instantánea de referencia existe y es byte-idéntica al original", (t) => {
        const snap = snapshotPath(spec.rol);
        assert.ok(existsSync(snap), `falta la instantánea ${snap}`);
        const orig = originalPath(spec.rol);
        if (!existsSync(orig)) {
          t.skip(`el agente original no está en ${orig} (entorno sin equipo-dev)`);
          return;
        }
        assert.equal(
          sha256(readFileSync(snap, "utf8")),
          sha256(readFileSync(orig, "utf8")),
          "la instantánea debe ser byte-idéntica al original"
        );
      });

      test("el agente original no se ha sobrescrito ni se ha eliminado", (t) => {
        const orig = originalPath(spec.rol);
        if (!existsSync(orig)) {
          t.skip(`el agente original no está en ${orig} (entorno sin equipo-dev)`);
          return;
        }
        assert.ok(existsSync(snapshotPath(spec.rol)), "sin instantánea no se puede probar la no modificación");
        assert.equal(
          sha256(readFileSync(orig, "utf8")),
          sha256(readFileSync(snapshotPath(spec.rol), "utf8")),
          "el original debe seguir intacto: la migración no lo toca"
        );
      });

      test("el cuerpo (prompt de sistema) del migrado es byte-idéntico al original", (t) => {
        const orig = originalPath(spec.rol);
        if (!existsSync(orig)) {
          t.skip(`el agente original no está en ${orig} (entorno sin equipo-dev)`);
          return;
        }
        const original = split(readFileSync(orig, "utf8"));
        const migrated = split(readFileSync(migratedPath(spec.id), "utf8"));
        assert.equal(
          sha256(migrated.body),
          sha256(original.body),
          "el prompt de sistema del subagente debe ser idéntico al original"
        );
      });

      test("el frontmatter migrado conserva los campos de comportamiento del original", (t) => {
        const orig = originalPath(spec.rol);
        if (!existsSync(orig)) {
          t.skip(`el agente original no está en ${orig} (entorno sin equipo-dev)`);
          return;
        }
        const original = parseFrontmatter(readFileSync(orig, "utf8")).data;
        const migrated = parseFrontmatter(readFileSync(migratedPath(spec.id), "utf8")).data;
        for (const field of BEHAVIORAL_FIELDS) {
          assert.deepEqual(
            migrated[field],
            original[field],
            `el campo de comportamiento "${field}" cambió: ${JSON.stringify(original[field])} → ${JSON.stringify(migrated[field])}`
          );
        }
        for (const field of INHERIT_FIELDS) {
          const before = original[field] ?? HOST_DEFAULTS[field];
          const after = migrated[field] ?? HOST_DEFAULTS[field];
          assert.equal(after, before, `el valor efectivo de "${field}" cambió: ${before} → ${after}`);
        }
      });

      test("el frontmatter migrado sólo añade campos canónicos", (t) => {
        const orig = originalPath(spec.rol);
        if (!existsSync(orig)) {
          t.skip(`el agente original no está en ${orig} (entorno sin equipo-dev)`);
          return;
        }
        const original = parseFrontmatter(readFileSync(orig, "utf8")).data;
        const migrated = parseFrontmatter(readFileSync(migratedPath(spec.id), "utf8")).data;
        const added = Object.keys(migrated).filter((key) => !(key in original));
        const removed = Object.keys(original).filter((key) => !(key in migrated));
        for (const key of added) {
          assert.ok(CANONICAL_FIELDS.has(key), `campo añadido no canónico: "${key}"`);
        }
        assert.deepEqual(removed, [], `campos eliminados: ${removed.join(", ")}`);
      });

      test("el formato de salida obligatorio del original queda como criterio de aceptación", (t) => {
        const orig = originalPath(spec.rol);
        if (!existsSync(orig)) {
          t.skip(`el agente original no está en ${orig} (entorno sin equipo-dev)`);
          return;
        }
        const original = split(readFileSync(orig, "utf8")).body;
        const migrated = parseFrontmatter(readFileSync(migratedPath(spec.id), "utf8")).data;
        const criteria = String((migrated.acceptance?.criteria ?? []).map((c) => c.must).join(" "));
        for (const section of spec.sections) {
          assert.ok(original.includes(section), `el original debe mencionar "${section}"`);
          assert.ok(criteria.includes(section), `el criterio de aceptación debe exigir "${section}"`);
        }
        assert.equal(migrated.acceptance?.level, "attested");
        assert.equal(migrated.acceptanceRole, spec.acceptanceRole);
      });

      test("las herramientas del migrado respetan el papel del rol", () => {
        const migrated = parseFrontmatter(readFileSync(migratedPath(spec.id), "utf8")).data;
        const tools = String(migrated.tools ?? "").split(",").map((t) => t.trim()).filter(Boolean);
        const excluded = String(migrated.excludeTools ?? "").split(",").map((t) => t.trim()).filter(Boolean);
        const escribe = tools.some((tool) => ["write", "edit"].includes(tool));
        const ejecuta = tools.some((tool) => tool === "bash");
        assert.equal(escribe, spec.escribe, `el rol ${spec.rol} ${spec.escribe ? "debe" : "no debe"} poder escribir`);
        if (!spec.escribe) {
          assert.ok(!ejecuta, `el rol ${spec.rol} es de solo lectura: no debe declarar bash entre sus herramientas`);
          for (const tool of ["write", "edit", "bash"]) {
            assert.ok(excluded.includes(tool), `el rol ${spec.rol} debe excluir "${tool}"`);
          }
        }
      });

      test("el manifiesto y el adapter declaran el agente migrado", () => {
        const ids = MANIFEST.capabilities.agents.map((a) => a.id);
        assert.ok(ids.includes(spec.id), `el manifiesto debe declarar ${spec.id}`);
        const adapter = JSON.parse(readFileSync(join(REPO, "adapters", "pi", "adapter.json"), "utf8"));
        assert.ok(adapter.exposes.includes(spec.id), `el adapter debe exponer ${spec.id}`);
        const declared = MANIFEST.capabilities.agents.find((a) => a.id === spec.id);
        assert.equal(declared.path, `capabilities/agents/${spec.id}.md`);
        assert.ok(existsSync(join(REPO, declared.path)));
      });
    });
  }

  test("el skill del equipo describe la cadena con los nombres canónicos", () => {
    const skill = readFileSync(join(REPO, "capabilities", "skills", "fooday-equipo", "SKILL.md"), "utf8");
    for (const spec of [...ROLES, { id: "fooday-explorador" }]) {
      assert.ok(skill.includes(spec.id), `el skill del equipo debe mencionar ${spec.id}`);
    }
    assert.ok(
      MANIFEST.capabilities.skills.some((s) => s.id === "fooday-equipo"),
      "el manifiesto debe declarar la skill fooday-equipo"
    );
  });

  test("ningún agente del framework usa arrays en línea que el host no lee", () => {
    for (const entry of MANIFEST.capabilities.agents) {
      const text = readFileSync(join(REPO, entry.path), "utf8");
      const keys = inlineArrayKeys(text);
      assert.deepEqual(
        keys,
        [],
        `${entry.path} declara arrays en línea (${keys.join(", ")}): el host los lee como texto`
      );
    }
  });

  test("el host real no ve skills fantasma en los agentes migrados", async (t) => {
    const contract = await loadHostContract();
    if (!contract?.root) {
      t.skip("no hay copia local de pi-subagents para el validador real");
      return;
    }
    const host = await loadUpstreamFrontmatterParser(contract.root);
    if (!host) {
      t.skip("el host no expone su parser de frontmatter");
      return;
    }
    const { parseFrontmatterList } = await import(
      pathToFileURL(join(contract.root, "src", "agents", "frontmatter.js")).href
    );
    for (const spec of ROLES) {
      const orig = originalPath(spec.rol);
      if (!existsSync(orig)) continue;
      const migrated = host.parseFrontmatter(readFileSync(migratedPath(spec.id), "utf8")).frontmatter;
      const original = host.parseFrontmatter(readFileSync(snapshotPath(spec.rol), "utf8")).frontmatter;
      assert.equal(migrated.skills, original.skills, `skills difieren en ${spec.id}`);
      // `defaultReads` es un enriquecimiento deliberado (el host inyecta un fichero de
      // lectura): sólo puede contener rutas, nunca herramientas ni permisos.
      const defaults = parseFrontmatterList(migrated.defaultReads) ?? [];
      assert.ok(Array.isArray(defaults), `defaultReads de ${spec.id} no se resuelve como lista`);
      assert.deepEqual(defaults, ["package.json"], `defaultReads inesperado en ${spec.id}`);
    }
  });
});
