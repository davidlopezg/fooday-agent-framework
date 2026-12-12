/**
 * fooday-agent-framework · integraciones/github · issue → brief.
 *
 * Convierte una issue de GitHub en el brief estructurado que consume el
 * equipo de agentes. El brief es la única moneda entre fases: explorador,
 * planificador, constructor y revisor reciben siempre objetivo, alcance,
 * formato de salida esperado y criterio de aceptación (regla 3 del skill
 * `fooday-equipo`).
 *
 * La extracción de criterios de aceptación es determinista y conservadora:
 * prefers las listas de verificación (`- [ ]`), y sólo si no hay ninguna,
 * toma la lista de puntos bajo una sección cuyo título habla de criterios.
 */

import { redactText } from "./redact.mjs";

/** Encabezados que delimitan los criterios de aceptación de una issue. */
const ACCEPTANCE_HEADING = /(criterios?\s+de\s+aceptaci[oó]n|acceptance\s+criteria|criterios?|criterio)/i;

/**
 * Normaliza un título a un slug utilizable en el nombre de una rama.
 * Sin acentos, sin caracteres especiales, sin repetir guiones.
 */
export function slugify(text, maxLength = 48) {
  const base = String(text ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (base.length <= maxLength) return base;
  return base.slice(0, maxLength).replace(/-+[a-z0-9]*$/, "").replace(/-+$/, "");
}

/**
 * Extrae los criterios de aceptación del cuerpo de una issue.
 * @returns {string[]}
 */
export function extractAcceptanceCriteria(body) {
  const text = String(body ?? "");
  const lines = text.split(/\r?\n/);

  const checkboxes = [];
  const bullet = /^\s*[-*]\s*\[( |x|X)\]\s*(.+)$/;
  for (const line of lines) {
    const match = bullet.exec(line);
    if (match) checkboxes.push(match[2].trim());
  }
  if (checkboxes.length > 0) return dedupe(checkboxes);

  const criteria = [];
  let inSection = false;
  for (const line of lines) {
    const isHeading = /^\s{0,3}#{1,6}\s+/.test(line) || /^\s*[^:\n]{3,60}:\s*$/.test(line);
    if (isHeading) {
      inSection = ACCEPTANCE_HEADING.test(line);
      continue;
    }
    if (!inSection) continue;
    const item = /^\s*[-*]\s+(.+)$/.exec(line);
    if (item) criteria.push(item[1].trim());
  }
  return dedupe(criteria);
}

/** Quita duplicados conservando el orden. */
function dedupe(items) {
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const key = item.toLowerCase();
    if (!item || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

/**
 * Construye el brief estructurado de una issue.
 *
 * @param {object} issue issue normalizada (ver gh-client.mjs)
 * @returns {object} brief
 */
export function buildIssueBrief(issue) {
  const body = redactText(issue?.body ?? "");
  const comments = (issue?.comments ?? []).map((comment) => ({
    author: comment.author,
    body: redactText(comment.body ?? ""),
    createdAt: comment.createdAt,
  }));

  const acceptanceCriteria = extractAcceptanceCriteria(body);
  const summary = firstParagraph(body);

  return {
    number: issue?.number ?? 0,
    title: redactText(issue?.title ?? ""),
    url: issue?.url ?? null,
    state: issue?.state ?? "OPEN",
    labels: issue?.labels ?? [],
    body,
    summary,
    comments,
    acceptanceCriteria,
    objective: `Implementar la issue #${issue?.number ?? 0}: ${redactText(issue?.title ?? "")}`.trim(),
    constraints: buildConstraints(issue, acceptanceCriteria),
  };
}

/**
 * Primer párrafo con contenido del cuerpo de la issue.
 *
 * Los encabezados (`## Descripción`) no son contenido: se saltan, de modo
 * que el resumen es el primer texto real de la issue y no su título de sección.
 */
export function firstParagraph(body) {
  const blocks = String(body ?? "")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  for (const block of blocks) {
    const withoutHeadings = block.replace(/^#{1,6}\s+.*$/gm, "").trim();
    if (!withoutHeadings) continue;
    const first = withoutHeadings.replace(/^#{1,6}\s+/gm, "").replace(/\s+/g, " ").trim();
    if (!first) continue;
    return first.length > 400 ? `${first.slice(0, 397)}…` : first;
  }
  return "";
}

/** Reglas que el equipo debe respetar, derivadas de la issue. */
function buildConstraints(issue, acceptanceCriteria) {
  const constraints = [];
  if (acceptanceCriteria.length > 0) {
    constraints.push("Los criterios de aceptación de la issue son obligatorios y deben verificarse.");
  }
  if ((issue?.labels ?? []).some((label) => /security|seguridad|vuln/i.test(label))) {
    constraints.push("La issue toca seguridad: revisa permisos, secretos y exposición de datos antes de cerrar.");
  }
  if ((issue?.labels ?? []).some((label) => /data|datos|migration|migraci[oó]n/i.test(label))) {
    constraints.push("La issue toca datos o migraciones: no ejecutes operaciones destructivas sin plan explícito.");
  }
  constraints.push("No hagas commit, push ni merge: la publicación la decide la persona.");
  return constraints;
}

/**
 * Serializa el brief a markdown para enviarlo a los agentes.
 */
export function briefToMarkdown(brief, { comments = true } = {}) {
  const lines = [];
  lines.push(`# Issue #${brief.number}: ${brief.title}`);
  if (brief.url) lines.push(`URL: ${brief.url}`);
  if (brief.labels.length > 0) lines.push(`Etiquetas: ${brief.labels.join(", ")}`);
  lines.push("");
  lines.push("## Descripción");
  lines.push(brief.summary || brief.body || "(sin descripción)");
  if (brief.acceptanceCriteria.length > 0) {
    lines.push("");
    lines.push("## Criterios de aceptación");
    for (const criterion of brief.acceptanceCriteria) lines.push(`- ${criterion}`);
  }
  if (comments && brief.comments.length > 0) {
    lines.push("");
    lines.push("## Comentarios");
    for (const comment of brief.comments) {
      lines.push(`- ${comment.author}: ${comment.body.replace(/\s+/g, " ").trim()}`);
    }
  }
  if (brief.constraints.length > 0) {
    lines.push("");
    lines.push("## Restricciones");
    for (const constraint of brief.constraints) lines.push(`- ${constraint}`);
  }
  return lines.join("\n");
}
