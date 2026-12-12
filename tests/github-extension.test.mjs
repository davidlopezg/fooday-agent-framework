/**
 * fooday-agent-framework · tests · interfaz de la integración de GitHub.
 *
 * Comprueba la capa de interfaz (el comando `/fooday-issue` de Pi y la CLI)
 * sin tocar la red:
 *
 *  · el comando está registrado y declarado por el adaptador;
 *  · el paquete publica los ficheros que la extensión necesita;
 *  · la CLI analiza bien los argumentos y rechaza números inválidos;
 *  · ni la extensión ni la CLI fusionan, publican ni guardan credenciales;
 *  · la interfaz NO duplica la lógica: delega en `integrations/github/`.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";

import { parseArgs, parseIssueNumber } from "../integrations/github/cli.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.join(HERE, "..");
const read = (relative) => fs.readFileSync(path.join(REPO, relative), "utf8");
const readJson = (relative) => JSON.parse(read(relative));

const EXTENSION = "adapters/pi/extensions/fooday-issue.ts";

describe("interfaz · comando /fooday-issue", () => {
  it("la extensión existe y registra el comando", () => {
    const source = read(EXTENSION);
    assert.match(source, /registerCommand\("fooday-issue"/);
    assert.match(source, /fooday-issue/);
  });

  it("el adaptador declara el comando y el verificador lo encuentra", () => {
    const adapter = readJson("adapters/pi/adapter.json");
    assert.ok(adapter.commands.includes("fooday-issue"), "el adaptador debe declarar el comando");
    const sources = fs
      .readdirSync(path.join(REPO, "adapters/pi/extensions"))
      .map((file) => read(path.join("adapters/pi/extensions", file)));
    const registered = sources.some((source) => source.includes('registerCommand("fooday-issue"'));
    assert.equal(registered, true, "ninguna extensión registra el comando");
  });

  it("el paquete publica la integración y el ejecutable de la CLI", () => {
    const pkg = readJson("package.json");
    assert.ok(pkg.files.includes("integrations"), "el paquete debe publicar integrations/");
    assert.ok(
      pkg.pi.extensions.some((entry) => entry.includes("extensions/*.ts")),
      "el paquete debe cargar las extensiones",
    );
    const bin = pkg.bin?.["fooday-issue"];
    assert.ok(bin, "debe existir el ejecutable fooday-issue");
    const binPath = path.join(REPO, bin);
    assert.equal(fs.existsSync(binPath), true, "el ejecutable no existe");
    assert.match(read(bin), /^#!\/usr\/bin\/env node/, "el ejecutable necesita shebang");
  });

  it("la extensión delega en la integración y no reimplementa el flujo", () => {
    const source = read(EXTENSION);
    assert.match(source, /integrations\/github\/index\.mjs/, "debe cargar la integración");
    assert.match(source, /runIssue/, "debe llamar al orquestador");
    for (const prohibido of ["gh pr create", "git push", "gh pr merge", "gh api -X PUT"]) {
      assert.equal(source.includes(prohibido), false, `la extensión no debe ejecutar "${prohibido}"`);
    }
  });

  it("ni la extensión ni la CLI fusionan ni publican nada por su cuenta", () => {
    const sources = [
      read(EXTENSION),
      read("integrations/github/cli.mjs"),
      ...fs
        .readdirSync(path.join(REPO, "integrations/github"))
        .filter((file) => file.endsWith(".mjs"))
        .map((file) => read(path.join("integrations/github", file))),
    ];
    const prohibido = [/\bgh\s+pr\s+merge\b/, /\bgh\s+repo\s+merge\b/, /"merge"\s*:\s*true/, /mergePullRequest/];
    for (const source of sources) {
      for (const patron of prohibido) {
        assert.equal(patron.test(source), false, `aparece una operación de fusión: ${patron}`);
      }
    }
  });

  it("ninguna interfaz guarda ni imprime credenciales", () => {
    const sources = [read(EXTENSION), read("integrations/github/cli.mjs")];
    for (const source of sources) {
      assert.equal(/ghp_[A-Za-z0-9]{10,}/.test(source), false, "no debe aparecer un token de ejemplo");
      assert.equal(/process\.env\.GH_TOKEN\s*=/.test(source), false, "no debe escribir el token");
    }
  });
});

describe("interfaz · comando /fooday-issue-refine", () => {
  const REFINE_EXTENSION = "adapters/pi/extensions/fooday-issue-refine.ts";

  it("la extensión existe y registra el comando", () => {
    const source = read(REFINE_EXTENSION);
    assert.match(source, /registerCommand\("fooday-issue-refine"/);
    assert.match(source, /fooday-issue-refine/);
  });

  it("el adaptador declara el comando y el agente refinador", () => {
    const adapter = readJson("adapters/pi/adapter.json");
    assert.ok(adapter.commands.includes("fooday-issue-refine"), "el adaptador debe declarar el comando");
    assert.ok(adapter.exposes.includes("fooday-refinador"), "el adaptador debe exponer el agente refinador");

    const manifest = readJson("MANIFEST.json");
    const agent = manifest.capabilities.agents.find((entry) => entry.id === "fooday-refinador");
    assert.ok(agent, "el manifiesto debe declarar el agente refinador");
    assert.equal(fs.existsSync(path.join(REPO, agent.path)), true, "el archivo del agente debe existir");
  });

  it("la extensión delega en la integración y no reimplementa el refinamiento", () => {
    const source = read(REFINE_EXTENSION);
    assert.match(source, /integrations\/github\/index\.mjs/, "debe cargar la integración");
    assert.match(source, /refineIssue/, "debe llamar al refinamiento");
    assert.match(source, /applyRefinement/, "debe aplicar la propuesta aprobada");
    for (const prohibido of ["gh issue view", "gh issue edit", "gh pr create", "git push", "git worktree"]) {
      assert.equal(source.includes(prohibido), false, `la extensión no debe ejecutar "${prohibido}"`);
    }
  });

  it("la extensión pide aprobación humana antes de escribir en GitHub", () => {
    const source = read(REFINE_EXTENSION);
    assert.match(source, /confirm/, "debe pedir confirmación antes de actualizar la issue");
    assert.match(source, /applyRefinement/, "sólo después de la aprobación puede escribir");
    const ordenConfirm = source.indexOf("confirm");
    const ordenApply = source.indexOf("applyRefinement", ordenConfirm);
    assert.ok(ordenApply > ordenConfirm, "la confirmación debe ocurrir antes de la escritura");
  });

  it("los módulos de refinamiento no crean ramas, worktrees ni Pull Requests", () => {
    const dir = path.join(REPO, "integrations/github");
    const sources = fs
      .readdirSync(dir)
      .filter((file) => file.startsWith("refine") && file.endsWith(".mjs"))
      .map((file) => read(path.join("integrations/github", file)));
    for (const source of sources) {
      assert.equal(/exec\.run\(\s*"git"/.test(source), false, "el refinamiento no puede ejecutar git");
      assert.equal(/gh\s+pr\s+create/.test(source), false, "el refinamiento no puede crear Pull Requests");
      assert.equal(/from "\.\/worktrees\.mjs"/.test(source), false, "el refinamiento no puede usar worktrees");
      assert.equal(/ensureWorktree|worktreePathFor/.test(source), false, "el refinamiento no puede usar worktrees");
      assert.equal(/from "\.\/branches\.mjs"/.test(source), false, "el refinamiento no puede usar ramas");
      assert.equal(/ensureBranch|branchNameFor/.test(source), false, "el refinamiento no puede crear ramas");
      assert.equal(/fooday-(constructor|explorador|planificador|revisor)/.test(source), false, "el refinamiento no puede ejecutar agentes de implementación");
    }
  });

  it("la CLI ofrece el subcomando de refinamiento", () => {
    const source = read("integrations/github/cli.mjs");
    assert.match(source, /issue-refine/);
    assert.match(source, /refineIssue/);
    assert.match(source, /applyRefinement/);
  });
});

describe("interfaz · CLI", () => {
  it("analiza los argumentos del comando", () => {
    const simple = parseArgs("42");
    assert.deepEqual(simple.positional, ["42"]);
    assert.equal(simple.flags.json, undefined);

    const conFlags = parseArgs("42 --resume --skip-tests");
    assert.deepEqual(conFlags.positional, ["42"]);
    assert.equal(conFlags.flags.resume, true);
    assert.equal(conFlags.flags["skip-tests"], true);

    const conValor = parseArgs("issue 42 --repo-root=/tmp/repo");
    assert.equal(conValor.flags["repo-root"], "/tmp/repo");
  });

  it("acepta sólo números de issue válidos", () => {
    assert.equal(parseIssueNumber("42"), 42);
    assert.equal(parseIssueNumber(" 7 "), 7);
    assert.equal(parseIssueNumber("0"), null);
    assert.equal(parseIssueNumber("-3"), null);
    assert.equal(parseIssueNumber("abc"), null);
    assert.equal(parseIssueNumber(""), null);
    assert.equal(parseIssueNumber(undefined), null);
  });
});
