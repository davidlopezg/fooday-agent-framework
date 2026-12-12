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
