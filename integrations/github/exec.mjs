/**
 * fooday-agent-framework · integraciones/github · ejecutor de procesos.
 *
 * Un único punto por el que salen las llamadas a `git`, `gh` y `pi`. Tres
 * razones:
 *
 *   1. Nunca se usa `shell: true`: los argumentos van en array, así que un
 *      título de issue con comillas o `;` no puede convertirse en comando.
 *   2. Es inyectable: los tests sustituyen `spawn` por un doble y así
 *      ejercitan el código real (parseo, errores, códigos de salida) sin red.
 *   3. Clasifica los fallos: `not-found`, `timeout`, `auth`… para que cada
 *      capa pueda reaccionar con un mensaje útil.
 */

import { spawn as nodeSpawn } from "node:child_process";
import { accessSync, constants, statSync } from "node:fs";
import path from "node:path";

/** Ejecuta un binario con argumentos en array y devuelve el resultado. */
export function createExec({ spawnImpl = nodeSpawn, env = process.env, defaultTimeoutMs = 180_000 } = {}) {
  /**
   * @returns {Promise<{ok: boolean, code: number|null, stdout: string, stderr: string, error?: string, timedOut?: boolean}>}
   */
  async function run(command, args = [], options = {}) {
    const {
      cwd,
      input,
      timeoutMs = defaultTimeoutMs,
      env: extraEnv,
      allowFail = false,
    } = options;

    return new Promise((resolve) => {
      let stdout = "";
      let stderr = "";
      let settled = false;

      const finish = (result) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          child.kill("SIGTERM");
        } catch {
          /* el proceso ya terminó */
        }
        resolve(result);
      };

      let child;
      try {
        child = spawnImpl(command, args, {
          cwd,
          env: { ...env, ...(extraEnv ?? {}) },
          stdio: ["pipe", "pipe", "pipe"],
        });
      } catch (error) {
        resolve({ ok: false, code: null, stdout: "", stderr: "", error: "not-found" });
        return;
      }

      const timer = setTimeout(() => {
        finish({ ok: false, code: null, stdout, stderr, error: "timeout", timedOut: true });
      }, timeoutMs);

      child.stdout?.on("data", (chunk) => {
        stdout += chunk.toString();
      });
      child.stderr?.on("data", (chunk) => {
        stderr += chunk.toString();
      });
      child.on("error", (error) => {
        finish({
          ok: false,
          code: null,
          stdout,
          stderr,
          error: error?.code === "ENOENT" ? "not-found" : "spawn-error",
        });
      });
      child.on("close", (code) => {
        const ok = code === 0;
        // El fallo siempre se clasifica: `allowFail` sólo indica que quien
        // llama ya esperaba un error y va a gestionarlo (no abortar).
        if (!ok) {
          finish({ ok, code, stdout, stderr, error: classify(code, stderr) });
          return;
        }
        finish({ ok, code, stdout, stderr });
      });

      if (input !== undefined) child.stdin?.write(input);
      child.stdin?.end();
    });
  }

  return { run };
}

/** Traduce un fallo de proceso a un código estable. */
export function classify(code, stderr = "") {
  const text = String(stderr).toLowerCase();
  if (text.includes("not logged into") || text.includes("authentication") || text.includes("gh auth login")) {
    return "auth";
  }
  if (text.includes("permission") || text.includes("forbidden") || text.includes("403")) {
    return "permission";
  }
  if (
    text.includes("not found") ||
    text.includes("404") ||
    text.includes("no issue found") ||
    text.includes("no pull request found") ||
    text.includes("could not find") ||
    text.includes("could not resolve to an issue") ||
    text.includes("could not resolve to a pull request")
  ) {
    return "not-found";
  }
  if (
    text.includes("could not resolve host") ||
    text.includes("no such host") ||
    text.includes("connection refused") ||
    text.includes("network")
  ) {
    return "network";
  }
  if (code === 127) return "not-found";
  return "failed";
}

/** Busca un binario en el PATH. */
export function which(binary, env = process.env) {
  const dirs = String(env.PATH ?? "").split(path.delimiter).filter(Boolean);
  for (const dir of dirs) {
    const candidate = path.join(dir, binary);
    try {
      const info = statSync(candidate);
      if (!info.isFile()) continue;
      accessSync(candidate, constants.X_OK);
      return candidate;
    } catch {
      /* siguiente directorio */
    }
  }
  return null;
}
