/**
 * fooday-agent-framework · integraciones/github · propuesta de especificación.
 *
 * Monta el cuerpo propuesto para una issue a partir de dos fuentes:
 *
 * - Lo que ya sabemos (el brief de la issue, el análisis y el repositorio).
 * - Lo que propone el agente `fooday-refinador`, si está disponible.
 *
 * La propuesta siempre tiene las diez secciones canónicas. Lo que nadie sabe
 * queda escrito como pendiente, nunca como suposición: una sección sin
 * información dice «Pendiente», no inventa.
 */

import { SPEC_SECTIONS, SECTION_BY_ID, detectSections } from "./refine-sections.mjs";
import { firstParagraph } from "./issues.mjs";
import { containsSecret } from "./redact.mjs";

/** Marca que señala una sección sin información suficiente. */
export const PENDING_MARK = "Pendiente";

/**
 * Construye la propuesta de especificación.
 *
 * @param {object} options
 * @param {object} options.brief        resumen de la issue
 * @param {object} options.analysis     análisis de `analyzeIssue`
 * @param {object} options.repoContext  hechos leídos del repositorio
 * @param {string} [options.agentOutput] salida del agente refinador
 * @returns {object} propuesta
 */
export function buildProposal({ brief, analysis, repoContext, agentOutput = "" }) {
  const fromAgent = new Map();
  for (const section of detectSections(agentOutput)) {
    const content = section.content.trim();
    if (content.length >= 10) fromAgent.set(section.id, content);
  }

  const facts = [...(analysis?.facts ?? [])];
  const constraints = repoContext?.constraints ?? [];

  const sections = SPEC_SECTIONS.map((section) => {
    const agentContent = fromAgent.get(section.id);
    if (agentContent) {
      return { id: section.id, title: section.title, content: agentContent, source: "agente" };
    }
    const fallback = fallbackContent(section.id, { brief, analysis, constraints });
    return {
      id: section.id,
      title: section.title,
      content: fallback.content,
      source: fallback.source,
    };
  });

  const pending = [
    ...(analysis?.questions ?? []),
    ...(analysis?.gaps ?? []).map((gap) => `${PENDING_MARK}: ${gap}`),
    ...(analysis?.ambiguities ?? []).map((item) => `${PENDING_MARK}: ${item}`),
    ...(analysis?.contradictions ?? []).map((item) => `${PENDING_MARK}: ${item}`),
  ];

  const details = {
    gaps: [...(analysis?.gaps ?? [])],
    ambiguities: [...(analysis?.ambiguities ?? [])],
    contradictions: [...(analysis?.contradictions ?? [])],
    questions: [...(analysis?.questions ?? [])],
  };

  return {
    sections,
    facts,
    pending,
    details,
    body: renderProposal({ sections, facts, pending, details, brief }),
  };
}

/**
 * Valida una propuesta antes de enviarla a GitHub.
 *
 * @param {object} proposal
 * @returns {{ok: boolean, errors: string[], warnings: string[]}}
 */
export function validateProposal(proposal) {
  const errors = [];
  const warnings = [];

  const missing = proposal.sections
    .filter((section) => !String(section.content ?? "").trim())
    .map((section) => section.title);
  if (missing.length > 0) errors.push(`Secciones vacías: ${missing.join(", ")}.`);

  if (!String(proposal.body ?? "").trim()) errors.push("La propuesta no tiene cuerpo.");

  if (containsSecret(proposal.body ?? "")) {
    errors.push("La propuesta contiene algo que parece una credencial: no se publica.");
  }

  if (proposal.pending.length > 0) {
    const count = proposal.pending.length;
    warnings.push(
      `${count} ${count === 1 ? "punto pendiente" : "puntos pendientes"} de decisión humana.`,
    );
  }

  const agentSections = proposal.sections.filter((section) => section.source === "agente").length;
  if (agentSections === 0) {
    warnings.push("Ninguna sección procede del agente: la propuesta es un borrador determinista.");
  }

  return { ok: errors.length === 0, errors, warnings };
}

/**
 * Renderiza la propuesta como Markdown para el cuerpo de la issue.
 *
 * @param {object} options
 * @returns {string}
 */
export function renderProposal({ sections, facts, pending, details = {}, brief }) {
  const lines = [];
  lines.push(
    `> Propuesta de especificación para la issue #${brief?.number ?? "?"}. Las secciones son una **propuesta**; los hechos verificados y las preguntas pendientes están al final, señalados aparte.`,
  );
  lines.push("");

  for (const section of sections) {
    lines.push(`## ${section.title}`);
    lines.push("");
    lines.push(section.content.trim() || `${PENDING_MARK}: sin información suficiente.`);
    lines.push("");
  }

  lines.push("---");
  lines.push("");
  lines.push("## Hechos verificados");
  lines.push("");
  if (facts.length === 0) lines.push(`- ${PENDING_MARK}: no se pudo verificar ningún hecho aparte del enunciado.`);
  for (const fact of facts) lines.push(`- ${fact}`);
  lines.push("");

  lines.push("## Puntos pendientes de decisión");
  lines.push("");
  const pendientes = [
    ...(details.gaps ?? []).map((item) => `Falta: ${item}`),
    ...(details.ambiguities ?? []).map((item) => `Ambiguo: ${item}`),
    ...(details.contradictions ?? []).map((item) => `Contradicción: ${item}`),
  ];
  if (pendientes.length === 0) lines.push(`- ${PENDING_MARK}: no se detectaron huecos ni contradicciones.`);
  for (const item of pendientes) lines.push(`- ${item}`);
  lines.push("");

  lines.push("## Preguntas pendientes");
  lines.push("");
  const preguntas = details.questions ?? [];
  if (preguntas.length === 0) {
    lines.push(`- ${PENDING_MARK}: no se detectaron questions abiertas.`);
  } else {
    preguntas.forEach((question, index) => lines.push(`${index + 1}. ${question}`));
  }
  lines.push("");

  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * Contenido de reserva de una sección cuando el agente no lo aporta.
 *
 * @param {string} id
 * @param {object} context
 * @returns {{content: string, source: string}}
 */
function fallbackContent(id, { brief, analysis, constraints }) {
  const pending = (reason) => ({ content: `${PENDING_MARK}: ${reason}`, source: "pendiente" });

  switch (id) {
    case "contexto": {
      const text = brief?.summary || firstParagraph(brief?.body ?? "");
      return text
        ? { content: text, source: "issue" }
        : pending("la issue no describe el problema que quiere resolver.");
    }
    case "objetivo": {
      const text = brief?.title ? `Resolver: ${brief.title}.` : "";
      return text
        ? { content: `${text}\n\n${PENDING_MARK}: falta una frase de objetivo acordada.`, source: "issue" }
        : pending("no hay título del que derivar un objetivo.");
    }
    case "comportamiento":
      return pending("no se describe el comportamiento esperado.");
    case "requisitos-funcionales":
      return pending("no hay requisitos funcionales enumerados.");
    case "requisitos-tecnicos": {
      if (constraints.length === 0) return pending("no se han leído restricciones técnicas del repositorio.");
      return { content: constraints.map((item) => `- ${item}`).join("\n"), source: "repositorio" };
    }
    case "criterios-aceptacion": {
      const criteria = brief?.acceptanceCriteria ?? [];
      if (criteria.length === 0) return pending("la issue no contiene criterios de aceptación verificables.");
      return {
        content: criteria.map((criterion) => `- [ ] ${criterion}`).join("\n"),
        source: "issue",
      };
    }
    case "casos-limite":
      return pending("no se describen casos límite ni tratamiento de errores.");
    case "restricciones": {
      const items = brief?.constraints ?? [];
      if (items.length === 0) return pending("la issue no declara restricciones.");
      return { content: items.map((item) => `- ${item}`).join("\n"), source: "issue" };
    }
    case "fuera-de-alcance":
      return pending("no se declara qué queda fuera de alcance.");
    case "dependencias":
      return pending("no se declaran dependencias.");
    default:
      return pending(`sección «${SECTION_BY_ID.get(id)?.title ?? id}» sin definir.`);
  }
}
