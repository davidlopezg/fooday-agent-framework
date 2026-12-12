/**
 * fooday-agent-framework · integraciones/github · cuerpo del Pull Request.
 *
 * El PR se crea (o se actualiza) con una estructura fija: referencia a la
 * issue, problema, solución, ficheros modificados, pruebas ejecutadas,
 * limitaciones conocidas y riesgos pendientes. La relación de cierre
 * (`Closes #42`) va siempre, para que GitHub cierre la issue al fusionar.
 *
 * Todo el texto pasa por el filtro de secretos: un token que se colara en la
 * salida de un agente no puede acabar en un Pull Request.
 */

import { redactText } from "./redact.mjs";

/** Título del Pull Request. */
export function buildPrTitle(brief) {
  const type = /^(fix|hotfix|bug)/i.test(brief.labels?.[0] ?? "") ? "fix" : "feat";
  return redactText(`${type}: #${brief.number} ${brief.title}`.trim());
}

/**
 * Cuerpo del Pull Request.
 *
 * @param {object} options
 * @param {object} options.brief    brief de la issue
 * @param {string} [options.plan]    plan del planificador
 * @param {string} [options.changes] informe del constructor
 * @param {string} [options.review]  informe del revisor
 * @param {object} [options.tests]   { command, ok, output }
 * @param {string[]} [options.limitations]
 * @param {string[]} [options.risks]
 */
export function buildPrBody({ brief, plan, changes, review, tests, limitations = [], risks = [] }) {
  const lines = [];
  lines.push(`## Problema`);
  lines.push("");
  lines.push(`Issue #${brief.number}${brief.url ? ` (${brief.url})` : ""}: ${brief.title}`);
  lines.push("");
  lines.push(brief.summary || brief.body || "(sin descripción en la issue)");
  lines.push("");

  lines.push("## Solución implementada");
  lines.push("");
  lines.push(sectionOrFallback(changes, "(el constructor no dejó informe)"));
  lines.push("");

  lines.push("## Archivos y módulos modificados");
  lines.push("");
  lines.push(extractChangedFiles(changes) || "(no consta en el informe del constructor)");
  lines.push("");

  lines.push("## Pruebas ejecutadas");
  lines.push("");
  if (tests) {
    const command = [tests.command, ...(tests.args ?? [])].filter(Boolean).join(" ");
    lines.push(`- Comando: \`${command}\``);
    lines.push(`- Resultado: ${tests.ok ? "pass" : "FAIL"}`);
    if (tests.output) {
      lines.push("");
      lines.push("```");
      lines.push(redactText(String(tests.output)).trim().slice(0, 4000));
      lines.push("```");
    }
  } else {
    lines.push("- No se ejecutó ninguna prueba automática (el repositorio no define un comando de test).");
  }
  lines.push("");

  lines.push("## Criterios de aceptación");
  lines.push("");
  if (brief.acceptanceCriteria.length > 0) {
    for (const criterion of brief.acceptanceCriteria) lines.push(`- ${criterion}`);
  } else {
    lines.push("- (la issue no los enumera)");
  }
  lines.push("");

  lines.push("## Limitaciones conocidas");
  lines.push("");
  lines.push(bulletList(limitations, "- (ninguna registrada)"));
  lines.push("");

  lines.push("## Riesgos pendientes");
  lines.push("");
  lines.push(bulletList(risks, "- (ninguno registrado)"));
  lines.push("");

  if (review) {
    lines.push("## Revisión");
    lines.push("");
    lines.push(redactText(String(review)).trim().slice(0, 4000));
    lines.push("");
  }

  lines.push("---");
  lines.push(`Closes #${brief.number}`);

  return redactText(lines.join("\n"));
}

/** Lista con viñetas o texto de reserva. */
function bulletList(items, fallback) {
  if (!items || items.length === 0) return fallback;
  return items.map((item) => `- ${redactText(String(item)).trim()}`).join("\n");
}

/** Usa un texto o el de reserva. */
function sectionOrFallback(text, fallback) {
  const value = redactText(String(text ?? "")).trim();
  return value.length > 0 ? value : fallback;
}

/**
 * Extrae del informe del constructor las rutas de los ficheros modificados.
 * Busca líneas con forma de ruta (`src/archivo.ts`) en las secciones de
 * cambios; es heurístico y sólo sirve para el cuerpo del PR.
 */
export function extractChangedFiles(changes) {
  const text = String(changes ?? "");
  const files = new Set();
  for (const line of text.split(/\r?\n/)) {
    const match = /(?:\*\*|`)?([A-Za-z0-9_.\-/]+\.[A-Za-z0-9]{1,10})(?:\*\*|`)?(?::|\s|$)/.exec(line);
    if (!match) continue;
    const candidate = match[1];
    if (!candidate.includes(".")) continue;
    if (!/[\\/]/.test(candidate) && !/^[A-Za-z0-9_-]+\.[A-Za-z0-9]+$/.test(candidate)) continue;
    files.add(candidate);
  }
  if (files.size === 0) return "";
  return [...files].slice(0, 40).map((file) => `- \`${file}\``).join("\n");
}
