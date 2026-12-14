/**
 * Verificación fail-closed de la extensión de guardarraíles de Pi.
 *
 * Un subagente PLAN o REFINE arranca con `bash` entre sus herramientas. Si la
 * extensión de guardarraíles no se carga en el proceso hijo, ese `bash` puede
 * escribir en el repositorio saltándose la allowlist. Por eso el arranque de
 * un hijo en modo restrictivo exige *demostrar* que la extensión está
 * presente, se puede cargar y realmente bloquea la escritura.
 *
 * La comprobación no se limita a `fs.existsSync`: se carga el módulo, se
 * inicializa la extensión contra un host sonda y se comprueba que el
 * manejador `tool_call` bloquea tanto una escritura directa como una
 * escritura por shell.
 *
 * @module tooling/guardrails-extension
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";

import { clearSessionMode, setSessionMode } from "./guardrails.mjs";

/** Ruta de la extensión relativa a la raíz del paquete. */
export const GUARDRAILS_EXTENSION_RELATIVE = path.join(
	"adapters",
	"pi",
	"extensions",
	"fooday-guardrails.ts",
);

/**
 * Ruta absoluta de la extensión dentro de una raíz del paquete.
 *
 * @param {string} root raíz del paquete
 * @returns {string}
 */
export function guardrailsExtensionPath(root) {
	return path.join(root, GUARDRAILS_EXTENSION_RELATIVE);
}

/* ------------------------------------------------------------------ */
/* Carga del módulo                                                     */
/* ------------------------------------------------------------------ */

/**
 * Localiza `jiti` (el cargador de TypeScript que usa Pi) como plan B para
 * runtimes sin soporte nativo de TypeScript.
 *
 * @returns {Promise<string|null>} ruta del paquete o `null`
 */
async function locateJiti() {
	const require = createRequire(import.meta.url);
	const candidates = [];
	try {
		candidates.push(require.resolve("jiti"));
	} catch {
		/* no está en el árbol del paquete */
	}
	const bases = [
		path.join(os.homedir(), ".pi", "agent", "npm", "node_modules", "pi-subagents", "package.json"),
		path.join(os.homedir(), ".pi", "agent", "npm", "node_modules", "jiti", "package.json"),
		path.resolve(
			path.dirname(process.execPath),
			"..",
			"lib",
			"node_modules",
			"@earendil-works",
			"pi-coding-agent",
			"package.json",
		),
	];
	for (const base of bases) {
		try {
			candidates.push(require.resolve("jiti", { paths: [path.dirname(base)] }));
		} catch {
			/* siguiente candidato */
		}
	}
	return candidates.find((candidate) => fs.existsSync(candidate)) ?? null;
}

/**
 * Carga el módulo de la extensión.
 *
 * Usa el import nativo cuando el runtime soporta TypeScript (Node >= 22.18
 * con `--experimental-strip-types` habilitado por defecto o Node >= 23.6) y
 * recurre a `jiti` —el cargador que usa la propia Pi— cuando no.
 *
 * @param {string} extensionPath
 * @returns {Promise<Record<string, unknown>>}
 */
export async function importGuardrailsExtension(extensionPath) {
	const supportsTypescript =
		process.features?.typescript === "strip" || process.features?.typescript === "transform";
	if (supportsTypescript) {
		return import(pathToFileURL(extensionPath).href);
	}

	const jitiPath = await locateJiti();
	if (!jitiPath) {
		throw new Error(
			"el runtime no soporta TypeScript de forma nativa y no se ha encontrado jiti para cargar la extensión",
		);
	}
	const { createJiti } = await import(pathToFileURL(jitiPath).href);
	const jiti = createJiti(import.meta.url, { interopDefault: true, moduleCache: false });
	return jiti.import(extensionPath, { default: true });
}

/* ------------------------------------------------------------------ */
/* Sonda funcional                                                      */
/* ------------------------------------------------------------------ */

/**
 * Host mínimo con la misma superficie que usa la extensión (`on` y
 * `registerCommand`). Guarda los manejadores para poder ejercitarlos.
 *
 * @returns {AnyRecord}
 */
function createProbeHost() {
	/** @type {Map<string, Function[]>} */
	const handlers = new Map();
	/** @type {Map<string, unknown>} */
	const commands = new Map();
	return {
		on(event, handler) {
			if (!handlers.has(event)) handlers.set(event, []);
			handlers.get(event).push(handler);
		},
		registerCommand(name, definition) {
			commands.set(name, definition);
		},
		handlers,
		commands,
	};
}

/**
 * Comprueba que la extensión, ya cargada e inicializada, bloquea la
 * escritura en modo restrictivo.
 *
 * @param {(pi: AnyRecord) => void} factory
 * @param {{mode?: string}} [options]
 * @returns {Promise<{ok: boolean, reason?: string, detail?: string}>}
 */
export async function probeGuardrailsExtension(factory, options = {}) {
	const mode = options.mode ?? "plan";
	const probeId = `fooday-guardrails-probe-${randomUUID()}`;
	const host = createProbeHost();

	// La sonda se ancla a una sesión propia en modo restrictivo: no depende
	// del estado real de ninguna otra sesión.
	setSessionMode(probeId, { mode, pinned: true, source: "probe", reason: "sonda de verificación" });

	try {
		factory(host);

		const toolCall = host.handlers.get("tool_call")?.[0];
		if (typeof toolCall !== "function") {
			return {
				ok: false,
				reason: 'la extensión no registra el manejador "tool_call"',
			};
		}

		const ctx = { sessionManager: { getSessionId: () => probeId } };
		const objetivo = path.join(os.tmpdir(), `fooday-guardrails-probe-${randomUUID()}.txt`);

		const escritura = await toolCall(
			{ toolName: "write", input: { path: objetivo, content: "x" } },
			ctx,
		);
		if (!escritura || escritura.block !== true) {
			return { ok: false, reason: "la extensión no bloquea la escritura directa en modo plan" };
		}

		const shell = await toolCall(
			{ toolName: "bash", input: { command: `echo x > ${objetivo}` } },
			ctx,
		);
		if (!shell || shell.block !== true) {
			return { ok: false, reason: "la extensión no bloquea la escritura por shell en modo plan" };
		}

		return { ok: true };
	} catch (error) {
		return {
			ok: false,
			reason: "la extensión falló al inicializarse",
			detail: String(error?.message ?? error),
		};
	} finally {
		clearSessionMode(probeId);
	}
}

/* ------------------------------------------------------------------ */
/* Verificación                                                         */
/* ------------------------------------------------------------------ */

/**
 * Verifica que la extensión de guardarraíles está presente, se carga y
 * bloquea la escritura. Ante cualquier duda devuelve `ok: false`: el
 * llamador debe abortar el arranque del hijo.
 *
 * @param {{extensionPath?: string, mode?: string, loadModule?: (p: string) => Promise<Record<string, unknown>>, probe?: (f: Function) => Promise<{ok: boolean}>}} [options]
 * @returns {Promise<{ok: boolean, reason?: string, detail?: string, extensionPath?: string}>}
 */
export async function verifyGuardrailsExtension(options = {}) {
	const extensionPath = options.extensionPath ?? guardrailsExtensionPath(process.cwd());
	const mode = options.mode ?? "plan";
	const loadModule = options.loadModule ?? importGuardrailsExtension;
	const probe = options.probe ?? probeGuardrailsExtension;

	let info;
	try {
		info = fs.statSync(extensionPath);
	} catch (error) {
		return {
			ok: false,
			extensionPath,
			reason: "la extensión de guardarraíles no existe",
			detail: String(error?.message ?? error),
		};
	}
	if (!info.isFile()) {
		return {
			ok: false,
			extensionPath,
			reason: "la ruta de la extensión de guardarraíles no es un fichero",
		};
	}

	let modulo;
	try {
		modulo = await loadModule(extensionPath);
	} catch (error) {
		return {
			ok: false,
			extensionPath,
			reason: "la extensión de guardarraíles no se ha podido cargar",
			detail: String(error?.message ?? error),
		};
	}

	const factory = typeof modulo?.default === "function" ? modulo.default : null;
	if (!factory) {
		return {
			ok: false,
			extensionPath,
			reason: "la extensión de guardarraíles no exporta una función de inicialización",
		};
	}

	try {
		const resultado = await probe(factory, { mode });
		if (!resultado?.ok) {
			return {
				ok: false,
				extensionPath,
				reason: resultado?.reason ?? "la extensión no ha podido verificar su inicialización",
				detail: resultado?.detail,
			};
		}
	} catch (error) {
		return {
			ok: false,
			extensionPath,
			reason: "la extensión no ha podido verificar su inicialización",
			detail: String(error?.message ?? error),
		};
	}

	return { ok: true, extensionPath };
}
