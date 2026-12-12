/**
 * fooday-agent-framework · tests · issue → brief → Pull Request.
 *
 * Comprueba la conversión determinista de una issue en un brief estructurado
 * (criterios de aceptación, resumen, restricciones), el nombre de la rama y
 * el cuerpo del Pull Request, incluido el vínculo con la issue y el filtro
 * de secretos.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { branchNameFor } from "../integrations/github/branches.mjs";
import { buildIssueBrief, briefToMarkdown, extractAcceptanceCriteria, slugify } from "../integrations/github/issues.mjs";
import { buildPrBody, buildPrTitle, extractChangedFiles } from "../integrations/github/pr.mjs";
import { containsSecret, looksLikeSecretFile, redactText } from "../integrations/github/redact.mjs";
import { sampleIssue } from "./github-fixture.mjs";

describe("lectura de issues", () => {
  it("extrae los criterios de aceptación de una lista de verificación", () => {
    const criteria = extractAcceptanceCriteria(
      "## Criterios\n- [ ] La issue arranca el flujo\n- [x] El PR referencia la issue\n-texto suelto",
    );
    assert.deepEqual(criteria, ["La issue arranca el flujo", "El PR referencia la issue"]);
  });

  it("extrae los criterios de una sección con viñetas", () => {
    const criteria = extractAcceptanceCriteria("Descripción\n\n## Criterios de aceptación\n- uno\n- dos\n\n## Notas\n- tres");
    assert.deepEqual(criteria, ["uno", "dos"]);
  });

  it("devuelve una lista vacía si no hay criterios", () => {
    assert.deepEqual(extractAcceptanceCriteria("Sólo texto"), []);
  });

  it("normaliza títulos a slugs sin acentos ni caracteres raros", () => {
    assert.equal(slugify("Añade el flujo de issues"), "anade-el-flujo-de-issues");
    assert.equal(slugify("¡Fix: crashes on /api?x=1!"), "fix-crashes-on-api-x-1");
    assert.equal(slugify("a".repeat(80)).length <= 48, true);
  });

  it("construye un brief estructurado con objetivo y restricciones", () => {
    const brief = buildIssueBrief({
      number: 42,
      title: "Añade el flujo de issues",
      body: "## Descripción\n\nNecesitamos convertir una issue en un PR.\n\n## Criterios de aceptación\n- [ ] La issue arranca el flujo\n- [ ] El PR referencia la issue",
      state: "OPEN",
      url: "https://github.com/owner/repo/issues/42",
      labels: ["enhancement"],
      comments: [{ author: "reviewer", body: "Empieza por el cliente", createdAt: null }],
    });
    assert.equal(brief.number, 42);
    assert.equal(brief.summary, "Necesitamos convertir una issue en un PR.");
    assert.equal(brief.acceptanceCriteria.length, 2);
    assert.match(brief.objective, /Implementar la issue #42/);
    assert.equal(brief.comments.length, 1);
    assert.equal(
      brief.constraints.some((c) => /No hagas commit, push ni merge/.test(c)),
      true,
      "el brief debe prohibir la publicación",
    );
    const markdown = briefToMarkdown(brief);
    assert.match(markdown, /# Issue #42/);
    assert.match(markdown, /## Criterios de aceptación/);
    assert.match(markdown, /reviewer/);
  });

  it("no filtra credenciales que vienen en el cuerpo de la issue", () => {
    const token = "ghp_ABCDEFGHIJKLMNOPQRSTUVWX";
    const brief = buildIssueBrief({
      number: 7,
      title: "Con token",
      body: `Usa el token ${token} para autenticar`,
      labels: [],
      comments: [],
    });
    assert.equal(brief.body.includes(token), false);
    assert.equal(containsSecret(brief.body), false);
  });
});

describe("nombre de rama", () => {
  it("elige feat, fix o refactor según las etiquetas", () => {
    assert.equal(branchNameFor({ issue: { number: 42, title: "Añade cosas", labels: ["enhancement"] } }), "feat/42-anade-cosas");
    assert.equal(branchNameFor({ issue: { number: 43, title: "Arregla el crash", labels: ["bug"] } }), "fix/43-arregla-el-crash");
    assert.equal(branchNameFor({ issue: { number: 44, title: "Limpia el código", labels: ["refactor"] } }), "refactor/44-limpia-el-codigo");
  });

  it("usa feat por defecto y nunca colisiona entre issues", () => {
    const a = branchNameFor({ issue: { number: 1, title: "Lo mismo", labels: [] } });
    const b = branchNameFor({ issue: { number: 2, title: "Lo mismo", labels: [] } });
    assert.equal(a, "feat/1-lo-mismo");
    assert.equal(b, "feat/2-lo-mismo");
    assert.notEqual(a, b);
  });
});

describe("cuerpo del Pull Request", () => {
  const brief = buildIssueBrief({
    number: 42,
    title: "Añade el flujo de issues",
    body: "## Descripción\n\nNecesitamos convertir una issue en un PR.\n\n## Criterios de aceptación\n- [ ] La issue arranca el flujo",
    state: "OPEN",
    url: "https://github.com/owner/repo/issues/42",
    labels: ["enhancement"],
    comments: [],
  });

  it("titula el Pull Request con el número de la issue", () => {
    assert.equal(buildPrTitle(brief), "feat: #42 Añade el flujo de issues");
  });

  it("incluye todas las secciones exigidas y el vínculo con la issue", () => {
    const body = buildPrBody({
      brief,
      plan: "## Pasos\n1. Leer la issue",
      changes: "## Cambios aplicados\n- src/feature.js: nuevo módulo\n\n## Verificación\n- PASS: node --test",
      review: "## Hallazgos\n- No hay hallazgos bloqueantes.",
      tests: { command: "npm test", ok: true, output: "2 passing" },
      limitations: ["Sin soporte offline"],
      risks: ["Riesgo bajo de regresión"],
    });
    for (const section of [
      "## Problema",
      "## Solución implementada",
      "## Archivos y módulos modificados",
      "## Pruebas ejecutadas",
      "## Criterios de aceptación",
      "## Limitaciones conocidas",
      "## Riesgos pendientes",
      "## Revisión",
    ]) {
      assert.ok(body.includes(section), `falta la sección ${section}`);
    }
    assert.match(body, /Closes #42/);
    assert.match(body, /Issue #42/);
    assert.match(body, /src\/feature\.js/);
    assert.match(body, /npm test/);
    assert.match(body, /pass/);
    assert.match(body, /Sin soporte offline/);
  });

  it("extrae las rutas modificadas del informe del constructor", () => {
    const files = extractChangedFiles("## Cambios aplicados\n- src/a.js: algo\n- lib/b.ts: otro\n- package.json: deps");
    assert.match(files, /src\/a\.js/);
    assert.match(files, /lib\/b\.ts/);
    assert.match(files, /package\.json/);
  });

  it("redacta secretos que se colaron en el cuerpo del Pull Request", () => {
    const token = "ghp_ABCDEFGHIJKLMNOPQRSTUVWX";
    const body = buildPrBody({
      brief,
      changes: `## Cambios aplicados\n- src/x.js: usa ${token}`,
      review: "",
    });
    assert.equal(body.includes(token), false);
    assert.match(body, /gh_\*\*\*/);
  });

  it("redacta cabeceras de autorización y contraseñas", () => {
    assert.equal(redactText("authorization: Bearer abcdef123456").includes("abcdef123456"), false);
    assert.equal(redactText("password = 'hunter2hunter2'").includes("hunter2hunter2"), false);
  });

  it("detecta los ficheros que no deben subirse al remoto", () => {
    for (const suspect of [
      ".env",
      ".env.local",
      "config/.env.production",
      ".envrc",
      "certs/server.pem",
      "certs/server.key",
      "id_rsa",
      "credentials.json",
      "config/secrets.yaml",
      ".netrc",
      ".npmrc",
    ]) {
      assert.equal(looksLikeSecretFile(suspect), true, `${suspect} debería señalarse`);
    }
    for (const innocent of [
      "src/feature.js",
      "README.md",
      "docs/guide.md",
      "src/env.js",
      "test/environment.test.mjs",
      "src/keys.js",
    ]) {
      assert.equal(looksLikeSecretFile(innocent), false, `${innocent} no debería señalarse`);
    }
  });
});
