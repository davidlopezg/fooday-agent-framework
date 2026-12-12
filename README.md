# fooday-agent-framework

Framework reutilizable de capacidades de agente (skills, agentes y prompts) para **Pi** y,
mediante adaptadores, para otros hosts.

El objetivo no es acumular prompts: es un paquete **modular, verificable y compartible** donde
cada capacidad tiene un contrato declarado, se comprueba automáticamente y se puede registrar
en cualquier host sin duplicar contenido.

> **Estado:** v0.1.0 — F1, F2, F2.1, F3, **F2bis**, **F6** y **F4** implementadas y verificadas.
> **Publicado** en <https://github.com/davidlopezg/fooday-agent-framework> (público, MIT): se
> instala con `pi install git:github.com/davidlopezg/fooday-agent-framework`. Detalle completo del
> diseño en [`ARCHITECTURE.md`](./ARCHITECTURE.md), prueba contra el host real en
> [`docs/F2BIS-INFORME.md`](./docs/F2BIS-INFORME.md) y piloto de migración en
> [`docs/F6-INFORME.md`](./docs/F6-INFORME.md).

---

## Principios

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
│           └── fooday-manifest.ts  # extensión: modo cero-config + /fooday-doctor
├── capabilities/
│   ├── agents/                  # agentes (formato pi-subagents)
│   │   └── fooday-explorer.md
│   ├── prompts/                 # comandos de prompt (formato Pi)
│   │   └── fooday-plan.md
│   └── skills/                  # skills (formato Agent Skills)
│       └── fooday-repo-map/SKILL.md
├── docs/                        # informes históricos persistidos (fuera del tarball)
│   ├── F2-INFORME.md            # informe de F2 tal como se entregó
│   ├── F2BIS-INFORME.md         # verificación contra el host real (pi-subagents 0.90.0)
│   ├── evidencia/               # evidencia saneada de F2bis
│   └── PAQUETE-REVISION.md      # snapshot literal del repo al terminar F2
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
│   ├── fixtures/valid/          # mini-repo válido (todo lo mínimo, sin extras)
│   ├── mutations.mjs            # 27 mutaciones que provocan un error concreto
│   ├── no-regression.test.mjs   # contrato congelado + cobertura de mutaciones
│   ├── packaging.test.mjs       # el tarball se genera y es autosuficiente
│   └── verify.test.mjs          # suite node:test
└── tooling/
    ├── doctor.mjs               # lógica de diagnóstico (JS puro, sin dependencia de Pi)
    ├── frontmatter.mjs          # parser de frontmatter compartido (verificador y tests)
    ├── host-contract.mjs        # espejo verificado del validador de acceptance de pi-subagents
    ├── package.mjs              # empaquetado reproducible (npm pack + comprobaciones)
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
node --test                        # suite completa (88 tests)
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

---

## Uso con Pi

El paquete se consume en su sitio, sin copias. Cuatro formas, todas verificadas por
`tooling/probe.mjs` (variantes `m0`…`m5`):

```bash
# m0 · prueba puntual, sin tocar ninguna configuración
pi --skill ./capabilities/skills --prompt-template ./capabilities/prompts
```

```bash
# m1 · persistente: una entrada en ~/.pi/agent/settings.json (ruta relativa recomendada)
{
  "packages": ["../../repos/fooday-agent-framework"]
}
```

```bash
# m2 · persistente: el propio gestor de Pi
pi install /ruta/a/fooday-agent-framework
pi remove  /ruta/a/fooday-agent-framework
```

```bash
# m2-git · persistente, desde GitHub (F4 · repo público)
pi install git:github.com/davidlopezg/fooday-agent-framework
pi remove  git:github.com/davidlopezg/fooday-agent-framework
```

```bash
# m5 · cero-config: solo la extensión, sin escribir nada en settings.json
pi -e /ruta/a/fooday-agent-framework/adapters/pi/extensions/fooday-manifest.ts
```

`pi install` **no copia ficheros**: registra la ruta. Con la fuente `git:` Pi **clona** el repo en
`<agent-dir>/git/github.com/davidlopezg/fooday-agent-framework` y sirve los recursos desde ahí
(por eso la forma local es la preferible para desarrollo: se consume *in place*, sin copia).
Pi descubre entonces:

- `capabilities/skills/*/SKILL.md` → skills (se cargan con el prefijo `fooday-`).
- `capabilities/agents/*.md` → agentes de `pi-subagents`.
- `capabilities/prompts/*.md` → comandos de prompt (`/fooday-plan`).

Requisitos: **Pi ≥ 1.7.0** (declarado en `MANIFEST.json:requires.pi` y en el adapter). Verificado
ejecutando el mismo `tooling/probe.mjs` contra Pi `1.7.0` y Pi `1.9.0`: **148/148 checks en verde
en las dos versiones** y el mismo descubrimiento de skill, prompt, comando y agente. La evidencia
está en [`docs/evidencia/pi-compat-evidence.json`](./docs/evidencia/pi-compat-evidence.json).

### Modo cero-config

Cuando la extensión está cargada, Pi pregunta a las extensiones por sus recursos
(`resources_discover`). La extensión `fooday-manifest.ts` devuelve las rutas de sus skills y
prompts calculadas en runtime, así que **no hace falta tocar `settings.json` en absoluto**:

- Cero huella global: ideal para CI, pruebas y entornos efímeros.
- Los recursos se sirven **desde el repositorio**, sin copias.
- Si el framework ya está registrado como paquete, la extensión se aparta (no duplica el
  registro ni degrada la procedencia del recurso).

### `/fooday-doctor`

Comando de solo lectura que diagnostica la instalación:

```bash
pi -e ./adapters/pi/extensions/fooday-manifest.ts
> /fooday-doctor
```

Comprueba el manifiesto, la coherencia de versiones, las capacidades en disco, la coherencia de
ids, el frontmatter, el adaptador, la declaración de la extensión, la compatibilidad con la
versión del host, las copias en el entorno global y el modo de carga. Acepta `--json` para una
salida legible por máquina.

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
