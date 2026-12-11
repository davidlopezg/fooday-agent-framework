/**
 * Mutaciones de prueba para el verificador.
 *
 * Cada mutación parte del fixture válido (tests/fixtures/valid), provoca un
 * error deliberado y declara el código que el verificador debe detectar.
 *
 * La mutación se aplica SIEMPRE sobre una copia temporal del fixture: el
 * fixture original no se toca nunca.
 */

import { readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";

const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
const writeJson = (p, v) => writeFileSync(p, JSON.stringify(v, null, 2) + "\n");
const readText = (p) => readFileSync(p, "utf8");
const writeText = (p, t) => writeFileSync(p, t);

const pManifest = (root) => join(root, "MANIFEST.json");
const pSkill = (root) => join(root, "capabilities/skills/fooday-fixture-skill/SKILL.md");
const pAgent = (root) => join(root, "capabilities/agents/fooday-fixture-agent.md");
const pPrompt = (root) => join(root, "capabilities/prompts/fooday-fixture-prompt.md");
const pAdapter = (root) => join(root, "adapters/pi/adapter.json");

export const MUTATIONS = [
  {
    id: "E-SCHEMA/manifest-sin-version",
    description: "MANIFEST.json sin el campo obligatorio 'version'",
    expect: { code: "E-SCHEMA", severity: "error" },
    mutate(root) {
      const m = readJson(pManifest(root));
      delete m.version;
      writeJson(pManifest(root), m);
    },
  },
  {
    id: "E-SCHEMA/frontmatter-sin-cerrar",
    description: "frontmatter de la skill sin el cierre '---'",
    expect: { code: "E-SCHEMA", severity: "error" },
    mutate(root) {
      const text = readText(pSkill(root));
      writeText(pSkill(root), text.replace(/^---\r?\n/, ""));
    },
  },
  {
    id: "E-SCHEMA/tipo-incorrecto",
    description: "description de la skill como número en vez de texto",
    expect: { code: "E-SCHEMA", severity: "error" },
    mutate(root) {
      const text = readText(pSkill(root));
      writeText(pSkill(root), text.replace(/^description: .*$/m, "description: 123"));
    },
  },
  {
    id: "E-PATH/ruta-inexistente",
    description: "el manifest apunta a una ruta que no existe en disco",
    expect: { code: "E-PATH", severity: "error" },
    mutate(root) {
      const m = readJson(pManifest(root));
      m.capabilities.skills[0].path = "capabilities/skills/fooday-no-existe";
      writeJson(pManifest(root), m);
    },
  },
  {
    id: "E-PATH/skill-apunta-a-fichero",
    description: "una skill apunta a un .md en vez de a un directorio",
    expect: { code: "E-PATH", severity: "error" },
    mutate(root) {
      const m = readJson(pManifest(root));
      m.capabilities.skills[0].path = "capabilities/prompts/fooday-fixture-prompt.md";
      writeJson(pManifest(root), m);
    },
  },
  {
    id: "E-PATH/skill-sin-skill-md",
    description: "el directorio de la skill no contiene SKILL.md",
    expect: { code: "E-PATH", severity: "error" },
    mutate(root) {
      const dir = join(root, "capabilities/skills/fooday-fixture-skill");
      writeText(join(dir, "INDEX.md"), readText(pSkill(root)));
      rmSync(pSkill(root));
    },
  },
  {
    id: "E-NAME/nombre-sin-prefijo",
    description: "el name del frontmatter no lleva el prefijo 'fooday-'",
    expect: { code: "E-NAME", severity: "error" },
    mutate(root) {
      const text = readText(pSkill(root));
      writeText(pSkill(root), text.replace(/^name: .*$/m, "name: fixture-skill"));
    },
  },
  {
    id: "E-NAME/id-sin-prefijo",
    description: "el id del manifest no lleva el prefijo 'fooday-'",
    expect: { code: "E-NAME", severity: "error" },
    mutate(root) {
      const m = readJson(pManifest(root));
      m.capabilities.skills[0].id = "fixture-skill";
      writeJson(pManifest(root), m);
    },
  },
  {
    id: "E-DUP/id-distinto-del-nombre",
    description: "el id del manifest no coincide con el name del frontmatter",
    expect: { code: "E-DUP", severity: "error" },
    mutate(root) {
      const m = readJson(pManifest(root));
      m.capabilities.skills[0].id = "fooday-otro-skill";
      writeJson(pManifest(root), m);
    },
  },
  {
    id: "E-DUP/id-duplicado",
    description: "dos capabilities declaran el mismo id",
    expect: { code: "E-DUP", severity: "error" },
    mutate(root) {
      const m = readJson(pManifest(root));
      m.capabilities.prompts[0].id = m.capabilities.skills[0].id;
      writeJson(pManifest(root), m);
    },
  },
  {
    id: "E-DEP/require-inexistente",
    description: "requires[] apunta a un id que no existe",
    expect: { code: "E-DEP", severity: "error" },
    mutate(root) {
      const m = readJson(pManifest(root));
      m.capabilities.skills[0].requires = ["fooday-no-existe"];
      writeJson(pManifest(root), m);
    },
  },
  {
    id: "E-DEP/ciclo",
    description: "dependencia circular entre la skill y el agente",
    expect: { code: "E-DEP", severity: "error" },
    mutate(root) {
      const m = readJson(pManifest(root));
      m.capabilities.skills[0].requires = ["fooday-fixture-agent"];
      m.capabilities.agents[0].requires = ["fooday-fixture-skill"];
      writeJson(pManifest(root), m);
    },
  },
  {
    id: "E-COVERAGE/capacidad-no-declarada",
    description: "una capacidad presente en disco no está en MANIFEST.json",
    expect: { code: "E-COVERAGE", severity: "error" },
    mutate(root) {
      const m = readJson(pManifest(root));
      m.capabilities.prompts = [];
      writeJson(pManifest(root), m);
    },
  },
  {
    id: "E-COVERAGE/recurso-sobrante",
    description: "un prompt nuevo en disco no declarado en MANIFEST.json",
    expect: { code: "E-COVERAGE", severity: "error" },
    mutate(root) {
      writeText(
        join(root, "capabilities/prompts/fooday-extra-prompt.md"),
        "---\ndescription: Prompt sobrante.\n---\n\n$ARGUMENTS\n"
      );
    },
  },
  {
    id: "W-ORPHAN/capacidad-en-disco-sin-manifest",
    description: "una skill en disco sin entrada en MANIFEST.json",
    expect: { code: "W-ORPHAN", severity: "warning" },
    mutate(root) {
      const dir = join(root, "capabilities/skills/fooday-huerfana");
      mkdirSync(dir, { recursive: true });
      writeText(
        join(dir, "SKILL.md"),
        "---\nname: fooday-huerfana\ndescription: Skill no declarada en el manifest.\n---\n\nHuerfana.\n"
      );
    },
  },
  {
    id: "E-ADAPTER/contratos-distintos",
    description: "dos adapters exponen el mismo id con contratos incompatibles",
    expect: { code: "E-ADAPTER", severity: "error" },
    mutate(root) {
      mkdirSync(join(root, "adapters/otro"), { recursive: true });
      writeJson(join(root, "adapters/otro/adapter.json"), {
        host: "otro",
        hostVersion: ">=1.0.0",
        contract: { skills: "otro-skills/v1" },
        exposes: ["fooday-fixture-skill"],
      });
    },
  },
  {
    id: "E-ADAPTER/dependencia-no-servible",
    description: "una capability requiere otra que ningún adapter expone",
    expect: { code: "E-ADAPTER", severity: "error" },
    mutate(root) {
      const m = readJson(pManifest(root));
      m.capabilities.skills[0].requires = ["fooday-fixture-prompt"];
      writeJson(pManifest(root), m);
      const a = readJson(pAdapter(root));
      a.exposes = a.exposes.filter((id) => id !== "fooday-fixture-prompt");
      writeJson(pAdapter(root), a);
    },
  },
  {
    id: "E-UNEXPOSED/capacidad-no-expuesta",
    description: "una capability que ningún adapter expone",
    expect: { code: "E-UNEXPOSED", severity: "warning" },
    mutate(root) {
      const a = readJson(pAdapter(root));
      a.exposes = a.exposes.filter((id) => id !== "fooday-fixture-prompt");
      writeJson(pAdapter(root), a);
    },
  },
  {
    id: "E-HOST/array-en-linea",
    description: "tools declarado como array YAML en línea, que el host no interpreta",
    expect: { code: "E-HOST", severity: "error" },
    mutate(root) {
      const text = readText(pAgent(root));
      writeText(pAgent(root), text.replace(/^tools: .*$/m, "tools: [Read, Grep, Glob]"));
    },
  },
  {
    id: "E-ADAPTER-VER/host-incompatible",
    description: "hostVersion del adapter que el host no satisface",
    expect: { code: "E-ADAPTER-VER", severity: "error" },
    hostVersion: "1.9.0",
    mutate(root) {
      const a = readJson(pAdapter(root));
      a.hostVersion = ">=99.0.0";
      writeJson(pAdapter(root), a);
    },
  },
  {
    id: "E-SHADOW/colision-con-el-entorno",
    description: "una capability existe también en ~/.pi/agent (entorno global)",
    expect: { code: "E-SHADOW", severity: "warning" },
    env: true,
    mutate(root, { home }) {
      const dir = join(home, ".pi", "agent", "skills", "fooday-fixture-skill");
      mkdirSync(dir, { recursive: true });
      writeText(
        join(dir, "SKILL.md"),
        "---\nname: fooday-fixture-skill\ndescription: Skill global que hace sombra.\n---\n\nGlobal.\n"
      );
    },
  },
  {
    id: "E-SHADOW/doble-registro-global",
    description: "el framework ya está registrado en el settings.json global",
    expect: { code: "E-SHADOW", severity: "warning" },
    env: true,
    mutate(root, { home }) {
      const dir = join(home, ".pi", "agent");
      mkdirSync(dir, { recursive: true });
      writeJson(join(dir, "settings.json"), { packages: [root] });
    },
  },
  {
    id: "E-SHADOW/doble-presencia-interna",
    description: "el mismo prompt está cubierto por dos patrones de package.json",
    expect: { code: "E-SHADOW", severity: "warning" },
    mutate(root) {
      const pkg = readJson(join(root, "package.json"));
      pkg.pi.prompts.push("./capabilities/prompts/fooday-*.md");
      writeJson(join(root, "package.json"), pkg);
    },
  },
  {
    id: "E-PACKAGE/sin-files",
    description: "package.json no declara `files`: la distribución no sería determinista",
    expect: { code: "E-PACKAGE", severity: "error" },
    mutate(root) {
      const pkg = readJson(join(root, "package.json"));
      delete pkg.files;
      writeJson(join(root, "package.json"), pkg);
    },
  },
  {
    id: "E-PACKAGE/files-incompleto",
    description: "`files` no cubre las capacidades: el tarball las dejaría fuera",
    expect: { code: "E-PACKAGE", severity: "error" },
    mutate(root) {
      const pkg = readJson(join(root, "package.json"));
      pkg.files = pkg.files.filter((f) => f !== "capabilities");
      writeJson(join(root, "package.json"), pkg);
    },
  },
  {
    id: "E-EXT/sin-extensions",
    description: "package.json no declara `pi.extensions`: la extensión no se cargaría",
    expect: { code: "E-EXT", severity: "error" },
    mutate(root) {
      const pkg = readJson(join(root, "package.json"));
      delete pkg.pi.extensions;
      writeJson(join(root, "package.json"), pkg);
    },
  },
  {
    id: "E-EXT/sin-resources-discover",
    description: "ninguna extensión implementa `resources_discover`: no hay modo cero-config",
    expect: { code: "E-EXT", severity: "error" },
    mutate(root) {
      const file = join(root, "adapters/pi/extensions/fooday-fixture.ts");
      writeText(file, readText(file).replace("resources_discover", "recursos_descubiertos"));
    },
  },
  {
    id: "E-EXT/comando-no-registrado",
    description: "el adaptador declara un comando que ninguna extensión registra",
    expect: { code: "E-EXT", severity: "error" },
    mutate(root) {
      const adapter = readJson(pAdapter(root));
      adapter.commands = ["fooday-fixture-inexistente"];
      writeJson(pAdapter(root), adapter);
    },
  },
  {
    id: "E-HOST/acceptance-en-prosa",
    description: "`acceptance` se declara como prosa: pi-subagents descarta el agente al descubrirlo",
    expect: { code: "E-HOST", severity: "error" },
    mutate(root) {
      const text = readText(pAgent(root));
      writeText(
        pAgent(root),
        text.replace(
          /acceptance:\n(?:  .*\n)+/,
          "acceptance: >-\n  Devuelve un resumen fijo del archivo solicitado.\n"
        )
      );
    },
  },
  {
    id: "E-HOST/acceptance-nivel-invalido",
    description: "`acceptance` declara un nivel que pi-subagents no reconoce",
    expect: { code: "E-HOST", severity: "error" },
    mutate(root) {
      const text = readText(pAgent(root));
      writeText(pAgent(root), text.replace("level: attested", "level: reviewed"));
    },
  },
  {
    id: "E-HOST/model-no-resoluble",
    description: "el agente declara un modelo que el host no puede resolver (`model: default` aborta la ejecución)",
    expect: { code: "E-HOST", severity: "error" },
    mutate(root) {
      const text = readText(pAgent(root));
      writeText(pAgent(root), text.replace("tools: Read, Grep, Glob", "tools: Read, Grep, Glob\nmodel: default"));
    },
  },
  {
    id: "W-HOST/solo-lectura-con-nivel-checked",
    description: "un agente de solo lectura declara un nivel que presupone cambios en el código",
    expect: { code: "W-HOST", severity: "warning" },
    mutate(root) {
      const text = readText(pAgent(root));
      writeText(pAgent(root), text.replace("level: attested", "level: checked"));
    },
  },
];
