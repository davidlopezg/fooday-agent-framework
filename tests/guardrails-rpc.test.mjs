/**
 * fooday-agent-framework · tests · guardarraíles · hijo real de Pi (RPC).
 *
 * Estas pruebas arrancan el binario REAL de Pi en modo RPC, con la extensión
 * de guardarraíles del framework cargada, y comprueban el efecto sobre el
 * canal `bash` del protocolo (el mismo canal que usa el usuario con
 * `!comando` y que un hijo hereda con `bash` entre sus herramientas).
 *
 * No se simula nada del lado del guardarraíl: el bloqueo (o su ausencia) lo
 * decide la extensión dentro del proceso hijo de verdad.
 *
 * Si no hay un binario de Pi disponible, las pruebas se saltan con un motivo
 * explícito.
 */

import assert from "node:assert/strict";
import { describe, it, before, after } from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const EXTENSION = path.join(REPO, "adapters", "pi", "extensions", "fooday-guardrails.ts");

/**
 * Localiza el binario de Pi.
 *
 * @returns {string|null}
 */
function localizarPi() {
  const candidatos = [
    process.env.FOODAY_PI_BIN,
    path.join(
      path.dirname(process.execPath),
      "..",
      "lib",
      "node_modules",
      "@earendil-works",
      "pi-coding-agent",
      "dist",
      "bundle",
      "cli.js",
    ),
  ].filter(Boolean);
  for (const candidato of candidatos) {
    if (fs.existsSync(candidato)) return candidato;
  }
  return null;
}

const PI_BIN = localizarPi();
const BINARIO = PI_BIN && PI_BIN.endsWith(".js") ? process.execPath : PI_BIN;
const ARGS_BASE = PI_BIN && PI_BIN.endsWith(".js") ? [PI_BIN] : [];

/** @type {string[]} */
const temporales = [];

/** Crea un directorio temporal y lo limpia al terminar. */
function temporal(prefijo) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefijo));
  temporales.push(dir);
  return dir;
}

after(() => {
  for (const dir of temporales) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      /* se ignora */
    }
  }
});

/**
 * Arranca un hijo real de Pi en modo RPC y ejecuta un comando `bash`.
 *
 * @param {{modo?: string, conExtension?: boolean, comando: string}} opciones
 * @returns {Promise<{respuesta: any, stderr: string}>}
 */
function ejecutarBash({ modo = "plan", conExtension = true, comando }) {
  const agentDir = temporal("fooday-rpc-agent-dir-");
  const args = [
    ...ARGS_BASE,
    "--mode",
    "rpc",
    "--no-session",
    "--approve",
    "--agent-dir",
    agentDir,
  ];
  if (conExtension) args.push("-e", EXTENSION);

  return new Promise((resolve, reject) => {
    const child = spawn(BINARIO, args, {
      env: { ...process.env, FOODAY_MODE: modo },
      stdio: ["pipe", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    let resuelto = false;

    const terminar = (valor) => {
      if (resuelto) return;
      resuelto = true;
      clearTimeout(timer);
      try {
        child.kill("SIGTERM");
      } catch {
        /* ya terminó */
      }
      resolve(valor);
    };

    const timer = setTimeout(() => {
      terminar({ respuesta: null, stderr });
    }, 30_000);

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
      for (const linea of stdout.split("\n")) {
        if (!linea.trim()) continue;
        let evento;
        try {
          evento = JSON.parse(linea);
        } catch {
          continue;
        }
        if (evento?.type === "response" && evento?.command === "bash") {
          terminar({ respuesta: evento, stderr });
          return;
        }
      }
    });

    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    child.on("error", (error) => {
      if (resuelto) return;
      resuelto = true;
      clearTimeout(timer);
      reject(error);
    });

    // El hijo anuncia su cabecero al arrancar; se espera un poco antes de
    // enviar el comando para no hacerlo antes de que el protocolo esté listo.
    setTimeout(() => {
      try {
        child.stdin.write(`${JSON.stringify({ type: "bash", command: comando })}\n`);
      } catch (error) {
        reject(error);
      }
    }, 2500);
  });
}

describe("guardarraíles · hijo real de Pi (RPC)", () => {
  before(() => {
    if (!PI_BIN) return;
  });

  it("en plan, el bash del hijo real NO puede escribir", async (t) => {
    if (!PI_BIN) {
      t.skip("no hay un binario de Pi disponible");
      return;
    }
    const destino = path.join(temporal("fooday-rpc-destino-"), "escrito.txt");
    const { respuesta } = await ejecutarBash({
      modo: "plan",
      comando: `echo escrito > ${destino}`,
    });

    assert.ok(respuesta, "el hijo real debe responder al comando bash");
    assert.equal(respuesta.success, true);
    assert.equal(respuesta.data.exitCode, 1, `la escritura debe fallar: ${JSON.stringify(respuesta.data)}`);
    assert.match(respuesta.data.output, /sólo permite comandos de lectura/);
    assert.equal(fs.existsSync(destino), false, "el fichero no debe existir");
  });

  it("en plan, el bash del hijo real SÍ puede leer", async (t) => {
    if (!PI_BIN) {
      t.skip("no hay un binario de Pi disponible");
      return;
    }
    const dir = temporal("fooday-rpc-lectura-");
    const { respuesta } = await ejecutarBash({ modo: "plan", comando: `ls ${dir}` });

    assert.ok(respuesta, "el hijo real debe responder al comando bash");
    assert.equal(respuesta.data.exitCode, 0, `la lectura debe funcionar: ${JSON.stringify(respuesta.data)}`);
  });

  it("en execute, el bash del hijo real SÍ puede escribir", async (t) => {
    if (!PI_BIN) {
      t.skip("no hay un binario de Pi disponible");
      return;
    }
    const destino = path.join(temporal("fooday-rpc-destino-"), "escrito.txt");
    const { respuesta } = await ejecutarBash({
      modo: "execute",
      comando: `echo escrito > ${destino}`,
    });

    assert.ok(respuesta, "el hijo real debe responder al comando bash");
    assert.equal(respuesta.data.exitCode, 0, `la escritura debe permitirse: ${JSON.stringify(respuesta.data)}`);
    assert.equal(fs.existsSync(destino), true, "el fichero debe existir");
  });

  it("sin la extensión, el mismo hijo escribe: por eso el arranque es fail-closed", async (t) => {
    if (!PI_BIN) {
      t.skip("no hay un binario de Pi disponible");
      return;
    }
    const destino = path.join(temporal("fooday-rpc-destino-"), "escrito.txt");
    const { respuesta } = await ejecutarBash({
      modo: "plan",
      conExtension: false,
      comando: `echo escrito > ${destino}`,
    });

    assert.ok(respuesta, "el hijo real debe responder al comando bash");
    assert.equal(
      fs.existsSync(destino),
      true,
      "sin extensión el bash escribe: por eso un hijo en plan no puede arrancar sin la extensión",
    );
  });
});
