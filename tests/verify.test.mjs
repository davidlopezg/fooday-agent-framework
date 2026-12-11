/**
 * Pruebas del verificador fooday-agent-framework.
 *
 * Sin red, sin credenciales, sin tocar el entorno global de Pi: cada caso
 * trabaja sobre una copia temporal del fixture válido.
 *
 *   node --test tests/
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, mkdirSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { MUTATIONS } from "./mutations.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const VERIFY = join(REPO, "tooling", "verify.mjs");
const SCHEMAS = join(REPO, "schemas");
const FIXTURE = join(HERE, "fixtures", "valid");

const TMP_ROOT = process.env.TMPDIR || (process.env.PREFIX ? join(process.env.PREFIX, "tmp") : "/tmp");
if (!existsSync(TMP_ROOT)) mkdirSync(TMP_ROOT, { recursive: true });

function makeTmp() {
  return mkdtempSync(join(TMP_ROOT, "fooday-verify-"));
}

function runVerify({ root, home, hostVersion }) {
  const args = [VERIFY, "--root", root, "--schemas", SCHEMAS, "--json"];
  if (home) args.push("--env");
  if (hostVersion) args.push("--host-version", hostVersion);
  const res = spawnSync(process.execPath, args, {
    encoding: "utf8",
    env: { ...process.env, HOME: home ?? process.env.HOME },
  });
  let json = null;
  try {
    json = JSON.parse(res.stdout);
  } catch {
    json = { findings: [], parseError: res.stdout + res.stderr };
  }
  return { status: res.status, json, stderr: res.stderr };
}

/** Huella de un árbol de ficheros: rutas, tamaños y marcas de tiempo. */
function snapshot(root) {
  const out = [];
  const walk = (dir) => {
    const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name)
    );
    for (const e of entries) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else {
        const st = statSync(p);
        out.push(`${p}:${st.size}:${st.mtimeMs}`);
      }
    }
  };
  walk(root);
  return out;
}

describe("fooday-agent-framework · verify", () => {
  test("el repositorio real pasa la verificación", () => {
    const res = runVerify({ root: REPO });
    assert.equal(res.status, 0, `hallazgos: ${JSON.stringify(res.json?.findings, null, 2)}`);
    assert.deepEqual(res.json.findings, []);
  });

  test("el fixture válido pasa la verificación", () => {
    const res = runVerify({ root: FIXTURE });
    assert.equal(res.status, 0, `hallazgos: ${JSON.stringify(res.json?.findings, null, 2)}`);
    assert.deepEqual(res.json.findings, []);
  });

  for (const m of MUTATIONS) {
    test(`detecta ${m.id} — ${m.description}`, () => {
      const tmp = makeTmp();
      try {
        const root = join(tmp, "repo");
        cpSync(FIXTURE, root, { recursive: true });
        const home = m.env ? join(tmp, "home") : null;
        if (home) mkdirSync(home, { recursive: true });

        m.mutate(root, { home });

        const res = runVerify({ root, home, hostVersion: m.hostVersion });
        const found = res.json.findings.find(
          (f) => f.code === m.expect.code && f.severity === m.expect.severity
        );
        assert.ok(
          found,
          `se esperaba ${m.expect.code} (${m.expect.severity}); hallazgos: ${JSON.stringify(
            res.json.findings,
            null,
            2
          )}`
        );
        if (m.expect.severity === "error") {
          assert.equal(res.status, 1, "un error debe devolver exit code 1");
        }
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    });
  }

  test("el fixture original permanece intacto tras todas las mutaciones", () => {
    const res = runVerify({ root: FIXTURE });
    assert.equal(res.status, 0);
    assert.deepEqual(res.json.findings, []);
  });

  test("el verificador no modifica el repositorio que verifica", () => {
    const tmp = makeTmp();
    try {
      const root = join(tmp, "repo");
      cpSync(FIXTURE, root, { recursive: true });
      const before = snapshot(root);
      runVerify({ root });
      assert.deepEqual(snapshot(root), before);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
