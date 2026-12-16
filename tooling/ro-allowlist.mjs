/**
 * fooday-agent-framework · tooling · lista de permitidos de comandos de solo lectura.
 *
 * `checkReadOnlyCommand(command)` responde: ¿este comando del shell se limita a
 * leer? La política es de lista explícita (allowlist) de binarios, opciones y
 * argumentos: cualquier comando, opción o metacarácter no previsto se rechaza.
 *
 * Motivo: una lista de comandos prohibidos es eludible (encadenado con `;`,
 * sustitución de comandos, redirecciones, `xargs`, `env`, alias...). Aquí se
 * analiza el comando completo y se exige que TODA parte sea de lectura.
 */

import { FLAGS, VALUE_FLAGS, DENY_FLAGS, POSITIONAL } from "./ro-tables.mjs";
import { checkGit } from "./ro-git.mjs";
import { checkGh } from "./ro-gh.mjs";

/** Caracteres que rompen la certeza de "sólo lectura". */
const FORBIDDEN_PATTERNS = [
  { pattern: /\$\(/, reason: "sustitución de comandos $(...)" },
  { pattern: /`/, reason: "sustitución de comandos con acentos graves" },
  { pattern: />/, reason: "redirección de salida (>)" },
  { pattern: /</, reason: "redirección de entrada (<)" },
  { pattern: /\$\{[^}]*\(/, reason: "expansión de comandos" },
];

/** Separadores de comandos simples. */
const SEPARATORS = ["&&", "||", ";", "|", "\n"];

/**
 * Divide una línea de shell en comandos simples.
 *
 * @param {string} command
 * @returns {{ok: true, segments: string[][]} | {ok: false, reason: string}}
 */
export function splitCommand(command) {
  const text = String(command ?? "");
  const segments = [];
  let current = "";
  let quote = null;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];

    if (quote) {
      if (char === quote) {
        quote = null;
        current += char;
        continue;
      }
      if (char === "\\" && quote === '"' && i + 1 < text.length) {
        current += char + text[i + 1];
        i += 1;
        continue;
      }
      current += char;
      continue;
    }

    if (char === "'" || char === '"') {
      quote = char;
      current += char;
      continue;
    }
    if (char === "\\" && i + 1 < text.length) {
      current += char + text[i + 1];
      i += 1;
      continue;
    }

    const two = text.slice(i, i + 2);
    if (SEPARATORS.includes(two)) {
      segments.push(current);
      current = "";
      i += 1;
      continue;
    }
    if (char === "&") {
      return { ok: false, reason: "ejecución en segundo plano (&)" };
    }
    if (SEPARATORS.includes(char)) {
      segments.push(current);
      current = "";
      continue;
    }
    current += char;
  }

  if (quote) return { ok: false, reason: "comillas sin cerrar" };
  segments.push(current);
  return { ok: true, segments: segments.map((segment) => segment.trim()).filter((segment) => segment.length > 0) };
}

/**
 * Divide un segmento en tokens respetando comillas.
 *
 * @param {string} segment
 * @returns {string[]}
 */
export function tokenize(segment) {
  const tokens = [];
  let current = "";
  let quote = null;
  let started = false;

  for (let i = 0; i < segment.length; i += 1) {
    const char = segment[i];
    if (quote) {
      if (char === quote) {
        quote = null;
        continue;
      }
      current += char;
      continue;
    }
    if (char === "'" || char === '"') {
      quote = char;
      started = true;
      continue;
    }
    if (char === "\\" && i + 1 < segment.length) {
      current += segment[i + 1];
      started = true;
      i += 1;
      continue;
    }
    if (char === " " || char === "\t") {
      if (started || current.length > 0) {
        tokens.push(current);
        current = "";
        started = false;
      }
      continue;
    }
    current += char;
  }
  if (started || current.length > 0) tokens.push(current);
  return tokens;
}

/**
 * Comprueba si un comando completo es de solo lectura.
 *
 * @param {string} command
 * @returns {{allowed: boolean, kind: string, reason?: string, binaries?: string[]}}
 */
export function checkReadOnlyCommand(command) {
  const text = String(command ?? "").trim();
  if (!text) return { allowed: false, kind: "unknown", reason: "comando vacío" };

  for (const { pattern, reason } of FORBIDDEN_PATTERNS) {
    if (pattern.test(text)) {
      return { allowed: false, kind: "write", reason };
    }
  }

  const split = splitCommand(text);
  if (!split.ok) return { allowed: false, kind: "write", reason: split.reason };
  if (split.segments.length === 0) return { allowed: false, kind: "unknown", reason: "comando vacío" };

  const binaries = [];
  for (const segment of split.segments) {
    const tokens = tokenize(segment);
    if (tokens.length === 0) continue;

    const binary = tokens[0];
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(binary)) {
      return {
        allowed: false,
        kind: "write",
        reason: `asignación de entorno ("${binary.split("=")[0]}=...") puede alterar la ejecución`,
      };
    }
    if (binary.includes("/")) {
      return {
        allowed: false,
        kind: "unknown",
        reason: `no se permite invocar rutas absolutas o relativas ("${binary}")`,
      };
    }

    const args = tokens.slice(1);
    const result = checkBinary(binary, args);
    if (!result.allowed) return result;
    binaries.push(binary);
  }

  return { allowed: true, kind: "read", binaries };
}

/**
 * Comprueba un binario concreto con sus argumentos.
 *
 * @param {string} binary
 * @param {string[]} args
 * @returns {{allowed: boolean, kind: string, reason?: string}}
 */
export function checkBinary(binary, args) {
  if (binary === "git") return checkGit(args);
  if (binary === "gh") return checkGh(args);

  const flags = FLAGS[binary];
  if (!flags) {
    return { allowed: false, kind: "write", reason: `el comando "${binary}" no está en la lista de permitidos` };
  }

  const values = VALUE_FLAGS[binary] ?? [];
  const denied = DENY_FLAGS[binary] ?? [];
  const positionalMode = POSITIONAL[binary] ?? "any";
  let positionals = 0;
  let literal = false;

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];

    if (literal) {
      positionals += 1;
      continue;
    }
    if (arg === "--") {
      literal = true;
      continue;
    }
    // `head -3` / `tail -3` es la forma numérica de `-n 3`: sólo lee.
    // Sin esta equivalencia, el modelo que pide "las últimas 3 líneas"
    // recibe un rechazo y vuelve a intentarlo de otra forma (una ida y vuelta
    // de modelo por cada rechazo).
    if ((binary === "head" || binary === "tail") && /^-\d{1,6}$/.test(arg)) {
      continue;
    }
    if (arg.startsWith("-") && arg.length > 1) {
      const equals = arg.indexOf("=");
      const name = equals === -1 ? arg : arg.slice(0, equals);
      if (denied.includes(name)) {
        return { allowed: false, kind: "write", reason: `la opción "${name}" de "${binary}" tiene efectos de escritura` };
      }
      if (values.includes(name)) {
        i += 1;
        continue;
      }
      // Opción corta agrupada: "-la" son "-l" + "-a". Cada letra debe estar
      // admitida por separado; una sola letra prohibida invalida el grupo.
      if (/^-[A-Za-z]{2,}$/.test(name)) {
        const letters = [...name.slice(1)];
        const prohibida = letters.find((letra) => denied.includes(`-${letra}`));
        if (prohibida) {
          return {
            allowed: false,
            kind: "write",
            reason: `la opción "${name}" de "${binary}" tiene efectos de escritura`,
          };
        }
        const desconocida = letters.find((letra) => !flags.includes(`-${letra}`));
        if (desconocida) {
          return {
            allowed: false,
            kind: "unknown",
            reason: `la opción "-${desconocida}" de "${binary}" no está permitida`,
          };
        }
        continue;
      }
      if (!flags.includes(name)) {
        return { allowed: false, kind: "unknown", reason: `la opción "${name}" no está permitida en "${binary}"` };
      }
      continue;
    }
    positionals += 1;
  }

  if (positionalMode === "none" && positionals > 0) {
    return { allowed: false, kind: "unknown", reason: `"${binary}" no admite argumentos` };
  }

  return { allowed: true, kind: "read" };
}

/**
 * Resume un comando de forma segura para el registro de auditoría.
 *
 * @param {string} command
 * @param {number} [maxLength=120]
 * @returns {string}
 */
export function summarizeCommand(command, maxLength = 120) {
  const flat = String(command ?? "").replace(/\s+/g, " ").trim();
  if (flat.length <= maxLength) return flat;
  return `${flat.slice(0, maxLength - 1)}…`;
}
