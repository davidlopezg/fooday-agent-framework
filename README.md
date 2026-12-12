# fooday-agent-framework

Framework reutilizable de capacidades de agente (skills, agentes y prompts) para **Pi** y,
mediante adaptadores, para otros hosts.

El objetivo no es acumular prompts: es un paquete **modular, verificable y compartible** donde
cada capacidad tiene un contrato declarado, se comprueba automáticamente y se puede registrar
en cualquier host sin duplicar contenido.

> **Estado:** v0.3.0 — F1, F2, F2.1, F3, **F2bis**, **F4**, **F6**, **F7** y **F8** implementadas
> y verificadas.
> **Publicado** en <https://github.com/davidlopezg/fooday-agent-framework> (público, MIT).
> Detalle completo del diseño en [`ARCHITECTURE.md`](./ARCHITECTURE.md), prueba contra el host
> real en [`docs/F2BIS-INFORME.md`](./docs/F2BIS-INFORME.md), pilotos de migración en
> [`docs/F6-INFORME.md`](./docs/F6-INFORME.md) y [`docs/F7-INFORME.md`](./docs/F7-INFORME.md) y la
> integración de GitHub en [`docs/F8-INFORME.md`](./docs/F8-INFORME.md).

---

## Guía rápida (5 minutos)

### 1. Instalar

Elige **una** de las tres formas. Todas sirven los recursos **desde el repositorio**, sin copiar
ficheros a tu proyecto.

**A · Desde GitHub (lo normal para usar el framework)**

```bash
pi install git:github.com/davidlopezg/fooday-agent-framework
```

Pi clona el repo en `<agent-dir>/git/github.com/davidlopezg/fooday-agent-framework` y lo sirve
desde ahí. Es la forma que usa cualquiera que no sea el autor.

**B · Desde una copia local (si quieres desarrollar o modificar el framework)**

```bash
pi install /ruta/a/fooday-agent-framework
```

Se registra la ruta y se consume *in place*: lo que edites en el repo se ve inmediatamente,
sin reinstalar nada.

**C · Sin tocar ninguna configuración (CI, pruebas, entorno efímero)**

```bash
pi -e /ruta/a/fooday-agent-framework/adapters/pi/extensions/fooday-manifest.ts
```

Cero-config: no se escribe nada en `~/.pi/agent/settings.json`. Funciona igual, pero la extensión
tiene que estar cargada en cada sesión.

Requisitos: **Pi ≥ 1.7.0** (declarado en `MANIFEST.json:requires.pi` y en el adapter).

### 2. Comprobar que está bien

```bash
pi -e /ruta/a/fooday-agent-framework/adapters/pi/extensions/fooday-manifest.ts
> /fooday-doctor
```

`/fooday-doctor` es un comando de **solo lectura** que diagnostica la instalación: manifiesto,
versiones, capacidades en disco, colisiones con tu entorno global y modo de carga. Acepta
`--json` para una salida legible por máquina.

Si instalaste por la forma A o B, y ya tienes el repo a mano:

```bash
node tooling/verify.mjs     # verifica el repositorio entero: 0 errores = correcto
```

### 3. Usar

Dentro de una sesión de Pi:

```text
/fooday-plan <objetivo>              # genera un plan: pasos, ficheros, riesgos, verificación
/skill:fooday-repo-map               # mapea el repositorio donde estás
/skill:fooday-equipo                 # el equipo de subagentes: cadena, briefs y reglas
/run fooday-explorador <lo que sea>  # lanza un rol del equipo sobre una tarea
```

Los agentes también se pueden lanzar desde el agente principal con la herramienta `subagent`
(código o(json)…) o con un bloque `js` de *workflow* para encadenar varios:

```js
const exploracion = await runs.run("exploracion", { agent: "fooday-explorador", task: "mapea src/" });
const plan = await runs.run("plan", { agent: "fooday-planificador", task: "planifica: " + exploracion.output });
const cambios = await runs.run("implementacion", { agent: "fooday-constructor", task: "implementa: " + plan.output });
const revision = await runs.run("revision", { agent: "fooday-revisor", task: "revisa: " + cambios.output });
return { plan: plan.output, cambios: cambios.output, revision: revision.output };
```

(El bloque `js` va **en el mismo mensaje** que la llamada `subagent` con `workflow: true`.)

La skill `fooday-equipo` explica la cadena, las reglas (un solo escritor, el padre decide,
brief explícito, nada de publicación) y las plantillas de brief por rol.

### 4. Actualizar

```bash
pi update git:github.com/davidlopezg/fooday-agent-framework   # actualiza el paquete de GitHub
pi update                                                      # actualiza todos los paquetes
```

Para una instalación por GitHub, `update` hace `git fetch` + reset del clon y reinstala las
dependencias. Si usas la **forma B** (ruta local), no hay nada que actualizar en Pi: tu copia ya
está viva, así que basta con `git pull` en ella.

### 5. Desinstalar

```bash
pi remove git:github.com/davidlopezg/fooday-agent-framework
pi remove /ruta/a/fooday-agent-framework
```

`remove` borra el registro y, en el caso de GitHub, el clon; no toca tus proyectos.

---

## Qué incluye

| Tipo | Identificador | Qué hace | Cómo se usa |
|---|---|---|---|
| Prompt | `fooday-plan` | Convierte un objetivo en un plan verificable (pasos, ficheros, riesgos) | `/fooday-plan <objetivo>` |
| Skill | `fooday-repo-map` | Mapea un repositorio: módulos, entradas, dependencias y riesgo por módulo | `/skill:fooday-repo-map` |
| Skill | `fooday-equipo` | Equipo de 5 subagentes con cadena, briefs y reglas de trabajo en cadena | `/skill:fooday-equipo` |
| Agente | `fooday-explorer` | Explorador de solo lectura: mapa de módulos con riesgos | `/run fooday-explorer …` |
| Agente | `fooday-explorador` | Explorador heredado de `equipo-dev`: mapa del repo, ficheros clave, hallazgos con ruta | `/run fooday-explorador …` |
| Agente | `fooday-oraculo` | Segunda opinión crítica: cuestiona planes y ordena riesgos por severidad | `/run fooday-oraculo …` |
| Agente | `fooday-planificador` | Convierte objetivo + hallazgos en un plan con alcance y criterios de aceptación | `/run fooday-planificador …` |
| Agente | `fooday-constructor` | **Único rol que escribe**: implementa el plan y reporta la verificación real | `/run fooday-constructor …` |
| Agente | `fooday-revisor` | Audita lo implementado: hallazgos por severidad con ruta y escenario | `/run fooday-revisor …` |
| Comando | `fooday-doctor` | Diagnóstico de solo lectura de la instalación | `/fooday-doctor` |

### El equipo, en orden

```text
explorador  →  planificador  →  constructor  →  revisor
                  (lee)          (lee)          (lee)
                                (escribe)
                 └──── oráculo: segunda opinión, en cualquier punto ────┘
```

Reglas que la skill `fooday-equipo` fija y que los agentes respetan:

- **Un solo escritor.** Sólo `fooday-constructor` modifica ficheros; el resto es de solo lectura.
- **El padre decide.** El agente que lanza la cadena es quien encadena, escala o para.
- **Brief explícito.** Cada rol recibe qué hacer, con qué contexto y con qué criterio de aceptación.
- **Sin publicación.** Nadie hace commit, push ni despliegue salvo que la tarea lo pida.
- **Sin secretos.** Los briefs no llevan credenciales ni datos sensibles.

---

## Comandos

| Comando | Qué hace | Dónde está |
|---|---|---|
| `/fooday-plan <objetivo>` | Genera un plan de trabajo a partir de un objetivo | `capabilities/prompts/fooday-plan.md` |
| `/fooday-doctor` | Diagnostica la instalación (solo lectura) | `adapters/pi/extensions/fooday-manifest.ts` |
| `/fooday-issue <nº>` | Convierte una issue de GitHub en un Pull Request (opcional) | `adapters/pi/extensions/fooday-issue.ts` |
| `/skill:fooday-repo-map` | Mapea el repositorio actual | `capabilities/skills/fooday-repo-map/` |
| `/skill:fooday-equipo` | Describe el equipo, la cadena y los briefs | `capabilities/skills/fooday-equipo/` |
| `/run <agente> <tarea>` | Lanza un subagente (de `pi-subagents`) | `capabilities/agents/` |
| `pi install <fuente>` | Instala el paquete (ruta o `git:github.com/…`) | gestor de paquetes de Pi |
| `pi update [fuente]` | Actualiza el paquete (o todos) | gestor de paquetes de Pi |
| `pi remove <fuente>` | Desinstala el paquete | gestor de paquetes de Pi |
| `pi list` | Lista los paquetes y capacidades registradas | gestor de paquetes de Pi |

---

## GitHub: de una issue a un Pull Request

Módulo **opcional** (`integrations/github/`): el framework **no depende de GitHub**. Sin `gh`,
sin remoto y sin configuración, todo lo demás (capacidades, agentes, prompts, `/fooday-doctor`)
funciona igual. Es la única parte del paquete que usa la red, y siempre a través de la CLI `gh`
con las credenciales que ya tenga el entorno: el framework **nunca lee, copia ni escribe el token**
y lo redacta (`integrations/github/redact.mjs`) en todo lo que sale hacia fuera.

```text
/fooday-issue 42
   issue → rama → worktree → explorador → planificador → constructor → pruebas → revisor → PR
```

- **Una issue = una rama = un Pull Request**: los cuatro agentes trabajan sobre ese worktree.
- El PR se crea o se actualiza con `Closes #42`; **nunca se fusiona**: el merge es humano.
- Nada se borra si el PR se cerró sin fusionar; la limpieza exige `MERGED`.
- Si se interrumpe, `/fooday-issue 42 --resume` retoma donde se quedó (rama y worktree intactos).
- Preflight y permissions: `issues:read` + `pull_requests:write`; mínimo privilegio.
- Detalle completo (variables, CLI, ciclo de vida, límites): [`integrations/github/README.md`](integrations/github/README.md).

Prerrequisitos: `gh` autenticado (`gh auth login`) y `pi` en el `PATH`.

---

| # | Principio | Qué significa en la práctica |
|---|---|---|
| D-A | **Formato canónico = formato nativo del host** | Las capacidades se escriben en el formato que Pi ya entiende (frontmatter de Agent Skills, de pi-subagents y de prompts). No hay DSL intermedio que traducir. |
| D-B | **Prefijo `fooday-` obligatorio** | Un recurso de paquete tiene menor precedencia que uno de usuario (`dist/core/package-manager.js`). El prefijo evita el *shadowing* silencioso. |
| D-C | **`MANIFEST.json` = qué; `package.json` = dónde** | El manifest es el índice canónico y neutro de capacidades; los `globs` de `package.json` son el mecanismo de carga. El verificador exige cobertura 1:1 entre ambos. |
| D-D | **Consumo *in place*** | El framework se consume desde su ruta; no se copia contenido al proyecto que lo usa. |
| D-E | **Un solo paquete de Pi** | Un único `package.json` en la raíz; nada de paquetes anidados. |
| D-F | **Fuera de alcance en v0** | Temas, cadenas propias, motor de reglas, migración de componentes existentes. Ver §10 de `ARCHITECTURE.md`. |

---

## Estructura

```text
fooday-agent-framework/
├── ARCHITECTURE.md              # diseño completo (contratos, validación, riesgos)
├── LICENSE                      # MIT
├── MANIFEST.json                # índice canónico de capacidades
├── package.json                 # "dónde": globs que carga Pi + scripts
├── adapters/
│   ├── README.md                # cómo declarar y añadir un adapter
│   └── pi/
│       ├── adapter.json          # contrato del host "pi" (+ commands[])
│       └── extensions/
│           ├── fooday-manifest.ts  # extensión: modo cero-config + /fooday-doctor
│           └── fooday-issue.ts    # extensión: /fooday-issue (integración de GitHub)
├── capabilities/
│   ├── agents/                  # agentes (formato pi-subagents)
│   │   ├── fooday-explorer.md
│   │   ├── fooday-explorador.md
│   │   ├── fooday-oraculo.md
│   │   ├── fooday-planificador.md
│   │   ├── fooday-constructor.md
│   │   └── fooday-revisor.md
│   ├── prompts/                 # comandos de prompt (formato Pi)
│   │   └── fooday-plan.md
│   └── skills/                  # skills (formato Agent Skills)
│       ├── fooday-repo-map/SKILL.md
│       └── fooday-equipo/SKILL.md
├── docs/                        # informes históricos persistidos (fuera del tarball)
│   ├── F2-INFORME.md            # informe de F2 tal como se entregó
│   ├── F2BIS-INFORME.md         # verificación contra el host real (pi-subagents 0.90.0)
│   ├── F6-INFORME.md            # piloto de migración del explorador
│   ├── F7-INFORME.md            # piloto de migración del equipo completo
│   ├── evidencia/               # evidencia saneada de F2bis, F6 y F7
│   └── PAQUETE-REVISION.md      # snapshot literal del repo al terminar F2
├── integrations/                # GitHub (opcional): issue → rama → PR
│   └── github/
│       ├── README.md             # guía: instalación, uso, ciclo de vida, límites
│       ├── index.mjs             # fachada: runIssue / statusIssue / cleanupIssue
│       ├── orchestrator.mjs      # fases del flujo, reanudación, bloqueo y publicación
│       ├── agents.mjs            # lanzador de subagentes (modo RPC de Pi)
│       ├── branches.mjs          # nombre de rama, divergencia, rama base
│       ├── worktrees.mjs         # worktree por issue (nunca pisa otro)
│       ├── issues.mjs            # issue → brief (resumen, criterios de aceptación)
│       ├── briefs.mjs            # brief explícito por fase
│       ├── pr.mjs                # título y cuerpo del Pull Request (con redacción)
│       ├── gh-client.mjs         # acceso a `gh` (sin ninguna operación de merge)
│       ├── state.mjs             # estado, bitácora y cerrojo por issue
│       ├── redact.mjs            # redacción de tokens y cabeceras de autorización
│       ├── config.mjs            # repositorio, rama base y rutas
│       ├── exec.mjs              # ejecutor de procesos y clasificación de errores
│       └── cli.mjs               # CLI: issue | status | cleanup | doctor
├── schemas/                     # contratos JSON Schema (fuente de verdad)
│   ├── adapter.schema.json
│   ├── agent.schema.json
│   ├── manifest.schema.json
│   ├── prompt.schema.json
│   └── skill.schema.json
├── tests/
│   ├── agent-contract.test.mjs  # contrato aislado del agente (sin pi-subagents global)
│   ├── host-contract.test.mjs   # el agente cumple el contrato REAL de pi-subagents (diferencial)
│   ├── discovery.test.mjs       # integración: descubrimiento sin copia (requiere `pi`)
│   ├── doctor.test.mjs          # diagnóstico + modo cero-config (unitario + integración)
│   ├── f6-explorador-migration.test.mjs  # migración del explorador: no destructividad
│   ├── f7-equipo-migration.test.mjs     # migración del equipo: no destructividad
│   ├── fixtures/valid/          # mini-repo válido (todo lo mínimo, sin extras)
│   ├── github-client.test.mjs   # cliente de `gh`: errores, permisos, sin merge
│   ├── github-issues.test.mjs   # brief de la issue y criterios de aceptación
│   ├── github-git.test.mjs      # ramas, divergencia, base y worktrees
│   ├── github-flow.test.mjs     # flujo completo con GitHub simulado
│   ├── github-extension.test.mjs# interfaz: comando, CLI y nada de merge
│   ├── github-fixture.mjs       # laboratorio: `gh` y remoto git simulados (sin red)
│   ├── mutations.mjs            # 27 mutaciones que provocan un error concreto
│   ├── no-regression.test.mjs   # contrato congelado + cobertura de mutaciones
│   ├── packaging.test.mjs       # el tarball se genera y es autosuficiente
│   └── verify.test.mjs          # suite node:test
└── tooling/
    ├── doctor.mjs               # lógica de diagnóstico (JS puro, sin dependencia de Pi)
    ├── frontmatter.mjs          # parser de frontmatter compartido (verificador y tests)
    ├── host-contract.mjs        # espejo verificado del validador de acceptance de pi-subagents
    ├── package.mjs              # empaquetado reproducible (npm pack + comprobaciones)
    ├── pilot-f6-explorador.mjs  # piloto de migración (1 agente, config + ejecución real)
    ├── pilot-migracion.mjs      # piloto de migración (matriz de agentes, config + ejecución real)
    ├── probe.mjs                # T2 reproducible: variantes m0 … m5
    └── verify.mjs               # verificador estático (sin deps, sin red)
```

---

## Verificación

El verificador es la puerta de calidad: **lee, no escribe**; no necesita Pi, ni red, ni credenciales.

```bash
node tooling/verify.mjs            # verifica el repositorio (exit 0 = ok, 1 = errores)
node tooling/verify.mjs --env      # además comprueba colisiones con ~/.pi/agent
node tooling/verify.mjs --json     # salida legible por máquina
node tooling/verify.mjs --host-contract <ruta-de-pi-subagents>   # valida contra el host real
node --test                        # suite completa
node tooling/package.mjs --check   # empaquetado reproducible (tarball y copia descomprimida)
node tooling/probe.mjs --all       # 6 variantes contra el Pi instalado (m0 … m5)
```

Códigos de error: `E-SCHEMA`, `E-PATH`, `E-NAME`, `E-DUP`, `E-DEP`, `E-COVERAGE`, `E-ADAPTER`,
`E-ADAPTER-VER`, `E-UNEXPOSED`, `E-EXT`, `E-PACKAGE`, `E-SHADOW`, `E-HOST`, `W-ORPHAN`, `W-HOST`.
Tabla completa en `ARCHITECTURE.md` §5.1.

La suite de pruebas **no prueba que el código funciona**: prueba que el verificador **detecta**
cada clase de error. Cada mutación parte de una copia temporal del fixture válido, provoca un
fallo concreto y comprueba que aparece el código esperado con el exit code correcto.

### Qué prueba cada capa

| Capa | Fichero | Qué demuestra | Red |
|---|---|---|---|
| Estática | `tests/verify.test.mjs` | El verificador detecta cada clase de error (27 mutaciones) | no |
| Contrato | `tests/agent-contract.test.mjs` | El agente cumple el contrato de pi-subagents (campos, herramientas, descubrimiento, no-eclipse) | no |
| Contrato del host | `tests/host-contract.test.mjs` | El `acceptance` del agente lo acepta el **validador real** de pi-subagents (test diferencial) | no |
| No regresión | `tests/no-regression.test.mjs` | El contrato público no cambia y ningún código de diagnóstico se queda sin mutación | no |
| Empaquetado | `tests/packaging.test.mjs` | El tarball se genera, no arrastra basura y la copia descomprimida pasa su propio `verify.mjs` | no |
| Diagnóstico | `tests/doctor.test.mjs` | La lógica del doctor y el modo cero-config (unitario + integración) | no |
| Integración | `tests/discovery.test.mjs` | Pi descubre la skill y el prompt **desde el repo**, sin copiar nada | no |
| Migración | `tests/f6-explorador-migration.test.mjs`, `tests/f7-equipo-migration.test.mjs` | Migrar un agente no destructivo: el original intacto, el prompt byte-idéntico, sólo campos canónicos añadidos | no |
| GitHub (opcional) | `tests/github-*.test.mjs` | El flujo issue → PR con `gh` y un remoto **simulados**: sin red, sin credenciales y sin merge | no |

### T2 reproducible: `tooling/probe.mjs`

```bash
node tooling/probe.mjs            # ejecuta las seis variantes (m0 … m5)
node tooling/probe.mjs m5 --json  # una sola variante, salida JSON
```

| Variante | Qué hace | Resultado esperado |
|---|---|---|
| `m0` | Flags: `--skill ./capabilities/skills --prompt-template ./capabilities/prompts` | Se sirven desde el repo, con `origin != "package"` |
| `m1` | `settings.json` temporal con una entrada de paquete | Se sirven desde el repo, con `origin == "package"` |
| `m2` | `pi install <repo>` → descubrimiento → `pi remove <repo>` | Instala por ruta (sin copia), y `remove` no deja rastro |
| `m3` | Paquete declarado en el entorno global de Pi | Se sirven desde el repo, con `scope == "user"` |
| `m4` | `npm pack` → descomprimir → consumir el tarball | La copia descomprimida sirve los recursos y pasa su propio `verify.mjs` |
| `m5` | Solo la extensión (`pi -e`), **sin `settings.json`** | Modo cero-config: los recursos se sirven desde el repo y `/fooday-doctor` responde |

Las seis variantes usan un `--agent-dir` temporal y comprueban, además, que la huella de
`~/.pi/agent` y la del repositorio no cambian.

### Detección de eclipses (`E-SHADOW`)

Un recurso de paquete tiene **menos precedencia** que uno de usuario: si el entorno global ya
define `fooday-plan`, el prompt global gana en silencio. `verify.mjs --env` lo detecta en tres
casos, todos como **aviso** (no rompen el repo, pero sí ocultan capacidades):

| Caso | Dónde se mira | Aviso |
|---|---|---|
| Colisión por nombre | `~/.pi/agent/skills`, `~/.agents/skills`, `~/.claude/skills`, `~/.pi/agent/prompts`, `~/.pi/agent/agents` | `"<id>" ya existe en el entorno global … y lo eclipsaría` |
| Doble registro | `~/.pi/agent/settings.json` → `packages` | `este framework ya está registrado globalmente …` |
| Doble presencia interna | `package.json` → globs de `pi.skills` / `pi.prompts` / `pi.subagents.agents` | `el recurso está cubierto por N patrones …` |

Los tres casos tienen mutación propia en `tests/mutations.mjs`.

### Verificación contra el host real (F2bis)

El verificador estático no basta: una capacidad puede pasar el esquema del framework y ser
**descartada por el host** al descubrirla. F2bis ejecutó `fooday-explorer` en una sesión real de
Pi 1.9.0 con `pi-subagents` 0.90.0 (copia temporal y aislada, verificada por `sha512`), cargando
el framework *in place*: **40/40 checks en verde**. Informe completo en
[`docs/F2BIS-INFORME.md`](./docs/F2BIS-INFORME.md).

Dos defectos **del framework** encontrados así (y corregidos):

| Defecto | Qué pasaba en el host | Corrección |
|---|---|---|
| `acceptance` como prosa | el host descarta el agente (`acceptance has invalid level …`) | `acceptance` como objeto YAML con la forma del host + espejo verificado en `tooling/host-contract.mjs` |
| `model: default` | la ejecución aborta (`Unknown subagent model 'default' …`) | sin `model` (hereda el del padre) o `inherit`; regla `E-HOST` y `pattern` en el esquema |

Para que no se repitan, el framework incorpora:

- `tooling/host-contract.mjs`: espejo **verificado** del validador de `acceptance` de pi-subagents;
  si hay una copia local del host, se usa el validador real en lugar del espejo.
- `tests/host-contract.test.mjs`: test **diferencial** (17 casos válidos + 20 inválidos) que exige
  que el espejo y el host coincidan, y que el agente real pase el pipeline del host.
- `E-HOST` / `W-HOST` en `verify.mjs`: el contrato del host se comprueba sin red ni Pi.

### Migraciones no destructivas (F6 · F7)

Los agentes heredados de `equipo-dev` se migraron al formato canónico **sin tocar los originales**:
el original sigue en su sitio, byte-idéntico, y su copia congelada vive en
`docs/referencia/equipo-dev/`. Lo único que cambia es el *envoltorio*: el cuerpo (el prompt de
sistema) es byte-idéntico y el frontmatter sólo añade campos canónicos (`package`, `advertise`,
`excludeTools`, `acceptance`, `defaultReads`, `timeoutMs`, `maxSubagentDepth`).

El piloto (`tooling/pilot-migracion.mjs`) no se queda en el papel: para cada rol compara la
**configuración efectiva** que resuelve el host campo a campo y ejecuta el agente **real** en Pi
sobre un repositorio de prueba, en copia aparte para original y migración, y compara informes y
escrituras. Evidencia: [`docs/evidencia/f7-equipo-evidence.json`](./docs/evidencia/f7-equipo-evidence.json).

---

## Distribución

`npm pack` produce un tarball determinista: `package.json#files` es la lista blanca y
`tooling/verify.mjs` falla (`E-PACKAGE`) si algún fichero imprescindible no está cubierto. El
paquete es **autosuficiente**: la copia descomprimida pasa su propio `verify.mjs` sin necesidad
del repositorio original. `package.json#files` es la lista blanca: el tarball incluye
`capabilities/`, `schemas/`, `adapters/`, `tooling/` y los cuatro ficheros raíz; **excluye**
`tests/`, `docs/` y `.gitignore`.

```bash
node tooling/package.mjs --check   # pack + extracción + verify de la copia
```

---

## Añadir una capacidad

1. Crear el recurso en `capabilities/<tipo>/<id>/` (o `<id>.md` para agentes y prompts).
2. Declararlo en `MANIFEST.json` con `id`, `path`, `description`, `requires`, `conflicts`.
3. Declararlo en `package.json` (globs) si no entra por los globs ya existentes.
4. Exponerlo en `adapters/<host>/adapter.json` (`exposes`).
5. `node tooling/verify.mjs` → debe salir con 0 errores.

El paso 5 es el que evita la deriva: si te saltas el 2, el 3 o el 4, el verificador falla.

---

## Licencia

MIT — ver [`LICENSE`](./LICENSE).
