/**
 * FOODAY · memoria local y neutral respecto al host.
 *
 * La aplicación decide qué recordar y qué ámbito consultar. Este módulo
 * nunca captura conversaciones, invoca modelos ni sincroniza datos.
 */
import { randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

const KINDS = new Set(["fact", "preference", "decision", "hypothesis", "pending"]);
const LEVELS = new Set(["global", "project", "task"]);
const MAX_CONTENT = 20_000;
const MAX_SOURCE = 1_000;
const TOKEN_RE = /[\p{L}\p{N}]+/gu;

function assertString(value, label, max = MAX_CONTENT) {
  if (typeof value !== "string" || !value.trim()) throw new TypeError(`${label} debe ser un texto no vacío`);
  if (value.length > max) throw new RangeError(`${label} supera ${max} caracteres`);
  return value.trim();
}

function normalizeScope(scope) {
  if (!scope || typeof scope !== "object" || !LEVELS.has(scope.level)) {
    throw new TypeError('scope.level debe ser "global", "project" o "task"');
  }
  if (scope.level === "global") {
    if (scope.key !== undefined) throw new TypeError("el ámbito global no admite key");
    return { level: "global" };
  }
  const key = assertString(scope.key, "scope.key", 100);
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(key) || key === "." || key === "..") {
    throw new TypeError("scope.key solo admite letras, números, punto, guion y guion bajo");
  }
  return { level: scope.level, key };
}

function scopeDirectory(root, scope) {
  const safe = normalizeScope(scope);
  return safe.level === "global" ? join(root, "global") : join(root, safe.level + "s", safe.key);
}

function validateEntry(entry, expectedScope) {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) throw new Error("registro de memoria inválido");
  if (typeof entry.id !== "string" || !/^[0-9a-f-]{36}$/i.test(entry.id)) throw new Error("id de memoria inválido");
  const scope = normalizeScope(entry.scope);
  if (JSON.stringify(scope) !== JSON.stringify(expectedScope)) throw new Error("el ámbito del registro no coincide con su ubicación");
  if (!KINDS.has(entry.kind)) throw new Error("tipo de memoria inválido");
  assertString(entry.content, "content");
  assertString(entry.source, "source", MAX_SOURCE);
  if (typeof entry.confidence !== "number" || !Number.isFinite(entry.confidence) || entry.confidence < 0 || entry.confidence > 1) {
    throw new Error("confidence debe estar entre 0 y 1");
  }
  for (const field of ["createdAt", "updatedAt"]) {
    if (typeof entry[field] !== "string" || Number.isNaN(Date.parse(entry[field]))) throw new Error(`${field} inválido`);
  }
  if (entry.expiresAt !== null && (typeof entry.expiresAt !== "string" || Number.isNaN(Date.parse(entry.expiresAt)))) {
    throw new Error("expiresAt inválido");
  }
  if (typeof entry.archived !== "boolean") throw new Error("archived inválido");
  return entry;
}

function tokens(text) {
  return [...new Set((text.toLocaleLowerCase().match(TOKEN_RE) ?? []).filter((t) => t.length > 1))];
}

async function atomicWrite(path, value) {
  await mkdir(dirname(path), { recursive: true });
  const temp = `${path}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, JSON.stringify(value, null, 2) + "\n", { flag: "wx", mode: 0o600 });
    await rename(temp, path);
  } finally {
    await rm(temp, { force: true }).catch(() => {});
  }
}

async function readEntry(path, scope) {
  const entry = JSON.parse(await readFile(path, "utf8"));
  return validateEntry(entry, scope);
}

/**
 * Crea un almacén dentro de una ruta explícita. No elige silenciosamente
 * una ubicación global del usuario.
 */
export function createMemoryStore({ root } = {}) {
  if (typeof root !== "string" || !root.trim()) throw new TypeError("root es obligatorio");
  const base = resolve(root);

  function filePath(scope, id) {
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) throw new TypeError("id inválido");
    return join(scopeDirectory(base, scope), `${id}.json`);
  }

  async function list({ scope, includeArchived = false, includeExpired = false } = {}) {
    const safeScope = normalizeScope(scope);
    const dir = scopeDirectory(base, safeScope);
    let names;
    try {
      names = await readdir(dir);
    } catch (error) {
      if (error.code === "ENOENT") return [];
      throw error;
    }
    const now = Date.now();
    const entries = [];
    for (const name of names.filter((n) => /^[0-9a-f-]{36}\.json$/i.test(n)).sort()) {
      const entry = await readEntry(join(dir, name), safeScope);
      if (!includeArchived && entry.archived) continue;
      if (!includeExpired && entry.expiresAt && Date.parse(entry.expiresAt) <= now) continue;
      entries.push(entry);
    }
    return entries;
  }

  return Object.freeze({
    root: base,

    async create({ scope, kind = "fact", content, source, confidence = 0.8, expiresAt = null } = {}) {
      const safeScope = normalizeScope(scope);
      if (!KINDS.has(kind)) throw new TypeError(`kind debe ser uno de: ${[...KINDS].join(", ")}`);
      const now = new Date().toISOString();
      if (expiresAt !== null && (typeof expiresAt !== "string" || Number.isNaN(Date.parse(expiresAt)))) {
        throw new TypeError("expiresAt debe ser una fecha ISO válida o null");
      }
      const entry = {
        id: randomUUID(),
        scope: safeScope,
        kind,
        content: assertString(content, "content"),
        source: assertString(source, "source", MAX_SOURCE),
        confidence: Number(confidence),
        createdAt: now,
        updatedAt: now,
        expiresAt,
        archived: false,
      };
      if (!Number.isFinite(entry.confidence) || entry.confidence < 0 || entry.confidence > 1) {
        throw new RangeError("confidence debe estar entre 0 y 1");
      }
      await atomicWrite(filePath(safeScope, entry.id), entry);
      return entry;
    },

    async get({ scope, id } = {}) {
      const safeScope = normalizeScope(scope);
      try {
        return await readEntry(filePath(safeScope, id), safeScope);
      } catch (error) {
        if (error.code === "ENOENT") return null;
        throw error;
      }
    },

    list,

    async search(query, { scope, limit = 10, includeArchived = false } = {}) {
      const q = tokens(assertString(query, "query", 2_000));
      if (!q.length) return [];
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new RangeError("limit debe estar entre 1 y 100");
      const entries = await list({ scope, includeArchived });
      return entries.map((entry) => {
        const haystack = tokens(`${entry.content} ${entry.kind} ${entry.source}`);
        const matches = q.filter((term) => haystack.includes(term)).length;
        return { entry, score: matches / q.length };
      }).filter((item) => item.score > 0)
        .sort((a, b) => b.score - a.score || b.entry.updatedAt.localeCompare(a.entry.updatedAt))
        .slice(0, limit)
        .map(({ entry, score }) => ({ ...entry, score }));
    },

    async update({ scope, id, patch } = {}) {
      const safeScope = normalizeScope(scope);
      if (!patch || typeof patch !== "object" || Array.isArray(patch)) throw new TypeError("patch debe ser un objeto");
      const allowed = new Set(["kind", "content", "source", "confidence", "expiresAt"]);
      for (const key of Object.keys(patch)) if (!allowed.has(key)) throw new TypeError(`campo no modificable: ${key}`);
      const path = filePath(safeScope, id);
      const current = await readEntry(path, safeScope);
      const next = { ...current, ...patch, updatedAt: new Date().toISOString() };
      if (!KINDS.has(next.kind)) throw new TypeError("kind inválido");
      next.content = assertString(next.content, "content");
      next.source = assertString(next.source, "source", MAX_SOURCE);
      next.confidence = Number(next.confidence);
      if (!Number.isFinite(next.confidence) || next.confidence < 0 || next.confidence > 1) throw new RangeError("confidence debe estar entre 0 y 1");
      if (next.expiresAt !== null && (typeof next.expiresAt !== "string" || Number.isNaN(Date.parse(next.expiresAt)))) throw new TypeError("expiresAt inválido");
      await atomicWrite(path, next);
      return next;
    },

    async archive({ scope, id } = {}) {
      const safeScope = normalizeScope(scope);
      const path = filePath(safeScope, id);
      const current = await readEntry(path, safeScope);
      const next = { ...current, archived: true, updatedAt: new Date().toISOString() };
      await atomicWrite(path, next);
      return next;
    },

    async remove({ scope, id } = {}) {
      const safeScope = normalizeScope(scope);
      try {
        await rm(filePath(safeScope, id));
        return true;
      } catch (error) {
        if (error.code === "ENOENT") return false;
        throw error;
      }
    },
  });
}

export const MEMORY_KINDS = Object.freeze([...KINDS]);
export const MEMORY_SCOPES = Object.freeze([...LEVELS]);
