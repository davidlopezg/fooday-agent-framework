/**
 * fooday-agent-framework · tests · fail-closed de los subagentes.
 *
 * Un subagente PLAN o REFINE arranca con `bash` entre sus herramientas. Su
 * única barrera contra la escritura es la extensión de guardarraíles, así que
 * el arranque debe ser FAIL-CLOSED: si la extensión no existe, no se puede
 * cargar, no se inicializa o no bloquea la escritura, el hijo NO arranca.
 *
 * Las pruebas usan la verificación REAL (`verifyGuardrailsExtension`) contra
 * ficheros de prueba reales, y un `spawn` falso que registra si el proceso
 * hijo llegó a crearse: "no arrancó" se demuestra, no se supone.
 */

import assert from "node:assert/strict";
import { describe, it, before, after } from "node:test";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createAgentRunner, READ_ONLY_TOOLS, frameworkRoot } from "../integrations/github/agents.mjs";
import {
	verifyGuardrailsExtension,
	guardrailsExtensionPath,
} from "../tooling/guardrails-extension.mjs";
import { clearSessionMode } from "../tooling/guardrails.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const EXTENSION_REAL = guardrailsExtensionPath(REPO);

/** Extensión real del repositorio (debe ser la que se carga en producción). */
assert.ok(
	fs.existsSync(EXTENSION_REAL),
	`la extensión de guardarraíles debe existir en ${EXTENSION_REAL}`,
);

/* ------------------------------------------------------------------ */
/* Utilidades                                                           */
/* ------------------------------------------------------------------ */

let TMP = "";

/**
 * Escribe una extensión de prueba y devuelve su ruta.
 *
 * @param {string} nombre
 * @param {string} contenido
 * @returns {string}
 */
function escribirExtension(nombre, contenido) {
	const destino = path.join(TMP, nombre);
	fs.writeFileSync(destino, contenido, "utf8");
	return destino;
}

/** Extensión que se rompe al cargarse (error de sintaxis). */
const EXTENSION_SIN_CARGA = `
export default function rota(pi: any) {
	const x: = ;
}
`;

/** Extensión que se rompe al inicializarse. */
const EXTENSION_FALLA_INICIALIZACION = `
export default function foodayGuardrails(pi: any): void {
	throw new Error("fallo de inicialización de la extensión");
}
`;

/** Extensión que se inicializa pero no bloquea nada. */
const EXTENSION_NO_BLOQUEA = `
export default function foodayGuardrails(pi: any): void {
	pi.on("tool_call", () => undefined);
}
`;

/** Proceso hijo falso: emite el payload RPC y cierra. */
function hijoFalso(payload) {
	const stdout = new EventEmitter();
	const stderr = new EventEmitter();
	const child = new EventEmitter();
	child.stdout = stdout;
	child.stderr = stderr;
	child.stdin = { write() {}, end() {} };
	child.kill = () => {};
	queueMicrotask(() => {
		const linea =
			JSON.stringify({
				type: "message_end",
				message: { role: "custom", content: `Return: ${JSON.stringify(payload)}` },
			}) + "\n";
		stdout.emit("data", Buffer.from(linea));
		child.emit("close", 0);
	});
	return child;
}

/**
 * `spawn` falso que registra las llamadas.
 *
 * @returns {{calls: any[], spawnImpl: Function}}
 */
function spawnFalso() {
	const calls = [];
	const spawnImpl = (bin, args, opts) => {
		calls.push({ bin, args, opts });
		return hijoFalso({ ok: true, agent: "fooday-planificador", output: "informe" });
	};
	return { calls, spawnImpl };
}

/** Entorno de un hijo en modo restrictivo. */
function entorno(modo) {
	return { ...process.env, FOODAY_MODE: modo };
}

before(() => {
	TMP = fs.mkdtempSync(path.join(os.tmpdir(), "fooday-agents-guardrails-"));
});

after(() => {
	if (TMP) fs.rmSync(TMP, { recursive: true, force: true });
	clearSessionMode("default");
});

/* ------------------------------------------------------------------ */
/* Pruebas                                                              */
/* ------------------------------------------------------------------ */

describe("subagentes · fail-closed cuando la extensión no está disponible", () => {
	it("extensión ausente: el hijo NO arranca", async () => {
		clearSessionMode("default");
		const { calls, spawnImpl } = spawnFalso();
		const runner = createAgentRunner({
			env: entorno("plan"),
			spawnImpl,
			guardrailsPath: path.join(TMP, "no-existe.ts"),
		});

		const resultado = await runner.runAgent({
			agent: "fooday-planificador",
			task: "analiza el repositorio",
			cwd: TMP,
		});

		assert.equal(resultado.ok, false);
		assert.match(resultado.error, /guardrails-unavailable/);
		assert.match(resultado.error, /no existe/);
		assert.equal(calls.length, 0, "el proceso hijo no debe crearse sin protección");
	});

	it("ruta incorrecta (un directorio): el hijo NO arranca", async () => {
		clearSessionMode("default");
		const { calls, spawnImpl } = spawnFalso();
		const runner = createAgentRunner({
			env: entorno("plan"),
			spawnImpl,
			guardrailsPath: TMP,
		});

		const resultado = await runner.runAgent({
			agent: "fooday-planificador",
			task: "analiza el repositorio",
			cwd: TMP,
		});

		assert.equal(resultado.ok, false);
		assert.match(resultado.error, /no es un fichero/);
		assert.equal(calls.length, 0, "el proceso hijo no debe crearse sin protección");
	});

	it("error de carga: el hijo NO arranca", async () => {
		clearSessionMode("default");
		const { calls, spawnImpl } = spawnFalso();
		const runner = createAgentRunner({
			env: entorno("plan"),
			spawnImpl,
			guardrailsPath: escribirExtension("rota.ts", EXTENSION_SIN_CARGA),
		});

		const resultado = await runner.runAgent({
			agent: "fooday-planificador",
			task: "analiza el repositorio",
			cwd: TMP,
		});

		assert.equal(resultado.ok, false);
		assert.match(resultado.error, /no se ha podido cargar/);
		assert.equal(calls.length, 0, "el proceso hijo no debe crearse sin protección");
	});

	it("fallo de inicialización: el hijo NO arranca", async () => {
		clearSessionMode("default");
		const { calls, spawnImpl } = spawnFalso();
		const runner = createAgentRunner({
			env: entorno("plan"),
			spawnImpl,
			guardrailsPath: escribirExtension("falla-init.ts", EXTENSION_FALLA_INICIALIZACION),
		});

		const resultado = await runner.runAgent({
			agent: "fooday-planificador",
			task: "analiza el repositorio",
			cwd: TMP,
		});

		assert.equal(resultado.ok, false);
		assert.match(resultado.error, /falló al inicializarse/);
		assert.equal(calls.length, 0, "el proceso hijo no debe crearse sin protección");
	});

	it("extensión que no bloquea la escritura: el hijo NO arranca", async () => {
		clearSessionMode("default");
		const { calls, spawnImpl } = spawnFalso();
		const runner = createAgentRunner({
			env: entorno("plan"),
			spawnImpl,
			guardrailsPath: escribirExtension("no-bloquea.ts", EXTENSION_NO_BLOQUEA),
		});

		const resultado = await runner.runAgent({
			agent: "fooday-planificador",
			task: "analiza el repositorio",
			cwd: TMP,
		});

		assert.equal(resultado.ok, false);
		assert.match(resultado.error, /no bloquea la escritura/);
		assert.equal(calls.length, 0, "el proceso hijo no debe crearse sin protección");
	});

	it("refine también aborta sin extensión (no sólo plan)", async () => {
		clearSessionMode("default");
		const { calls, spawnImpl } = spawnFalso();
		const runner = createAgentRunner({
			env: entorno("refine"),
			spawnImpl,
			guardrailsPath: path.join(TMP, "tampoco-existe.ts"),
		});

		const resultado = await runner.runAgent({
			agent: "fooday-revisor",
			task: "revisa el cambio",
			cwd: TMP,
		});

		assert.equal(resultado.ok, false);
		assert.match(resultado.error, /guardrails-unavailable/);
		assert.equal(calls.length, 0);
	});

	it("la verificación real informa de cada fallo con su motivo", async () => {
		const ausente = await verifyGuardrailsExtension({
			extensionPath: path.join(TMP, "no-existe.ts"),
		});
		assert.equal(ausente.ok, false);
		assert.match(ausente.reason, /no existe/);

		const directorio = await verifyGuardrailsExtension({ extensionPath: TMP });
		assert.equal(directorio.ok, false);
		assert.match(directorio.reason, /no es un fichero/);

		const rota = await verifyGuardrailsExtension({
			extensionPath: escribirExtension("rota2.ts", EXTENSION_SIN_CARGA),
		});
		assert.equal(rota.ok, false);
		assert.match(rota.reason, /no se ha podido cargar/);

		const falla = await verifyGuardrailsExtension({
			extensionPath: escribirExtension("falla2.ts", EXTENSION_FALLA_INICIALIZACION),
		});
		assert.equal(falla.ok, false);
		assert.match(falla.reason, /falló al inicializarse/);

		const noBloquea = await verifyGuardrailsExtension({
			extensionPath: escribirExtension("no-bloquea2.ts", EXTENSION_NO_BLOQUEA),
		});
		assert.equal(noBloquea.ok, false);
		assert.match(noBloquea.reason, /no bloquea la escritura/);
	});
});

describe("subagentes · con la extensión disponible arrancan restringidos", () => {
	it("plan: el hijo arranca con las herramientas de lectura y la extensión", async () => {
		clearSessionMode("default");
		const { calls, spawnImpl } = spawnFalso();
		const runner = createAgentRunner({ env: entorno("plan"), spawnImpl });

		const resultado = await runner.runAgent({
			agent: "fooday-planificador",
			task: "analiza el repositorio",
			cwd: TMP,
		});

		assert.equal(resultado.ok, true);
		assert.equal(calls.length, 1, "el hijo debe arrancar");

		const { args } = calls[0];
		const iTools = args.indexOf("--tools");
		assert.ok(iTools !== -1, "el hijo debe recibir una lista de herramientas");
		assert.equal(args[iTools + 1], READ_ONLY_TOOLS.join(","));
		assert.ok(!args[iTools + 1].split(",").includes("write"));
		assert.ok(!args[iTools + 1].split(",").includes("edit"));

		const iExt = args.indexOf(EXTENSION_REAL);
		assert.ok(iExt !== -1, "el hijo debe cargar la extensión de guardarraíles");
		assert.equal(args[iExt - 1], "-e", "la extensión debe ir tras su bandera -e");
	});

	it("refine: el hijo arranca restringido con la extensión", async () => {
		clearSessionMode("default");
		const { calls, spawnImpl } = spawnFalso();
		const runner = createAgentRunner({ env: entorno("refine"), spawnImpl });

		const resultado = await runner.runAgent({
			agent: "fooday-revisor",
			task: "revisa el cambio",
			cwd: TMP,
		});

		assert.equal(resultado.ok, true);
		const { args } = calls[0];
		assert.ok(args.includes("--tools"));
		assert.ok(args.includes(EXTENSION_REAL));
	});

	it("execute: el hijo arranca con todas las herramientas y sin la extensión", async () => {
		clearSessionMode("default");
		const { calls, spawnImpl } = spawnFalso();
		const runner = createAgentRunner({ env: entorno("execute"), spawnImpl });

		const resultado = await runner.runAgent({
			agent: "fooday-constructor",
			task: "implementa el cambio",
			cwd: TMP,
		});

		assert.equal(resultado.ok, true);
		const { args } = calls[0];
		assert.equal(args.indexOf("--tools"), -1, "en execute no se recorta la lista de herramientas");
		assert.equal(args.indexOf(EXTENSION_REAL), -1, "en execute no se carga la extensión");
	});
});
