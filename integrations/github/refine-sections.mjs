/**
 * fooday-agent-framework · integraciones/github · secciones canónicas.
 *
 * Una especificación de issue tiene siempre las mismas diez secciones. Este
 * módulo es el ÚNICO sitio donde se declaran: el análisis, la propuesta y los
 * briefs hablan con el mismo vocabulario, y así ninguna parte puede inventarse
 * su propia idea de "una buena especificación".
 *
 * Aquí viven también las utilidades de texto compartidas (normalizar,
 * emparejar un encabezado con su sección, trocear un cuerpo en bloques),
 * porque las necesitan el análisis, la propuesta y el detector de secciones
 * ausentes.
 */

/** Secciones canónicas de una especificación, en orden de lectura. */
export const SPEC_SECTIONS = [
  {
    id: "contexto",
    title: "Contexto y problema",
    aliases: ["contexto", "contexto y problema", "problema", "descripcion", "background"],
  },
  {
    id: "objetivo",
    title: "Objetivo",
    aliases: ["objetivo", "objetivos", "proposito", "goal"],
  },
  {
    id: "comportamiento",
    title: "Comportamiento esperado",
    aliases: ["comportamiento", "comportamiento esperado", "que hace", "comportamiento del sistema"],
  },
  {
    id: "requisitos-funcionales",
    title: "Requisitos funcionales",
    aliases: ["requisitos funcionales", "requisitos de negocio", "funcionalidades", "funcionalidad"],
  },
  {
    id: "requisitos-tecnicos",
    title: "Requisitos técnicos",
    aliases: ["requisitos tecnicos", "tecnicos", "restricciones tecnicas", "requisitos de implementacion"],
  },
  {
    id: "criterios-aceptacion",
    title: "Criterios de aceptación verificables",
    aliases: [
      "criterios de aceptacion",
      "criterios de aceptacion verificables",
      "criterios",
      "aceptacion",
    ],
  },
  {
    id: "casos-limite",
    title: "Casos límite y tratamiento de errores",
    aliases: [
      "casos limite y tratamiento de errores",
      "casos limite",
      "casos borde",
      "tratamiento de errores",
      "errores",
    ],
  },
  {
    id: "restricciones",
    title: "Restricciones",
    aliases: ["restricciones", "limitaciones", "no go"],
  },
  {
    id: "fuera-de-alcance",
    title: "Fuera de alcance",
    aliases: ["fuera de alcance", "fuera del alcance", "no objetivo", "exclusiones", "no incluye"],
  },
  {
    id: "dependencias",
    title: "Dependencias",
    aliases: ["dependencias", "requisitos previos", "prerrequisitos"],
  },
];

/** Índice por identificador de sección. */
export const SECTION_BY_ID = new Map(SPEC_SECTIONS.map((section) => [section.id, section]));

/**
 * Normaliza texto para comparar encabezados (sin acentos, sin signos).
 * @param {string} text
 * @returns {string}
 */
export function normalize(text) {
  return String(text ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Devuelve el identificador de la sección que corresponde a un encabezado, o
 * `null` si el encabezado no describe ninguna sección canónica.
 *
 * @param {string} heading
 * @returns {string|null}
 */
export function matchSection(heading) {
  const key = normalize(heading);
  if (!key) return null;
  for (const section of SPEC_SECTIONS) {
    for (const alias of section.aliases) {
      const aliasKey = normalize(alias);
      if (!aliasKey) continue;
      if (key === aliasKey) return section.id;
      if (key.startsWith(`${aliasKey} `)) return section.id;
      if (key.endsWith(` ${aliasKey}`)) return section.id;
    }
  }
  return null;
}

/**
 * Trocea un texto en bloques: cada encabezado abre un bloque y las líneas que
 * le siguen son su contenido. Acepta encabezados markdown (`## Título`) y
 * etiquetas sueltas (`Objetivo:`).
 *
 * @param {string} text
 * @returns {{heading: string, lines: string[]}[]}
 */
export function parseBlocks(text) {
  const lines = String(text ?? "").split(/\r?\n/);
  const blocks = [];
  let current = null;
  for (const line of lines) {
    const heading = /^\s{0,3}#{1,6}\s+(.+?)\s*$/.exec(line);
    if (heading) {
      current = { heading: stripEmphasis(heading[1]), lines: [] };
      blocks.push(current);
      continue;
    }
    const label =
      /^\s*(?:\*\*|__)?([A-Za-zÁÉÍÓÚÜÑáéíóúüñ][^*\n:]{2,59}?)(?:\*\*|__)?\s*:\s*$/.exec(line);
    if (label) {
      current = { heading: stripEmphasis(label[1]), lines: [] };
      blocks.push(current);
      continue;
    }
    if (current) current.lines.push(line);
  }
  return blocks;
}

/** Quita las marcas de énfasis de un encabezado. */
function stripEmphasis(text) {
  return String(text ?? "")
    .replace(/\*\*|__|`/g, "")
    .trim();
}

/**
 * Detecta qué secciones canónicas aparecen en un cuerpo de issue.
 *
 * @param {string} text
 * @returns {{id: string, title: string, content: string}[]}
 */
export function detectSections(text) {
  const found = new Map();
  for (const block of parseBlocks(text)) {
    const id = matchSection(block.heading);
    if (!id || found.has(id)) continue;
    found.set(id, {
      id,
      title: SECTION_BY_ID.get(id).title,
      content: block.lines.join("\n").trim(),
    });
  }
  return [...found.values()];
}
