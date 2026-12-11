#!/usr/bin/env node
/**
 * fooday-agent-framework · verificador estático (v0.1)
 *
 * Sin dependencias externas, sin red, sin escrituras, sin credenciales.
 * Solo lee el repositorio y (opcionalmente) el entorno global de Pi.
 *
 * Uso:
 *   node tooling/verify.mjs [--root <dir>] [--schemas <dir>] [--env] [--json]
 *
 * Salida:
 *   0  sin errores (puede haber avisos)
 *   1  errores encontrados
 *   2  uso incorrecto
 */

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve, relative, dirname, basename, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { parseFrontmatter } from "./frontmatter.mjs";
import { filesEntryMatcher } from "./package.mjs";
import { loadHostContract, loadUpstreamFrontmatterParser } from "./host-contract.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = resolve(HERE, "..");

/* ──────────────────────────── args ──────────────────────────── */

function usage() {
  return [
    "fooday-agent-framework · verify v0.1",
    "",
    "  node tooling/verify.mjs [opciones]",
    "",
    "  --root <dir>     raíz del repositorio a verificar (default: repositorio del script)",
    "  --schemas <dir>  carpeta de schemas (default: <root>/schemas)",
    "  --env            comprueba además colisiones con el entorno global de Pi (~/.pi/agent)",
    "  --host-contract <dir>      raíz de una copia de pi-subagents para validar contra el host real",
    "  --host-contract-version <v> versión de pi-subagents que se espera (avisa si no coincide)",
    "  --host-version   versión del host para comprobar hostVersion (auto-detectada si se omite)",
    "  --json           salida en JSON",
  ].join("\n");
}

function parseArgs(argv) {
  const opts = {
    root: DEFAULT_ROOT,
    schemas: null,
    env: false,
    json: false,
    hostVersion: null,
    hostContract: null,
    hostContractVersion: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--root") {
      if (!argv[i + 1]) throw new Error("--root requiere una ruta");
      opts.root = resolve(argv[++i]);
    } else if (a === "--schemas") {
      if (!argv[i + 1]) throw new Error("--schemas requiere una ruta");
      opts.schemas = resolve(argv[++i]);
    } else if (a === "--env") {
      opts.env = true;
    } else if (a === "--host-version") {
      if (!argv[i + 1]) throw new Error("--host-version requiere una versión");
      opts.hostVersion = argv[++i];
    } else if (a === "--host-contract") {
      if (!argv[i + 1]) throw new Error("--host-contract requiere una ruta");
      opts.hostContract = resolve(argv[++i]);
    } else if (a === "--host-contract-version") {
      if (!argv[i + 1]) throw new Error("--host-contract-version requiere una versión");
      opts.hostContractVersion = argv[++i];
    } else if (a === "--json") {
      opts.json = true;
    } else if (a === "-h" || a === "--help") {
      process.stdout.write(usage() + "\n");
      process.exit(0);
    } else {
      throw new Error(`argumento desconocido: ${a}`);
    }
  }
  opts.schemas = opts.schemas ?? join(opts.root, "schemas");
  return opts;
}

/* ──────────────────────────── io ──────────────────────────── */

function readJsonFile(path) {
  if (!existsSync(path)) return { ok: false, error: "el archivo no existe" };
  let text;
  try {
    text = readFileSync(path, "utf8");
  } catch (e) {
    return { ok: false, error: e.message };
  }
  try {
    return { ok: true, data: JSON.parse(text) };
  } catch (e) {
    return { ok: false, error: `JSON inválido: ${e.message}` };
  }
}

function toPosix(p) {
  return p.split("\\").join("/");
}

function listFiles(root, { dirs = false } = {}) {
  const out = [];
  const walk = (dir) => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.name === ".git" || e.name === "node_modules") continue;
      const p = join(dir, e.name);
      if (e.isDirectory()) {
        if (dirs) out.push(p);
        walk(p);
      } else {
        out.push(p);
      }
    }
  };
  walk(root);
  return out;
}


/* ─────────────────────── json schema (mini) ─────────────────────── */

function typeOf(v) {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  return typeof v;
}

function matchesType(v, t) {
  switch (t) {
    case "object":
      return v !== null && typeof v === "object" && !Array.isArray(v);
    case "array":
      return Array.isArray(v);
    case "string":
      return typeof v === "string";
    case "number":
      return typeof v === "number" && Number.isFinite(v);
    case "integer":
      return Number.isInteger(v);
    case "boolean":
      return typeof v === "boolean";
    case "null":
      return v === null;
    default:
      return true;
  }
}

function validateSchema(value, schema, pointer, out) {
  if (!schema || typeof schema !== "object") return;
  const at = pointer || "(raíz)";

  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((t) => matchesType(value, t))) {
      out.push(`${at}: se esperaba ${types.join("|")} y se encontró ${typeOf(value)}`);
      return;
    }
  }
  if (schema.const !== undefined && value !== schema.const) {
    out.push(`${at}: debe ser ${JSON.stringify(schema.const)}`);
  }
  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) {
    out.push(`${at}: debe ser uno de ${schema.enum.join(", ")}`);
  }
  if (typeof value === "string") {
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) {
      out.push(`${at}: no cumple el patrón /${schema.pattern}/ (valor: "${value}")`);
    }
    if (schema.minLength !== undefined && value.length < schema.minLength) {
      out.push(`${at}: más corto que ${schema.minLength} caracteres`);
    }
    if (schema.maxLength !== undefined && value.length > schema.maxLength) {
      out.push(`${at}: más largo que ${schema.maxLength} caracteres`);
    }
  }
  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum) {
      out.push(`${at}: menor que ${schema.minimum}`);
    }
    if (schema.maximum !== undefined && value > schema.maximum) {
      out.push(`${at}: mayor que ${schema.maximum}`);
    }
  }
  if (Array.isArray(value) && schema.items) {
    value.forEach((item, idx) => validateSchema(item, schema.items, `${at}[${idx}]`, out));
  }
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    for (const req of schema.required ?? []) {
      if (!Object.prototype.hasOwnProperty.call(value, req)) {
        out.push(`${at}: falta la propiedad obligatoria "${req}"`);
      }
    }
    const props = schema.properties ?? {};
    for (const [k, v] of Object.entries(value)) {
      if (props[k]) {
        validateSchema(v, props[k], `${at}.${k}`, out);
      } else if (schema.additionalProperties === false) {
        out.push(`${at}: la propiedad "${k}" no está permitida`);
      }
    }
  }
  if (Array.isArray(schema.oneOf)) {
    const ok = schema.oneOf.filter((s) => {
      const sub = [];
      validateSchema(value, s, at, sub);
      return sub.length === 0;
    });
    if (ok.length !== 1) {
      out.push(`${at}: no cumple exactamente una de las alternativas de oneOf`);
    }
  }
}

/** Resuelve $ref locales "#/$defs/x". */
function resolveRefs(schema, root) {
  if (!schema || typeof schema !== "object") return schema;
  if (typeof schema.$ref === "string" && schema.$ref.startsWith("#/")) {
    const parts = schema.$ref.slice(2).split("/");
    let node = root;
    for (const p of parts) node = node?.[p];
    if (!node) return schema;
    const { $ref, ...rest } = schema;
    return { ...resolveRefs(node, root), ...resolveRefs(rest, root) };
  }
  const out = {};
  for (const [k, v] of Object.entries(schema)) {
    out[k] = Array.isArray(v) ? v.map((x) => resolveRefs(x, root)) : resolveRefs(v, root);
  }
  return out;
}

/* ─────────────────────────── globs ─────────────────────────── */

function globToRegExp(glob) {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const ch = glob[i];
    if (ch === "*") {
      if (glob[i + 1] === "*") {
        re += ".*";
        i++;
      } else {
        re += "[^/]*";
      }
    } else if (ch === "?") {
      re += "[^/]";
    } else {
      re += ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }
  }
  return new RegExp("^" + re + "$");
}

const hasMagic = (g) => /[*?[\]]/.test(g);

function expandFileGlob(root, entry) {
  const clean = entry.replace(/^\.\//, "");
  const out = new Set();
  if (!hasMagic(clean)) {
    const abs = join(root, clean);
    if (existsSync(abs) && statSync(abs).isFile()) out.add(abs);
    return out;
  }
  const re = globToRegExp(clean);
  for (const abs of listFiles(root)) {
    if (re.test(toPosix(relative(root, abs)))) out.add(abs);
  }
  return out;
}

function expandSkillGlob(root, entry) {
  const clean = entry.replace(/^\.\//, "");
  const out = new Set();
  if (!hasMagic(clean)) {
    const abs = join(root, clean);
    if (existsSync(abs) && statSync(abs).isDirectory()) {
      for (const f of listFiles(abs)) {
        if (basename(f) === "SKILL.md") out.add(f);
      }
    }
    return out;
  }
  const re = globToRegExp(clean);
  for (const abs of listFiles(root, { dirs: true })) {
    if (!re.test(toPosix(relative(root, abs)))) continue;
    if (statSync(abs).isDirectory()) {
      const sk = join(abs, "SKILL.md");
      if (existsSync(sk)) out.add(sk);
    } else if (basename(abs) === "SKILL.md") {
      out.add(abs);
    }
  }
  return out;
}

/* ─────────────────────────── semver ─────────────────────────── */

function parseSemver(v) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(String(v ?? "").trim());
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function cmpSemver(a, b) {
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  }
  return 0;
}

function satisfiesSimple(version, range) {
  const m = /^(>=|<=|>|<|=)?\s*(.+)$/.exec(range.trim());
  if (!m) return true;
  const op = m[1] ?? "=";
  const target = parseSemver(m[2]);
  if (!target) return true;
  const c = cmpSemver(version, target);
  if (op === ">=") return c >= 0;
  if (op === ">") return c > 0;
  if (op === "<=") return c <= 0;
  if (op === "<") return c < 0;
  return c === 0;
}

/** Soporta ">=1.9.0", "1.9.0", ">=1.9.0 <2.0.0" y alternativas con "||". */
function satisfies(version, range) {
  const v = parseSemver(version);
  if (!v) return true;
  return String(range ?? "")
    .split("||")
    .some((alt) =>
      alt
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .every((part) => satisfiesSimple(v, part))
    );
}

/** Detecta la versión del host (Pi) si es posible; si no, se omite E-ADAPTER-VER. */
function detectHostVersion(opts) {
  if (opts.hostVersion) return opts.hostVersion;
  if (process.env.PI_VERSION) return process.env.PI_VERSION;
  const candidates = [
    join(dirname(process.execPath), "..", "lib", "node_modules", "@earendil-works", "pi-coding-agent", "package.json"),
    join(process.env.HOME ?? "", ".pi", "package.json"),
  ];
  for (const c of candidates) {
    const res = readJsonFile(c);
    if (res.ok && typeof res.data?.version === "string") return res.data.version;
  }
  return null;
}

/* ─────────────────────────── reglas ─────────────────────────── */

const NAME_PATTERN = /^fooday-[a-z0-9]+(-[a-z0-9]+)*$/;
const TYPES = ["skills", "agents", "prompts"];
const TYPE_LABEL = { skills: "skill", agents: "agente", prompts: "prompt" };
const SCHEMA_FOR = { skills: "skill", agents: "agent", prompts: "prompt" };

/* El frontmatter del host (pi-subagents/src/agents/frontmatter.js) NO interpreta
   arrays YAML en línea: guarda el valor como texto plano y parseFrontmatterList
   lo convierte en una lista de un único elemento ("skills: []" -> ["[]"], es
   decir, una skill fantasma llamada "[]"). El host sí entiende la forma de
   lista por items ("  - fooday-x") y los escalares separados por comas.
   El parser del framework (tooling/frontmatter.mjs) sí soporta arrays en línea,
   así que el schema no puede detectar esta incompatibilidad por sí solo. */
const HOST_LIST_KEYS = [
  "tools",
  "excludeTools",
  "allowedAgents",
  "defaultReads",
  "aliases",
  "alias",
  "skill",
  "skills",
  "skillPath",
];

function inlineArrayKeys(text) {
  const block = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!block) return [];
  const found = [];
  for (const line of block[1].split(/\r?\n/)) {
    const m = /^([A-Za-z][A-Za-z0-9_-]*)\s*:\s*\[/.exec(line);
    if (m && HOST_LIST_KEYS.includes(m[1]) && !found.includes(m[1])) found.push(m[1]);
  }
  return found;
}

async function run(opts) {
  const findings = [];
  const add = (code, severity, path, message) =>
    findings.push({ code, severity, path: path || "-", message });

  const root = opts.root;

  /* contrato del host: se carga antes de nada porque condiciona el resto */
  const contract = await loadHostContract({ root: opts.hostContract });
  const upstream = contract.source === "upstream" ? await loadUpstreamFrontmatterParser(contract.root) : null;

  /* 1 · MANIFEST.json */
  const manifestRes = readJsonFile(join(root, "MANIFEST.json"));
  if (!manifestRes.ok) {
    add("E-SCHEMA", "error", "MANIFEST.json", manifestRes.error);
    return { findings, manifest: null, pkg: null };
  }
  const manifest = manifestRes.data;

  /* schemas */
  const schemas = {};
  for (const name of ["manifest", "skill", "agent", "prompt", "adapter"]) {
    const res = readJsonFile(join(opts.schemas, `${name}.schema.json`));
    if (!res.ok) add("E-SCHEMA", "error", `schemas/${name}.schema.json`, res.error);
    else schemas[name] = resolveRefs(res.data, res.data);
  }

  /* 2 · MANIFEST contra su schema */
  if (schemas.manifest) {
    const errs = [];
    validateSchema(manifest, schemas.manifest, "", errs);
    for (const e of errs) add("E-SCHEMA", "error", "MANIFEST.json", e);
  }

  /* package.json */
  const pkgRes = readJsonFile(join(root, "package.json"));
  let pkg = null;
  if (!pkgRes.ok) add("E-SCHEMA", "error", "package.json", pkgRes.error);
  else pkg = pkgRes.data;

  const pi = pkg?.pi && typeof pkg.pi === "object" ? pkg.pi : {};
  const subagents = pi.subagents ?? pkg?.["pi-subagents"] ?? {};

  /* capacidades indexadas */
  const caps = [];
  for (const type of TYPES) {
    const list = manifest?.capabilities?.[type];
    if (!Array.isArray(list)) {
      add("E-SCHEMA", "error", "MANIFEST.json", `capabilities.${type} debe ser un array`);
      continue;
    }
    list.forEach((cap, idx) => {
      caps.push({ type, cap, idx, id: cap?.id, path: cap?.path });
    });
  }

  /* 3 · paths */
  for (const entry of caps) {
    const { type, cap } = entry;
    if (!cap || typeof cap.path !== "string") {
      add("E-PATH", "error", "MANIFEST.json", `capabilities.${type}[${entry.idx}] no tiene "path"`);
      continue;
    }
    const abs = join(root, cap.path);
    if (!existsSync(abs)) {
      add("E-PATH", "error", cap.path, "la ruta declarada en MANIFEST.json no existe en disco");
      continue;
    }
    if (type === "skills") {
      if (!statSync(abs).isDirectory()) {
        add("E-PATH", "error", cap.path, "una skill debe apuntar a un directorio que contenga SKILL.md");
        continue;
      }
      if (!existsSync(join(abs, "SKILL.md"))) {
        add("E-PATH", "error", cap.path, "el directorio de la skill no contiene SKILL.md");
        continue;
      }
    } else if (!cap.path.endsWith(".md")) {
      add("E-PATH", "error", cap.path, `un ${TYPE_LABEL[type]} debe apuntar a un archivo .md`);
      continue;
    }
    entry.abs = abs;
    entry.resourceFile = type === "skills" ? join(abs, "SKILL.md") : abs;
    entry.expectedName = type === "skills" ? basename(abs) : basename(abs, ".md");
  }

  /* 4-6 · frontmatter, schema y nombres */
  for (const entry of caps) {
    if (!entry.resourceFile) continue;
    const relPath = toPosix(relative(root, entry.resourceFile));
    const text = readFileSync(entry.resourceFile, "utf8");
    const fm = parseFrontmatter(text);
    if (!fm.ok) {
      add("E-SCHEMA", "error", relPath, fm.error);
      continue;
    }
    entry.frontmatter = fm.data;

    const sch = schemas[SCHEMA_FOR[entry.type]];
    if (sch) {
      const errs = [];
      validateSchema(fm.data, sch, "", errs);
      for (const e of errs) add("E-SCHEMA", "error", relPath, e);
    }

    const isPrompt = entry.type === "prompts";
    const name = fm.data?.name;

    /* el id del manifest siempre sigue el patrón fooday- */
    if (typeof entry.id !== "string" || !NAME_PATTERN.test(entry.id)) {
      add(
        "E-NAME",
        "error",
        `MANIFEST.json#${entry.type}[${entry.idx}].id`,
        `id "${entry.id ?? "(ausente)"}" no cumple ${NAME_PATTERN.source} (prefijo fooday- obligatorio, kebab-case)`
      );
    }

    /* el identificador real del recurso es siempre el nombre del fichero */
    if (typeof entry.expectedName !== "string" || !NAME_PATTERN.test(entry.expectedName)) {
      add(
        "E-NAME",
        "error",
        relPath,
        `el nombre del fichero "${entry.expectedName ?? "(ausente)"}" no cumple ${NAME_PATTERN.source} (prefijo fooday- obligatorio, kebab-case)`
      );
    }
    if (typeof entry.id === "string" && entry.id !== entry.expectedName) {
      add(
        "E-DUP",
        "error",
        relPath,
        `el id del manifest ("${entry.id}") no coincide con el nombre del fichero ("${entry.expectedName}")`
      );
    }

    /* los prompts de Pi no llevan campo "name": el nombre es el del fichero */
    if (!isPrompt) {
      if (typeof name !== "string" || !NAME_PATTERN.test(name)) {
        add(
          "E-NAME",
          "error",
          relPath,
          `name "${name ?? "(ausente)"}" no cumple ${NAME_PATTERN.source} (prefijo fooday- obligatorio, kebab-case, máx 64)`
        );
      }
      if (typeof entry.id === "string" && typeof name === "string" && entry.id !== name) {
        add(
          "E-DUP",
          "error",
          relPath,
          `el id del manifest ("${entry.id}") no coincide con el name del frontmatter ("${name}")`
        );
      }
      if (entry.expectedName && typeof name === "string" && entry.expectedName !== name) {
        add(
          "E-DUP",
          "error",
          relPath,
          `el nombre del fichero ("${entry.expectedName}") no coincide con el name del frontmatter ("${name}")`
        );
      }
      const metaId = fm.data?.metadata?.fooday?.id;
      if (typeof metaId === "string" && typeof name === "string" && metaId !== name) {
        add(
          "E-DUP",
          "error",
          relPath,
          `metadata.fooday.id ("${metaId}") no coincide con el name del frontmatter ("${name}")`
        );
      }
    }
  }

  /* 6b · contrato del host (pi-subagents) */
  {
    if (opts.hostContractVersion && contract.version !== opts.hostContractVersion) {
      add(
        "W-HOST",
        "warning",
        "tooling/host-contract.mjs",
        `la copia de pi-subagents detectada es ${contract.version ?? "(desconocida)"} y el framework está escrito contra ${opts.hostContractVersion}`
      );
    }
    for (const entry of caps) {
      if (entry.type !== "agents" || !entry.resourceFile) continue;
      const relPath = toPosix(relative(root, entry.resourceFile));
      const acceptance = entry.frontmatter?.acceptance;
      const hostErrors = new Set();

      /* los arrays en línea no los entiende el host: se leen como texto */
      {
        const raw = readFileSync(entry.resourceFile, "utf8");
        for (const key of inlineArrayKeys(raw)) {
          add(
            "E-HOST",
            "error",
            relPath,
            `\`${key}: [...]\` no lo interpreta el host: lee el valor como texto y lo
             convierte en una lista de un elemento. Usa la forma de lista por items
             ("  - valor") o valores separados por comas ("valor, valor")`
          );
        }
      }

      /* el modelo declarado debe existir en el registro del host: "inherit" (o
         su ausencia) heredan el del padre; un id suelto ("default") aborta la
         ejecución con "Unknown subagent model '<x>' in the active Pi model registry" */
      const declaredModel = entry.frontmatter?.model;
      if (typeof declaredModel === "string" && declaredModel.trim()) {
        const model = declaredModel.trim();
        if (model !== "inherit" && !/^[A-Za-z0-9._-]+\/[A-Za-z0-9._/-]+$/.test(model)) {
          add(
            "E-HOST",
            "error",
            relPath,
            `\`model: ${model}\` no es un id de modelo resoluble por el host: usa "inherit" (o omite el campo) para heredar el modelo del padre, o "provider/model". Un id suelto aborta la ejecución con "Unknown subagent model"`
          );
        }
      }

      if (acceptance === undefined) {
        /* sin `acceptance` el host infiere el nivel a partir de `acceptanceRole` */
        continue;
      }

      for (const e of contract.validate(acceptance, "acceptance")) {
        if (!hostErrors.has(e)) {
          hostErrors.add(e);
          add("E-HOST", "error", relPath, `el host descartará esta capacidad en el descubrimiento: ${e}`);
        }
      }

      /* el pipeline real del host: frontmatter -> YAML -> validación */
      if (upstream) {
        const text = readFileSync(entry.resourceFile, "utf8");
        const { frontmatter } = upstream.parseFrontmatter(text);
        const raw = frontmatter.acceptance;
        if (typeof raw === "string") {
          let parsed;
          try {
            parsed = upstream.parseYaml(raw);
          } catch (e) {
            add(
              "E-HOST",
              "error",
              relPath,
              `el host no puede interpretar el YAML de \`acceptance\`: ${e instanceof Error ? e.message : String(e)}`
            );
            continue;
          }
          for (const e of contract.validate(parsed, "acceptance")) {
            if (!hostErrors.has(e)) {
              hostErrors.add(e);
              add("E-HOST", "error", relPath, `el host descartará esta capacidad en el descubrimiento: ${e}`);
            }
          }
        }
      }

      /* coherencia de rol: regla del framework, más estricta que el host */
      const level =
        acceptance && typeof acceptance === "object" && !Array.isArray(acceptance)
          ? acceptance.level
          : acceptance;
      if (entry.frontmatter?.acceptanceRole === "read-only" && (level === "checked" || level === "verified")) {
        add(
          "W-HOST",
          "warning",
          relPath,
          `acceptanceRole "read-only" con nivel "${level}": checked/verified presuponen cambios en el código`
        );
      }
    }
  }

  /* 7 · ids duplicados */
  const idSeen = new Map();
  for (const entry of caps) {
    if (typeof entry.id !== "string") continue;
    if (idSeen.has(entry.id)) {
      add(
        "E-DUP",
        "error",
        `MANIFEST.json#${entry.type}[${entry.idx}].id`,
        `id duplicado "${entry.id}"; ya declarado en ${idSeen.get(entry.id)}`
      );
    } else {
      idSeen.set(entry.id, `MANIFEST.json#${entry.type}[${entry.idx}].id`);
    }
  }

  /* 8 · dependencias */
  for (const entry of caps) {
    const reqs = entry.cap?.requires;
    if (!Array.isArray(reqs)) continue;
    for (const req of reqs) {
      if (!idSeen.has(req)) {
        add(
          "E-DEP",
          "error",
          `MANIFEST.json#${entry.type}[${entry.idx}].requires`,
          `dependencia "${req}" inexistente: no hay ninguna capacidad con ese id`
        );
      }
    }
  }
  const graph = new Map();
  for (const entry of caps) {
    if (typeof entry.id === "string") graph.set(entry.id, entry.cap?.requires ?? []);
  }
  const seenState = new Map();
  const cycles = [];
  const visit = (id, stack) => {
    const st = seenState.get(id);
    if (st === "done") return;
    if (st === "open") {
      cycles.push([...stack.slice(stack.indexOf(id)), id]);
      return;
    }
    seenState.set(id, "open");
    for (const dep of graph.get(id) ?? []) if (graph.has(dep)) visit(dep, [...stack, id]);
    seenState.set(id, "done");
  };
  for (const id of graph.keys()) visit(id, []);
  if (cycles.length > 0) {
    add("E-DEP", "error", "MANIFEST.json", `dependencia circular: ${cycles[0].join(" → ")}`);
  }

  /* 9 · capacidades en disco sin declarar */
  const declaredFiles = new Set(
    caps
      .map((e) => (e.resourceFile ? toPosix(relative(root, e.resourceFile)) : null))
      .filter(Boolean)
  );
  const capRoot = join(root, "capabilities");
  if (existsSync(capRoot)) {
    for (const abs of listFiles(capRoot)) {
      const rel = toPosix(relative(root, abs));
      const base = basename(abs);
      const isResource = base === "SKILL.md" || (base.endsWith(".md") && !base.endsWith(".chain.md"));
      if (!isResource) continue;
      if (!declaredFiles.has(rel)) {
        add(
          "W-ORPHAN",
          "warning",
          rel,
          "recurso de capacidad presente en disco pero no declarado en MANIFEST.json"
        );
      }
    }
  }

  /* 10 · cobertura 1:1 manifest <-> globs de package.json */
  const coverage = (manifestFiles, globFiles, label) => {
    for (const f of manifestFiles) {
      if (!globFiles.has(f)) {
        add(
          "E-COVERAGE",
          "error",
          toPosix(relative(root, f)),
          `declarado en MANIFEST.json pero no cubierto por ${label} de package.json`
        );
      }
    }
    for (const f of globFiles.keys()) {
      if (!manifestFiles.has(f)) {
        add(
          "E-COVERAGE",
          "error",
          toPosix(relative(root, f)),
          `cubierto por ${label} de package.json pero no declarado en MANIFEST.json`
        );
      }
    }
  };

  const manifestFiles = (type) =>
    new Set(caps.filter((e) => e.type === type && e.resourceFile).map((e) => e.resourceFile));

  const pkgSkillFiles = new Map();
  const pkgPromptFiles = new Map();
  const pkgAgentFiles = new Map();
  const collect = (map, entries, expand) => {
    for (const entry of Array.isArray(entries) ? entries : []) {
      for (const f of expand(entry)) {
        if (!map.has(f)) map.set(f, []);
        map.get(f).push(entry);
      }
    }
  };
  collect(pkgSkillFiles, pi.skills, (entry) => expandSkillGlob(root, entry));
  collect(pkgPromptFiles, pi.prompts, (entry) => expandFileGlob(root, entry));
  collect(pkgAgentFiles, subagents.agents, (entry) => {
    const dir = join(root, entry.replace(/^\.\//, ""));
    if (!existsSync(dir) || !statSync(dir).isDirectory()) return [];
    return listFiles(dir).filter((f) => f.endsWith(".md") && !f.endsWith(".chain.md"));
  });

  /* E-SHADOW · doble presencia interna: un mismo recurso cubierto por varios patrones */
  for (const [label, map] of [
    ["pi.skills", pkgSkillFiles],
    ["pi.prompts", pkgPromptFiles],
    ["pi.subagents.agents", pkgAgentFiles],
  ]) {
    for (const [file, patterns] of map) {
      if (patterns.length < 2) continue;
      add(
        "E-SHADOW",
        "warning",
        toPosix(relative(root, file)),
        `el recurso está cubierto por ${patterns.length} patrones de ${label} (${patterns.join(", ")}): Pi lo registrará más de una vez`
      );
    }
  }

  coverage(manifestFiles("skills"), pkgSkillFiles, "pi.skills");
  coverage(manifestFiles("agents"), pkgAgentFiles, "pi.subagents.agents");
  coverage(manifestFiles("prompts"), pkgPromptFiles, "pi.prompts");

  for (const [label, entries, expander] of [
    ["pi.skills", pi.skills, expandSkillGlob],
    ["pi.prompts", pi.prompts, expandFileGlob],
  ]) {
    for (const entry of Array.isArray(entries) ? entries : []) {
      if (expander(root, entry).size === 0) {
        add("E-COVERAGE", "error", `package.json#${label}`, `el patrón "${entry}" no resuelve ningún recurso`);
      }
    }
  }
  for (const entry of Array.isArray(pi.extensions) ? pi.extensions : []) {
    if (expandFileGlob(root, entry).size === 0) {
      add("E-COVERAGE", "error", "package.json#pi.extensions", `el patrón "${entry}" no resuelve ningún archivo`);
    }
  }

  /* 11 · empaquetado: package.json#files debe cubrir todo lo que el tarball necesita */
  {
    const entries = Array.isArray(pkg?.files) ? pkg.files : [];
    if (entries.length === 0) {
      add(
        "E-PACKAGE",
        "error",
        "package.json#files",
        "el paquete no declara `files`: la distribución no sería determinista (puede colarse cualquier fichero)"
      );
    } else {
      const matchers = entries.map(filesEntryMatcher);
      const implicitlyIncluded = new Set(["package.json", "README.md", "LICENSE"]);
      const required = new Set(["MANIFEST.json", "tooling/verify.mjs", "tooling/frontmatter.mjs"]);
      if (existsSync(opts.schemas)) {
        for (const name of readdirSync(opts.schemas).filter((f) => f.endsWith(".schema.json"))) {
          required.add(`schemas/${name}`);
        }
      }
      for (const cap of caps) {
        if (!cap.resourceFile) continue;
        required.add(toPosix(relative(root, cap.resourceFile)));
      }
      for (const dir of ["adapters", "tooling"]) {
        const abs = join(root, dir);
        if (!existsSync(abs)) continue;
        for (const f of listFiles(abs)) required.add(toPosix(relative(root, f)));
      }
      for (const rel of required) {
        if (implicitlyIncluded.has(rel)) continue;
        if (!matchers.some((m) => m(rel))) {
          add(
            "E-PACKAGE",
            "error",
            `package.json#files`,
            `«${rel}» no está cubierto por ninguna entrada de \`files\`: el tarball lo dejaría fuera`
          );
        }
      }
    }
  }

  /* 11 · adapters */
  const adapters = [];
  const adaptersRoot = join(root, "adapters");
  if (existsSync(adaptersRoot)) {
    for (const dir of readdirSync(adaptersRoot, { withFileTypes: true })) {
      if (!dir.isDirectory()) continue;
      const rel = `adapters/${dir.name}/adapter.json`;
      const res = readJsonFile(join(adaptersRoot, dir.name, "adapter.json"));
      if (!res.ok) {
        add("E-SCHEMA", "error", rel, res.error);
        continue;
      }
      if (schemas.adapter) {
        const errs = [];
        validateSchema(res.data, schemas.adapter, "", errs);
        for (const e of errs) add("E-SCHEMA", "error", rel, e);
      }
      adapters.push({
        host: res.data?.host,
        hostVersion: res.data?.hostVersion,
        contract: res.data?.contract ?? {},
        exposes: res.data?.exposes ?? [],
        rel,
      });
    }
  }

  const exposedBy = new Map();
  for (const ad of adapters) {
    for (const id of ad.exposes) {
      if (!exposedBy.has(id)) exposedBy.set(id, []);
      exposedBy.get(id).push(ad);
    }
  }
  for (const [id, ads] of exposedBy) {
    if (ads.length < 2) continue;
    const contract = JSON.stringify(ads[0].contract);
    for (const other of ads.slice(1)) {
      if (JSON.stringify(other.contract) !== contract) {
        add(
          "E-ADAPTER",
          "error",
          other.rel,
          `incompatibilidad entre adaptadores: "${id}" lo exponen ${ads[0].rel} y ${other.rel} con contratos distintos`
        );
      }
    }
  }
  for (const entry of caps) {
    if (!idSeen.has(entry.id)) continue;
    const ads = exposedBy.get(entry.id) ?? [];
    if (ads.length === 0) {
      add(
        "E-UNEXPOSED",
        "warning",
        `MANIFEST.json#${entry.type}[${entry.idx}].id`,
        `la capacidad "${entry.id}" no la expone ningún adapter: ningún host podrá servirla`
      );
    }
    const reqs = entry.cap?.requires;
    if (!Array.isArray(reqs)) continue;
    for (const req of reqs) {
      if (!idSeen.has(req)) continue;
      const servable = (exposedBy.get(req) ?? []).length > 0;
      if (!servable) {
        add(
          "E-ADAPTER",
          "error",
          `MANIFEST.json#${entry.type}[${entry.idx}].requires`,
          `dependencia "${req}" no es servible por ningún adapter presente`
        );
      }
    }
  }

  /* 12 · E-ADAPTER-VER: la versión del host satisface hostVersion */
  const detectedHost = detectHostVersion(opts);
  if (detectedHost) {
    for (const ad of adapters) {
      if (typeof ad.hostVersion !== "string") continue;
      if (!satisfies(detectedHost, ad.hostVersion)) {
        add(
          "E-ADAPTER-VER",
          "error",
          ad.rel,
          `hostVersion "${ad.hostVersion}" no satisface la versión del host detectada (${detectedHost})`
        );
      }
    }
  }

  /* 13 · E-EXT: la extensión del adaptador (modo cero-config y comandos del host) */
  {
    const extEntries = Array.isArray(pi.extensions) ? pi.extensions : [];
    if (extEntries.length === 0) {
      add(
        "E-EXT",
        "error",
        "package.json#pi.extensions",
        "el paquete no declara `pi.extensions`: el adaptador no se cargaría en el host"
      );
    }
    const extFiles = [];
    for (const entry of extEntries) {
      for (const f of expandFileGlob(root, entry)) extFiles.push(f);
    }
    const extSources = extFiles.map((f) => readFileSync(f, "utf8"));

    // El modo cero-config exige que alguna extensión sepa descubrir recursos.
    const declaresDiscover = (s) => /["']resources_discover["']/.test(s);
    if (extFiles.length > 0 && !extSources.some(declaresDiscover)) {
      add(
        "E-EXT",
        "error",
        "package.json#pi.extensions",
        "ninguna extensión implementa `resources_discover`: el modo cero-config no podría aportar los recursos"
      );
    }

    // Los comandos que declara el adaptador deben registrarse en la extensión.
    const adaptersRoot = join(root, "adapters");
    if (existsSync(adaptersRoot)) {
      for (const af of listFiles(adaptersRoot).filter((f) => f.endsWith("adapter.json"))) {
        const res = readJsonFile(af);
        if (!res.ok) continue;
        const commands = Array.isArray(res.data?.commands) ? res.data.commands : [];
        for (const cmd of commands) {
          const registered = extSources.some(
            (s) => s.includes(`registerCommand("${cmd}"`) || s.includes(`registerCommand('${cmd}'`)
          );
          if (!registered) {
            add(
              "E-EXT",
              "error",
              toPosix(relative(root, af)),
              `el comando "${cmd}" no se registra en ninguna extensión del paquete`
            );
          }
        }
      }
      // Toda extensión presente en disco debe estar cubierta por `pi.extensions`.
      for (const f of listFiles(adaptersRoot)) {
        if (!f.endsWith(".ts") && !f.endsWith(".js") && !f.endsWith(".mjs")) continue;
        if (!toPosix(relative(root, f)).includes("/extensions/")) continue;
        const rel = toPosix(relative(root, f));
        if (!extFiles.some((e) => toPosix(relative(root, e)) === rel)) {
          add(
            "E-EXT",
            "warning",
            rel,
            "la extensión existe en disco pero no está cubierta por `pi.extensions`: no se cargará"
          );
        }
      }
    }
  }

  /* opcional · colisiones con el entorno global de Pi (E-SHADOW) */
  if (opts.env) {
    const home = process.env.HOME ?? "";
    // Superficies reales de descubrimiento global en Pi (verificadas en la auditoría):
    //   skills  -> ~/.pi/agent/skills, ~/.agents/skills, ~/.claude/skills
    //   prompts -> ~/.pi/agent/prompts
    //   agents  -> ~/.pi/agent/agents
    const surfaces = [
      { kind: "skill", dir: join(home, ".pi", "agent", "skills"), label: "~/.pi/agent/skills" },
      { kind: "skill", dir: join(home, ".agents", "skills"), label: "~/.agents/skills" },
      { kind: "skill", dir: join(home, ".claude", "skills"), label: "~/.claude/skills" },
      { kind: "prompt", dir: join(home, ".pi", "agent", "prompts"), label: "~/.pi/agent/prompts" },
      { kind: "agent", dir: join(home, ".pi", "agent", "agents"), label: "~/.pi/agent/agents" },
    ];
    const globalNames = new Map();
    for (const surface of surfaces) {
      if (!existsSync(surface.dir)) continue;
      for (const dirent of readdirSync(surface.dir, { withFileTypes: true })) {
        if (surface.kind === "skill") {
          if (!dirent.isDirectory()) continue;
          const fmFile = join(surface.dir, dirent.name, "SKILL.md");
          if (!existsSync(fmFile)) continue;
          const fm = parseFrontmatter(readFileSync(fmFile, "utf8"));
          const name = fm.ok ? fm.data?.name : dirent.name;
          if (typeof name === "string") globalNames.set(name, `${surface.label}/${dirent.name}`);
        } else {
          if (!dirent.isFile() || !dirent.name.endsWith(".md")) continue;
          globalNames.set(dirent.name.replace(/\.md$/, ""), `${surface.label}/${dirent.name}`);
        }
      }
    }
    for (const entry of caps) {
      const name = entry.frontmatter?.name ?? entry.expectedName;
      if (typeof name !== "string") continue;
      if (globalNames.has(name)) {
        add(
          "E-SHADOW",
          "warning",
          `MANIFEST.json#${entry.type}[${entry.idx}].id`,
          `"${name}" ya existe en el entorno global (${globalNames.get(name)}) y lo eclipsaría: un recurso de paquete pierde contra uno de usuario`
        );
      }
    }

    /* E-SHADOW · doble registro del propio framework en el entorno global */
    const globalSettings = join(home, ".pi", "agent", "settings.json");
    if (existsSync(globalSettings)) {
      let settings = null;
      try {
        settings = JSON.parse(readFileSync(globalSettings, "utf8"));
      } catch {
        settings = null;
      }
      const globalPackages = Array.isArray(settings?.packages) ? settings.packages : [];
      const globalDir = join(home, ".pi", "agent");
      for (const source of globalPackages) {
        if (typeof source !== "string") continue;
        const candidates = [];
        const cleaned = source.replace(/^file:\/\//, "");
        if (isAbsolute(cleaned)) candidates.push(cleaned);
        else candidates.push(resolve(globalDir, cleaned));
        if (candidates.some((c) => c === resolve(root))) {
          add(
            "E-SHADOW",
            "warning",
            globalSettings,
            `este framework ya está registrado globalmente ("${source}"): si un proyecto lo vuelve a declarar, sus capacidades aparecerán duplicadas`
          );
        }
      }
    }
  }

  return { findings, manifest, pkg, host: { source: contract.source, version: contract.version, root: contract.root, reason: contract.reason } };
}

/* ─────────────────────────── salida ─────────────────────────── */

function report(findings, opts, host = null) {
  const errors = findings.filter((f) => f.severity === "error");
  const warnings = findings.filter((f) => f.severity === "warning");
  const infos = findings.filter((f) => f.severity === "info");
  if (opts.json) {
    process.stdout.write(
      JSON.stringify(
        {
          root: opts.root,
          schemas: opts.schemas,
          host,
          ok: errors.length === 0,
          errors: errors.length,
          warnings: warnings.length,
          findings,
        },
        null,
        2
      ) + "\n"
    );
    return errors.length === 0 ? 0 : 1;
  }
  const lines = [];
  lines.push("fooday-agent-framework · verify v0.1");
  lines.push(`root:    ${opts.root}`);
  lines.push(`schemas: ${opts.schemas}`);
  if (host) lines.push(`host:    ${host.reason}`);
  lines.push("");
  if (findings.length === 0) {
    lines.push("✔ sin hallazgos: el repositorio es consistente.");
  } else {
    for (const f of findings) {
      const sev = f.severity === "error" ? "ERROR  " : f.severity === "info" ? "INFO   " : "AVISO  ";
      lines.push(`${sev}${f.code.padEnd(13)}${f.path}`);
      lines.push(`       ${f.message}`);
    }
    lines.push("");
  }
  lines.push(`${errors.length} error(es), ${warnings.length} aviso(s), ${infos.length} info`);
  process.stdout.write(lines.join("\n") + "\n");
  return errors.length === 0 ? 0 : 1;
}

/* ─────────────────────────── main ─────────────────────────── */

let opts;
try {
  opts = parseArgs(process.argv.slice(2));
} catch (e) {
  process.stderr.write(`verify: ${e.message}\n\n${usage()}\n`);
  process.exit(2);
}

const { findings, host } = await run(opts);
process.exit(report(findings, opts, host));
