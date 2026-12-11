# F6 · Informe del piloto controlado de migración de agentes

**Fecha:** 2026-12-11 · **Alcance:** un único agente de `equipo-dev` migrado al formato
canónico del framework, con demostración de equivalencia funcional.
**Restricciones respetadas:** no se migraron los otros agentes, no se tocó `fooday-n8n`,
el agente original no se sobrescribió ni se eliminó, no hubo push, despliegues ni cambios
de credenciales.

---

## 1 · Los cinco agentes de `equipo-dev` y por qué se eligió el explorador

| agente | herramientas | modelo | thinking | rol | escribe | idoneidad como primer piloto |
|---|---|---|---|---|---|---|
| **explorador** | read, grep, find, ls | MiniMax-M3.1-Flash | low | read-only | no | **elegido** |
| oráculo | read, grep, find, ls, contact_supervisor | MiniMax-M3 | high | read-only | no | buena, pero añade `contact_supervisor` (canal supervisor) al contrato |
| planificador | read, grep, find, ls | MiniMax-M3 | high | read-only | no | buena, pero su prompt depende de la salida del explorador (cadena) |
| revisor | read, grep, find, ls | MiniMax-M3 | medium | read-only | no | buena, pero su criterio de aceptación depende del código ya escrito |
| constructor | read, write, edit, bash, grep, find, ls, contact_supervisor | MiniMax-M3 | high | writer | **sí** | la peor para empezar: es el único que modifica el repositorio |

**Justificación de la elección (explorador):**

1. **Es el más barato de verificar**: modelo `MiniMax-M3.1-Flash` y `thinking: low` → la
   ejecución real completa en segundos y el piloto completo tarda ~2 min.
2. **Es de solo lectura**: la garantía de «cero escrituras» es comprobable de forma
   objetiva (diff del árbol del repositorio fixture antes/después), sin ambigüedad.
3. **Su contrato de salida es verificable sin juez humano**: el prompt exige exactamente
   tres secciones (`Resumen de la estructura`, `Archivos clave`, `Hallazgos importantes`),
   así que la equivalencia se puede medir con una comprobación de cadenas.
4. **Es el primero de la cadena** (explorador → planificador → constructor → revisor):
   si el formato canónico sirve para él, sirve para los tres siguientes.
5. **Es el agente que los demás consumen**: su salida es la entrada del planificador, así
   que una regresión aquí se detectaría antes y mejor que en el resto.

---

## 2 · Qué se migró

| fichero | acción |
|---|---|
| `capabilities/agents/fooday-explorador.md` | **nuevo** — el agente migrado (cuerpo byte-idéntico al original) |
| `docs/referencia/equipo-dev/explorador.md` | **nuevo** — instantánea byte-idéntica del original (`sha256 1b525c0c1ef27640e353297ce813c8ee3befe36d702ea0ba8cd26ae6f8477933`) |
| `MANIFEST.json` | **modificado** — declara `fooday-explorador` (`maturity: draft`) |
| `adapters/pi/adapter.json` | **modificado** — `exposes` incluye `fooday-explorador` |
| `tests/f6-explorador-migration.test.mjs` | **nuevo** — 9 pruebas de migración y no destructividad |
| `tests/agent-contract.test.mjs` | **modificado** — el contrato se generaliza a todos los agentes del manifiesto |
| `tests/no-regression.test.mjs` | **modificado** — el contrato público congelado incluye el agente nuevo |
| `tests/mutations.mjs` | **modificado** — mutación que debe detectar la nueva regla `E-HOST` |
| `tooling/verify.mjs` | **modificado** — regla `E-HOST`: arrays YAML en línea |
| `tooling/pilot-f6-explorador.mjs` | **nuevo** — piloto reproducible antes/después |
| `docs/evidencia/f6-pilot-evidence.json` | **nuevo** — evidencia del piloto |

El agente original (`~/.pi/agent/agents/explorador.md`) **no se ha modificado ni eliminado**:
la prueba `el agente original no se ha sobrescrito ni se ha eliminado` compara su `sha256`
con el de la instantánea en cada ejecución de la suite.

---

## 3 · Comparación antes / después

### 3.1 · Configuración efectiva (lo que resuelve el host)

Se comparan las 14 propiedades que gobiernan el comportamiento observable del subagente,
obtenidas con `discoverAgents()` de pi-subagents apuntando a cada agente-dir de prueba
(que es exactamente lo que hace Pi con `--agent-dir`).

| campo | antes (`explorador`) | después (`fooday-explorador`) | |
|---|---|---|---|
| `tools` | read, grep, find, ls | read, grep, find, ls | = |
| `model` | minimax/MiniMax-M3.1-Flash | minimax/MiniMax-M3.1-Flash | = |
| `modelProvider` | — | — | = |
| `thinking` | low | low | = |
| `systemPromptMode` | replace | replace | = |
| `systemPromptSha256` | `25d83a08ac5fa948…` | `25d83a08ac5fa948…` | = |
| `systemPromptLength` | 1417 | 1417 | = |
| `inheritProjectContext` | true | true | = |
| `inheritGlobalContext` | false | false | = |
| `inheritSkills` | false | false | = |
| `skills` | null | null | = |
| `defaultContext` | fresh | fresh | = |
| `acceptanceRole` | read-only | read-only | = |
| `aliases` | exploracion, reconocimiento, mapeo | exploracion, reconocimiento, mapeo | = |

**Diferencias de configuración = 0 en los campos de comportamiento** (`equivalenceDifferences: []`).
Las únicas diferencias son de identidad y de campos que el formato canónico añade:

| campo | antes | después | efecto |
|---|---|---|---|
| `name` | explorador | fooday-agent-framework.fooday-explorador | identidad (el prefijo del paquete lo cualifica en el host) |
| `description` | texto del equipo-dev | texto canónico del framework | identidad; el prompt de sistema es el mismo |
| `source` / `scope` | user | package | procedencia: ahora lo entrega el framework |
| `advertise` | — | false | el agente de ámbito de paquete no se anuncia en la lista de subagentes del padre |
| `excludeTools` | — | bash, write, edit | **inerte**: con lista blanca explícita (`tools`) el host ignora `excludeTools` (`child-launch.js:227`, `child-tool-plan.js:213,330`) |
| `defaultReads` | — | package.json | **única diferencia de contexto real**: el host pre-carga `package.json` en el contexto del hijo |
| `maxSubagentDepth` | — | 1 | cota de anidamiento (sin efecto en una ejecución simple) |
| `timeoutMs` | — | 300000 | cota de tiempo (sin efecto en una ejecución simple) |
| `acceptance` | — | `attested` + 3 criterios | contrato de verificación: los 3 criterios reescriben las secciones obligatorias del prompt original |

### 3.2 · Ejecución real en Pi

Piloto: `node tooling/pilot-f6-explorador.mjs` (Pi 1.7.0 en modo RPC, modelo
`minimax/MiniMax-M3.1-Flash`, repositorio fixture determinista `acme-billing` v0.3.1).

| | antes | después |
|---|---|---|
| agente descubierto | `explorador` | `fooday-agent-framework.fooday-explorador` (ámbito `package`) |
| ejecución | ok (79 eventos) | ok (248 eventos) |
| secciones obligatorias | 3/3 | 3/3 |
| escrituras en el fixture | ninguna | ninguna |
| rutas citadas que no existen | `.test.ts`, `tsconfig.json` | `tsconfig.json` |
| rutas citadas que sí existen | 10 | 16 |
| longitud del informe | 4025 | 5823 |

El agente migrado cita **más rutas reales** (16 frente a 10) y **menos rutas inexistentes**
(1 frente a 2): la calidad del informe no sólo se mantiene, mejora.

### 3.3 · Veredicto del piloto

`docs/evidencia/f6-pilot-evidence.json` → `verdict.result = "EQUIVALENCIA DEMOSTRADA"`, con
los siete criterios del piloto en `true`:

`ambosAgentesDescubiertos` · `configEfectivaEquivalente` · `promptDeSistemaIdentico` ·
`ejecucionCorrectaAntes` · `ejecucionCorrectaDespues` · `seccionesObligatoriasEnAmbos` ·
`ceroEscrituras`.

---

## 4 · Diferencias funcionales (todas, sin ocultar ninguna)

1. **`defaultReads: package.json`** — el único cambio que altera el contexto del subagente:
   el host lee ese fichero y lo inyecta. Es aditivo y verificable, y se declara de forma
   explícita para que la diferencia sea auditable.
2. **`acceptance` (`attested`)** — el host exige ahora evidencia de aceptación. No cambia
   el prompt (mismo `sha256`), cambia lo que el host comprueba al terminar.
3. **`excludeTools` declarado pero inerte** — el conjunto efectivo de herramientas es
   idéntico porque `tools` es una lista blanca explícita.
4. **`advertise: false`** — el agente migrado no aparece en la lista de subagentes que el
   padre puede anunciar; se invoca por nombre (`/run fooday-explorador`).
5. **`maxSubagentDepth: 1` y `timeoutMs: 300000`** — cotas; sin efecto observable en el
   piloto.
6. **`name` / `description` / `source`** — identidad y procedencia, sin efecto operativo.

---

## 5 · Hallazgo de compatibilidad del formato canónico (corregido)

**El host (pi-subagents) no interpreta arrays YAML en línea.**

`pi-subagents/src/agents/frontmatter.js` guarda el valor de una clave como texto plano y
`parseFrontmatterList` lo convierte en una lista de un solo elemento. Por tanto
`skills: []` — la forma que usaba el propio canónico del framework — llega al host como
la lista `["[]"]`: **una skill fantasma llamada `[]`**.

El parser del framework (`tooling/frontmatter.mjs`) sí soporta arrays en línea, de ahí que
el schema no puddle detectarlo. La forma que el host entiende es la lista por items
(`  - valor`) o los valores separados por comas.

**Correcciones aplicadas:**

- `capabilities/agents/fooday-explorador.md` y `capabilities/agents/fooday-explorer.md`:
  se elimina `skills: []` (con `inheritSkills: false` no se hereda ninguna skill) y se
  documenta por qué, con la forma correcta por si algún día se declaran.
- `tooling/verify.mjs`: nueva regla **`E-HOST`** que rechaza `clave: [...]` en las claves
  de lista que el host lee (`tools`, `excludeTools`, `skills`, `defaultReads`, `aliases`,
  `alias`, `allowedAgents`, `skill`, `skillPath`).
- `tests/mutations.mjs`: mutación `E-HOST/array-en-linea` que la verifica.
- `tests/f6-explorador-migration.test.mjs`: dos pruebas nuevas — ningún agente del
  framework usa arrays en línea, y el host real no ve skills fantasma en el migrado.

---

## 6 · Pruebas ejecutadas

| suite | comando | resultado |
|---|---|---|
| framework (completa) | `npm test` | **112/112** ✔ (antes de F6: 94 — 93 en verde y 1 saltado —; +18 pruebas) |
| verificador del framework | `npm run verify` | **0 errores, 0 avisos, 0 info** ✔ |
| fooday-shell (regresión) | `npm test` | **91/91** ✔ |
| piloto F6 | `node tooling/pilot-f6-explorador.mjs` | **EQUIVALENCIA DEMOSTRADA** ✔ (~2 min) |

La regresión de fooday-shell incluye el contrato de paquetes que carga el framework real
(`test/contract/packages.test.ts`): la skill `fooday-repo-map`, el prompt `fooday-plan` y
la extensión `fooday-manifest.ts` se siguen descubriendo sin cambios.

Las 18 pruebas que suma F6 al framework son: las 9 del fichero de migración, el contrato
de agente generalizado (ahora se ejecuta para cada agente del manifiesto, no sólo para
`fooday-explorer`), el contrato público congelado ampliado al agente nuevo, y la mutación
que comprueba la nueva regla `E-HOST`.

---

## 7 · Cómo reproducirlo

```bash
cd ~/repos/fooday-agent-framework
npm test                    # 112 pruebas del framework
npm run verify              # verificador: 0/0/0
node tooling/pilot-f6-explorador.mjs   # piloto antes/después con ejecución real
cd ../fooday-shell && npm test          # 91 pruebas de regresión del shell
```

El piloto es reproducible y no toca el agente original: work en
`$HOME/.fooday/compat/f6/pilot` (`agent-before` con una copia del original,
`agent-after` con el framework como paquete). Variables: `PILOT_WORKSPACE`,
`PILOT_MODEL`, `PILOT_TIMEOUT_MS`, `PI_BIN`, `PI_SUBAGENTS_DIR`, `ORIGINAL_AGENT`.

---

## 8 · Fuera de alcance (deliberadamente)

- Los otros cuatro agentes de `equipo-dev` (oraculo, planificador, revisor, constructor)
  **no** se han migrado.
- `fooday-n8n` no se ha tocado.
- El agente original sigue en `~/.pi/agent/agents/explorador.md`, intacto.
- No hay push, ni despliegue, ni cambios de credenciales. El commit es local
  (`71e4ec8`) y no mueve ninguna etiqueta: `v0.1.0` sigue apuntando a `59920d5`.
