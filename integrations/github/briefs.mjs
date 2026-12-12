/**
 * fooday-agent-framework · integraciones/github · briefs por fase.
 *
 * Cada fase del flujo recibe un brief explícito (objetivo, alcance, formato
 * de salida esperado y criterio de aceptación), tal y como exige la regla 3
 * del skill `fooday-equipo`. Los briefs se construyen aquí una sola vez y
 * se guardan en el estado de la ejecución, de modo que una ejecución
 * reanudada reutiliza exactamente el mismo material.
 */

import { redactText } from "./redact.mjs";

/** Formato de salida esperado por cada rol (contrato de los agentes migrados). */
const FORMATS = {
  explorador: "Resumen de la estructura · Archivos clave · Hallazgos importantes",
  planificador: "Objetivo · Alcance · Pasos · Criterios de aceptación · Riesgos y orden",
  constructor: "Cambios aplicados · Verificación · Desviaciones",
  revisor: "Hallazgos (por severidad) · Verificado · Por confirmar",
};

/** Brief del explorador: qué hay que mapear y con qué formato. */
export function explorerBrief({ brief, worktreePath }) {
  return redactText(
    [
      `Objetivo: mapear el repositorio para poder implementar la issue #${brief.number} (${brief.title}).`,
      "",
      "Alcance (incluido):",
      `- El repositorio completo, priorizando los módulos que la issue toca.`,
      `- La base: ${brief.summary || brief.body}`,
      worktreePath ? `- El directorio de trabajo es ${worktreePath}.` : "",
      "",
      "Alcance (excluido):",
      "- No propongas solución ni escribas código: sólo mapa y hallazgos.",
      "",
      "Formato de salida esperado:",
      `- ${FORMATS.explorador}`,
      "- Cada hallazgo debe citar la ruta exacta del fichero.",
      "",
      "Criterio de aceptación:",
      "- Devuelves las tres secciones con contenido útil sobre el repositorio real.",
    ]
      .filter((line) => line !== "")
      .join("\n"),
  );
}

/** Brief del planificador: issue + hallazgos → plan verificable. */
export function plannerBrief({ brief, exploration, worktreePath }) {
  const criteria =
    brief.acceptanceCriteria.length > 0
      ? brief.acceptanceCriteria.map((criterion) => `- ${criterion}`).join("\n")
      : "- (la issue no los enumera: propón los tuyos a partir de la descripción)";
  return redactText(
    [
      `Objetivo: convertir la issue #${brief.number} en un plan verificable.`,
      "",
      `Descripción de la issue:`,
      brief.summary || brief.body,
      "",
      "Criterios de aceptación de la issue:",
      criteria,
      "",
      "Hallazgos de la exploración:",
      exploration || "(sin exploración previa)",
      "",
      worktreePath ? `Directorio de trabajo: ${worktreePath}` : "",
      "",
      "Alcance (excluido):",
      "- No escribas código ni modifiques ficheros.",
      "",
      "Formato de salida esperado:",
      `- ${FORMATS.planificador}`,
      "",
      "Criterio de aceptación:",
      "- Cada paso indica los ficheros que toca y cómo se verifica.",
    ]
      .filter((line) => line !== "")
      .join("\n"),
  );
}

/** Brief del constructor: plan aprobado → cambios y verificación. */
export function constructorBrief({ brief, plan, exploration, worktreePath }) {
  const criteria =
    brief.acceptanceCriteria.length > 0
      ? brief.acceptanceCriteria.map((criterion) => `- ${criterion}`).join("\n")
      : "- (usa los criterios de aceptación que propone el plan)";
  return redactText(
    [
      `Objetivo: implementar la issue #${brief.number} siguiendo el plan aprobado.`,
      "",
      "Plan aprobado:",
      plan || "(sin plan: pide el plan al planificador antes de tocar nada)",
      "",
      exploration ? `Contexto de la exploración:\n${exploration}` : "",
      "",
      "Criterios de aceptación que debes verificar:",
      criteria,
      "",
      worktreePath ? `Directorio de trabajo (obligatorio): ${worktreePath}` : "",
      "",
      "Reglas invariables:",
      "- Trabaja únicamente en el directorio indicado, sobre la rama asignada.",
      "- Eres el único rol que escribe: los demás roles son de solo lectura.",
      "- NO hagas commit, NO hagas push, NO abras PR, NO despliegues.",
      "- Ejecuta los comandos de aceptación del plan y reporta su salida real (pass/fail).",
      "- Si un comando no existe, dilo con el error literal.",
      "",
      "Formato de salida esperado:",
      `- ${FORMATS.constructor}`,
      "- Cada cambio cita la ruta exacta del fichero.",
    ]
      .filter((line) => line !== "")
      .join("\n"),
  );
}

/** Brief del revisor: cambios implementados → hallazgos por severidad. */
export function reviewerBrief({ brief, plan, changes, diffSummary, worktreePath }) {
  const criteria =
    brief.acceptanceCriteria.length > 0
      ? brief.acceptanceCriteria.map((criterion) => `- ${criterion}`).join("\n")
      : "- (verifica contra los criterios del plan)";
  return redactText(
    [
      `Objetivo: auditar la implementación de la issue #${brief.number} antes de preparar el Pull Request.`,
      "",
      "Criterios de aceptación de la issue:",
      criteria,
      "",
      "Plan implementado:",
      plan || "(sin plan registrado)",
      "",
      "Informe del constructor:",
      changes || "(sin informe del constructor)",
      "",
      diffSummary ? `Resumen del diff:\n${diffSummary}` : "",
      worktreePath ? `Directorio de trabajo: ${worktreePath}` : "",
      "",
      "Reglas invariables:",
      "- NO modifiques código ni ficheros: sólo lees y reportas.",
      "- Clasifica cada hallazgo como bloqueante, alta, media o baja.",
      "- Señala explícitamente si los criterios de aceptación se cumplen.",
      "",
      "Formato de salida esperado:",
      `- ${FORMATS.revisor}`,
    ]
      .filter((line) => line !== "")
      .join("\n"),
  );
}

/** Formatos expuestos (para tests y documentación). */
export const OUTPUT_FORMATS = FORMATS;
