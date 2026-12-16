/**
 * fooday-agent-framework · tooling · modos declarados por las capacidades.
 *
 * Cada comando, prompt y agente del framework DECLARA su modo de ejecución
 * en `MANIFEST.json` (campo `mode`: `plan|refine|execute`). Este módulo lee
 * esas declaraciones para que la capa de ejecución (la extensión de
 * guardarraíles) sepa qué modo corresponde a cada invocación sin adivinarlo
 * por el texto.
 *
 * La declaración es la fuente de verdad; si una capacidad no declara nada, se
 * aplica el modo de reserva de las CAPACIDADES (`plan`) — nunca el más
 * permisivo. El modo por defecto de una sesión o de una tarea es otro
 * (`execute`, ver `tooling/guardrails.mjs`): el de una capacidad es su
 * contrato, no el de la sesión.
 *
 * El frontmatter de los agentes NO se usa para esto: su contrato (ver
 * `tests/agent-contract.test.mjs`) limita los campos a los que `pi-subagents`
 * reconoce.
 */

import fs from "node:fs";
import path from "node:path";

import { parseFrontmatter } from "./frontmatter.mjs";

/** Modos admitidos. */
export const MODES = ["plan", "refine", "execute"];

/**
 * Modo de reserva de una capacidad sin declaración.
 * Es el más restrictivo: sin declaración explícita, sólo lectura.
 *
 * No es el modo por defecto de la sesión (ese es `execute`): una capacidad
 * sin declarar no puede escribir, aunque la sesión esté en `execute`.
 */
export const FALLBACK_MODE = "plan";

/**
 * Normaliza un nombre de modo.
 * @param {string} value
 * @returns {string|null} `null` si no es un modo válido.
 */
export function normalizeDeclaredMode(value) {
  const text = String(value ?? "").trim().toLowerCase();
  if (!text) return null;
  if (text === "plan" || text === "planning" || text === "solo-lectura") return "plan";
  if (text === "refine" || text === "refinar") return "refine";
  if (text === "execute" || text === "exec" || text === "implement") return "execute";
  return null;
}

/**
 * Lee el modo declarado en un texto con frontmatter.
 *
 * @param {string} text
 * @returns {{mode: string|null, data: Record<string, unknown>, body: string}}
 */
export function readDeclaredMode(text) {
  const parsed = parseFrontmatter(String(text ?? ""));
  if (!parsed?.ok) return { mode: null, data: {}, body: String(text ?? "") };
  const data = parsed.data ?? {};
  const mode = normalizeDeclaredMode(data["fooday-mode"] ?? data["fooday_mode"] ?? "");
  return { mode, data, body: parsed.body ?? "" };
}

/**
 * Carga los modos declarados por las capacidades del paquete.
 *
 * @param {string} root raíz del paquete (donde vive `capabilities/`)
 * @returns {{prompts: Record<string, string>, agents: Record<string, string>}}
 */
/**
 * Lee los modos declarados por las capacidades del paquete.
 *
 * La fuente de verdad es `MANIFEST.json`: cada capacidad puede declarar su
 * modo (`"mode": "plan" | "refine" | "execute"`). Se leen también los
 * frontmatter por si una capacidad los declara ahí, pero el frontmatter de
 * los agentes está reservado a los campos que `pi-subagents` reconoce (el
 * contrato del framework lo verifica), así que el manifiesto es el sitio
 * natural para el modo.
 *
 * @param {string} root raíz del paquete (donde vive `MANIFEST.json`)
 * @returns {{prompts: Record<string, string>, agents: Record<string, string>}}
 */
export function loadDeclaredModes(root) {
  const prompts = {};
  const agents = {};
  const base = path.join(String(root ?? ""), "capabilities");

  // 1 · Manifiesto: la declaración del framework.
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(String(root ?? ""), "MANIFEST.json"), "utf8"));
    const capabilities = manifest?.capabilities ?? {};
    for (const [key, target] of [
      ["prompts", prompts],
      ["agents", agents],
    ]) {
      for (const entry of capabilities[key] ?? []) {
        const mode = normalizeDeclaredMode(entry?.mode ?? "");
        if (!mode) continue;
        const id = String(entry?.id ?? "").trim();
        if (id) target[id] = mode;
      }
    }
  } catch {
    /* manifiesto ilegible: se sigue con el frontmatter */
  }

  // 2 · Frontmatter (opcional): una capacidad puede declararlo ahí.
  for (const [dir, target] of [
    ["prompts", prompts],
    ["agents", agents],
  ]) {
    const full = path.join(base, dir);
    let entries = [];
    try {
      entries = fs.readdirSync(full);
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.endsWith(".md")) continue;
      try {
        const text = fs.readFileSync(path.join(full, entry), "utf8");
        const { mode, data } = readDeclaredMode(text);
        if (!mode) continue;
        const name = String(data.name ?? entry.replace(/\.md$/, ""));
        if (!target[name]) target[name] = mode;
      } catch {
        /* capacidad ilegible: se ignora */
      }
    }
  }

  return { prompts, agents };
}

/**
 * Modo de un agente: el declarado si lo hay; si no, el del framework.
 *
 * @param {string} name
 * @param {Record<string, string>} [declared]
 * @returns {string}
 */
export function modeForAgent(name, declared = {}) {
  const key = String(name ?? "").trim();
  const explicit = normalizeDeclaredMode(declared?.[key]);
  if (explicit) return explicit;
  return FALLBACK_MODE;
}

/**
 * Modo de un prompt declarado.
 *
 * @param {string} name
 * @param {Record<string, string>} [declared]
 * @returns {string}
 */
export function modeForPrompt(name, declared = {}) {
  const key = String(name ?? "").trim();
  const explicit = normalizeDeclaredMode(declared?.[key]);
  if (explicit) return explicit;
  return FALLBACK_MODE;
}
