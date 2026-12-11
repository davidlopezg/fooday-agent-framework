/**
 * fooday-agent-framework · contrato del host
 *
 * Comprueba que las capacidades del framework cumplen el contrato que
 * pi-subagents aplica al frontmatter `acceptance`. Si no lo cumplen, el host
 * descarta el agente durante el descubrimiento y la capacidad deja de
 * existir en tiempo de ejecución.
 *
 * El test usa el validador REAL de pi-subagents cuando hay una copia
 * disponible (PI_SUBAGENTS_PATH, ~/.pi/agent/npm/node_modules/pi-subagents o
 * ./node_modules/pi-subagents) y, en todo caso, contrasta la réplica local
 * con el validador de upstream.
 *
 *   node --test tests/host-contract.test.mjs
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseFrontmatter } from "../tooling/frontmatter.mjs";
import {
  loadHostContract,
  loadUpstreamFrontmatterParser,
  validateAcceptanceMirror,
  ACCEPTANCE_LEVELS,
  ACCEPTANCE_EVIDENCE_KINDS,
} from "../tooling/host-contract.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const AGENT_FILE = join(REPO, "capabilities", "agents", "fooday-explorer.md");

const contract = await loadHostContract();
const upstream = contract.source === "upstream" ? await loadUpstreamFrontmatterParser(contract.root) : null;

/** Casos que el host debe aceptar. */
const VALID_CASES = [
  undefined,
  false,
  "auto",
  "attested",
  "checked",
  { level: "attested" },
  { level: "checked", evidence: ["commands-run", "changed-files"] },
  { level: "none", reason: "no aplica" },
  { level: "attested", criteria: ["devuelve algo útil"] },
  {
    level: "attested",
    criteria: [{ id: "mapa", must: "devuelve un mapa", severity: "required" }],
    evidence: ["manual-notes", "residual-risks"],
  },
  { level: "verified", verify: [{ id: "v", command: "true" }] },
];

/** Casos que el host debe rechazar. */
const INVALID_CASES = [
  "reviewed",
  "none",
  "verified",
  "prosa en vez de contrato",
  { level: "reviewed" },
  { level: "desconocido" },
  { level: "none" },
  { level: "attested", claveInventada: true },
  { level: "attested", criteria: "no es una lista" },
  { level: "attested", criteria: [{ must: "sin id" }] },
  { level: "attested", criteria: [{ id: "x" }] },
  { level: "attested", criteria: [{ id: "x", must: "y", severity: "urgente" }] },
  { level: "attested", evidence: ["evidencia-inventada"] },
  { level: "attested", evidence: "no es una lista" },
  { level: "checked", preserveStagedIndex: false },
  { level: "attested", verify: "no es una lista" },
  { level: "verified" },
];

describe("fooday-agent-framework · contrato del host", () => {
  test("el validador disponible es el de upstream o su réplica declarada", () => {
    assert.ok(["upstream", "mirror"].includes(contract.source));
    if (contract.source === "upstream") {
      assert.ok(contract.version, "la copia de upstream debe declarar su versión");
      assert.ok(contract.root.endsWith("pi-subagents"), contract.root);
    } else {
      assert.equal(contract.version, "0.90.0");
    }
  });

  test("la capacidad real del framework cumple el contrato del host", () => {
    const fm = parseFrontmatter(readFileSync(AGENT_FILE, "utf8"));
    assert.ok(fm.ok, fm.error);
    assert.notEqual(fm.data.acceptance, undefined, "el agente debe declarar `acceptance`");
    const errors = contract.validate(fm.data.acceptance, "acceptance");
    assert.deepEqual(errors, [], `el host descartaría el agente: ${errors.join(" | ")}`);
  });

  test("la réplica local y el validador de upstream coinciden", async (t) => {
    if (contract.source !== "upstream") {
      t.skip("no hay copia de pi-subagents para contrastar");
      return;
    }
    for (const value of VALID_CASES) {
      const mirror = validateAcceptanceMirror(value, "acceptance");
      const upstreamErrors = contract.validate(value, "acceptance");
      assert.deepEqual(mirror, upstreamErrors, `discrepancia con ${JSON.stringify(value)}`);
    }
    for (const value of INVALID_CASES) {
      const mirror = validateAcceptanceMirror(value, "acceptance");
      const upstreamErrors = contract.validate(value, "acceptance");
      assert.deepEqual(mirror, upstreamErrors, `discrepancia con ${JSON.stringify(value)}`);
      assert.ok(mirror.length > 0, `el host debería rechazar ${JSON.stringify(value)}`);
    }
  });

  test("la réplica local rechaza el defecto histórico (prosa en `acceptance`)", () => {
    const errors = validateAcceptanceMirror(
      "Devuelve una tabla con al menos 3 módulos, cada uno con ruta y riesgo.",
      "acceptance"
    );
    assert.equal(errors.length, 1);
    assert.match(errors[0], /invalid level/);
  });

  test("el pipeline real del host (frontmatter -> YAML) acepta la capacidad", async (t) => {
    if (!upstream) {
      t.skip("no hay copia de pi-subagents para reproducir el pipeline del host");
      return;
    }
    const text = readFileSync(AGENT_FILE, "utf8");
    const { frontmatter } = upstream.parseFrontmatter(text);
    assert.equal(typeof frontmatter.acceptance, "string", "el bloque debe llegar al host como texto");
    const parsed = upstream.parseYaml(frontmatter.acceptance);
    assert.equal(typeof parsed, "object", "el host debe obtener un objeto, no una cadena");
    assert.deepEqual(contract.validate(parsed, "acceptance"), []);
    assert.equal(parsed.level, "attested");
    assert.ok(Array.isArray(parsed.criteria) && parsed.criteria.length >= 1);
    for (const criterion of parsed.criteria) {
      assert.equal(typeof criterion.id, "string");
      assert.equal(typeof criterion.must, "string");
    }
  });

  test("las constantes del contrato coinciden con las del host", () => {
    assert.deepEqual(ACCEPTANCE_LEVELS, ["auto", "none", "attested", "checked", "verified"]);
    assert.deepEqual(ACCEPTANCE_EVIDENCE_KINDS, [
      "changed-files",
      "tests-added",
      "commands-run",
      "validation-output",
      "residual-risks",
      "no-staged-files",
      "diff-summary",
      "review-findings",
      "manual-notes",
    ]);
  });
});
