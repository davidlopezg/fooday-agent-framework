/**
 * fooday-agent-framework · contrato del host (pi-subagents)
 *
 * Las capacidades de agente del framework las carga Pi a través de
 * pi-subagents, que define un contrato estricto para el frontmatter
 * `acceptance`. Si una capacidad lo incumple, el host descarta el agente
 * durante el descubrimiento: la capacidad deja de existir en tiempo de
 * ejecución y quien la invoca sólo ve "Unknown agent".
 *
 * Este módulo cierra ese hueco de dos maneras:
 *
 *   1. `validateAcceptanceMirror()` replica el validador de upstream, para
 *      que `tooling/verify.mjs` pueda comprobar el contrato sin red, sin
 *      instalar nada y sin depender del host.
 *   2. `loadHostContract()` carga el validador REAL de upstream cuando hay
 *      una copia de pi-subagents disponible, de modo que la comprobación
 *      del framework sea exactamente la que hace el host.
 *
 * Réplica anclada a pi-subagents 0.90.0 · src/runs/shared/acceptance.js
 *   validateAcceptanceInput   (línea 212)
 *   normalizeAcceptanceValue  (línea 89)
 *   VALID_LEVELS              (línea 15)
 *   VALID_EVIDENCE_KINDS      (línea 16)
 *   ACCEPTANCE_CONFIG_KEYS    (línea 30)
 *   ACCEPTANCE_GATE_KEYS      (línea 31)
 *   ACCEPTANCE_VERIFY_KEYS    (línea 32)
 *   ACCEPTANCE_REVIEW_KEYS    (línea 33)
 *   normalizedToken           (línea 611)
 *
 * Uso:
 *   import { loadHostContract } from "./host-contract.mjs";
 *   const contract = await loadHostContract();
 *   const errors = contract.validate(fm.acceptance);
 */

import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

/** Versión del host cuyo contrato replica este módulo. */
export const HOST_CONTRACT_VERSION = "0.90.0";

export const ACCEPTANCE_LEVELS = ["auto", "none", "attested", "checked", "verified"];

export const ACCEPTANCE_EVIDENCE_KINDS = [
  "changed-files",
  "tests-added",
  "commands-run",
  "validation-output",
  "residual-risks",
  "no-staged-files",
  "diff-summary",
  "review-findings",
  "manual-notes",
];

const VALID_LEVELS = new Set(ACCEPTANCE_LEVELS);
const VALID_EVIDENCE = new Set(ACCEPTANCE_EVIDENCE_KINDS);
const ACCEPTANCE_CONFIG_KEYS = new Set([
  "level",
  "report",
  "preserveStagedIndex",
  "criteria",
  "evidence",
  "verify",
  "review",
  "stopRules",
  "reason",
]);
const ACCEPTANCE_GATE_KEYS = new Set(["id", "must", "evidence", "severity"]);
const ACCEPTANCE_VERIFY_KEYS = new Set([
  "id",
  "command",
  "timeoutMs",
  "cwd",
  "env",
  "allowFailure",
  "output",
  "schema",
]);
const ACCEPTANCE_REVIEW_KEYS = new Set(["agent", "focus", "required"]);

const EVIDENCE_HELP = `Supported evidence kinds: ${ACCEPTANCE_EVIDENCE_KINDS.join(", ")}. Example: { level: "checked", evidence: ["commands-run", "changed-files"] }.`;
const OBJECT_EXAMPLE = 'Example: { level: "checked", evidence: ["commands-run", "changed-files"] }.';
const REVIEWED_UNAVAILABLE =
  "is an achieved status, not a requestable acceptance level. For a read-only reviewer call, omit acceptance. To require independent review of a writer result, use acceptance.review.required and orchestrate the reviewer separately.";

/* ──────────────────── réplica local del validador ──────────────────── */

function normalizeAcceptanceValue(input, pathLabel = "acceptance") {
  if (typeof input !== "string") return { value: input };
  const trimmed = input.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return { value: input };
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch (error) {
    return {
      value: input,
      error: `${pathLabel} JSON string must encode a valid acceptance object: ${
        error instanceof Error ? error.message : String(error)
      }`,
    };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    const kind = parsed === null ? "null" : Array.isArray(parsed) ? "an array" : typeof parsed;
    return { value: input, error: `${pathLabel} JSON string must encode an object; got ${kind}.` };
  }
  return { value: parsed };
}

function normalizedToken(value) {
  return value.trim().toLowerCase().replace(/[\s_]+/g, "-").replace(/-+/g, "-");
}

function unsupportedEvidenceKindMessage(pathLabel, item) {
  const value = typeof item === "string" ? ` "${item}"` : "";
  return `${pathLabel}${value} is not a supported evidence kind. ${EVIDENCE_HELP}`;
}

/**
 * Réplica de `validateAcceptanceInput` de pi-subagents 0.90.0.
 * @param {unknown} input valor ya parseado del frontmatter `acceptance`
 * @param {string} [pathLabel]
 * @returns {string[]} lista de errores (vacía = válido)
 */
export function validateAcceptanceMirror(input, pathLabel = "acceptance") {
  const errors = [];
  if (input === undefined) return errors;
  if (input === false) return errors;
  const normalized = normalizeAcceptanceValue(input, pathLabel);
  if (normalized.error) return [normalized.error];
  input = normalized.value;

  if (typeof input === "string") {
    if (input === "reviewed") errors.push(`${pathLabel} ${REVIEWED_UNAVAILABLE}`);
    else if (!VALID_LEVELS.has(input)) errors.push(`${pathLabel} has invalid level '${input}'.`);
    else if (input === "none")
      errors.push(`${pathLabel} level "none" requires a reason; use { level: "none", reason: "..." }.`);
    else if (input === "verified")
      errors.push(
        `${pathLabel} level "verified" requires object form with at least one runtime verify command. Use level "checked" or provide a non-empty acceptance.verify array.`
      );
    return errors;
  }

  if (!input || typeof input !== "object" || Array.isArray(input)) {
    errors.push(`${pathLabel} must be a string level, false, or an object. ${OBJECT_EXAMPLE}`);
    return errors;
  }

  const value = input;
  for (const key of Object.keys(value)) {
    if (!ACCEPTANCE_CONFIG_KEYS.has(key)) errors.push(`${pathLabel}.${key} is not supported.`);
  }
  if (value.level === "reviewed") {
    errors.push(`${pathLabel}.level ${REVIEWED_UNAVAILABLE}`);
  } else if (value.level !== undefined && (typeof value.level !== "string" || !VALID_LEVELS.has(value.level))) {
    errors.push(`${pathLabel}.level must be one of auto, none, attested, checked, verified.`);
  }
  if (value.report !== undefined && value.report !== "on" && value.report !== "off") {
    errors.push(`${pathLabel}.report must be on or off.`);
  }
  if (value.preserveStagedIndex !== undefined && value.preserveStagedIndex !== true) {
    errors.push(`${pathLabel}.preserveStagedIndex must be true when provided.`);
  }
  if (value.preserveStagedIndex === true && value.level !== "checked" && value.level !== "verified") {
    errors.push(`${pathLabel}.preserveStagedIndex requires level checked or verified.`);
  }
  if (value.level === "none" && (typeof value.reason !== "string" || !value.reason.trim())) {
    errors.push(`${pathLabel}.reason is required when level is none.`);
  }
  if (value.reason !== undefined && typeof value.reason !== "string") {
    errors.push(`${pathLabel}.reason must be a string.`);
  }
  if (value.criteria !== undefined && !Array.isArray(value.criteria)) {
    errors.push(`${pathLabel}.criteria must be an array.`);
  }
  if (Array.isArray(value.criteria)) {
    const criterionIds = new Set();
    for (const [index, criterion] of value.criteria.entries()) {
      if (typeof criterion === "string") continue;
      const criterionPath = `${pathLabel}.criteria[${index}]`;
      if (!criterion || typeof criterion !== "object" || Array.isArray(criterion)) {
        errors.push(`${criterionPath} must be a string or an object.`);
        continue;
      }
      const gate = criterion;
      for (const key of Object.keys(gate)) {
        if (!ACCEPTANCE_GATE_KEYS.has(key)) errors.push(`${criterionPath}.${key} is not supported.`);
      }
      if (typeof gate.id !== "string" || !gate.id.trim()) {
        errors.push(`${criterionPath}.id is required.`);
      } else {
        const normalizedId = normalizedToken(gate.id);
        if (criterionIds.has(normalizedId)) {
          errors.push(`${criterionPath}.id duplicates normalized criterion id '${normalizedId}'.`);
        }
        criterionIds.add(normalizedId);
      }
      if (typeof gate.must !== "string" || !gate.must.trim()) errors.push(`${criterionPath}.must is required.`);
      if (gate.evidence !== undefined && !Array.isArray(gate.evidence)) {
        errors.push(`${criterionPath}.evidence must be an array. ${EVIDENCE_HELP}`);
      }
      if (Array.isArray(gate.evidence)) {
        for (const [evidenceIndex, item] of gate.evidence.entries()) {
          if (typeof item !== "string" || !VALID_EVIDENCE.has(item)) {
            errors.push(unsupportedEvidenceKindMessage(`${criterionPath}.evidence[${evidenceIndex}]`, item));
          }
        }
      }
      if (gate.severity !== undefined && gate.severity !== "required" && gate.severity !== "recommended") {
        errors.push(`${criterionPath}.severity must be required or recommended.`);
      }
    }
  }
  if (Array.isArray(value.evidence)) {
    for (const [index, item] of value.evidence.entries()) {
      if (typeof item !== "string" || !VALID_EVIDENCE.has(item)) {
        errors.push(unsupportedEvidenceKindMessage(`${pathLabel}.evidence[${index}]`, item));
      }
    }
  } else if (value.evidence !== undefined) {
    errors.push(`${pathLabel}.evidence must be an array. ${EVIDENCE_HELP}`);
  }
  if (value.level === "verified" && (!Array.isArray(value.verify) || value.verify.length === 0)) {
    errors.push(
      `${pathLabel}.verify must contain at least one runtime command when level is verified. Use level "checked" or provide a non-empty acceptance.verify array.`
    );
  } else if (value.verify !== undefined && !Array.isArray(value.verify)) {
    errors.push(`${pathLabel}.verify must be an array.`);
  }
  if (Array.isArray(value.verify)) {
    for (const [index, command] of value.verify.entries()) {
      if (!command || typeof command !== "object" || Array.isArray(command)) {
        errors.push(`${pathLabel}.verify[${index}] must be an object.`);
        continue;
      }
      const cmd = command;
      for (const key of Object.keys(cmd)) {
        if (!ACCEPTANCE_VERIFY_KEYS.has(key)) errors.push(`${pathLabel}.verify[${index}].${key} is not supported.`);
      }
      if (typeof cmd.id !== "string" || !cmd.id.trim()) {
        errors.push(`${pathLabel}.verify[${index}].id is required.`);
      }
      if (typeof cmd.command !== "string" || !cmd.command.trim()) {
        errors.push(`${pathLabel}.verify[${index}].command is required.`);
      }
      if (
        cmd.timeoutMs !== undefined &&
        (typeof cmd.timeoutMs !== "number" || !Number.isInteger(cmd.timeoutMs) || cmd.timeoutMs < 1)
      ) {
        errors.push(`${pathLabel}.verify[${index}].timeoutMs must be an integer >= 1.`);
      }
      if (cmd.cwd !== undefined && typeof cmd.cwd !== "string") {
        errors.push(`${pathLabel}.verify[${index}].cwd must be a string.`);
      }
      if (cmd.env !== undefined) {
        if (!cmd.env || typeof cmd.env !== "object" || Array.isArray(cmd.env)) {
          errors.push(`${pathLabel}.verify[${index}].env must be an object.`);
        } else {
          for (const [envKey, envValue] of Object.entries(cmd.env)) {
            if (typeof envValue !== "string") {
              errors.push(`${pathLabel}.verify[${index}].env.${envKey} must be a string.`);
            }
          }
        }
      }
      if (cmd.allowFailure !== undefined && typeof cmd.allowFailure !== "boolean") {
        errors.push(`${pathLabel}.verify[${index}].allowFailure must be a boolean.`);
      }
      if (cmd.output !== undefined && cmd.output !== "json") {
        errors.push(`${pathLabel}.verify[${index}].output must be "json" when present.`);
      }
      if (cmd.schema !== undefined) {
        if (cmd.output !== "json") {
          errors.push(`${pathLabel}.verify[${index}].schema requires output: "json".`);
        }
        if (!cmd.schema || typeof cmd.schema !== "object" || Array.isArray(cmd.schema)) {
          errors.push(`${pathLabel}.verify[${index}].schema must be a JSON Schema object.`);
        }
      }
    }
  }
  if (value.review !== undefined && value.review !== false) {
    if (!value.review || typeof value.review !== "object" || Array.isArray(value.review)) {
      errors.push(`${pathLabel}.review must be false or an object.`);
    } else {
      const review = value.review;
      for (const key of Object.keys(review)) {
        if (!ACCEPTANCE_REVIEW_KEYS.has(key)) errors.push(`${pathLabel}.review.${key} is not supported.`);
      }
      if (review.agent !== undefined && typeof review.agent !== "string") {
        errors.push(`${pathLabel}.review.agent must be a string.`);
      }
      if (review.focus !== undefined && typeof review.focus !== "string") {
        errors.push(`${pathLabel}.review.focus must be a string.`);
      }
      if (review.required !== undefined && typeof review.required !== "boolean") {
        errors.push(`${pathLabel}.review.required must be a boolean.`);
      }
    }
  }
  if (value.stopRules !== undefined && !Array.isArray(value.stopRules)) {
    errors.push(`${pathLabel}.stopRules must be an array.`);
  }
  if (Array.isArray(value.stopRules)) {
    for (const [index, item] of value.stopRules.entries()) {
      if (typeof item !== "string") errors.push(`${pathLabel}.stopRules[${index}] must be a string.`);
    }
  }
  return errors;
}

/* ──────────────────── carga del validador real ──────────────────── */

/** Rutas donde puede haber una copia utilizable de pi-subagents. */
export function candidateHostRoots({ env = process.env, home = homedir(), cwd = process.cwd() } = {}) {
  const candidates = [];
  if (env.PI_SUBAGENTS_PATH) candidates.push(resolve(env.PI_SUBAGENTS_PATH));
  candidates.push(join(home, ".pi", "agent", "npm", "node_modules", "pi-subagents"));
  candidates.push(join(cwd, "node_modules", "pi-subagents"));
  return candidates;
}

function readUpstreamVersion(root) {
  try {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    return typeof pkg.version === "string" ? pkg.version : null;
  } catch {
    return null;
  }
}

/**
 * Carga el contrato del host.
 *
 * @param {object} [opts]
 * @param {Record<string,string|undefined>} [opts.env]
 * @param {string} [opts.home]
 * @param {string} [opts.cwd]
 * @param {string|null} [opts.root] raíz explícita de pi-subagents
 * @returns {Promise<{source:"upstream"|"mirror", root:string|null, version:string|null, validate:(input:unknown, pathLabel?:string)=>string[], reason:string}>}
 */
export async function loadHostContract(opts = {}) {
  const roots = opts.root ? [resolve(opts.root)] : candidateHostRoots(opts);
  for (const root of roots) {
    const entry = join(root, "src", "runs", "shared", "acceptance.js");
    if (!existsSync(entry)) continue;
    try {
      const mod = await import(pathToFileURL(entry).href);
      if (typeof mod.validateAcceptanceInput !== "function") continue;
      return {
        source: "upstream",
        root,
        version: readUpstreamVersion(root),
        validate: (input, pathLabel = "acceptance") => mod.validateAcceptanceInput(input, pathLabel),
        reason: `validador real de pi-subagents en ${root}`,
      };
    } catch {
      // Carga fallida: se sigue con la réplica local.
    }
  }
  return {
    source: "mirror",
    root: null,
    version: HOST_CONTRACT_VERSION,
    validate: (input, pathLabel = "acceptance") => validateAcceptanceMirror(input, pathLabel),
    reason: `réplica local del contrato de pi-subagents ${HOST_CONTRACT_VERSION} (sin copia de upstream)`,
  };
}

/**
 * Reproduce el pipeline real de pi-subagents para el bloque `acceptance`:
 * frontmatter (bloque como texto) → YAML → valor.
 *
 * Sólo está disponible si hay una copia de upstream; si no, devuelve null.
 */
export async function loadUpstreamFrontmatterParser(root) {
  const entry = join(root, "src", "agents", "frontmatter.js");
  if (!existsSync(entry)) return null;
  try {
    const mod = await import(pathToFileURL(entry).href);
    if (typeof mod.parseFrontmatter !== "function") return null;
    const require = createRequire(join(root, "package.json"));
    const YAML = require("yaml");
    return {
      parseFrontmatter: mod.parseFrontmatter,
      parseYaml: (text) => YAML.parse(text),
    };
  } catch {
    return null;
  }
}
