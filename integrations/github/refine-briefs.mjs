/**
 * fooday-agent-framework · integraciones/github · brief del refinador.
 *
 * Redacta el encargo que recibe el agente `fooday-refinador`. El brief lleva
 * los datos (issue, análisis, repositorio) y nunca las conclusiones: el
 * agente decide; este módulo sólo prepara el material.
 *
 * El brief se envía sin credenciales: `createAgentRunner` aplica `redactText`
 * antes de escribirlo en el proceso hijo, y aquí tampoco se añade nada que
 * pueda ser un secreto.
 */

import { SPEC_SECTIONS } from "./refine-sections.mjs";

/**
 * Construye el encargo para el agente refinador.
 *
 * @param {object} options
 * @param {object} options.brief        resumen de la issue (`buildIssueBrief`)
 * @param {object} options.analysis     resultado de `analyzeIssue`
 * @param {object} options.repoContext  hechos leídos del repositorio
 * @returns {string}
 */
export function buildRefineTask({ brief, analysis, repoContext }) {
  const lines = [];
  lines.push(`Analiza la GitHub Issue #${brief.number} y devuelve su especificación completa.`);
  lines.push("");
  lines.push(`Título: ${brief.title}`);
  if (brief.url) lines.push(`URL: ${brief.url}`);
  if (brief.labels?.length) lines.push(`Etiquetas: ${brief.labels.join(", ")}`);
  lines.push("");

  lines.push("## Cuerpo original de la issue");
  lines.push("```");
  lines.push(brief.body?.trim() || "(vacío)");
  lines.push("```");
  lines.push("");

  if (brief.comments?.length) {
    lines.push("## Comentarios");
    for (const comment of brief.comments) {
      lines.push(`- ${comment.author ?? "desconocido"}: ${(comment.body ?? "").trim()}`);
    }
    lines.push("");
  }

  lines.push("## Hechos verificados (no los contradigas; no añadas hechos aquí)");
  for (const fact of analysis.facts) lines.push(`- ${fact}`);
  for (const fact of repoContext.facts ?? []) lines.push(`- ${fact}`);
  lines.push("");

  lines.push("## Detección automática (verifícala: puede contener falsos positivos)");
  lines.push(`- Huecos: ${analysis.gaps.join("; ") || "ninguno"}`);
  lines.push(`- Ambigüedades: ${analysis.ambiguities.join("; ") || "ninguna"}`);
  lines.push(`- Contradicciones: ${analysis.contradictions.join("; ") || "ninguna"}`);
  lines.push(`- Preguntas pendientes: ${analysis.questions.join("; ") || "ninguna"}`);
  lines.push("");

  if (repoContext.constraints?.length) {
    lines.push("## Restricciones del repositorio");
    for (const constraint of repoContext.constraints) lines.push(`- ${constraint}`);
    lines.push("");
  }

  lines.push("## Reglas");
  lines.push("1. No inventes información: lo que no esté en los hechos o en la issue, déjalo como pendiente.");
  lines.push("2. Distingue siempre lo que es hecho conocido, lo que es propuesta tuya y lo que queda sin decidir.");
  lines.push("3. Los criterios de aceptación deben ser verificables: condiciones observables, no deseos.");
  lines.push("4. Escribe en español, con Markdown, sin emojis.");
  lines.push("5. Usa el formato de salida que define tu rol, con estas secciones:");
  for (const section of SPEC_SECTIONS) lines.push(`   - ${section.title}`);
  lines.push("");
  lines.push("## Nada más");
  lines.push("No propongas ramas, worktrees, Pull Requests ni ejecutes nada: sólo la especificación.");

  return lines.join("\n");
}
