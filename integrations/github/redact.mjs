/**
 * fooday-agent-framework · integraciones/github · redacción de secretos.
 *
 * Todo lo que sale de la integración (briefs, prompts de agentes, cuerpo del
 * PR, estado persistido, logs) pasa por `redact()`. El objetivo es simple:
 * que un token que aparezca por accidente en el cuerpo de una issue, en la
 * salida de un agente o en un mensaje de error no llegue nunca a un fichero
 * del repositorio, a un prompt o a un Pull Request.
 *
 * La redacción no es un sustituto de no guardar credenciales: el cliente de
 * GitHub usa `gh` (que resuelve el token desde su propio almacén) y jamás
 * lee, copia ni persiste el token.
 */

/** Patrones de credenciales conocidos, con su etiqueta de sustitución. */
const PATTERNS = [
  [/\bgh[pousr]_[A-Za-z0-9]{16,}\b/g, "gh_***"],
  [/\bgithub_pat_[A-Za-z0-9_]{20,}\b/g, "github_pat_***"],
  [/\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g, "xox_***"],
  [/\bsk-[A-Za-z0-9]{20,}\b/g, "sk_***"],
  [/\bAIza[0-9A-Za-z_-]{30,}\b/g, "AIza***"],
  [/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, "jwt_***"],
  [/(authorization\s*[:=]\s*)(bearer\s+)?\S+/gi, "$1***"],
  [/\b(token|password|passwd|secret|api[_-]?key|access[_-]?key|private[_-]?key)\s*[:=]\s*["']?[^\s"',;]{6,}["']?/gi, "$1: ***"],
];

/**
 * Sustituye credenciales por su equivalente enmascarado.
 * @param {unknown} value
 * @returns {unknown}
 */
export function redact(value) {
  if (typeof value === "string") return redactText(value);
  if (Array.isArray(value)) return value.map((item) => redact(item));
  if (value && typeof value === "object") {
    const out = {};
    for (const [key, item] of Object.entries(value)) {
      out[key] = /^(token|secret|password|authorization)$/i.test(key) ? "***" : redact(item);
    }
    return out;
  }
  return value;
}

/** Versión de texto de `redact`. */
export function redactText(text) {
  let out = String(text);
  for (const [pattern, replacement] of PATTERNS) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

/** ¿El texto contiene algo que parezca una credencial? */
export function containsSecret(text) {
  return PATTERNS.some(([pattern]) => {
    const re = new RegExp(pattern.source, pattern.flags);
    return re.test(String(text));
  });
}

/**
 * Ficheros que nunca deben entrar en un commit ni subirse al remoto.
 *
 * El constructor trabaja dentro del worktree de la issue: si un agente crea
 * un `.env`, una clave privada o un fichero de credenciales, el commit
 * automático y el `push` los llevarían al remoto (quizá público). El
 * orquestador los detecta y se niega a publicar.
 */
const SECRET_FILE_PATTERNS = [
  /(^|\/)\.env(\.[^/]*)?$/i,
  /(^|\/)\.envrc$/i,
  /\.(pem|key|p12|pfx|jks|keystore|asc|gpg)$/i,
  /(^|\/)id_(rsa|dsa|ecdsa|ed25519)$/i,
  /(^|\/)(credentials|secrets?|secret)(\.[^/]*)?$/i,
  /(^|\/)(\.netrc|netrc|\.npmrc|htpasswd)$/i,
  /(^|\/)[^/]*credentials[^/]*\.(json|ya?ml|toml|ini)$/i,
];

/**
 * ¿Este fichero parece contener credenciales?
 * @param {string} filePath ruta relativa al repositorio
 * @returns {boolean}
 */
export function looksLikeSecretFile(filePath) {
  const path = String(filePath ?? "").trim();
  if (!path) return false;
  return SECRET_FILE_PATTERNS.some((pattern) => pattern.test(path));
}
