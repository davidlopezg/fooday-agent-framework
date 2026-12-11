/**
 * F6 · piloto de migración del agente `explorador` (equipo-dev) al formato
 * canónico del framework — equivalencia funcional y no destructividad.
 *
 * Qué demuestra esta prueba:
 *
 *   1. La instantánea de referencia conserva byte a byte el comportamiento
 *      anterior (es reproducible: mismo sha256 que el original en disco).
 *   2. El agente original NO se sobrescribe ni se elimina: sigue en su sitio
 *      con el mismo sha256 que la instantánea.
 *   3. El agente migrado (`fooday-explorador`) tiene un cuerpo byte a byte
 *      idéntico al original: el prompt de sistema no ha cambiado.
 *   4. El frontmatter migrado conserva todos los campos de comportamiento
 *      (herramientas, modelo, thinking, modo de prompt, herencia, rol) y sólo
 *      añade campos canónicos del framework.
 *   5. El formato de salida obligatorio del original queda codificado como
 *      criterios de aceptación verificables.
 *
 *   node --test tests/f6-explorador-migration.test.mjs
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { parseFrontmatter } from "../tooling/frontmatter.mjs";
import { loadHostContract, loadUpstreamFrontmatterParser } from "../tooling/host-contract.mjs";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const MANIFEST = JSON.parse(readFileSync(join(REPO, "MANIFEST.json"), "utf8"));

/** El agente tal y como vive hoy en el ámbito del usuario (equipo-dev). */
const ORIGINAL = join(process.env.HOME ?? "", ".pi", "agent", "agents", "explorador.md");
/** La instantánea congelada dentro del repositorio. */
const SNAPSHOT = join(REPO, "docs", "referencia", "equipo-dev", "explorador.md");
/** El agente migrado al formato canónico. */
const MIGRATED = join(REPO, "capabilities", "agents", "fooday-explorador.md");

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
 * src/agents/frontmatter.js (parseFrontmatter) + src/agents/agents.js:1979.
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

/** Claves de lista declaradas en array en línea (el host no las entiende). */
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

describe("F6 · migración de «explorador» al formato canónico", () => {
  test("la instantánea de referencia existe y es byte-identica al original", (t) => {
    assert.ok(existsSync(SNAPSHOT), `falta la instantánea ${SNAPSHOT}`);
    if (!existsSync(ORIGINAL)) {
      t.skip(`el agente original no está en ${ORIGINAL} (entorno sin equipo-dev)`);
      return;
    }
    const snap = readFileSync(SNAPSHOT, "utf8");
    const orig = readFileSync(ORIGINAL, "utf8");
    assert.equal(sha256(snap), sha256(orig), "la instantánea debe ser byte-idéntica al original");
  });

  test("el agente original no se ha sobrescrito ni se ha eliminado", (t) => {
    if (!existsSync(ORIGINAL)) {
      t.skip(`el agente original no está en ${ORIGINAL} (entorno sin equipo-dev)`);
      return;
    }
    assert.ok(existsSync(SNAPSHOT), "sin instantánea no se puede probar la no modificación");
    assert.equal(
      sha256(readFileSync(ORIGINAL, "utf8")),
      sha256(readFileSync(SNAPSHOT, "utf8")),
      "el original debe seguir intacto: la migración no lo toca"
    );
  });

  test("el cuerpo (prompt de sistema) del migrado es byte-identico al original", (t) => {
    if (!existsSync(ORIGINAL)) {
      t.skip(`el agente original no está en ${ORIGINAL} (entorno sin equipo-dev)`);
      return;
    }
    const original = split(readFileSync(ORIGINAL, "utf8"));
    const migrated = split(readFileSync(MIGRATED, "utf8"));
    assert.equal(
      sha256(migrated.body),
      sha256(original.body),
      "el prompt de sistema del subagente debe ser idéntico al original"
    );
  });

  test("el frontmatter migrado conserva los campos de comportamiento del original", (t) => {
    if (!existsSync(ORIGINAL)) {
      t.skip(`el agente original no está en ${ORIGINAL} (entorno sin equipo-dev)`);
      return;
    }
    const original = parseFrontmatter(readFileSync(ORIGINAL, "utf8")).data;
    const migrated = parseFrontmatter(readFileSync(MIGRATED, "utf8")).data;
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
      assert.equal(
        after,
        before,
        `el valor efectivo de "${field}" cambió: ${before} → ${after}`
      );
    }
  });

  test("el frontmatter migrado sólo añade campos canónicos", (t) => {
    if (!existsSync(ORIGINAL)) {
      t.skip(`el agente original no está en ${ORIGINAL} (entorno sin equipo-dev)`);
      return;
    }
    const original = parseFrontmatter(readFileSync(ORIGINAL, "utf8")).data;
    const migrated = parseFrontmatter(readFileSync(MIGRATED, "utf8")).data;
    const added = Object.keys(migrated).filter((key) => !(key in original));
    const removed = Object.keys(original).filter((key) => !(key in migrated));
    for (const key of added) {
      assert.ok(CANONICAL_FIELDS.has(key), `campo añadido no canónico: "${key}"`);
    }
    assert.deepEqual(removed, [], `campos eliminados: ${removed.join(", ")}`);
  });

  test("el formato de salida obligatorio del original queda como criterio de aceptación", (t) => {
    if (!existsSync(ORIGINAL)) {
      t.skip(`el agente original no está en ${ORIGINAL} (entorno sin equipo-dev)`);
      return;
    }
    const original = split(readFileSync(ORIGINAL, "utf8")).body;
    const migrated = parseFrontmatter(readFileSync(MIGRATED, "utf8")).data;
    const criteria = String((migrated.acceptance?.criteria ?? []).map((c) => c.must).join(" "));
    for (const section of ["Resumen de la estructura", "Archivos clave", "Hallazgos importantes"]) {
      assert.ok(original.includes(section), `el original debe mencionar "${section}"`);
      assert.ok(criteria.includes(section), `el criterio de aceptación debe exigir "${section}"`);
    }
    assert.equal(migrated.acceptance?.level, "attested");
    assert.equal(migrated.acceptanceRole, "read-only");
  });

  test("el manifiesto y el adapter declaran el agente migrado", () => {
    const ids = MANIFEST.capabilities.agents.map((a) => a.id);
    assert.ok(ids.includes("fooday-explorador"), "el manifiesto debe declarar fooday-explorador");
    const adapter = JSON.parse(readFileSync(join(REPO, "adapters", "pi", "adapter.json"), "utf8"));
    assert.ok(adapter.exposes.includes("fooday-explorador"), "el adapter debe exponer fooday-explorador");
    const declared = MANIFEST.capabilities.agents.find((a) => a.id === "fooday-explorador");
    assert.equal(declared.path, "capabilities/agents/fooday-explorador.md");
    assert.ok(existsSync(join(REPO, declared.path)));
  });

  test("ningún agente del framework usa arrays en línea que el host no lee", () => {
    for (const entry of MANIFEST.capabilities.agents) {
      const file = join(REPO, entry.path);
      const text = readFileSync(file, "utf8");
      const keys = inlineArrayKeys(text);
      assert.deepEqual(
        keys,
        [],
        `${entry.path} declara arrays en línea (${keys.join(", ")}): el host los lee como texto`
      );
    }
  });

  test("el host real no ve skills fantasma en el agente migrado", async (t) => {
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
    const { frontmatter } = host.parseFrontmatter(readFileSync(MIGRATED, "utf8"));
    assert.equal(frontmatter.skills, undefined, "el migrado no debe declarar skills");
    const original = host.parseFrontmatter(readFileSync(SNAPSHOT, "utf8")).frontmatter;
    assert.equal(
      frontmatter.skills,
      original.skills,
      "el host debe ver el mismo valor de skills en el migrado y en el original"
    );
  });
});
