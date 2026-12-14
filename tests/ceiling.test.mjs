/**
 * fooday-agent-framework · tests · techo de capacidades por sesión.
 *
 * El techo de `pi-subagents` es la segunda capa de protección: en plan y
 * refine, un subagente sólo recibe herramientas de lectura. Estas pruebas
 * comprueban los requisitos del techo:
 *
 *   · registros independientes por sesión (cambiar de sesión no toca la otra);
 *   · cerrar una sesión no afecta a las demás;
 *   · un fallo (carga, registro o actualización) se devuelve como error real
 *     y NUNCA se interpreta como "techo aplicado";
 *   · los subagentes heredan el techo de SU sesión (verificado contra la API
 *     real de `pi-subagents`, no contra una imitación).
 */

import assert from "node:assert/strict";
import { describe, it, after } from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

import {
	READ_ONLY_TOOLS,
	syncCapabilityCeiling,
	closeCapabilityCeiling,
	ceilingStatus,
	ceilingFailures,
} from "../tooling/ceiling.mjs";

/* La auditoría no debe tocar el directorio real del usuario. */
const AUDIT_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "fooday-ceiling-audit-"));
process.env.FOODAY_GUARDRAIL_AUDIT_DIR = AUDIT_DIR;

/* La API real de `pi-subagents` (si está instalada): el registro es global. */
const API_PI_SUBAGENTS = path.join(
	os.homedir(),
	".pi",
	"agent",
	"npm",
	"node_modules",
	"pi-subagents",
	"bundle",
	"capability-ceiling.js",
);
const hayApiReal = fs.existsSync(API_PI_SUBAGENTS);

/** @returns {Promise<any|null>} */
async function apiReal() {
	if (!hayApiReal) return null;
	return import(pathToFileURL(API_PI_SUBAGENTS).href);
}

/** Sesiones creadas por las pruebas (se cierran al terminar). */
const CREADAS = [];

/** Genera un identificador de sesión único para cada prueba. */
function sesion(nombre) {
	const id = `fooday-test-${nombre}-${Math.random().toString(36).slice(2, 10)}`;
	CREADAS.push(id);
	return id;
}

after(() => {
	for (const id of CREADAS) {
		try {
			closeCapabilityCeiling(id);
		} catch {
			/* la prueba ya lo cerró */
		}
	}
	try {
		fs.rmSync(AUDIT_DIR, { recursive: true, force: true });
	} catch {
		/* nada */
	}
});

describe("techo de capacidades · aislamiento por sesión", () => {
	it("dos sesiones simultáneas con modos distintos no se mezclan", async () => {
		const a = sesion("plan");
		const b = sesion("execute");

		const estadoA = await syncCapabilityCeiling(a, "plan");
		const estadoB = await syncCapabilityCeiling(b, "execute");

		assert.equal(estadoA.status, "restricted");
		assert.equal(estadoA.applied, true);
		assert.equal(estadoA.mode, "plan");
		assert.deepEqual(estadoA.ceiling, READ_ONLY_TOOLS.join(","));

		assert.equal(estadoB.status, "open");
		assert.equal(estadoB.applied, true);
		assert.equal(estadoB.mode, "execute");

		// Cada sesión tiene su propio registro: el estado de una no se ve
		// mezclado con el de la otra.
		assert.equal(ceilingStatus(a).status, "restricted");
		assert.equal(ceilingStatus(a).applied, true);
		assert.equal(ceilingStatus(b).status, "open");
		assert.equal(ceilingStatus(b).applied, true);

		const resumen = ceilingStatus();
		const porId = new Map(resumen.sessions.map((s) => [s.sessionId, s]));
		assert.equal(porId.get(a).status, "restricted");
		assert.equal(porId.get(b).status, "open");
	});

	it("cambiar de sesión no modifica el techo de la anterior", async () => {
		const a = sesion("cambio-a");
		const b = sesion("cambio-b");

		await syncCapabilityCeiling(a, "plan");
		await syncCapabilityCeiling(b, "plan");

		// Se cambia A a execute: B no se toca.
		await syncCapabilityCeiling(a, "execute");

		assert.equal(ceilingStatus(a).status, "open");
		assert.equal(ceilingStatus(b).status, "restricted");
		assert.equal(ceilingStatus(b).applied, true);
		assert.equal(ceilingStatus(b).mode, "plan");
	});

	it("cerrar una sesión no afecta a las demás", async () => {
		const a = sesion("cierre-a");
		const b = sesion("cierre-b");

		await syncCapabilityCeiling(a, "plan");
		await syncCapabilityCeiling(b, "plan");

		const cierre = closeCapabilityCeiling(a);
		assert.equal(cierre.closed, true);
		assert.equal(cierre.applied, false);

		// A queda cerrada…
		assert.equal(ceilingStatus(a).status, "none");
		// …y B sigue restringida.
		assert.equal(ceilingStatus(b).status, "restricted");
		assert.equal(ceilingStatus(b).applied, true);
	});

	it("cerrar una sesión inexistente no toca ninguna otra", async () => {
		const b = sesion("cierre-inexistente-b");
		await syncCapabilityCeiling(b, "plan");

		const cierre = closeCapabilityCeiling(sesion("cierre-inexistente-a"));
		assert.equal(cierre.closed, false);
		assert.equal(cierre.status, "none");
		assert.equal(ceilingStatus(b).status, "restricted");
	});
});

describe("techo de capacidades · los subagentes heredan SU techo", () => {
	it("el registro real de pi-subagents refleja el techo de cada sesión", async (t) => {
		const api = await apiReal();
		if (!api) {
			t.skip("pi-subagents no está instalado en este entorno");
			return;
		}

		const plan = sesion("hereda-plan");
		const execute = sesion("hereda-execute");

		await syncCapabilityCeiling(plan, "plan");
		await syncCapabilityCeiling(execute, "execute");

		// La API real de pi-subagents (la que usa el lanzador de subagentes
		// con `ctx.sessionManager.getSessionId()`).
		const techoPlan = api.resolveCurrentSubagentCapabilityCeiling(plan);
		assert.ok(techoPlan, "la sesión en plan debe tener techo");
		assert.deepEqual(techoPlan.allowedTools, [...READ_ONLY_TOOLS].sort());
		assert.ok(!techoPlan.allowedTools.includes("write"));
		assert.ok(!techoPlan.allowedTools.includes("edit"));
		assert.ok(!techoPlan.allowedTools.includes("bash"));

		// La sesión en execute no tiene techo: sus subagentes conservan sus
		// herramientas.
		assert.equal(api.resolveCurrentSubagentCapabilityCeiling(execute), undefined);

		// Una sesión sin registro no hereda nada (ni el techo de otra).
		assert.equal(api.resolveCurrentSubagentCapabilityCeiling(sesion("hereda-nadie")), undefined);
	});

	it("abrir una sesión no restringe las que ya estaban restringidas", async (t) => {
		const api = await apiReal();
		if (!api) {
			t.skip("pi-subagents no está instalado en este entorno");
			return;
		}

		const plan = sesion("hereda-abierta-plan");
		const abierta = sesion("hereda-abierta");

		await syncCapabilityCeiling(plan, "plan");
		await syncCapabilityCeiling(abierta, "plan");
		await syncCapabilityCeiling(abierta, "execute");

		const techoPlan = api.resolveCurrentSubagentCapabilityCeiling(plan);
		assert.ok(techoPlan, "la otra sesión sigue con techo");
		assert.deepEqual(techoPlan.allowedTools, [...READ_ONLY_TOOLS].sort());
		assert.equal(api.resolveCurrentSubagentCapabilityCeiling(abierta), undefined);
	});
});

describe("techo de capacidades · los fallos se reportan como fallos", () => {
	it("si pi-subagents no se puede cargar, el estado es de error real", async () => {
		const id = sesion("fallo-carga");
		const estado = await syncCapabilityCeiling(id, "plan", {
			loadApi: async () => {
				throw new Error("no se pudo cargar pi-subagents");
			},
		});

		assert.equal(estado.status, "error");
		assert.equal(estado.applied, false, "un fallo nunca se interpreta como techo aplicado");
		assert.match(estado.error, /no se pudo cargar la API de techos/);
		assert.equal(ceilingStatus(id).applied, false);
		assert.ok(
			ceilingFailures().some((f) => f.sessionId === id && f.status === "error"),
			"el fallo queda registrado",
		);
	});

	it("si pi-subagents no está disponible, el estado lo dice (no es un fallo de aplicación)", async () => {
		const id = sesion("sin-pi-subagents");
		const estado = await syncCapabilityCeiling(id, "plan", { loadApi: async () => null });

		assert.equal(estado.status, "unavailable");
		assert.equal(estado.applied, false);
		assert.match(estado.error, /no expone el registro de techos/);
	});

	it("si el registro del techo falla, la sesión NO queda protegida", async () => {
		const id = sesion("fallo-registro");
		const estado = await syncCapabilityCeiling(id, "plan", {
			loadApi: async () => ({
				registerSubagentCapabilityCeiling() {
					throw new Error("registro rechazado");
				},
			}),
		});

		assert.equal(estado.status, "error");
		assert.equal(estado.applied, false);
		assert.match(estado.error, /no se pudo aplicar el techo/);
		assert.equal(ceilingStatus(id).applied, false);
		assert.ok(ceilingFailures().some((f) => f.sessionId === id));
	});

	it("si la actualización del techo falla, la sesión NO se declara protegida", async () => {
		const id = sesion("fallo-actualizacion");
		const api = {
			registerSubagentCapabilityCeiling: () => ({
				update() {
					throw new Error("actualización rechazada");
				},
				dispose() {},
			}),
		};

		const primero = await syncCapabilityCeiling(id, "plan", { loadApi: async () => api });
		assert.equal(primero.status, "restricted");
		assert.equal(primero.applied, true);

		// Cambiar de modo (plan → refine) exige actualizar el techo: si la
		// actualización falla, el estado lo dice.
		const segundo = await syncCapabilityCeiling(id, "refine", { loadApi: async () => api });
		assert.equal(segundo.status, "error");
		assert.equal(segundo.applied, false, "un fallo de actualización no se lee como techo aplicado");
		assert.match(segundo.error, /no se pudo aplicar el techo/);
		assert.equal(ceilingStatus(id).applied, false);
	});

	it("un fallo de carga no deja techo fantasma en pi-subagents", async (t) => {
		const api = await apiReal();
		if (!api) {
			t.skip("pi-subagents no está instalado en este entorno");
			return;
		}

		const id = sesion("fallo-carga-real");
		await syncCapabilityCeiling(id, "plan", {
			loadApi: async () => {
				throw new Error("boom");
			},
		});

		assert.equal(api.resolveCurrentSubagentCapabilityCeiling(id), undefined);
	});
});
