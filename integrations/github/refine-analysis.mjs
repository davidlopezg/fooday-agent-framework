/**
 * fooday-agent-framework · integraciones/github · análisis de una issue.
 *
 * Este módulo responde a la pregunta "¿falta algo?" antes de que un agente
 * escriba nada: qué dice el texto, qué se sabe de hecho, qué falta, qué está
 * ambiguo, qué se contradice y qué necesita una decisión humana.
 *
 * Todo es determinista y trazable: cada hallazgo apunta al fragmento del que
 * sale. El agente (§refine.mjs) usa este análisis como entrada, no como
 * sustituto de su criterio.
 */

import { detectSections, SECTION_BY_ID, SPEC_SECTIONS } from "./refine-sections.mjs";

/**
 * Términos que no fijan un comportamiento verificable. Aparecen tal cual en
 * una issue: obligan a concretarlos antes de poder implementar.
 */
export const VAGUE_TERMS = [
  "rapido",
  "rápido",
  "intuitivo",
  "fácil",
  "facil",
  "simple",
  "sencillo",
  "robusto",
  "eficiente",
  "moderno",
  "amigable",
  "mejor",
  "flexible",
  "limpio",
  "elegante",
  "optimo",
  "óptimo",
  "etc",
  "etcetera",
  "algunos",
  "varios",
  "etc.",
];

/** Palabras que no distinguen un criterio de otro. */
const STOPWORDS = new Set([
  "criterio",
  "deben",
  "deberia",
  "debería",
  "del",
  "este",
  "esta",
  "esto",
  "entre",
  "hacen",
  "hacer",
  "misma",
  "mismo",
  "muchos",
  "puede",
  "pueden",
  "segun",
  "según",
  "sobre",
  "tampoco",
  "tambien",
  "también",
  "tiene",
  "tienen",
  "todas",
  "todos",
  "toda",
  "cada",
  "donde",
  "cuando",
  "deber",
  "nunca",
  "mucho",
  "varios",
  "algunos",
  "forma",
  "manera",
  "momento",
  "tiempo",
  "antes",
  "despues",
  "después",
  "mientras",
  "habria",
  "habría",
  "tendra",
  "tendrá",
  "tener",
  "segun",
]);

/**
 * Expresiones que contradicen un criterio de aceptación.
 * El análisis marca el par; decide una persona.
 */
const CONTRADICTION_PAIRS = [
  { left: /no\s+(?:crea|crear|crea\s+una?)\s+ramas?/i, right: /\b(?:crea|crear)\s+(?:una\s+)?ramas?\b/i },
  { left: /no\s+(?:modifica|modificar)\s+(?:el\s+)?(?:c[oó]digo|archivos?|repositorio)/i, right: /\b(?:modifica|modificar)\s+(?:el\s+)?(?:c[oó]digo|archivos?|repositorio)/i },
  { left: /no\s+(?:ejecuta|ejecutar)\s+(?:al\s+)?constructor/i, right: /\b(?:ejecuta|ejecutar)\s+(?:al\s+)?constructor/i },
  { left: /no\s+(?:abre|abrir)\s+(?:un\s+)?pull\s*requests?/i, right: /\b(?:abre|abrir)\s+(?:un\s+)?pull\s*requests?/i },
  { left: /no\s+(?:publica|publicar)\s+(?:en\s+)?(?:producci[oó]n|release)/i, right: /\b(?:publica|publicar)\s+(?:en\s+)?(?:producci[oó]n|release)/i },
];

/**
 * Analiza el texto de una issue y devuelve hechos, huecos, ambigüedades,
 * contradicciones y preguntas pendientes.
 *
 * @param {object} brief
 * @param {string} brief.title
 * @param {string} brief.body
 * @param {string} [brief.summary]
 * @param {string} [brief.objective]
 * @param {string[]} [brief.constraints]
 * @param {string[]} [brief.acceptanceCriteria]
 * @param {{author?: string, body?: string}[]} [brief.comments]
 * @returns {object} análisis estructurado
 */
export function analyzeIssue(brief) {
  const body = String(brief?.body ?? "");
  const comments = Array.isArray(brief?.comments) ? brief.comments : [];
  const criteria = Array.isArray(brief?.acceptanceCriteria) ? brief.acceptanceCriteria : [];

  const facts = [];
  const gaps = [];
  const ambiguities = [];
  const contradictions = [];
  const questions = [];

  facts.push(`Título de la issue: ${brief?.title ?? "(sin título)"}`);
  if (brief?.summary) facts.push(`Resumen declarado: ${brief.summary}`);
  facts.push(`Criterios de aceptación detectados: ${criteria.length}`);
  for (const constraint of brief?.constraints ?? []) facts.push(`Restricción declarada: ${constraint}`);
  facts.push(`Comentarios en la issue: ${comments.length}`);

  const sections = detectSections(body);
  const present = sections.map((section) => section.id);
  const missing = SPEC_SECTIONS.filter((section) => !present.includes(section.id));

  if (missing.length > 0) {
    gaps.push(
      `Faltan ${missing.length} secciones en el cuerpo de la issue: ${missing
        .map((section) => section.title)
        .join(", ")}.`,
    );
  }
  if (criteria.length === 0) {
    gaps.push("La issue no contiene criterios de aceptación verificables.");
  }
  if (!brief?.summary) {
    gaps.push("No hay contexto ni descripción del problema que se quiere resolver.");
  }
  if (comments.length === 0) {
    gaps.push("No hay comentarios: nadie ha validado la lectura del problema.");
  }

  ambiguities.push(...detectVagueTerms(body, comments));
  contradictions.push(...detectContradictions(criteria, comments, body));
  questions.push(...detectQuestions(body, comments));

  const pending = gaps.length + ambiguities.length + contradictions.length + questions.length;

  return {
    facts,
    gaps,
    ambiguities,
    contradictions,
    questions,
    presentSections: present.map((id) => SECTION_BY_ID.get(id).title),
    missingSections: missing.map((section) => section.title),
    pending,
  };
}

/**
 * Localiza términos vagos en el cuerpo y en los comentarios.
 *
 * @param {string} body
 * @param {{author?: string, body?: string}[]} comments
 * @returns {string[]}
 */
export function detectVagueTerms(body, comments = []) {
  const found = [];
  const sources = [["cuerpo de la issue", body]];
  for (const comment of comments) {
    sources.push([`comentario de ${comment?.author ?? "desconocido"}`, comment?.body ?? ""]);
  }
  for (const [origin, text] of sources) {
    const lower = String(text).toLowerCase();
    for (const term of VAGUE_TERMS) {
      const pattern = new RegExp(`(^|[^a-záéíóúñ])${escapeRegExp(term)}([^a-záéíóúñ]|$)`, "i");
      if (pattern.test(lower)) {
        found.push(`«${term}» no es verificable (${origin})`);
      }
    }
  }
  return unique(found);
}

/**
 * Localiza pares de criterios o afirmaciones que se contradicen.
 *
 * @param {string[]} criteria
 * @param {{author?: string, body?: string}[]} comments
 * @param {string} body
 * @returns {string[]}
 */
export function detectContradictions(criteria = [], comments = [], body = "") {
  const found = [];
  const statements = [
    ...criteria.map((criterion) => ({ text: criterion, origin: "criterio de aceptación" })),
    ...comments.map((comment) => ({
      text: comment?.body ?? "",
      origin: `comentario de ${comment?.author ?? "desconocido"}`,
    })),
  ];

  for (const pair of CONTRADICTION_PAIRS) {
    const negatives = statements.filter((statement) => pair.left.test(statement.text));
    const positives = statements.filter((statement) => pair.right.test(statement.text));
    for (const negative of negatives) {
      for (const positive of positives) {
        if (negative.origin === positive.origin && negative.text === positive.text) continue;
        found.push(
          `Se contradicen: «${trim(negative.text)}» (${negative.origin}) frente a «${trim(positive.text)}» (${positive.origin}).`,
        );
      }
    }
  }

  if (found.length === 0) {
    const bodyHasNegation = CONTRADICTION_PAIRS.some((pair) => pair.left.test(body));
    if (bodyHasNegation) {
      found.push(
        "El cuerpo de la issue contiene restricciones en negativo; conviene enumerarlas de forma explícita para evitar lecturas opuestas.",
      );
    }
  }
  return unique(found);
}

/**
 * Localiza preguntas explícitas en el cuerpo y en los comentarios.
 *
 * @param {string} body
 * @param {{author?: string, body?: string}[]} comments
 * @returns {string[]}
 */
export function detectQuestions(body, comments = []) {
  const found = [];
  const sources = [["cuerpo de la issue", body]];
  for (const comment of comments) {
    sources.push([`comentario de ${comment?.author ?? "desconocido"}`, comment?.body ?? ""]);
  }
  for (const [origin, text] of sources) {
    for (const line of String(text).split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (/[?¿]/.test(trimmed)) found.push(`${origin}: ${trimmed}`);
    }
  }
  return unique(found);
}

/**
 * Lee del repositorio los hechos que condicionan la especificación: versión,
 * motor de Node, dependencias y secciones de la documentación.
 *
 * No inventa nada: si un archivo no existe, simplemente no añade hecho.
 *
 * @param {string} repoRoot
 * @returns {Promise<{facts: string[], constraints: string[], sections: string[], unknown: boolean}>}
 */
export async function readRepositoryContext(repoRoot) {
  const result = { facts: [], constraints: [], sections: [], unknown: true };
  if (!repoRoot) return result;

  const { readFile } = await import("node:fs/promises");
  const { join } = await import("node:path");

  const read = async (name) => {
    try {
      return await readFile(join(repoRoot, name), "utf8");
    } catch {
      return null;
    }
  };

  const pkg = await read("package.json");
  if (pkg) {
    try {
      const parsed = JSON.parse(pkg);
      result.facts.push(`Proyecto: ${parsed.name ?? "(sin nombre)"} versión ${parsed.version ?? "(sin versión)"}`);
      const node = parsed.engines?.node;
      if (node) result.constraints.push(`Entorno: Node ${node}`);
      const deps = Object.keys(parsed.dependencies ?? {});
      const devDeps = Object.keys(parsed.devDependencies ?? {});
      result.facts.push(`Dependencias de runtime: ${deps.length}; de desarrollo: ${devDeps.length}`);
      const scripts = Object.keys(parsed.scripts ?? {});
      if (scripts.length > 0) result.constraints.push(`Scripts disponibles: ${scripts.join(", ")}`);
    } catch {
      result.facts.push("package.json existe pero no se pudo leer como JSON.");
    }
  }

  const readme = await read("README.md");
  if (readme) {
    const headings = readme
      .split(/\r?\n/)
      .filter((line) => /^#{1,3}\s+/.test(line))
      .map((line) => line.replace(/^#+\s+/, "").trim());
    result.sections = headings;
    result.facts.push(`README.md documenta ${headings.length} secciones.`);
    const readmeNode = /node\s*(\d{2,3})/i.exec(readme);
    if (readmeNode) result.constraints.push(`El README menciona Node ${readmeNode[1]}`);
  } else {
    result.facts.push("El repositorio no tiene README.md en la raíz.");
  }

  const architecture = await read("ARCHITECTURE.md");
  if (architecture) {
    const count = architecture.split(/\r?\n/).filter((line) => /^#{1,3}\s+/.test(line)).length;
    result.facts.push(`ARCHITECTURE.md documenta ${count} secciones.`);
  }

  result.unknown = result.facts.length === 0;
  return result;
}

function unique(items) {
  return [...new Set(items)];
}

function trim(text) {
  const value = String(text ?? "").replace(/\s+/g, " ").trim();
  return value.length > 120 ? `${value.slice(0, 117)}…` : value;
}

function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
