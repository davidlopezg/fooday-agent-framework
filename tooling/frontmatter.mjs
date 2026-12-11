/**
 * fooday-agent-framework · frontmatter (subconjunto YAML)
 *
 * Parser mínimo, sin dependencias, compartido por el verificador y las pruebas.
 * Soporta el subconjunto que usa el framework: escalares, listas por items,
 * listas en línea y escalares de bloque (| y >-).
 *
 * Uso:
 *   import { parseFrontmatter } from "./frontmatter.mjs";
 *   const fm = parseFrontmatter(text);   // { ok, data, body } | { ok:false, error }
 */

/* ─────────────────────── yaml (subconjunto) ─────────────────────── */

function splitTopLevel(s) {
  const out = [];
  let depth = 0;
  let cur = "";
  let quote = null;
  for (const ch of s) {
    if (quote) {
      cur += ch;
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
      continue;
    }
    if (ch === "[" || ch === "{") depth++;
    if (ch === "]" || ch === "}") depth--;
    if (ch === "," && depth === 0) {
      out.push(cur.trim());
      cur = "";
      continue;
    }
    cur += ch;
  }
  if (cur.trim() !== "") out.push(cur.trim());
  return out;
}

function parseScalar(raw) {
  const s = String(raw).trim();
  if (s === "") return null;
  if (s === "true") return true;
  if (s === "false") return false;
  if (s === "null" || s === "~") return null;
  if (s.length >= 2 && s[0] === '"' && s[s.length - 1] === '"') {
    return s
      .slice(1, -1)
      .replace(/\\n/g, "\n")
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, "\\");
  }
  if (s.length >= 2 && s[0] === "'" && s[s.length - 1] === "'") {
    return s.slice(1, -1).replace(/''/g, "'");
  }
  if (s.startsWith("[") && s.endsWith("]")) {
    const body = s.slice(1, -1).trim();
    if (body === "") return [];
    return splitTopLevel(body).map(parseScalar);
  }
  if (s.startsWith("{") && s.endsWith("}")) {
    const body = s.slice(1, -1).trim();
    const obj = {};
    if (body === "") return obj;
    for (const part of splitTopLevel(body)) {
      const idx = part.indexOf(":");
      if (idx < 0) throw new Error(`entrada de mapa inválida: ${part}`);
      obj[String(parseScalar(part.slice(0, idx)))] = parseScalar(part.slice(idx + 1));
    }
    return obj;
  }
  if (/^-?\d+$/.test(s)) return Number(s);
  if (/^-?\d*\.\d+$/.test(s)) return Number(s);
  return s;
}

const indentOf = (line) => line.length - line.replace(/^ +/, "").length;
const isSeqItem = (content) => /^-(\s|$)/.test(content);

function readBlockScalar(lines, state, indent, style) {
  const collected = [];
  let blockIndent = null;
  while (state.i < lines.length && indentOf(lines[state.i]) > indent) {
    const line = lines[state.i];
    const bi = indentOf(line);
    if (blockIndent === null) blockIndent = bi;
    collected.push(line.slice(Math.min(bi, blockIndent)));
    state.i++;
  }
  const joined = style.startsWith(">") ? collected.join(" ").trim() : collected.join("\n");
  return style.endsWith("-") ? joined.replace(/\s+$/, "") : joined;
}

function parseMapping(lines, state, indent) {
  const map = {};
  while (state.i < lines.length) {
    const line = lines[state.i];
    const ind = indentOf(line);
    if (ind < indent) break;
    if (ind > indent) throw new Error(`indentación inesperada en la línea ${state.i + 1}`);
    const content = line.slice(ind);
    if (isSeqItem(content)) break;
    const m = /^([^:#]+):\s*(.*)$/.exec(content);
    if (!m) throw new Error(`entrada de mapa inválida en la línea ${state.i + 1}: ${content}`);
    const key = m[1].trim();
    const rest = m[2].trim();
    state.i++;
    if (rest === "") {
      if (state.i < lines.length && indentOf(lines[state.i]) > indent) {
        map[key] = parseBlock(lines, state, indentOf(lines[state.i]));
      } else {
        map[key] = null;
      }
    } else if (/^[|>][-+]?$/.test(rest)) {
      map[key] = readBlockScalar(lines, state, indent, rest);
    } else {
      map[key] = parseScalar(rest);
    }
  }
  return map;
}

function parseSequence(lines, state, indent) {
  const arr = [];
  while (state.i < lines.length) {
    const line = lines[state.i];
    const ind = indentOf(line);
    if (ind !== indent) break;
    const content = line.slice(ind);
    if (!isSeqItem(content)) break;
    const item = content.replace(/^-\s*/, "");
    state.i++;
    if (item === "") {
      if (state.i < lines.length && indentOf(lines[state.i]) > indent) {
        arr.push(parseBlock(lines, state, indentOf(lines[state.i])));
      } else {
        arr.push(null);
      }
    } else if (/^[^:#]+:(\s|$)/.test(item) && !item.startsWith("[")) {
      const obj = {};
      const m = /^([^:#]+):\s*(.*)$/.exec(item);
      const key = m[1].trim();
      const rest = m[2].trim();
      if (rest === "") {
        if (state.i < lines.length && indentOf(lines[state.i]) > indent) {
          obj[key] = parseBlock(lines, state, indentOf(lines[state.i]));
        } else {
          obj[key] = null;
        }
      } else if (/^[|>][-+]?$/.test(rest)) {
        obj[key] = readBlockScalar(lines, state, indent, rest);
      } else {
        obj[key] = parseScalar(rest);
      }
      while (state.i < lines.length && indentOf(lines[state.i]) > indent) {
        Object.assign(obj, parseMapping(lines, state, indentOf(lines[state.i])));
      }
      arr.push(obj);
    } else {
      arr.push(parseScalar(item));
    }
  }
  return arr;
}

function parseBlock(lines, state, indent) {
  const line = lines[state.i];
  if (line === undefined) return null;
  return isSeqItem(line.slice(indentOf(line)))
    ? parseSequence(lines, state, indent)
    : parseMapping(lines, state, indent);
}

/** Parser YAML de subconjunto restringido (el que escribe este repositorio). */
function parseYamlSubset(source) {
  const lines = [];
  for (const raw of source.split(/\r?\n/)) {
    if (raw.trim() === "" || /^\s*#/.test(raw)) continue;
    lines.push(raw.replace(/\t/g, "  "));
  }
  if (lines.length === 0) return {};
  const state = { i: 0 };
  const value = parseBlock(lines, state, indentOf(lines[0]));
  if (state.i < lines.length) {
    throw new Error(`contenido inesperado en la línea ${state.i + 1}`);
  }
  return value;
}

function parseFrontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  if (!m) {
    return { ok: false, error: "no hay frontmatter delimitado por --- ... --- al inicio del archivo" };
  }
  try {
    return { ok: true, data: parseYamlSubset(m[1]), body: text.slice(m[0].length) };
  } catch (e) {
    return { ok: false, error: `frontmatter YAML inválido: ${e.message}` };
  }
}
export { parseYamlSubset, parseFrontmatter };
