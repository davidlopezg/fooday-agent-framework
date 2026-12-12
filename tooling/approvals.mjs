/**
 * fooday-agent-framework · tooling · aprobaciones de un solo uso.
 *
 * Una aprobación es un token opaco, associated a un ámbito (por ejemplo
 * `issue:42:body`) y con caducidad. Se consume una única vez: sirve para que
 * actualizar una issue en GitHub exija una aprobación humana explícita y no
 * dependa de que el modelo se/controle a sí mismo.
 *
 * Vive en su propio módulo (y no dentro de `guardrails.mjs`) para que la
 * integración de GitHub pueda exigir la aprobación sin depender del motor de
 * guardarraíles.
 */

import crypto from "node:crypto";

/** @type {Map<string, {scope: string, issuedAt: number, expiresAt: number, used: boolean}>} */
const approvals = new Map();

/**
 * Emite un token de aprobación de un solo uso.
 *
 * @param {{scope: string, ttlMs?: number}} options
 * @returns {string} el token opaco.
 */
export function grantApproval(options) {
  const token = crypto.randomUUID();
  const ttl = Number(options?.ttlMs ?? 15 * 60 * 1000);
  approvals.set(token, {
    scope: String(options?.scope ?? "*"),
    issuedAt: Date.now(),
    expiresAt: Date.now() + ttl,
    used: false,
  });
  return token;
}

/**
 * Consume un token de aprobación.
 *
 * Devuelve `false` si el token no existe, expiró, ya se usó o no corresponde
 * al ámbito solicitado.
 *
 * @param {{scope: string, token: string}} options
 * @returns {boolean}
 */
export function consumeApproval(options) {
  const token = String(options?.token ?? "");
  const record = approvals.get(token);
  if (!record) return false;
  if (record.used) return false;
  if (Date.now() > record.expiresAt) {
    approvals.delete(token);
    return false;
  }
  if (record.scope !== "*" && record.scope !== String(options?.scope ?? "")) return false;
  record.used = true;
  approvals.delete(token);
  return true;
}

/**
 * Invalida todas las aprobaciones de un ámbito.
 *
 * @param {string} scope
 */
export function revokeApprovals(scope) {
  for (const [token, record] of approvals) {
    if (record.scope === scope || scope === "*") approvals.delete(token);
  }
}

/**
 * ¿Existe una aprobación vigente (sin consumirla) para ese ámbito?
 *
 * @param {string} scope
 * @returns {boolean}
 */
export function hasApproval(scope) {
  const wanted = String(scope ?? "");
  for (const record of approvals.values()) {
    if (record.used) continue;
    if (Date.now() > record.expiresAt) continue;
    if (record.scope === "*" || record.scope === wanted) return true;
  }
  return false;
}
