/**
 * Contrato de los agentes declarados en MANIFEST.json — prueba AISLADA.
 *
 * Esta prueba NO depende de la extensión global `pi-subagents` ni de ningún
 * modelo: implementa localmente el contrato documentado de pi-subagents
 * 0.90.0 y lo aplica a los ficheros del repositorio.
 *
 * Réplica local de la regla de descubrimiento (fuente:
 * pi-subagents/src/agents/agents.js — `DISCOVERY_PRUNED_DIR_NAMES` l.1655,
 * `shouldPruneDiscoveryDir` l.1659, `isLegacyAgentSkillPath` l.1795,
 * filtro de ficheros l.1788):
 *
 *   - se recorren en profundidad las carpetas declaradas en `agents[]`;
 *   - se poda cualquier carpeta llamada .git, node_modules, .pi o sync-backups;
 *   - se poda cualquier carpeta que contenga un `.git` (raíz de proyecto);
 *   - se poda cualquier carpeta que contenga `.pi` o `.agents` (proyecto anidado);
 *   - solo se aceptan ficheros `*.md`, excluyendo `*.chain.md`;
 *   - se excluyen las rutas del tipo `.agents/skills/...` (ficheros legacy).
 *
 * El árbol de prueba se construye en un directorio temporal porque git no
 * puede versionar directorios `.git` (y `.pi/` está en .gitignore).
 *
 *   node --test tests/agent-contract.test.mjs
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join, dirname, relative, basename, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { candidateHostRoots } from "../tooling/host-contract.mjs";
import { parseFrontmatter } from "../tooling/frontmatter.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");
const AGENTS_DIR = join(REPO, "capabilities", "agents");
const MANIFEST = JSON.parse(readFileSync(join(REPO, "MANIFEST.json"), "utf8"));

/* ─────────────────── campos admitidos por pi-subagents ─────────────────── */

/** Copia literal de pi-subagents/src/agents/agent-serializer.js (KNOWN_FIELDS, l.3-47). */
const KNOWN_FIELDS = new Set([
  "name",
  "package",
  "description",
  "advertise",
  "alias",
  "aliases",
  "tools",
  "excludeTools",
  "allowNestedSubagents",
  "allowedAgents",
  "model",
  "fast",
  "thinking",
  "systemPromptMode",
  "inheritProjectContext",
  "inheritGlobalContext",
  "inheritSkills",
  "defaultContext",
  "async",
  "timeoutMs",
  "toolTimeoutMs",
  "acceptance",
  "acceptanceRole",
  "skill",
  "skills",
  "skillPath",
  "extensions",
  "subagentOnlyExtensions",
  "mutationTools",
  "machine",
  "launcher",
  "output",
  "outputMode",
  "outputSchema",
  "defaultReads",
  "defaultProgress",
  "interactive",
  "maxSubagentDepth",
  "toolBudget",
  "permission",
  "permissions",
  "memory",
  "runner",
]);

/**
 * Registro de herramientas integradas de Pi Coding Agent 1.x.
 * Verificado contra el bundle instalado: dist/**.js → `name: "bash|edit|find|grep|ls|read|write"`.
 * Pi no tiene herramienta `glob` (usa `find`).
 */
/**
 * Herramientas que el host puede resolver: las integradas de Pi y las que aporta la
 * extensión pi-subagents (`contact_supervisor`, el canal de consulta al padre).
 */
const PI_BUILTIN_TOOLS = new Set([
  "read",
  "write",
  "edit",
  "bash",
  "grep",
  "find",
  "ls",
  "contact_supervisor",
]);
const MUTATING_TOOLS = ["write", "edit", "bash"];

/* ───────────────────────── regla de descubrimiento ───────────────────────── */

const PRUNED_DIR_NAMES = new Set([".git", "node_modules", ".pi", "sync-backups"]);

function isNestedProjectRoot(dir) {
  return existsSync(join(dir, ".pi")) || existsSync(join(dir, ".agents"));
}

function shouldPruneDir(rootDir, dir, dirName) {
  if (PRUNED_DIR_NAMES.has(dirName)) return true;
  if (existsSync(join(dir, ".git"))) return true;
  return resolve(dir) !== resolve(rootDir) && isNestedProjectRoot(dir);
}

function isLegacyAgentSkillPath(rootDir, filePath) {
  const parts = relative(rootDir, filePath).split(sep).map((p) => p.toLowerCase());
  if (basename(rootDir).toLowerCase() === ".agents") parts.unshift(".agents");
  return parts.some((part, index) => part === ".agents" && parts[index + 1] === "skills");
}

/** Réplica local de `listAgentDefinitionFiles` de pi-subagents. */
export function discoverAgentFiles(rootDir) {
  const found = [];
  const visit = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const filePath = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!shouldPruneDir(rootDir, filePath, entry.name)) visit(filePath);
        continue;
      }
      if (
        entry.isFile() &&
        entry.name.endsWith(".md") &&
        !entry.name.endsWith(".chain.md") &&
        !isLegacyAgentSkillPath(rootDir, filePath)
      ) {
        found.push(filePath);
      }
    }
  };
  visit(rootDir);
  return found.sort();
}

/* ───────────────────────────── árbol de prueba ───────────────────────────── */

const TMP_ROOT = process.env.TMPDIR || (process.env.PREFIX ? join(process.env.PREFIX, "tmp") : "/tmp");
if (!existsSync(TMP_ROOT)) mkdirSync(TMP_ROOT, { recursive: true });

function buildDiscoveryTree() {
  const base = join(TMP_ROOT, `fooday-discovery-${process.pid}-${Math.random().toString(36).slice(2)}`);
  const root = join(base, "root");
  const write = (rel, content = "x\n") => {
    const file = join(root, rel);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  };
  write("a.md");
  write("b.chain.md");
  write(".git/h.md");
  write(".agents/other.md");
  write(".agents/skills/d.md");
  write("work/c.md");
  write("work/node_modules/e.md");
  write("work/sync-backups/f.md");
  write("project/i.md");
  write("project/.git/HEAD");
  write("pi-project/j.md");
  write("pi-project/.pi/config.json");
  return { base, root };
}

/* ──────────────────────────────── las pruebas ──────────────────────────────── */

describe("regla de descubrimiento (réplica local)", () => {
  test("encuentra solo los ficheros .md válidos", () => {
    const { base, root } = buildDiscoveryTree();
    try {
      const rel = discoverAgentFiles(root).map((f) => relative(root, f).split(sep).join("/"));
      assert.deepEqual(rel, [".agents/other.md", "a.md", "work/c.md"]);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });

  test("excluye .chain.md, .agents/skills, node_modules, sync-backups, .pi y raíces anidadas", () => {
    const { base, root } = buildDiscoveryTree();
    try {
      const rel = discoverAgentFiles(root).map((f) => relative(root, f).split(sep).join("/"));
      for (const excluded of [
        "b.chain.md",
        ".agents/skills/d.md",
        "work/node_modules/e.md",
        "work/sync-backups/f.md",
        ".git/h.md",
        "project/i.md",
        "pi-project/j.md",
      ]) {
        assert.ok(!rel.includes(excluded), `no debería descubrirse ${excluded}`);
      }
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });
});

describe("contrato de los agentes declarados", () => {
  for (const cap of MANIFEST.capabilities.agents) {
    describe(`contrato de ${cap.id}`, () => {
      const agentFile = join(REPO, cap.path);
      const fm = parseFrontmatter(readFileSync(agentFile, "utf8"));
      const agent = fm.ok ? fm.data : {};

      test("el frontmatter es válido y tiene los campos obligatorios", () => {
        assert.ok(fm.ok, fm.error);
        assert.equal(typeof agent.name, "string");
        assert.ok(agent.name.length > 0);
        assert.ok(agent.description.length > 0);
      });

      test("name coincide con el fichero y con el id del manifiesto", () => {
        const declared = MANIFEST.capabilities.agents.map((a) => a.id);
        assert.ok(declared.includes(agent.name), `el manifiesto no declara ${agent.name}`);
        assert.equal(basename(agentFile, ".md"), agent.name);
        assert.equal(cap.id, agent.name);
      });

      test("solo usa campos que pi-subagents reconoce", () => {
        const unknown = Object.keys(agent).filter((key) => !KNOWN_FIELDS.has(key));
        assert.deepEqual(unknown, [], `campos no soportados por pi-subagents: ${unknown.join(", ")}`);
      });

      test("aceptación coherente con el modo de solo lectura", () => {
        assert.ok(["read-only", "writer"].includes(agent.acceptanceRole));
        const excluded = new Set(
          String(agent.excludeTools ?? "")
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean)
        );
        const declared = new Set(
          String(agent.tools ?? "")
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean)
        );
        const overlap = [...declared].filter((t) => excluded.has(t));
        assert.deepEqual(overlap, [], `herramienta a la vez permitida y excluida: ${overlap.join(", ")}`);
        if (agent.acceptanceRole === "read-only") {
          for (const tool of MUTATING_TOOLS) {
            assert.ok(excluded.has(tool), `un agente de solo lectura debe excluir "${tool}"`);
          }
        }
      });

      test("las herramientas existen en el registro de Pi (minúsculas, sin inventos)", () => {
        const declared = String(agent.tools ?? "")
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean);
        const excluded = String(agent.excludeTools ?? "")
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean);
        for (const tool of [...declared, ...excluded]) {
          assert.ok(
            PI_BUILTIN_TOOLS.has(tool),
            `"${tool}" no es una herramienta de Pi (válidas: ${[...PI_BUILTIN_TOOLS].join(", ")})`
          );
        }
        assert.ok(declared.length > 0, "el agente debe declarar al menos una herramienta de lectura");
      });

      test("los límites numéricos están dentro del rango admitido", () => {
        assert.ok(Number.isInteger(agent.timeoutMs) && agent.timeoutMs >= 1000 && agent.timeoutMs <= 3600000);
        assert.ok(
          Number.isInteger(agent.maxSubagentDepth) && agent.maxSubagentDepth >= 0 && agent.maxSubagentDepth <= 5
        );
      });

      test("el agente es descubrible por la regla de pi-subagents", () => {
        const discovered = discoverAgentFiles(AGENTS_DIR).map((f) => resolve(f));
        assert.ok(discovered.includes(resolve(agentFile)), "el agente no aparece en el descubrimiento");
      });

      test("no hay eclipse en el entorno global de Pi", () => {
        const home = process.env.HOME ?? "";
        const clashes = [
          join(home, ".pi", "agent", "agents", `${agent.name}.md`),
          join(home, ".agents", "skills", agent.name),
          join(home, ".claude", "skills", agent.name),
          join(home, ".pi", "agent", "skills", agent.name),
        ];
        for (const clash of clashes) {
          assert.ok(!existsSync(clash), `existe un recurso global que eclipsaría al agente: ${clash}`);
        }
      });
    });
  }

  test("el descubrimiento y el manifiesto cubren exactamente los mismos agentes", () => {
    const discovered = discoverAgentFiles(AGENTS_DIR).map((f) => relative(REPO, f).split(sep).join("/")).sort();
    const declared = MANIFEST.capabilities.agents.map((a) => a.path).sort();
    assert.deepEqual(discovered, declared);
  });
});

describe("deriva respecto a pi-subagents (opcional)", () => {
  // Se busca una copia local por el mismo orden que usa el verificador:
  // PI_SUBAGENTS_PATH → ~/.pi/agent/npm/node_modules/pi-subagents → ./node_modules/pi-subagents
  const pkg =
    candidateHostRoots().find((root) => existsSync(join(root, "src", "agents", "agents.js"))) ?? null;
  test(
    "los campos y las reglas que codificamos siguen existiendo en upstream",
    { skip: pkg ? false : "no hay copia local de pi-subagents (PI_SUBAGENTS_PATH o ~/.pi/agent/npm/...) para activarlo" },
    () => {
      assert.ok(existsSync(pkg), `la copia de pi-subagents no existe: ${pkg}`);
      const serializer = readFileSync(join(pkg, "src", "agents", "agent-serializer.js"), "utf8");
      const agents = readFileSync(join(pkg, "src", "agents", "agents.js"), "utf8");
      for (const cap of MANIFEST.capabilities.agents) {
        const fm = parseFrontmatter(readFileSync(join(REPO, cap.path), "utf8")).data;
        for (const field of Object.keys(fm)) {
          assert.ok(serializer.includes(`"${field}"`), `pi-subagents ya no declara el campo "${field}"`);
        }
      }
      for (const marker of ["node_modules", "sync-backups", ".chain.md", "skills"]) {
        assert.ok(agents.includes(marker), `la regla de descubrimiento "${marker}" ya no está en upstream`);
      }
    }
  );
});
