# fooday-agent-framework — Especificación técnica v0.1

**Base verificada:** Pi `1.7.0` y `1.9.0` (`@earendil-works/pi-coding-agent`), pi-subagents `0.90.0`. Todo lo que sigue está contrastado con `docs/` de la instalación real y con `dist/core/package-manager.js` / `pi-subagents/src/agents/agents.js`. La compatibilidad con `1.7.0` (la versión que pinnea `fooday-shell`) está verificada con `tooling/probe.mjs` (148 checks en verde en cada versión) y con la carga real de la extensión + el descubrimiento del agente vía RPC; el resumen está en [`docs/evidencia/pi-compat-evidence.json`](./docs/evidencia/pi-compat-evidence.json).

**Estado del documento:** FASE 0 (especificación) cerrada. FASE 1 pendiente de autorización.

---

## 1. Decisiones de diseño (las que mandan sobre el resto)

| # | Decisión | Por qué (razón verificada) |
|---|---|---|
| D-A | **El formato canónico ES el formato nativo de Pi.** No hay DSL propietario ni formato intermedio. | Un `SKILL.md`, un `.md` de agente y un `.md` de prompt son legibles y ejecutables sin traducción. Un formato intermedio obliga a mantener un compilador/traductor: coste alto, valor cero. Portabilidad = "un skill Pi es un skill en cualquier host que implemente Agent Skills". |
| D-B | **Prefijo `fooday-` obligatorio** en `name` de skill, en nombre de archivo de prompt y en `name` de agente. | La precedencia de Pi es `project+settings(0) > project+auto(1) > user+settings(2) > user+auto(3) > package(4) > builtin(5)` (`resourcePrecedenceRank`, `package-manager.js:60-81`). Un recurso de **paquete** (rank 4) **pierde** contra uno de usuario (rank 3) con el mismo nombre -> *shadowing silencioso*. El prefijo hace la colisión estructuralmente imposible. No es estilo: es el único mecanismo que garantiza que instalar el framework no rompe el entorno. |
| D-C | **`MANIFEST.json` = índice neutro de host; `package.json` = "dónde", con globs.** Sin duplicar listas de archivos. | `MANIFEST.json` lleva el detalle por capacidad (id, descripción, deps, conflictos). `package.json` lleva solo globs (`./capabilities/skills`). El validador exige cobertura 1:1 entre ambos. Regla: **"dónde" en package.json, "qué" en MANIFEST.json.** |
| D-D | **El repositorio es la fuente de verdad; se consume "in place".** | `pi install <ruta local>` **no copia** (`install()` solo hace `existsSync` + `addSourceToSettings`, que escribe la ruta *relativa*). Y `pi -e/--skill/--prompt-template` cargan rutas explícitas. => Cero duplicación, cero build, cero desinstalación real. |
| D-E | **Un solo paquete Pi en la raíz**, con `pi.subagents.agents`. | El bloque `pi` + `pi.subagents.agents` del mismo `package.json` expone skills, prompts, extensiones y agentes de pi-subagents con **una sola entrada**. `extractSubagentPathsFromPackageRoot` (agents.js:270-300) lee `pi-subagents.agents` **y** `pi.subagents.agents`. Una entrada = una fuente de verdad. |
| D-F | **Fuera de v0 (explícitamente):** themes/brand, chains, "rules" propias, migración de `equipo-dev` o `fooday-n8n`. | "No diseñes lo que todavía no necesitamos". El theme ya existe en `~/.pi/agent/themes/fooday.json` y no bloquea nada; las chains son un concepto de pi-subagents que no usamos; migrar agentes está fuera del alcance de esta fase. |

---

## 2. Arquitectura definitiva

```
                    +------------------------------------------+
                    |  ADAPTERS/  (por host)                   |
                    |  Conocen el host. No contienen lógica.   |
                    |  pi/  -> extension .ts + adapter.json     |
                    +---------------+--------------------------+
                                    | expone (ids + contrato)
                    +---------------v--------------------------+
                    |  CAPABILITIES/  (núcleo, host-neutral)   |
                    |  skills/  agents/  prompts/               |
                    |  Formato nativo Agent Skills / pi-sub-   |
                    |  agents / pi prompt templates             |
                    +---------------+--------------------------+
                                    | indexa
                    +---------------v--------------------------+
                    |  MANIFEST.json  +  schemas/*.schema.json |
                    |  (índice, contratos, dependencias)       |
                    +---------------+--------------------------+
                                    | valida
                    +---------------v--------------------------+
                    |  TOOLING/  verify.mjs (estático)          |
                    |            probe.mjs  (Pi real, aislado) |
                    +------------------------------------------+
```

**Regla de dependencia:** `adapters -> capabilities -> manifest`. Nunca al revés. `capabilities/` no menciona Pi en ningún archivo (ni en frontmatter, ni en prosa). Un capability es texto ejecutable, no código.

**Regla de no-duplicación:** cada capability existe **exactamente una vez**, en `capabilities/`. Los adaptadores **referencian**, nunca copian. Si un host necesita un formato distinto, el adaptador **transforma en runtime** (no en disco).

---

## 3. Árbol de directorios definitivo

```
~/repos/fooday-agent-framework/
├── README.md                       # qué es, cómo se consume (3 modos), 1 comando de prueba
├── ARCHITECTURE.md                 # este documento, versionado
├── LICENSE                         # MIT
├── MANIFEST.json                   # ÍNDICE canónico (host-neutral)
├── package.json                    # MANIFIESTO Pi (keywords pi-package, pi{}, pi.subagents)
├── .gitignore
│
├── schemas/
│   ├── manifest.schema.json        # contrato de MANIFEST.json
│   ├── skill.schema.json           # contrato de frontmatter de skill
│   ├── agent.schema.json           # contrato de frontmatter de agente
│   ├── prompt.schema.json          # contrato de frontmatter de prompt
│   └── adapter.schema.json         # contrato de adapters/<host>/adapter.json
│
├── capabilities/                   # NÚCLEO — sin referencias a Pi
│   ├── skills/
│   │   └── fooday-<nombre>/
│   │       ├── SKILL.md            # frontmatter + cuerpo
│   │       └── references/         # opcional: material largo (docs, plantillas)
│   ├── agents/
│   │   └── fooday-<nombre>.md      # frontmatter + cuerpo
│   └── prompts/
│       └── fooday-<nombre>.md      # frontmatter + cuerpo con $ARGUMENTS
│
├── adapters/
│   ├── README.md                   # cómo añadir un adapter (contrato, no implementación)
│   └── pi/
│       └── adapter.json            # host, hostVersion, contract, exposes
│       # (extensions/fooday-manifest.ts → F3, no en v0.1)
│
├── tooling/
│   └── verify.mjs                  # validador estático (sin Pi, sin red)
│   # (probe.mjs → F2: prueba aislada con Pi real)
│
└── tests/
    ├── fixtures/
    │   └── valid/                  # árbol mínimo correcto (fixture base)
    ├── mutations.mjs               # 20 mutaciones: cada una provoca un fallo concreto
    └── verify.test.mjs             # runner (node --test)
```

> **Estado v0.1 (F1):** los elementos marcados como F2/F3 **no existen todavía**; el árbol real está
> en `README.md` y en §12.

**Fuera del repo (y no se tocan):** `~/.pi/agent/`, `~/.agents/`, `~/repos/fooday-shell/`, `~/repos/fooday-intelligence-core/`.

---

## 4. Contratos de datos

### 4.1 Capability de skill — `capabilities/skills/<id>/SKILL.md`

Formato nativo Agent Skills (lo que Pi implementa: `docs/skills.md`).

```yaml
---
name: fooday-audit-ux          # REQ · kebab-case, minúsculas/números/guiones, <=64,
                               #      sin guion inicial/final ni consecutivos, prefijo fooday-
description: Audita la usabilidad de una app y emite issues accionables.
                               # REQ · <=1024 chars
license: MIT                   # OPT
compatibility: pi>=1.7.0       # OPT
metadata:                      # OPT · namespace propio, Pi lo ignora
  fooday:
    id: fooday-audit-ux        # DEBE coincidir con MANIFEST.id
    maturity: beta             # draft|beta|stable
    requires: [fooday-evidence] # ids de capacidades del framework
    conflicts: []
    owner: equipo-dev
allowed-tools: Read, Grep, Bash   # OPT (Pi lo parsea pero hoy lo ignora)
disable-model-invocation: false  # OPT
---
```

Cuerpo con secciones obligatorias: **Cuándo usarla** · **Entradas** · **Procedimiento** (pasos) · **Salida** (formato exacto) · **Verificación** (cómo se sabe que se hizo bien).

### 4.2 Capability de agente — `capabilities/agents/<id>.md`

Formato nativo pi-subagents (`docs/agents.md:419-505`).

```yaml
---
name: fooday-explorer       # REQ · prefijo fooday- · debe coincidir con MANIFEST.id
description: Explora un repo y devuelve un mapa de módulos con riesgos.
                           # REQ
package: fooday-agent-framework
advertise: false
tools: Read, Grep, Glob       # allowlist estricto (sin `*` = sin tools)
excludeTools: Bash
model: default
thinking: medium
systemPromptMode: append     # replace|append
inheritProjectContext: true
inheritSkills: false
skills: []                    # ids de skills del framework que puede usar
acceptance: >-
  Devuelve tabla de módulos con al menos 3 rutas y una hipótesis de riesgo por módulo.
acceptanceRole: read-only
defaultReads: [package.json]
timeoutMs: 300000
maxSubagentDepth: 1
---
```

Cuerpo: **Rol** · **Contexto que recibe** · **Procedimiento** · **Criterios de aceptación** (espejo de `acceptance`) · **Formato de salida**.

> Nota de diseño: `acceptanceRole: read-only` por defecto en agentes de análisis — previene que un subagente "auditor" escriba en el repo sin querer. Es el mismo mecanismo que usa `pi-subagents` para distinguir lectura de escritura.

### 4.3 Capability de prompt — `capabilities/prompts/<id>.md`

Formato nativo pi prompt templates (`docs/prompt-templates.md`).

```yaml
---
description: Genera el plan de trabajo para un cambio pedido.   # OPT (si falta, usa 1ª línea)
argument-hint: "<objetivo>"                                       # OPT
---
```

- **El nombre del comando es el nombre del archivo** (`fooday-plan` -> `/fooday-plan`).
- Sustituciones soportadas nativamente: `$1`, `$@`, `$ARGUMENTS`, `${1:-default}`, `${@:-default}`, `${@:N}`, `${@:N:L}`.

### 4.4 `MANIFEST.json` — contenido mínimo

```json
{
  "$schema": "./schemas/manifest.schema.json",
  "name": "fooday-agent-framework",
  "version": "0.1.0",
  "description": "Capacidades reutilizables de agente (skills, agentes, prompts) para Pi y otros hosts.",
  "license": "MIT",
  "requires": { "pi": ">=1.7.0" },
  "capabilities": {
    "skills": [
      {
        "id": "fooday-audit-ux",
        "path": "capabilities/skills/fooday-audit-ux",
        "description": "Audita la usabilidad de una app y emite issues accionables.",
        "requires": [],
        "conflicts": [],
        "maturity": "beta"
      }
    ],
    "agents": [
      {
        "id": "fooday-explorer",
        "path": "capabilities/agents/fooday-explorer.md",
        "description": "Explora un repo y devuelve un mapa de módulos con riesgos.",
        "requires": [],
        "conflicts": []
      }
    ],
    "prompts": []
  }
}
```

**Por qué estos campos y no más** (todo lo que no está, no se necesita todavía):

| Campo | Razón de ser |
|---|---|
| `name`, `version`, `license` | Identidad y distribución (git/npm). `license` es requisito de distribución pública. |
| `requires.pi` | Permite que el adaptador **rechace** una versión de Pi no soportada (riesgo R2: fooday-shell pinnea 1.7.0). |
| `capabilities[].id` | Clave **estable** para referencias cruzadas (`requires`/`conflicts`) y para el índice. Regla dura: `id` == `name` del frontmatter == nombre del archivo. |
| `capabilities[].path` | Única fuente de verdad de ubicación; el validador comprueba existencia y cobertura. |
| `capabilities[].description` | Permite detectar divergencia con el frontmatter y generar un índice legible sin abrir 30 archivos. |
| `requires[]` | Dependencias **entre capacidades** -> "dependencias inexistentes". |
| `conflicts[]` | Pares que no pueden coexistir -> "incompatibilidades". |
| `maturity` | Permite a un host filtrar `draft` en producción sin leer archivos. |

**Descartado a propósito:** `checksum`/`hash` (duplica el control de versiones de git), `created`/`updated` (ruido), `author` (uno solo), `tags` (no consumido por nada aún), `dependencies` npm-level (los paquetes Pi se resuelven por git/path).

### 4.5 `adapters/<host>/adapter.json`

```json
{
  "$schema": "../../schemas/adapter.schema.json",
  "host": "pi",
  "hostVersion": ">=1.7.0",
  "contract": {
    "skills": "agent-skills/v1",
    "agents": "pi-subagents/v1",
    "prompts": "pi-prompt/v1"
  },
  "exposes": ["fooday-audit-ux", "fooday-explorer"]
}
```

---

## 5. Mecanismo de validación (`tooling/verify.mjs`)

Ejecución: `node tooling/verify.mjs` — **sin Pi, sin red, sin credenciales, exit code 0/1**. Es la puerta que CI y un humano ejecutan antes de tocar nada.

### 5.1 Reglas y códigos de error

| Código | Regla | Severidad |
|---|---|---|
| `E-SCHEMA` | JSON o YAML no parseable; campo obligatorio ausente o con tipo erróneo (`schemas/*.schema.json` como fuente de verdad) | error |
| `E-NAME` | `name` fuera de patrón (`^[a-z0-9]+(-[a-z0-9]+)*$`, <=64 chars) o sin prefijo `fooday-` | error |
| `E-DUP` | **Nombres duplicados**: dos capabilities con el mismo `id` en el manifest; dos skills con el mismo `name` en rutas distintas; `id` != `name` del frontmatter | error |
| `E-DEP` | **Dependencias inexistentes**: `requires[]` apunta a un `id` no declarado; dependencia circular | error |
| `E-PATH` | `path` no existe; `path` no corresponde al tipo (dir para skill, `.md` para agent/prompt); capability en disco sin declarar en el manifest (**componente no declarado**) | error |
| `E-UNEXPOSED` | Capability del manifest que ningún adapter `exposes` | aviso |
| `E-ADAPTER` | **Incompatibilidad entre adaptadores**: el mismo `id` expuesto por dos adapters con `contract` distinto | error |
| `E-ADAPTER-VER` | `hostVersion` del adapter no satisfecha por la versión de Pi detectada (si se ejecuta en la máquina) | error |
| `E-COVERAGE` | Un glob de `package.json:pi.{skills,prompts,extensions}` no cubre exactamente los archivos listados en el manifest (faltan o sobran) | error |
| `E-SHADOW` | Colisión real con el entorno: un `name` del manifest ya existe en `~/.pi/agent/skills/`, `~/.pi/agent/prompts/` o `~/.pi/agent/agents/` | aviso (con ruta concreta) |
| `E-EXT` | La extensión del adaptador no se cargaría: `package.json:pi.extensions` vacío, ninguna extensión implementa `resources_discover` (sin modo cero-config), o un `commands[]` del adapter que ninguna extensión registra | error (el último caso, aviso si hay una extensión en disco no cubierta) |
| `E-PACKAGE` | El tarball no sería determinista: `package.json:files` ausente o sin cubrir algún fichero imprescindible (manifiesto, esquemas, capacidades, `tooling/`, `adapters/`) | error |
| `E-HOST` | El host real **descartaría o abortaría** la capacidad: `acceptance` con un nivel o forma que `pi-subagents` no acepta, o un `model` que no existe en su registro de modelos | error |
| `W-ORPHAN` | Capability en disco sin entrada en `manifest` | aviso |
| `W-HOST` | Divergencia **no bloqueante** con el host: versión de `pi-subagents` distinta de la esperada, o un nivel de `acceptance` (`checked`/`verified`) en un agente de solo lectura | aviso |

**Sobre `E-SHADOW`:** aunque D-B hace la colisión improbable, el validador la **comprueba contra el entorno real** y avisa con la ruta exacta. Es la diferencia entre "creo que no rompo nada" y "lo he comprobado".

### 5.2 Detalle de "componentes no declarados en el manifest"

Dos direcciones, porque el fallo es simétrico:
- **Hacia abajo:** capability en `capabilities/**` que no aparece en `MANIFEST.json` -> `W-ORPHAN` (error si el directorio no está vacío, p. ej. `references/`).
- **Hacia arriba:** `MANIFEST.json` que declara una capacidad inexistente en disco -> `E-PATH`.
- **Cobertura:** la comparación con los globs de `package.json` (`E-COVERAGE`) es la que detecta que un archivo nuevo se coló sin registrar.

### 5.3 Detalle de "incompatibilidades entre adaptadores"

Definición precisa, verificable, sin heurísticas:

1. Se construyen los adapters en `adapters/*/adapter.json`.
2. Se agrupan sus `exposes[]` por `id`.
3. Para cada `id` con **>=2 adapters**:
   - Si los `contract` de los tipos que expone son **idénticos** -> compatible (el mismo capability se sirve en dos hosts). Aviso informativo.
   - Si difieren en algún campo de `contract` -> **incompatible** -> `E-ADAPTER`. Motivo: el mismo contenido no puede satisfacer dos contratos distintos a la vez; hay que duplicar el capability o definir una variante.
4. Para cada capability con `requires[]`: debe existir el `id` requerido **y** debe estar `exposed` por al menos un adapter cuyo `hostVersion` sea compatible. Si no -> `E-ADAPTER` ("dependencia no servible por ningún adapter presente").

Esto da "incompatibilidades entre adaptadores" como un concepto verificable en vez de un buzzword.

### 5.4 Contrato del host (`pi-subagents`) — verificado, no supuesto

El esquema del framework (`schemas/agent.schema.json`) describe lo que **creemos** que el host
acepta. La prueba F2bis demostró que eso no basta: dos capacidades **pasaban el verificador** y aun
así el host las rechazaba o abortaba su ejecución.

| Defecto (F2bis) | Comportamiento del host | Contrato real |
|---|---|---|
| `acceptance: >-` (prosa) | el agente **desaparece del descubrimiento** | `acceptance` es un objeto: `{level, criteria[{id,must,severity}], evidence[]}`; niveles `auto \| none \| attested \| checked \| verified` |
| `model: default` | la ejecución **aborta** antes de empezar | el token de herencia es `inherit` (`INHERIT_MODEL`); otro valor debe ser un id real `provider/model` |

De ahí la pieza nueva del framework:

- **`tooling/host-contract.mjs`** — espejo **verificado** del validador de `acceptance` de
  `pi-subagents` 0.90.0. Si el host está disponible en disco (`--host-contract <ruta>`,
  `PI_SUBAGENTS_PATH`, `~/.pi/agent/npm/node_modules/pi-subagents` o `./node_modules/pi-subagents`),
  se usa **el validador real** en lugar del espejo; si no, se usa el espejo y se avisa.
- **`tests/host-contract.test.mjs`** — test **diferencial**: 17 casos válidos y 20 inválidos; el
  espejo y el host deben coincidir caso a caso. Además reproduce el pipeline real del host
  (frontmatter -> YAML -> validación) sobre la capacidad publicada.
- **`E-HOST` / `W-HOST`** — el contrato del host se comprueba en `verify.mjs` sin red y sin Pi.

**Principio:** el framework no declara "sé compatible con pi-subagents"; declara **con qué versión**
(`--host-contract-version`, aviso `W-HOST` si no coincide) y **lo comprueba contra ella**.

---

## 6. Estrategia de distribución

### 6.1 Principio

> **Pi no necesita "instalar" nada para consumir el framework.** Los recursos de un paquete se resuelven por ruta. El framework se consume *en el sitio*. No hay copia, no hay build, no hay desinstalación real.

Evidencia: `install()` para tipo `local` -> `existsSync(resolved)` y `addSourceToSettings` (escribe ruta **relativa**); `remove()` para local -> no-op de FS + `removeSourceFromSettings`. Los skills/prompts/extensions de un paquete se localizan por sus rutas bajo la raíz del paquete.

### 6.2 Tres modos, de menos a más invasivo

| Modo | Comando | Toca `~/.pi/agent` | Copia archivos | Cuándo usarlo |
|---|---|---|---|---|
| **M0 · Repo, sin instalar** | `pi --skill ./capabilities/skills --prompt-template './capabilities/prompts/*.md'` (en v0.1; la extensión `fooday-manifest.ts` llega en F3) | No | No | Desarrollo, pruebas, CI |
| **M1 · Proyecto (recomendado)** | en `<proyecto>/.pi/settings.json`: `{"packages": ["../../fooday-agent-framework"]}` | No | No | Consumo por un proyecto (fooday-shell, fooday-intelligence-core) |
| **M2 · Global** | `pi install ~/repos/fooday-agent-framework` (o `pi install git:github.com/davidlopezg/fooday-agent-framework`) | Sí: **una línea** en `settings.json` | No (local/git) / sí (npm) | Distribución a varios proyectos |

**M1 es el modo por defecto** porque es reversible con un `rm` de una línea y **no requiere trust global**; el trust de proyecto (`pi -a`) es explícito y puntual.

### 6.3 Por qué una sola entrada `packages` cubre todo

Con `package.json` en la raíz del framework:

```json
{
  "name": "fooday-agent-framework",
  "keywords": ["pi-package"],
  "pi": {
    "skills": ["./capabilities/skills"],
    "prompts": ["./capabilities/prompts/*.md"],
    "subagents": {
      "agents": ["./capabilities/agents"]
    }
  },
  "peerDependencies": {
    "@earendil-works/pi-coding-agent": "*",
    "@earendil-works/pi-ai": "*",
    "@earendil-works/pi-agent-core": "*",
    "@earendil-works/pi-tui": "*",
    "typebox": "*"
  }
}
```

| Recurso | Ruta en el paquete | Quién lo descubre |
|---|---|---|
| Skills | `./capabilities/skills/**/SKILL.md` | Pi core — el glob apunta a una raíz; Pi descubre recursivamente los dirs con `SKILL.md` |
| Prompts | `./capabilities/prompts/*.md` | Pi core — glob explícito (necesario: los directorios convencionales solo cargan hijos `.md` directos) |
| Extensiones | `./adapters/pi/extensions/*.ts` | Pi core vía jiti — **no implementado en v0.1**; se añade en F3 (`pi.extensions`) |
| Agentes (pi-subagents) | `./capabilities/agents/` (directorio) | pi-subagents vía `pi.subagents.agents` -> `extractSubagentPathsFromPackageRoot` (agents.js:268-296): `agents.push({ dir: path.resolve(packageRoot, entry) })` y escaneo recursivo de `*.md` |

**Una sola línea de settings, tres tipos de recurso (+1 en F3), cero copias.**

### 6.4 Matriz de no-duplicación (requisito explícito de la tarea)

| Elemento | Dónde vive | Cómo lo ve el host | ¿Se duplica? |
|---|---|---|---|
| `capabilities/skills/**` | repo | `pi.skills` -> raíz del paquete | **No** (ruta) |
| `capabilities/agents/**` | repo | `pi.subagents.agents` -> raíz del paquete | **No** (ruta) |
| `capabilities/prompts/**` | repo | `pi.prompts` -> glob del paquete | **No** (ruta) |
| `adapters/pi/extensions/**` | repo | `pi.extensions` -> glob del paquete (F3) | **No** (ruta) |
| `MANIFEST.json` | repo | leído por `tooling/verify.mjs` y, en F3, por `fooday-manifest.ts` (`/fooday-doctor`) | **No** |
| `schemas/**` | repo | usados por `tooling/verify.mjs` | **No** |
| Skills/agents/prompts existentes de `~/.pi/agent/` | entorno | intactos | **No** (no se tocan) |

**Copia real solo en un caso:** si el framework se publica en **npm** (npm siempre copia a `node_modules/`). Por eso v0 usa **rutas locales/git**, y npm queda como decisión posterior (D-P1), no como necesidad inmediata.

### 6.5 Modo cero-config (sin settings, sin flags) — **implementado en F3**

La extensión `adapters/pi/extensions/fooday-manifest.ts` usa el evento `resources_discover` (se dispara tras `session_start`) para devolver rutas de recursos calculadas en runtime:

```ts
// ExtensionAPI -> resources_discover -> { skillPaths, promptPaths, themePaths }
export default function foodayManifest(pi) {
  const root = frameworkRoot();                       // <raíz>/adapters/pi/extensions -> ../../..
  pi.on("resources_discover", async () => {
    const { skillPaths, promptPaths } = capabilityPaths(root);
    // Si el manifiesto `pi` del paquete ya sirvió estos recursos, la extensión
    // se aparta: repetirlos degradaría su procedencia (origin/scope).
    if (alreadyRegistered(pi, [...skillPaths, ...promptPaths])) return {};
    return { skillPaths, promptPaths };
  });
  pi.registerCommand("fooday-doctor", { /* ... */ });
}
```

Dos detalles que la implementación fija y que el diseño inicial no explicitaba:

1. **Las rutas son de *fichero*, no de directorio.** El gestor de paquetes de Pi expande
   `pi.skills` a `<skill>/SKILL.md` y `pi.prompts` a `<prompt>.md`; si la extensión devolviera
   directorios, la misma capacidad se registraría dos veces con dos procedencias distintas.
2. **Deduplicación en runtime.** `pi.getCommands()` permite saber si otro mecanismo (el manifiesto
   `pi` del paquete) ya sirvió esos recursos; en ese caso la extensión devuelve `{}` y el paquete
   conserva `origin="package"`, `scope="user"`.

Ventajas: **no requiere tocar `settings.json` en absoluto** -> cero huella global, ideal para CI y para el modo M0. Limitación: solo funciona si la extensión está cargada (`-e` o paquete), y `resources_discover` se dispara tras `session_start`.

**Decisión:** el modo cero-config es **una capacidad del adaptador `pi`**, no un mecanismo genérico del núcleo. El núcleo no sabe nada de hosts.

### 6.6 Reversibilidad (requisito explícito de la tarea)

| Acción | Reverso | Huella |
|---|---|---|
| `pi install ./ruta-local` | `pi remove ./ruta-local` -> quita la entrada de `settings.json` | 1 línea en `settings.json` (path relativo) |
| `packages: [...]` en `.pi/settings.json` | borrar la entrada | 1 línea en un archivo de proyecto |
| Flags `-e/--skill/--prompt-template` | cerrar el proceso | 0 (solo `tmp/extensions/` para paquetes `-e`) |
| `pi --agent-dir <tmp>` | `rm -rf <tmp>` | 0 en `~/.pi/agent` |
| Nunca `cp` al agent dir | — | **0** |

---

## 7. Plan de pruebas

### T1 · Verificación estática (obligatoria, sin Pi)

```bash
node tooling/verify.mjs   # exit 0 = ok, 1 = errores
node --test               # suite completa (node:test)
```

Cubre las 11 reglas de §5.1. Implementación adoptada: **un único fixture válido** (`tests/fixtures/valid/`, el mínimo completo) + **22 mutaciones** (`tests/mutations.mjs`). Cada mutación copia el fixture a un directorio temporal, provoca **un** fallo concreto (schema, ruta, prefijo, duplicado, dependencia, cobertura, adapter, versión de host o shadowing) y comprueba que aparece el código esperado con el código de salida correcto. Equivalente a un `fixtures/invalid/<regla>/` por código, pero con menos archivos y sin duplicar el fixture válido.

Tres de las 22 mutaciones cubren los tres casos de `E-SHADOW` (§5.4): colisión por nombre en el entorno global, doble registro en `settings.json` y doble presencia interna por globs solapados.

Además se comprueba que **el verificador no modifica el repositorio que verifica** (snapshot de rutas, tamaños y mtimes) y que el fixture original queda intacto tras todas las mutaciones.

**Criterio:** `verify.mjs` es determinista, offline, <2 s, y su salida es apta para CI.

### T2 · Prueba de instalación reversible y aislada (requisito explícito de la tarea)

Objetivo: demostrar que Pi **realmente** descubre los recursos del framework, que vienen **del repo y no de una copia**, y que el entorno global **no cambia**.

```bash
# 1. Manifiesto del entorno global ANTES
find ~/.pi/agent -maxdepth 2 -type f | sort | sha256sum > /tmp/env.before

# 2. Agent dir temporal aislado (nada global se toca)
TMP=$(mktemp -d "$HOME/.cache/fooday-probe.XXXX")
cat > "$TMP/settings.json" <<JSON
{ "packages": ["$HOME/repos/fooday-agent-framework"] }
JSON

# 3. Pi real, aislado, en RPC (sin modelo -> sin credenciales)
printf '{"type":"get_commands"}\n' | \
  pi --agent-dir "$TMP" --mode rpc --no-session > "$TMP/out.jsonl"

# 4. Aserciones sobre out.jsonl
#    a) existe un comando "skill:fooday-*"           -> skill descubierta
#    b) existe source:"prompt" con sourceInfo.path bajo .../capabilities/prompts
#    c) sourceInfo.path de cada capability apunta al REPO, no a $TMP
#       -> prueba de NO-COPIA
#    d) NO aparece ninguna capability en ~/.pi/agent (sourceInfo.scope != "user")

# 5. Reversibilidad
rm -rf "$TMP"
find ~/.pi/agent -maxdepth 2 -type f | sort | sha256sum > /tmp/env.after
diff /tmp/env.before /tmp/env.after && echo "ENTORNO GLOBAL INTACTO"
```

**Por qué RPC y no `--print`:** `--mode rpc` responde a `get_commands` **sin llamar al modelo**, por tanto **sin credenciales y sin red**; y devuelve `sourceInfo.path` absoluto, que es lo que permite probar la no-copia. (`pi.getCommands()` dentro de una extensión devuelve la misma forma: `sourceInfo.scope` ∈ user/project/temporary.)

**Variante M0 (flags, sin settings):**

```bash
pi --agent-dir "$TMP" --mode rpc --no-session \
   --skill ./capabilities/skills \
   --prompt-template './capabilities/prompts/*.md'
```

**Variante M2 (instalación real y su reverso):**

```bash
pi --agent-dir "$TMP" install ./repos/fooday-agent-framework
pi --agent-dir "$TMP" install --list | grep fooday-agent-framework
pi --agent-dir "$TMP" remove ./repos/fooday-agent-framework
# después: settings.json sin la entrada y sin archivos copiados
```

#### T2 · Implementada en `tooling/probe.mjs` (F2, 2025-12-11)

El procedimiento manual quedó encapsulado en **`tooling/probe.mjs`**, que es repetible y devuelve
código de salida (`0` verde, `1` fallos, `2` no ejecutable):

```bash
node tooling/probe.mjs            # las tres variantes
node tooling/probe.mjs m1 --json  # una variante, salida JSON
node tooling/probe.mjs --help
```

| Variante | Mecanismo | Aserciones específicas |
|---|---|---|
| `m0` | `--skill ./capabilities/skills --prompt-template ./capabilities/prompts` | los recursos vienen de flags: `origin != "package"` |
| `m1` | `settings.json` temporal con **ruta relativa** al repo | `origin == "package"` y `sourceInfo.path` dentro del repo |
| `m2` | `pi install <repo>` → descubrimiento → `pi remove <repo>` | la entrada es relativa, resuelve al repo, `remove` no deja copias |

Comunes a las tres: la skill y el prompt se descubren, cada comando se sirve **desde el repo**
(`sin-copia:<cmd>`), ninguno se sirve desde el agent-dir temporal (`no-copia-en-tmp:<cmd>`), el
agent-dir no contiene copias, la huella de `~/.pi/agent` no cambia (`entorno-global-intacto`), la
huella del repo no cambia (`repo-intacto`) y el agent-dir temporal se borra.

#### T2 · Ejecutada el 2025-12-11 (variante M1) — resultado

| Aserción | Resultado |
|---|---|
| `pi --agent-dir "$TMP" --mode rpc --no-session` + `{"type":"get_commands"}` | exit 0, `success: true`, 9 comandos |
| Prompt del framework descubierto | `fooday-plan` -> `sourceInfo.path = <repo>/capabilities/prompts/fooday-plan.md`, `origin: "package"` |
| Skill del framework descubierta | `skill:fooday-repo-map` -> `sourceInfo.path = <repo>/capabilities/skills/fooday-repo-map/SKILL.md`, `origin: "package"` |
| No-copia | Las rutas apuntan al **repo**, no a `$TMP` ✔ |
| Entorno global intacto | sha256 de `~/.pi/agent` (maxdepth 3) idéntico antes/después: `5a8ff9a7c652423d13b50b382080f1ef8598776315f7a47bad5453eb2083bee5` ✔ |
| Repo sin mutaciones | Hash del árbol del repo idéntico antes/después: `42ba0cbf884546b9ff1db7cc5448bab6b2558cc5c237570eb38b19acdd616b5a` (Pi no crea `node_modules` ni lockfile en un paquete local) ✔ |

**Hueco detectado en F1 y cerrado en F2:** el **agente** `fooday-explorer` no se puede verificar en la variante aislada, porque su descubrimiento lo realiza la extensión `pi-subagents`, que vive en el entorno global (`~/.pi/agent/npm`) y no se carga con `--agent-dir "$TMP"`. Verificarlo exigiría (a) instalar `pi-subagents` en el agent-dir temporal (npm/red) o (b) usar el entorno global (prohibido por la restricción de no tocar el global).

**Cierre en F2:** se añadió **T5 · contrato de capacidad aislada** (§7.1), que valida el agente
*sin* la extensión global, replicando localmente la regla de descubrimiento documentada de
pi-subagents. Sigue sin existir una prueba *de comportamiento* del agente (que exigiría una copia
local de pi-subagents y, por tanto, red): es un hueco consciente, no un descuido.

### T5 · Contrato de capacidad aislada (`tests/agent-contract.test.mjs`)

Prueba el contrato del agente **sin la extensión global `pi-subagents`** y **sin Pi**: replica
localmente la regla de descubrimiento documentada de pi-subagents 0.90.0 y aplica el contrato de
campos al frontmatter del agente.

| Aserción | Origen del contrato |
|---|---|
| Solo campos que pi-subagents reconoce | `KNOWN_FIELDS` (`src/agents/agent-serializer.js:3-47`) |
| Herramientas válidas y en minúsculas (`read`, `grep`, `find`; **no** existe `glob`) | registro de herramientas de Pi 1.x (`dist/**.js`) |
| `acceptanceRole: read-only` ⇒ `excludeTools` incluye `write`, `edit`, `bash` | contrato del rol (`runs/shared/acceptance.js`) |
| El fichero es descubrible por la regla de pi-subagents | `shouldPruneDiscoveryDir` / `isLegacyAgentSkillPath` (`src/agents/agents.js:1655-1802`) |
| Descubrimiento ≡ manifiesto (cobertura 1:1 de agentes) | D-C |
| Sin eclipse en `~/.pi/agent`, `~/.agents`, `~/.claude` | D-B / `E-SHADOW` |

La regla de descubrimiento se fija con un árbol construido en un directorio temporal (git no puede
versionar directorios `.git`, y `.pi/` está en `.gitignore`), que cubre: `.chain.md`, `.agents/skills/…`,
`node_modules/`, `sync-backups/`, `.pi/`, carpeta con `.git` (raíz de proyecto) y carpeta con `.pi`
(proyecto anidado).

**Deriva opcional:** con `PI_SUBAGENTS_PATH` apuntando a una copia local de pi-subagents, la
prueba comprueba que upstream **sigue declarando** los campos que usamos y que las reglas de
descubrimiento no han cambiado. Si la variable no está definida, la prueba se salta.

### T3 · Contrato de no-regresión del entorno

Un test que compara el **set de recursos descubiertos** por Pi antes y después de consumir el framework, y exige que el conjunto **antes ⊆ conjunto después** (el framework solo añade) y que ningún recurso preexistente haya cambiado de `sourceInfo.path`. Esto es la traducción operativa de "no romper nada existente".

### T4 · Prueba de portabilidad (diferida, v1)

Que un `SKILL.md` del núcleo sea cargable por un host que no sea Pi. En v0 esto es solo un **contrato documentado** (`contract.skills: agent-skills/v1`), no una implementación.

### Resumen de cobertura

| Requisito de la tarea | Test |
|---|---|
| Errores de formato | T1 (`E-SCHEMA`, `E-NAME`) |
| Nombres duplicados | T1 (`E-DUP`) + T3 |
| Dependencias inexistentes | T1 (`E-DEP`) |
| Componentes no declarados en el manifest | T1 (`E-PATH` + `W-ORPHAN` + `E-COVERAGE`) |
| Incompatibilidades entre adaptadores | T1 (`E-ADAPTER`) |
| Prueba de instalación reversible y aislada | **T2** (3 variantes, `tooling/probe.mjs`) |
| No romper el entorno | T3 |
| Que el agente sea utilizable y no rompa el host | **T5** (contrato aislado) |

---

## 8. Decisiones pendientes

| # | Decisión | Opciones | Recomendación | Quién decide |
|---|---|---|---|---|
| **D-P1** | Distribución real | (a) solo git/path, (b) también npm | **(a) en v0**; npm cuando haya >=2 consumidores reales | usuario |
| **D-P2** | Repositorio remoto | `davidlopezg/fooday-agent-framework` | confirmar nombre/visibilidad | usuario |
| **D-P3** | ¿El framework expone `fooday-shell` como adaptador? | sí/no | **sí, en fase 2** (no en v0) | usuario |
| **D-P4** | ¿Migrar los agentes de `equipo-dev` (`explorer`, `oráculo`, `planificador`, `constructor`, `revisor`) al framework? | sí/no | **no en v0**; primero publicar el framework, luego migrar opt-in | usuario |
| **D-P5** | ¿Migrar `fooday-n8n` skills? | sí/no | no (vive en `.agents/skills` de otro repo) | usuario |
| **D-P6** | Versionado de capabilities independiente del repo | sí/no | **no en v0**: una sola versión del repo | — |
| **D-P7** | ¿`MANIFEST.json` manual o derivado de `package.json`? | manual / derivado | **manual + validador** (permite `requires`/`conflicts`, que `package.json` no expresa) | — |
| **D-P8** | Licencia | MIT / otra | MIT (coherente con fooday-shell) | usuario |
| **D-P9** | Token GitHub filtrado | rotar | **rotar antes de publicar** (C8 de la auditoría) | usuario |

---

## 9. Riesgos

| # | Riesgo | Prob. | Impacto | Mitigación |
|---|---|---|---|---|
| **R1** | **Shadowing**: un recurso del framework (rank 4, paquete) pierde contra un recurso del usuario (rank 3) con el mismo nombre | Media | Alto (funcionamiento distinto del esperado, sin error visible) | Prefijo `fooday-` obligatorio (D-B) + `E-SHADOW` que comprueba contra el entorno real + T3 |
| **R2** | ~~**Desfase de versión de Pi**: fooday-shell pinnea Pi 1.7.0~~ | Media | Alto (el adaptador fallaría en el consumidor real) | **Resuelto (2026-12-11)**: `resources_discover`, `pi.subagents.agents` y el resto de APIs usadas **sí existen en 1.7.0**; verificado con `tooling/probe.mjs` (148/148 checks en 1.7.0 y en 1.9.0) y con la carga real de la extensión + descubrimiento del agente vía RPC (`docs/evidencia/pi-compat-evidence.json`). El adaptador `pi` declara `hostVersion: ">=1.7.0"`; el requisito anterior era conservador |
| **R3** | **Acoplamiento a internals de Pi** en `probe.mjs` (RPC, forma de `get_commands`) | Media | Bajo (solo afecta a la herramienta de prueba, no al framework) | `probe.mjs` aislado en `tooling/`, versionado contra la versión de Pi, falla explícito y loud; el framework en sí solo usa APIs públicas (manifiesto `package.json` + frontmatter nativo) |
| **R4** | **Trust**: `.pi/settings.json`, `.pi/extensions`, `.pi/skills` exigen decisión de trust | Alta (si no se documenta) | Medio (el consumidor no ve los recursos y no sabe por qué) | Documentar el flujo `pi -a`; el modo M0 con flags **no** exige trust del proyecto; nunca auto-aprobar |
| **R5** | **Rutas absolutas en settings** -> el proyecto se rompe si el repo se mueve | Media | Medio | Usar **rutas relativas** (`"packages": ["../../fooday-agent-framework"]`), que es justo lo que escribe `pi install` local; el validador detecta rutas absolutas en `settings.json` de proyecto |
| **R6** | **Doble presencia**: alguien usa `packages` *y* flags -> el mismo recurso se registra dos veces | Baja | Bajo (duplicado de comandos) | `E-SHADOW` ampliado para detectar presencia duplicada *dentro* del propio framework; T3 |
| **R7** | **Token GitHub filtrado** en el repo actual | Ya | Crítico | Rotar antes de publicar (D-P9) |
| **R8** | **Deriva manifest<->disco** al añadir capacidades | Alta | Medio | `E-COVERAGE` + `W-ORPHAN` en cada commit; `verify.mjs` en CI |
| **R9** | Sobre-ingeniería: que el framework crezca hacia un DSL propio | Media | Alto (coste de mantenimiento, pérdida de portabilidad) | D-A/D-F como restricciones explícitas del README: *"el formato canónico es el nativo del host"* |
| **R10** | Que `fooday-shell`/`fooday-intelligence-core` adopten el framework antes de que esté verificado | Media | Alto (ruido en repos ajenos) | Fases: v0 (framework solo) -> v1 (fooday-shell como adaptador) -> v2 (migración opt-in) |

---

## 10. Fases propuestas

| Fase | Contenido | Salida verificable |
|---|---|---|
| **F0** | Especificación | Este documento — *hecho* |
| **F1** | Repo nuevo con `MANIFEST.json`, `package.json`, `schemas/`, 1 skill + 1 agente + 1 prompt de ejemplo, `verify.mjs` + tests | `node tooling/verify.mjs` en verde — **hecho 2025-12-11** (§12) |
| **F2** | `probe.mjs` + T2 (variantes m0–m4) | Informe: recursos descubiertos desde el repo, `settings.json` global sin cambios, `rm -rf tmp` limpio — **hecho**: m0-m4 en verde (§13.1) |
| **F3** | `adapters/pi/extensions/fooday-manifest.ts` + `/fooday-doctor` + modo `resources_discover` | `pi --mode rpc` devuelve `/fooday-doctor` y las skills — **hecho 2025-12-11** (§13.2) |
| **F4** | Publicación git (`davidlopezg/fooday-agent-framework`) | repo remoto; **requiere rotar el token (R7)** — **hecho 2026-12-12**: repo público creado, `main` + tag `v0.1.0` publicados, instalación por `git:` verificada (§15) |
| **F5** | `fooday-shell` consume el framework vía `packages` (M1), sin copiar nada | `fooday-shell` usa `fooday-*` desde el repo |
| **F6** | (Opcional, decisión del usuario) migración opt-in de `equipo-dev` / `fooday-n8n` | equivalencia verificada |

---

## 11. Trazabilidad con los requisitos de Tarea 2

| Requisito | Dónde se resuelve |
|---|---|
| 1. Comprobar doc y código de Pi instalada | §0 (base verificada) y las referencias a `docs/`, `package-manager.js`, `agents.js` |
| 2. Formatos y ubicaciones reales (skills, agentes, prompts, extensiones, packages) | §3 (árbol), §4 (contratos), §6.3 (manifiesto de paquete) |
| 3. Distribuir sin duplicar ni tocar el global | §6.1-§6.6 (principio, 3 modos, matriz de no-duplicación, reversibilidad) |
| 4. Formato canónico de agente, skill, prompt, manifest | §4.1-§4.5 (D-A: es el formato nativo del host) |
| 5. Contenido mínimo de `MANIFEST.json` | §4.4 (+ tabla de justificación campo a campo) |
| 6. Mecanismo de validación (formato, duplicados, deps, no declarados, incompatibilidades) | §5.1-§5.3 |
| 7. Prueba de instalación reversible y aislada | §7 (T2, 3 variantes) + §6.6 |
| Restricciones (no crear/modificar, no instalar, no commits, no migrar, no credenciales) | Respetadas: este documento es el único artefacto creado, en el repo nuevo; nada más tocado |

---

## 12. Estado de implementación (F1–F2, 2025-12-11)

### 12.1 Qué existe

29 ficheros en `~/repos/fooday-agent-framework/` (sin commits, sin remoto, sin identidad git):

| Grupo | Ficheros |
|---|---|
| Raíz | `README.md`, `ARCHITECTURE.md`, `LICENSE` (MIT), `MANIFEST.json`, `package.json`, `.gitignore` |
| Contratos | `schemas/{manifest,skill,agent,prompt,adapter}.schema.json` |
| Núcleo | `capabilities/skills/fooday-repo-map/SKILL.md`, `capabilities/agents/fooday-explorer.md`, `capabilities/prompts/fooday-plan.md` |
| Adaptador | `adapters/pi/adapter.json`, `adapters/README.md` |
| Verificación | `tooling/verify.mjs` (11 reglas), `tooling/frontmatter.mjs`, `tooling/probe.mjs` |
| Pruebas | `tests/verify.test.mjs`, `tests/agent-contract.test.mjs`, `tests/discovery.test.mjs`, `tests/mutations.mjs` (22 mutaciones), `tests/fixtures/valid/**` |

### 12.2 Decisiones tomadas en F1 (autorizadas por el usuario)

| Decisión | Efecto en el diseño |
|---|---|
| Fuera la extensión de ejemplo (`fooday-manifest.ts`) | `pi.extensions` no forma parte del `package.json` de v0.1; la extensión pasa a F3 (§6.5) |
| Conservar 1 ejemplo de cada tipo (skill, agente, prompt) | El núcleo tiene contenido real, no placeholders; sirve de fixture semántico |
| Licencia MIT | Coherente con `fooday-shell` (D-P8) |
| `MANIFEST.json` manual **con validación automática** | D-P7 aplicado: el manifest declara lo que `package.json` no puede (`requires`, `conflicts`) y `verify.mjs` exige cobertura 1:1 con el disco |
| Sin commits, sin identidad git, sin remoto, sin publicar | El repo queda listo para revisión, no publicado (F4 sigue pendiente) |
| No tocar el entorno global de Pi | T2 se ejecutó con `--agent-dir` temporal; huella de `~/.pi/agent` idéntica antes/después |

### 12.3 Verificaciones ejecutadas

| Verificación | Resultado |
|---|---|
| `node tooling/verify.mjs` | 0 errores, 0 avisos (exit 0) |
| `node tooling/verify.mjs --env` | 0 errores, 0 avisos (no hay colisión real con `~/.pi/agent`) |
| `node --test` | 41 tests en verde (26 verify + 12 contrato-agente [1 skip] + 3 descubrimiento) |
| T2/M0 con Pi real (RPC, sin modelo, sin red) | Skill y prompt servidos desde el repo; `origin != "package"` (vienen de flags); 14 ✔ / 0 ✘ |
| T2/M1 con Pi real (RPC, sin modelo, sin red) | Skill y prompt servidos desde el repo; `origin == "package"`; 16 ✔ / 0 ✘ |
| T2/M2 (`pi install` → `pi remove`) con Pi real | Instalación por **ruta relativa**, sin copias; `remove` revierte sin dejar rastro; 23 ✔ / 0 ✘ |
| Huella de `~/.pi/agent` antes/después de M0+M1+M2 | idéntica |
| Huella del repo antes/después de M0+M1+M2 | idéntica (Pi no escribe en el paquete) |
| `git status` | Todo sin seguimiento (`git ls-files` = 0); sin commits, sin remoto, sin identidad **local** (la identidad de `~/.gitconfig` es preexistente y no se ha tocado) |

### 12.4 Defecto real encontrado y corregido en F2

`capabilities/agents/fooday-explorer.md` declaraba `tools: Read, Grep, Glob` y
`excludeTools: Bash, Write, Edit`. En Pi 1.x las herramientas se registran en **minúsculas**
(`read`, `write`, `edit`, `bash`, `grep`, `find`, `ls`) y **`glob` no existe**; además el
registro de herramientas no normaliza mayúsculas, así que el filtro por `tools` habría dejado al
agente **sin herramientas**, y `excludeTools` sin efecto (agente con capacidad de escritura).
Corregido a `tools: read, grep, find` / `excludeTools: bash, write, edit`, y documentado como
contrato en `tests/agent-contract.test.mjs`.

### 12.5 Huecos conocidos y pendientes (para la revisión del usuario)

1. **El agente no está probado *en ejecución*.** T5 valida su *contrato* (campos, herramientas,
   rol, descubrimiento) replicando localmente la regla de pi-subagents 0.90.0, pero no se ha
   ejecutado el agente en una sesión real: eso exigiría una copia local de pi-subagents (npm/red)
   o usar el entorno global (prohibido). Hueco consciente.
2. **La regla de descubrimiento está replicada, no importada.** Si pi-subagents cambia su
   heurística, T5 puede seguir en verde y estar obsoleto. Mitigación: el test opcional con
   `PI_SUBAGENTS_PATH` (se salta si no está definido).
3. **`pi install` escribe `auth.json` y `models-store.json` vacíos** en un agent-dir nuevo. No es
   una copia del framework, pero ensucia el agent-dir temporal: el probe lo verifica con
   `install-solo-ajustes-propios`.
4. **Token de GitHub filtrado** (R7): los tokens filtrados **no están en este repo** (verificado en
   el árbol y en el historial), sino en transcripciones **locales** de sesiones de Pi
   (`~/.pi/agent/sessions/**.jsonl`). El PAT clásico filtrado sigue **activo** contra la API de
   GitHub y el token OAuth de `gh` (el que está en uso en este dispositivo) aparece en una de esas
   transcripciones → hay que **revocar el PAT y rotar el OAuth**. Sin efecto sobre lo publicado (§15).
5. **E-SHADOW es un aviso, no un error**: un conflicto con el entorno global no rompe el repo, pero
   sí puede ocultar una capacidad en uso real.
6. ~~**F4 (publicación) sigue pendiente**~~ — **hecho 2026-12-12** (§15): repo público en GitHub,
   `main` + tag `v0.1.0` publicados, instalación por `git:` verificada contra Pi 1.9.0. `package.json`
   mantiene `"private": true` a propósito: impide un `npm publish` accidental (publicar en npm es una
   decisión aparte, §8) y **no** impide la instalación por `git:`.

---

## 13. Estado de implementación (F2.1 y F3, 2025-12-11)

### 13.1 F2.1 · Distribución, empaquetado y no regresión

| Pieza | Qué es | Dónde |
|---|---|---|
| `tooling/package.mjs` | Empaquetado reproducible: `npm pack`, lista de obligatorios, extracción, comprobación de la copia descomprimida | `tooling/package.mjs` |
| `package.json#files` | Lista blanca del tarball (sin artefactos de trabajo) | `package.json` |
| `E-PACKAGE` | El verificador exige que `files` cubra todo lo que el tarball necesita | `tooling/verify.mjs` §5.1 |
| `tests/packaging.test.mjs` | El tarball se genera, no arrastra basura, se descomprime y **la copia descomprimida pasa su propio `verify.mjs`** | `tests/packaging.test.mjs` |
| `tests/no-regression.test.mjs` | Congela el contrato público (capacidades, adaptador, scripts) y exige que **todo código de diagnóstico tenga al menos una mutación** | `tests/no-regression.test.mjs` |
| Variante `m4` del probe | Consumo real del artefacto: `npm pack` → descomprimir → apuntar Pi al tarball → descubrir desde la copia | `tooling/probe.mjs` |

Resultado: tarball de 17 ficheros obligatorios, copia descomprimida autosuficiente (pasa
`verify.mjs` sin el repo original) y consumible por Pi.

### 13.2 F3 · Modo cero-config y `/fooday-doctor`

| Pieza | Qué es | Dónde |
|---|---|---|
| `tooling/doctor.mjs` | Lógica de diagnóstico **sin dependencia de Pi** (JavaScript puro): `diagnose`, `formatReport`, `capabilityPaths`, `alreadyRegistered`, `findGlobalCopies`, `compareVersions`, `satisfiesRange` | `tooling/doctor.mjs` |
| `adapters/pi/extensions/fooday-manifest.ts` | Adaptador fino: cablea la lógica con el host (`resources_discover` + `registerCommand`) | `adapters/pi/extensions/fooday-manifest.ts` |
| `package.json#pi.extensions` | La extensión se carga con el paquete | `package.json` |
| `E-EXT` | El verificador comprueba que la extensión se declara, implementa `resources_discover` y registra los `commands[]` del adaptador | `tooling/verify.mjs` §5.1 |
| Variante `m5` del probe | Modo cero-config real: `pi -e <ext>` sin `settings.json` → recursos servidos desde el repo (`origin="top-level"`, `scope="temporary"`) → `/fooday-doctor` ejecutado por RPC | `tooling/probe.mjs` |
| `tests/doctor.test.mjs` | Lógica pura (11 casos) + integración (m5) | `tests/doctor.test.mjs` |

`/fooday-doctor` es de **solo lectura**: comprueba manifiesto, coherencia de versiones, capacidades
en disco, coherencia de ids, frontmatter utilizable por el host, adaptador, declaración de la
extensión, compatibilidad con la versión del host, copias en el entorno global y modo de carga.
Devuelve texto legible o `--json`.

### 13.3 Verificaciones ejecutadas tras F2.1 y F3

| Verificación | Resultado |
|---|---|
| `node tooling/verify.mjs` | 0 errores, 0 avisos |
| `node tooling/verify.mjs --env` | 0 errores, 0 avisos |
| `node --test` | 78 tests: 77 en verde, 1 skip (el que depende de `PI_SUBAGENTS_PATH`) |
| `node tooling/package.mjs --check` | 7/7 en verde; tarball de 17 ficheros (49.864 bytes) |
| `node tooling/probe.mjs --all` | 6 variantes (m0–m5): 148 checks en verde, 0 fallos |
| `node --test tests/doctor.test.mjs` | 11/11 en verde (9 unitarios + 2 de integración con Pi) |

---

## 14. Estado de implementación (F2bis, 2025-12-11)

### 14.1 Qué se hizo

F2bis ejecutó `fooday-explorer` en una **sesión real de Pi** (1.9.0, RPC) contra una copia
temporal y aislada de `pi-subagents` 0.90.0 (integridad `sha512` verificada contra el registro
npm), con el framework cargado **in place** desde su repo y sin tocar `~/.pi/agent`, Fooday Shell
ni los 35 repos hermanos.

**Resultado: 40/40 checks en verde.** Informe: `docs/F2BIS-INFORME.md`; evidencia saneada:
`docs/evidencia/`.

### 14.2 Defectos reales encontrados (y corregidos)

| # | Defecto | Dónde | Por qué el verificador no lo veía | Corrección |
|---|---|---|---|---|
| D1 | `acceptance` como prosa | `capabilities/agents/fooday-explorer.md` | el verificador comparaba contra su propio esquema, no contra el validador del host | `acceptance` estructurado + espejo verificado (§5.4) + regla `E-HOST` + test diferencial |
| D2 | `model: default` | `capabilities/agents/fooday-explorer.md` | `default` es un valor sintácticamente válido para un esquema de cadena | sin `model` (hereda) + regla `E-HOST` + `pattern` en `schemas/agent.schema.json` |
| D3 | residuos del probe: Pi recreaba el agent-dir después del borrado y dejaba **copias de `auth.json`** en `/tmp` | `tooling/probe.mjs` | el check verificaba el borrado inmediato, no el estado final del sistema de ficheros | barrido final `sweepTempDirs()` + aviso `temporales residuales: ninguno` |

D1 y D2 eran fallos **del framework**; ninguno del adaptador ni de la configuración de Pi. D3 estaba en
el *tooling* de pruebas, no en las capacidades publicadas.

### 14.3 Verificaciones ejecutadas tras F2bis

| Verificación | Resultado |
|---|---|
| `node tooling/verify.mjs` | 0 errores, 0 avisos |
| `node --test` | 88 tests: 87 en verde, 0 fallos, 1 skip (el diferencial con upstream, sólo si no hay copia local) |
| `node tooling/package.mjs --check` | en verde |
| F2bis (harness aislado) | 40/40 checks en verde; `~/.pi/agent`, Fooday Shell, framework y 35 repos sin cambios |

### 14.4 Límites que F2bis no cubre

Un solo host y una sola versión (`pi-subagents` 0.90.0), un solo proveedor de modelo, un proyecto de
prueba de 8 ficheros y una sola capacidad (`fooday-explorer`). Detalle en `docs/F2BIS-INFORME.md` §7.

---

## 15. Estado de implementación (F4 · publicación, 2026-12-12)

| Pieza | Detalle |
|---|---|
| Repositorio | <https://github.com/davidlopezg/fooday-agent-framework> — **público**, licencia MIT; `main` (4 commits) y tag `v0.1.0` (`59920d5`) publicados |
| Instalación por GitHub | `pi install git:github.com/davidlopezg/fooday-agent-framework` → Pi **clona** en `<agent-dir>/git/github.com/davidlopezg/fooday-agent-framework` y ejecuta `npm install --omit=dev --omit=peer` (los `peerDependencies` de Pi se omiten a propósito) |
| Verificación | instalado en un `--agent-dir` **temporal y aislado**: descubrimiento correcto (`skill:fooday-repo-map`, `fooday-plan`, `fooday-doctor`) y la **copia clonada pasa su propio `verify.mjs`** (0 errores, 0 avisos) |
| Huella global | `~/.pi/agent` y el repo intactos durante la prueba (agent-dir temporal). El registro global activo es la **ruta local** (`../../repos/fooday-agent-framework`), no la fuente `git:` — registrar las dos duplicaría recursos (`E-SHADOW`) |
| Reversión | `pi remove git:github.com/davidlopezg/fooday-agent-framework` (o la ruta local) borra la entrada de `packages`; el clon local se borra con `rm -rf` |
| R7 (token filtrado) | **fuera del repo publicado**: los tokens filtrados estaban en transcripciones locales de sesiones de Pi; el PAT clásico sigue activo y el token OAuth de `gh` es el activo en este dispositivo → **rotar ambos** (§12.5-4) |

--- para que coincida con lo implementado: los elementos de F2/F3 están marcados como no existentes. Cualquier cambio de este diseño requiere actualizar también `MANIFEST.json` y `schemas/` y volver a pasar `verify.mjs`.*

*Actualizado de nuevo en **F2 (2025-12-11)**: T2 pasa de procedimiento manual a `tooling/probe.mjs`
(3 variantes, ejecutables), se añade **T5** (contrato de capacidad aislada) y se corrige el defecto
real de las herramientas del agente (§12.4).*

*Actualizado por última vez en **F2.1 y F3 (2025-12-11)**: se añade la distribución determinista
(`tooling/package.mjs`, `E-PACKAGE`, `tests/packaging.test.mjs`, `tests/no-regression.test.mjs`),
el modo cero-config y `/fooday-doctor` (`tooling/doctor.mjs`,
`adapters/pi/extensions/fooday-manifest.ts`, `E-EXT`, `tests/doctor.test.mjs`) y las variantes
`m4` (tarball) y `m5` (cero-config) del probe. Detalle en §13.*

*Actualizado por última vez en **F6 y F4 (2026-12-11 / 2026-12-12)**: se añade el piloto de migración
de `equipo-dev` (agente `fooday-explorador`, regla `E-HOST` para arrays YAML en línea, informe en
`docs/F6-INFORME.md`) y la **publicación en GitHub** (repo público, `main` + tag `v0.1.0`,
instalación por `git:` verificada). Detalle en §15.*

---

## 16. Estado de implementación (F7 · equipo completo y guía de uso, 2026-12-12)

| Pieza | Detalle |
|---|---|
| Alcance | los cuatro agentes restantes de `equipo-dev` migrados al formato canónico: `fooday-oraculo`, `fooday-planificador`, `fooday-constructor`, `fooday-revisor` (con `fooday-explorador` de F6, el equipo completo) + nueva skill `fooday-equipo` |
| Método | cuerpo del agente **byte-idéntico** al original; el frontmatter conserva los campos de comportamiento y añade sólo los canónicos (`package`, `advertise`, `excludeTools`, `acceptance`, `defaultReads`, `timeoutMs`, `maxSubagentDepth`, `inheritGlobalContext`) |
| Evidencia | `docs/evidencia/f7-equipo-evidence.json` — piloto **matriz** (5 roles × original/migrado, 10 ejecuciones reales en Pi): `EQUIVALENCIA DEMOSTRADA` en los cinco roles |
| Comparación | se compara el **conjunto efectivo** de herramientas (`tools` − `excludeTools`), no `tools` en crudo: la migración *añade* `excludeTools` a los roles de solo lectura y el conjunto no cambia |
| Escrituras | los cuatro roles de solo lectura dejaron el árbol intacto (0 escrituras antes y después); el constructor modificó los mismos 2 ficheros antes y después y ejecutó la verificación del fixture en ambos casos |
| Pruebas | `node --test` → 179/179 en verde; `node tooling/verify.mjs` → 0 errores, 0 avisos; `tooling/pilot-migracion.mjs` → `EQUIVALENCIA DEMOSTRADA` |
| Documentación | `README.md` reescrito con **guía rápida de 5 minutos**: instalar (3 formas), comprobar (`/fooday-doctor`, `verify.mjs`), usar (skills, prompts, `/run`, workflow), actualizar (`pi update` / `git pull`) y desinstalar (`pi remove`); más tablas de capacidades y de comandos |
| Informe | `docs/F7-INFORME.md` |

**Criterio de aceptación de F7:** el equipo entero debe ser invocable desde el paquete
(`/run fooday-<rol>`, `/skill:fooday-equipo`) con el mismo comportamiento que los
originales del host, y un lector nuevo debe poder instalar, comprobar, usar y actualizar el
paquete leyendo sólo el `README.md`.

---

*Actualizado por última vez en **F7 (2026-12-12)**: se añade la migración del equipo completo de
`equipo-dev` (4 agentes + skill `fooday-equipo`), el piloto reproducible en matriz
(`tooling/pilot-migracion.mjs`) y la guía de uso del `README.md`. Detalle en §16 y
`docs/F7-INFORME.md`.*

---

## 17. Estado de implementación (F8 · integración de GitHub, 2026-12-12)

| Pieza | Detalle |
|---|---|
| Alcance | módulo **opcional** `integrations/github/`: convierte una issue de GitHub en un Pull Request ejecutando el equipo existente (explorador → planificador → constructor → revisor). El núcleo **no** lo importa en ningún punto |
| Interfaz | `/fooday-issue <nº>` (extensión `adapters/pi/extensions/fooday-issue.ts`) y CLI `fooday-issue` (`integrations/github/cli.mjs`): **ninguna duplica lógica**, las dos llaman al mismo orquestador |
| Capas | puente (`gh-client.mjs`, `exec.mjs`) · dominio (`issues.mjs`, `briefs.mjs`, `branches.mjs`, `worktrees.mjs`, `pr.mjs`) · orquestación (`orchestrator.mjs`, `agents.mjs`, `state.mjs`, `config.mjs`, `redact.mjs`) |
| Ciclo de vida | **una issue = una rama = un PR**: rama propia (`feat\|fix\|refactor/<nº>-<slug>`), worktree propio, los cuatro agentes sobre la misma rama; nunca se crea una rama por fase |
| Publicación | el orquestador commitea y sube la rama para poder abrir el PR; **no hay ninguna función de merge** (verificado por test sobre el código fuente) |
| Seguridad | el token lo resuelve `gh` en el entorno (el framework nunca lo lee ni lo persiste); redacción de secretos en briefs, logs, estado y cuerpo del PR; **guardia que impide commitear y subir ficheros que parecen credenciales** (`.env`, claves, credenciales) |
| Recuperación | estado por issue (`state.json` + `journal.jsonl`) con cerrojo por pid; `--resume` retoma sin repetir fases; rama y worktree se conservan ante una interrupción |
| Limpieza | sólo con PR `MERGED` y rama no protegida; si el PR se cerró sin fusionar, **no se borra nada**; nunca se elimina una rama con trabajo sin integrar sin autorización |
| Pruebas | `node --test` → 241/241; `node tooling/verify.mjs` → 0 errores, 0 avisos; laboratorio propio (`tests/github-fixture.mjs`) con `gh` y remoto git **simulados**: sin red, sin credenciales y sin repositorio real |
| Documentación | `integrations/github/README.md` (guía completa), sección nueva en `README.md` y este §17 |
| Informe | `docs/F8-INFORME.md` |

**Criterio de aceptación de F8:** desde `/fooday-issue 42` debe llegarse a un Pull Request
listo para revisión humana —con el mismo número de issue, rama y worktree propios, resultado de
pruebas y enlace al PR— sin que GitHub sea una dependencia del núcleo, sin merge automático y
sin filtrar credenciales.

---

## 18. Estado de implementación (F9 · segunda modalidad: preparar issues, 2026-12-12)

| Pieza | Detalle |
|---|---|
| Alcance | una **segunda modalidad** de trabajo con GitHub Issues, **independiente** del flujo de implementación de F8: analiza una issue y desarrolla su especificación. El núcleo no la importa en ningún punto |
| Interfaz | `/fooday-issue-refine <nº>` (extensión `adapters/pi/extensions/fooday-issue-refine.ts`) y CLI `fooday-issue issue-refine` (`integrations/github/cli.mjs`): **ninguna duplica lógica**, las dos llaman a `refine.mjs` |
| Capas | `refine.mjs` (orquesta) · `refine-sections.mjs` (diez secciones canónicas) · `refine-analysis.mjs` (hechos, huecos, ambigüedades, contradicciones, preguntas, contexto del repositorio) · `refine-briefs.mjs` (brief del refinador) · `refine-proposal.mjs` (propuesta y validación) · `refine-diff.mjs` (original vs. propuesta) |
| Reutilización | el cliente de GitHub (`gh-client.mjs`), el ejecutor (`exec.mjs`), el lanzador de subagentes (`agents.mjs`), la configuración (`config.mjs`), el brief de issue (`issues.mjs`) y la redacción de secretos (`redact.mjs`) son **los mismos** que en F8: **no hay duplicación** |
| Separación | la preparación (`refine*.mjs`) y la implementación (`orchestrator.mjs`, `branches.mjs`, `worktrees.mjs`, `pr.mjs`) **no se importan mutuamente**: no existe ningún punto donde un modo arranque el otro. El único puente es el cuerpo de la issue en GitHub, y pasa por una persona |
| Garantías | **no** crea ramas ni worktrees, **no** modifica ficheros del repositorio, **no** ejecuta al constructor ni al flujo de desarrollo, **no** crea Pull Requests y **no** toca título, etiquetas, asignaciones ni estado: la única escritura es `updateIssueBody()`, y **sólo tras aprobación humana explícita** |
| Honestidad | lo que no se sabe se marca como **pendiente** (huecos, ambigüedades, contradicciones y preguntas van en bloques separados); el cuerpo propuesto pasa por el filtro de secretos antes de publicarse |
| Agente | `fooday-refinador` (sólo lectura). Se prefirió un contrato propio al de `fooday-planificador` porque su formato de salida fijo (Objetivo/Alcance/Pasos/Criterios/Riesgos) no cabe en una especificación de issue |
| Pruebas | `node --test` → 264/264; `node tooling/verify.mjs` → 0 errores, 0 avisos; 9 pruebas del modo (una por garantía pedida) y 6 de la interfaz del comando; los tres bloques mermaid de la documentación se validan con `mermaid@10.9.1` |
| Documentación | sección «GitHub: dos modalidades independientes» en `README.md` con **dos diagramas sin flecha entre ellos**, `integrations/github/README.md` y este §18 |
| Informe | `docs/F9-INFORME.md` |

**Criterio de aceptación de F9:** desde `/fooday-issue-refine 42` debe obtenerse una
especificación estructurada —con hechos, propuestas y preguntas claramente separados— sin
haber creado ramas, worktrees ni Pull Requests y sin haber modificado la issue; y el cuerpo
sólo puede actualizarse después de una aprobación humana, sin tocar nada más de la issue.

---

*Actualizado por última vez en **F9 (2026-12-12)**: se añade la segunda modalidad de trabajo con
GitHub Issues (`/fooday-issue-refine`), independiente del flujo de implementación de F8, con su
propio agente de sólo lectura y su batería de pruebas. Detalle en §18 y `docs/F9-INFORME.md`.*
