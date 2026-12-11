/**
 * Pruebas de compatibilidad con el host Pi (B · evidencia de 1.7.0).
 *
 * El framework declara una versión mínima de Pi en tres sitios (manifest, adapter y
 * frontmatter de la skill). Estas pruebas congelan esa declaración y la atan a la
 * evidencia registrada en `docs/evidencia/pi-compat-evidence.json`.
 *
 * Si hay una instalación de Pi 1.7.0 disponible (variable `FOODAY_PI_MIN_DIR` o el
 * `node_modules` del repositorio hermano `fooday-shell`), se comprueba además que
 * todas las APIs que usa el adaptador existen en esa versión. Si no está, esa parte
 * se omite con un motivo explícito: no se simula compatibilidad.
 *
 * Sin red, sin credenciales, sin escrituras fuera del repo.
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");

const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
const manifest = readJson(join(REPO, "MANIFEST.json"));
const adapter = readJson(join(REPO, "adapters", "pi", "adapter.json"));
const evidence = readJson(join(REPO, "docs", "evidencia", "pi-compat-evidence.json"));

/** Versión mínima declarada, leída del manifest (fuente de verdad). */
const MIN_DECLARADA = manifest.requires?.pi;
const MIN_NUM = "1.7.0";

/**
 * Localiza una instalación de Pi para poder comprobar la superficie de API.
 * Devuelve la ruta del paquete o `undefined`.
 */
function localizarPiMinimo() {
	const candidatos = [
		process.env.FOODAY_PI_MIN_DIR,
		join(REPO, "..", "fooday-shell", "node_modules", "@earendil-works", "pi-coding-agent"),
	].filter(Boolean);
	for (const dir of candidatos) {
		const pkg = join(dir, "package.json");
		if (!existsSync(pkg)) continue;
		try {
			if (readJson(pkg).version === MIN_NUM) return dir;
		} catch {
			/* paquete ilegible: se ignora */
		}
	}
	return undefined;
}

describe("fooday-agent-framework · compatibilidad con Pi", () => {
	test("la versión mínima declarada es Pi >= 1.7.0 y coincide en los tres sitios", () => {
		assert.equal(MIN_DECLARADA, `>=${MIN_NUM}`);
		assert.equal(adapter.hostVersion, `>=${MIN_NUM}`);

		const skill = readFileSync(
			join(REPO, "capabilities", "skills", "fooday-repo-map", "SKILL.md"),
			"utf8"
		);
		const match = skill.match(/^compatibility:\s*pi(>=[\d.]+)\s*$/m);
		assert.ok(match, "la skill debe declarar compatibility: pi>=X.Y.Z");
		assert.equal(match[1], `>=${MIN_NUM}`);
	});

	test("la evidencia registrada cubre la versión mínima y la de referencia", () => {
		assert.equal(evidence.verdict, "compatible");
		assert.equal(evidence.minSupportedPi, `>=${MIN_NUM}`);

		const versiones = evidence.versions.map((v) => v.pi);
		assert.ok(versiones.includes(MIN_NUM), `la evidencia no prueba ${MIN_NUM}`);

		for (const v of evidence.versions) {
			assert.equal(v.probe.failed, 0, `la versión ${v.pi} tiene checks fallidos`);
			assert.equal(v.probe.ok, v.probe.checks, `la versión ${v.pi} no está en verde`);
			assert.ok(v.probe.checks >= 100, `la versión ${v.pi} tiene muy pocos checks`);
			assert.ok(
				v.agent.discovered.includes("fooday-explorer"),
				`la versión ${v.pi} no descubrió el agente del framework`
			);
		}
	});

	test("la evidencia no afirma compatibilidad por debajo de la versión declarada", () => {
		const minimaProbada = Math.min(
			...evidence.versions.map((v) => parseFloat(v.pi))
		);
		const declarada = parseFloat(MIN_NUM);
		assert.ok(
			minimaProbada <= declarada,
			`se declara >=${declarada} pero la versión mínima probada es ${minimaProbada}`
		);
	});

	test("cada API usada por el framework tiene versión de aparición y evidencia", () => {
		assert.ok(evidence.apisUsed.length >= 5);
		for (const api of evidence.apisUsed) {
			assert.ok(api.api, "cada API debe nombrarse");
			assert.ok(api.where, "cada API debe decir dónde se usa");
			assert.ok(api.evidence, "cada API debe citar su evidencia");
			assert.ok(
				compareVersion(api.since, MIN_NUM) >= 0,
				`${api.api} se declara desde ${api.since}, posterior a la versión mínima ${MIN_NUM}`
			);
		}
	});
});

/** Comparación de versiones "X.Y.Z" simple. */
function compareVersion(a, b) {
	const pa = String(a).split(".").map(Number);
	const pb = String(b).split(".").map(Number);
	for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
		const d = (pa[i] ?? 0) - (pb[i] ?? 0);
		if (d !== 0) return d > 0 ? 1 : -1;
	}
	return 0;
}

describe("fooday-agent-framework · superficie de API de la versión mínima", () => {
	const piDir = localizarPiMinimo();

	test(
		"la versión mínima de Pi expone las APIs que usa el adaptador",
		(t) => {
			if (!piDir) {
				t.skip(
					`no hay una instalación de Pi ${MIN_NUM} disponible (FOODAY_PI_MIN_DIR o ../fooday-shell/node_modules)`
				);
				return;
			}
			const types = readFileSync(
				join(piDir, "dist", "core", "extensions", "types.d.ts"),
				"utf8"
			);
			const superficie = [
				['on(event: "resources_discover"', /on\(event:\s*"resources_discover"/],
				["ResourcesDiscoverResult", /interface ResourcesDiscoverResult\s*\{/],
				["skillPaths", /skillPaths\?:\s*string\[\]/],
				["promptPaths", /promptPaths\?:\s*string\[\]/],
				["registerCommand", /registerCommand\(/],
				["getCommands", /getCommands\(\)/],
				["notify", /notify\(/],
			];
			for (const [nombre, patron] of superficie) {
				assert.match(types, patron, `Pi ${MIN_NUM} no expone ${nombre}`);
			}
		}
	);
});
