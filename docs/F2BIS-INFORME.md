# Informe F2bis — verificación de `fooday-explorer` contra el host real

> **Estado: APROBADO — 40/40 checks en verde.**
> Superficie probada: `pi-subagents` 0.90.0 en una sesión real de Pi 1.9.0, con copia temporal y aislada,
> cargando el framework **in place** (sin copiar la definición del agente).
> Fecha de la ejecución: 2026-12-11.

---

## 1. Resumen ejecutivo

F2bis tenía un objetivo: **no basta con que el framework pase su propio verificador; la capacidad
publicada tiene que funcionar en el host real**. La prueba lo confirma y, por el camino, **descubrió
dos defectos reales del framework** que el verificador estático no podía detectar:

| # | Defecto | Síntoma en el host | Dónde estaba | Estado |
|---|---------|--------------------|--------------|--------|
| D1 | `acceptance` declarado como prosa YAML (`>-`) | el host **descarta el agente** al descubrirlo: `acceptance has invalid level '<prosa>'` | `capabilities/agents/fooday-explorer.md` | **Corregido** |
| D2 | `model: default` | la ejecución **aborta**: `Unknown subagent model 'default' in the active Pi model registry.` | `capabilities/agents/fooday-explorer.md` | **Corregido** |

Ambos eran **fallos del framework** (no del adaptador ni de la configuración de Pi). No se ocultó
ninguno mediante ajustes artificiales: el primer fallo se tapó con una clave `model` válida y el
segundo con un `acceptance` estructurado.

Con las correcciones, el mismo comando que fallaba ahora produce un mapa real del repositorio
explorado, con los criterios de aceptación **satisfechos y atestiguados por el propio host**.

La limpieza posterior destapó un tercer defecto, **menor y en el tooling**: `tooling/probe.mjs`
dejaba directorios temporales con **copias de `auth.json`** en `/tmp` (Pi los recreaba por escrito
asíncrono después del borrado). Corregido con un barrido final (`§8.1`).

---

## 2. Entorno y versiones

| Elemento | Valor |
|---|---|
| Node | `v26.3.1` |
| Pi | `1.9.0` |
| Host de subagentes | `pi-subagents@0.90.0` (npm) |
| Tarball | `https://registry.npmjs.org/pi-subagents/-/pi-subagents-0.90.0.tgz` |
| Integridad (esperada = calculada) | `sha512-C8fc4uXluFCiE9GhTlepSeYPOCZ44v4DfUMa8KTy7DS/6YKGay+ap96d7BzenlkUlM17dnlLUtbB5DlDJOMJ5Q==` |
| Plataforma | `android 5.10.246-android12-9-00012-g730d06ec05ff-ab15159037` |
| Modelo de la sesión | `minimax/MiniMax-M3.1-Flash` (heredado por el subagente) |

La versión de `pi-subagents` **no sehersupo**: se descargó el tarball publicado, se recalculó su
`sha512` y se comparó con el `dist.integrity` del registro. Ambos coinciden.

---

## 3. Cómo se reprodujo (comandos)

Todo el experimento vivió en `/data/data/com.termux/files/usr/tmp/` (fuera del repo y fuera de
`~/.pi/agent`):

```bash
# 1 · harness de la prueba (fuera del repo del framework)
/data/data/com.termux/files/usr/tmp/fooday-f2bis/f2bis.mjs

# 2 · ejecución (todo el andamiaje en el temporal; el entorno global no se toca)
FW_ROOT=$HOME/repos/fooday-agent-framework \
F2BIS_TMP=/data/data/com.termux/files/usr/tmp/f2bis-run \
node /data/data/com.termux/files/usr/tmp/fooday-f2bis/f2bis.mjs
```

El harness hace, por fases:

| Fase | Qué hace |
|---|---|
| 0–1 | Crea el proyecto de prueba (`demo-project`: `src/core/parser.js`, `src/core/util.js`, `src/services/payments.js`, `src/db/migrate.js`, `src/index.js`, `test/parser.test.js`, `package.json`) |
| 2 | `npm view` + `npm pack` + `npm install pi-subagents@0.90.0` en el temporal y verificación de integridad |
| 3 | Agent-dir temporal aislado (`--agent-dir`) con `settings.json` = `{ "packages": ["npm:pi-subagents@0.90.0", "<ruta del framework>"] }`; `auth.json` **copiado** (nunca escrito en el original) |
| 4 | Huella SHA-256 de 38 rutas: `~/.pi/agent`, `fooday-shell`, el framework y los 35 repos hermanos |
| 5–6 | Arranque de Pi en modo RPC: comandos registrados, `/subagents-doctor` (descubrimiento real) |
| 7 | **Ejecución real**: `/run fooday-explorer <tarea>` y análisis del transcript, los artefactos y el `meta.json` del host |
| 8 | Segunda huella: comparación byte a byte de las 38 rutas |
| 9–10 | Clasificación de fallos y volcado de evidencia |

Variables de entorno de la sesión aislada: `PI_OFFLINE=1` (Pi no puede instalar nada) y
`PI_SUBAGENTS_TEMP_ROOT=<temporal>/ps-temp` (los artefactos del subagente no salen del temporal).

---

## 4. Aislamiento (requisito 6)

| Comprobación | Resultado |
|---|---|
| `~/.pi/agent` sin cambios (contenidos y mtime) | ✔ sin añadidos ni eliminados |
| `fooday-shell` sin cambios | ✔ |
| Repo del framework sin cambios **durante** la prueba | ✔ |
| Los 35 repos hermanos sin cambios | ✔ |

El agent-dir temporal (con la copia de `pi-subagents` y el `auth.json` copiado) se eliminó al
terminar; el temporal completo se limpió conservando la evidencia en `docs/evidencia/`.

---

## 5. Los dos defectos encontrados (y por qué el verificador no los veía)

### D1 — `acceptance` como prosa: el host descarta el agente

`pi-subagents` valida `acceptance` contra un contrato estricto (`src/runs/shared/acceptance.js`,
`validateAcceptanceInput`). Los niveles válidos son `auto | none | attested | checked | verified`; un
texto libre no es ninguno de ellos y **el agente desaparece del descubrimiento**:

```text
acceptance has invalid level 'Devuelve una tabla con al menos 3 módulos, cada uno con ruta, responsabilidad, dependencias y una hipótesis de riesgo justificada.'
```

El verificador estático no lo detectaba porque comparaba la prosa contra su propio esquema, no contra
el validador del host.

**Corrección:** `acceptance` pasa a ser un objeto YAML con la forma que el host espera
(`level`, `criteria[{id,must,severity}]`, `evidence[]`), y el framework incorpora un **espejo
verificado** del validador del host (`tooling/host-contract.mjs`) más un test **diferencial**
(`tests/host-contract.test.mjs`) que compara, caso a caso, la réplica local con el validador real de
`pi-subagents` (17 casos válidos y 20 inválidos → mismo veredicto).

### D2 — `model: default`: la ejecución aborta

El token especial de `pi-subagents` para heredar el modelo del padre es `inherit`
(`src/runs/shared/model-resolution.js:34`), no `default`. Con `model: default` el host resuelve
contra su registro de modelos y aborta:

```text
Error: Run 'run' failed: Unknown subagent model 'default' in the active Pi model registry.
```

**Corrección:** eliminar `model` del frontmatter (hereda el del padre), y añadir al framework una
regla verificable (`E-HOST`): un `model` declarado sólo puede ser `inherit` o `provider/model`.
El esquema JSON aplica además un `pattern` equivalente.

---

## 6. Evidencia de que la capacidad funciona de verdad

Del `meta.json` que escribe el host (`docs/evidencia/f2bis-meta-host.json`):

```json
{
  "agent": "fooday-agent-framework.fooday-explorer",
  "model": "minimax/MiniMax-M3.1-Flash",
  "exitCode": 0,
  "acceptance": {
    "status": "attested",
    "explicit": true,
    "criteria": [
      { "id": "mapa-modulos", "status": "satisfied", "evidence": "Tabla con 7 módulos …" },
      { "id": "cero-escrituras", "status": "satisfied", "evidence": "Sólo se invocaron las herramientas de lectura (read, grep, find)…" }
    ],
    "changedFiles": [],
    "noStagedFiles": true,
    "diffSummary": "Sin cambios: exploración de sólo lectura."
  }
}
```

Lo que demuestra:

- **El host resolvió el contrato** tal y como el framework lo declara (`status: attested`, criterios
  y evidencias devueltos tal cual) — antes esto era imposible.
- **El modelo se heredó** del padre (`minimax/MiniMax-M3.1-Flash`), sin proveedor atado en el agente.
- **El id del agente lleva el ámbito del paquete** (`fooday-agent-framework.fooday-explorer`): el
  host lo descubrió desde el paquete del framework.
- **Cero escrituras**: `changedFiles: []`, `noStagedFiles: true`, y el transcript sólo contiene
  `read`, `find` y `grep` (nunca `bash`, `write` ni `edit`).
- **La salida cumple el formato declarado**: tabla de módulos con riesgo y señal, entrypoints y
  riesgos altos justificados (`docs/evidencia/f2bis-salida-agente.md`).

Comprobación de "in place" (3 pruebas, todas verdes): no hay ninguna copia de
`fooday-explorer.md` en el agent-dir temporal; el id del agente es el del paquete; y el prompt del
hijo contiene el texto distintivo del `.md` del framework (`Cartógrafo de repositorios`).

---

## 7. Limitaciones (lo que F2bis NO demuestra)

1. **Un solo host y una sola versión.** Se probó `pi-subagents 0.90.0` con `acceptance` y el
   prefijo de id `paquete.agente`. Otra versión del host puede cambiar el contrato: por eso el
   framework lleva el número de versión esperado (`--host-contract-version`) y avisa con `W-HOST`.
2. **No se probó Pi CLI interactivo ni otros proveedores de modelo.** La sesión fue RPC con
   `--provider minimax --model MiniMax-M3.1-Flash`.
3. **El proyecto de prueba es diminuto** (8 ficheros). La calidad del mapa refleja esa limitación:
   el propio subagente la dejó escrita en `residualRisks` ("Repo mínimo (8 ficheros) sin
   infraestructura").
4. **Sólo `fooday-explorer`.** Las demás capacidades del framework (skills, prompts, extensión
   propia) se comprobaron por presencia y registro, no por comportamiento equivalente.
5. **La evidencia cruda de la sesión (523 KB de `run.jsonl`) se eliminó** con el temporal; se
   conserva la evidencia saneada en `docs/evidencia/`.
6. **La red se usó sólo para descargar `pi-subagents@0.90.0`** del registro npm; dentro de la sesión
   de Pi, `PI_OFFLINE=1` impidió cualquier instalación.

---

## 8. Estado tras F2bis

- Verificador del framework: **88 tests, 88 pasan, 0 fallan, 0 saltados**.
  (El test de deriva contra upstream ya no se salta: `tests/agent-contract.test.mjs` busca ahora la
  copia de `pi-subagents` con la misma lógica que el verificador —`PI_SUBAGENTS_PATH` →
  `~/.pi/agent/npm/node_modules/pi-subagents` → `./node_modules/pi-subagents`— en lugar de exigir
  una variable de entorno específica.)
- F2bis: **40/40 checks verdes**.
- Repo sin commits, sin remoto, sin tags, sin publicación. **No se ha ejecutado ningún commit.**
- Temporales de la prueba eliminados (incluida la copia de `auth.json`): ver §8.1.

### 8.1 Limpieza de temporales (requisito 8)

Al terminar la prueba se eliminaron:

| Ruta | Contenido | Motivo |
|---|---|---|
| `$TMPDIR/f2bis-run/` | sesión RPC, copia aislada de `pi-subagents` 0.90.0, `agent-dir` temporal con una **copia de `auth.json`**, proyecto de prueba | recursos de prueba |
| `$TMPDIR/fooday-f2bis/` | harness `f2bis.mjs` | recurso de prueba |
| `$TMPDIR/fooday-probe.*/` (6 dirs) | `auth.json`, `models-store.json`, `settings.json` | residuos de ejecuciones anteriores del probe |

**Se conserva** la evidencia saneada en `docs/evidencia/` (`f2bis-evidence.json`,
`f2bis-meta-host.json`, `f2bis-doctor.txt`, `f2bis-salida-agente.md`), verificada sin valores de
credencial antes de borrar el temporal. `~/.pi/agent/auth.json` real: **intacto** (verificado tras
la limpieza).

**Defecto D3 (menor, en el *tooling*, no en las capacidades)** detectado al limpiar: `tooling/probe.mjs`
borraba el agent-dir **al final de cada variante**, pero Pi escribe `auth.json`/`models-store.json` de
forma asíncrona y podía **recrear el directorio después** del borrado, dejando copias de credenciales
en `/tmp` (6 directorios huérfanos). Corregido con un barrido final
(`sweepTempDirs()`) que elimina todos los directorios temporales creados por la ejecución y lo
informa: `temporales residuales: ninguno`.

### Preparación del primer commit `v0.1.0` (pendiente de tu confirmación)

El repo queda listo para que `git commit` produzca exactamente la release v0.1.0. Pasos ya aplicados o
listos:

1. `package.json` → `"version": "0.1.0"`.
2. `docs/F2BIS-INFORME.md` (este documento) y `docs/evidencia/` incluidos.
3. `README.md` y `ARCHITECTURE.md` con la sección de contrato del host.
4. `npm test` en verde (88/88).
5. `git add -A` **ejecutado**: los 45 ficheros del repo están en el índice (sin tarball, sin
   `node_modules`, sin `auth.json`).

Comandos **propuestos, no ejecutados**:

```bash
cd ~/repos/fooday-agent-framework
git commit -m "feat: fooday-agent-framework v0.1.0 — marco reutilizable con contrato verificado"
git tag -a v0.1.0 -m "fooday-agent-framework v0.1.0"
```

> No he ejecutado `git commit` ni `git tag`: quedan a la espera de tu confirmación.
> `git add -A` sí se ha ejecutado (es reversible: `git reset` deshace el índice) y no crea ningún
> commit ni tag.
