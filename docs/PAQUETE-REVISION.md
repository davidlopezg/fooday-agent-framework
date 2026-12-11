
# Paquete de revisión — `fooday-agent-framework` (F1 + F2)


Paquete generado automáticamente el **2026-12-11T08:25:44.693Z** con el contenido literal de los ficheros del repo y la salida real de los comandos de verificación.

> Todo el contenido de este documento se ha **leído del disco** o se ha **capturado ejecutando los comandos**: no hay transcripciones manuales.
> El documento es de solo lectura: no forma parte del framework (no es capacidad, no está en `MANIFEST.json` y `verify.mjs` no lo inspecciona).


## Identificación


| Campo | Valor |
|---|---|
| Repositorio | `/data/data/com.termux/files/home/repos/fooday-agent-framework` |
| Node | v26.3.1 |
| Pi | 1.9.0 |
| Huella `~/.pi/agent` (maxdepth 3) | `5a8ff9a7c652423d13b50b382080f1ef8598776315f7a47bad5453eb2083bee5` |
| Commits | ninguno (rama `main` sin commits) |
| Remoto | ninguno |
| Identidad git local | ninguna (la de `~/.gitconfig` es preexistente y no se ha tocado) |
| Ficheros versionados | `git ls-files` → 0 (todo sin seguimiento) |


## Cómo reproducir


```bash
cd /data/data/com.termux/files/home/repos/fooday-agent-framework

# 1. verificación estática (sin Pi, sin red)
node tooling/verify.mjs
node tooling/verify.mjs --env

# 2. suite completa (offline)
node --test
node --test tests/verify.test.mjs
node --test tests/agent-contract.test.mjs
node --test tests/discovery.test.mjs

# 3. T2 reproducible (Pi local, sin modelo, sin red)
node tooling/probe.mjs
node tooling/probe.mjs m0 --json
node tooling/probe.mjs m1 --json
node tooling/probe.mjs m2 --json

# 4. entorno global intacto
find "$HOME/.pi/agent" -maxdepth 3 -type f | sort | sha256sum
# esperado: 5a8ff9a7c652423d13b50b382080f1ef8598776315f7a47bad5453eb2083bee5

# 5. repo sin commits ni remoto
git log; git remote -v; git ls-files | wc -l
```


# 1. Árbol completo del repositorio


Generado con `readdir` en el momento de construir este paquete (excluye `.git` y `node_modules`). Marca: **(F2)** = creado o modificado durante la fase F2; el resto es heredado de F1.


```text
fooday-agent-framework/
├── .gitignore
├── ARCHITECTURE.md   # (F2)
├── LICENSE
├── MANIFEST.json
├── README.md   # (F2)
├── adapters/
│   ├── README.md   # (F2)
│   └── pi/
│       └── adapter.json
├── capabilities/
│   ├── agents/
│   │   └── fooday-explorer.md   # (F2)
│   ├── prompts/
│   │   └── fooday-plan.md
│   └── skills/
│       └── fooday-repo-map/
│           └── SKILL.md
├── docs/   # (F2)
│   ├── F2-INFORME.md
│   └── PAQUETE-REVISION.md
├── package.json
├── schemas/
│   ├── adapter.schema.json
│   ├── agent.schema.json
│   ├── manifest.schema.json
│   ├── prompt.schema.json
│   └── skill.schema.json
├── tests/   # (F2)
│   ├── agent-contract.test.mjs   # (F2)
│   ├── discovery.test.mjs   # (F2)
│   ├── fixtures/
│   │   └── valid/
│   │       ├── MANIFEST.json
│   │       ├── adapters/
│   │       │   └── pi/
│   │       │       └── adapter.json
│   │       ├── capabilities/
│   │       │   ├── agents/
│   │       │   │   └── fooday-fixture-agent.md
│   │       │   ├── prompts/
│   │       │   │   └── fooday-fixture-prompt.md
│   │       │   └── skills/
│   │       │       └── fooday-fixture-skill/
│   │       │           └── SKILL.md
│   │       └── package.json
│   ├── mutations.mjs   # (F2)
│   └── verify.test.mjs
└── tooling/   # (F2)
    ├── frontmatter.mjs   # (F2)
    ├── probe.mjs   # (F2)
    └── verify.mjs   # (F2)
```


### Ficheros por tipo


```text
.gitignore
ARCHITECTURE.md
LICENSE
MANIFEST.json
README.md
adapters/README.md
adapters/pi/adapter.json
capabilities/agents/fooday-explorer.md
capabilities/prompts/fooday-plan.md
capabilities/skills/fooday-repo-map/SKILL.md
docs/F2-INFORME.md
docs/PAQUETE-REVISION.md
package.json
schemas/adapter.schema.json
schemas/agent.schema.json
schemas/manifest.schema.json
schemas/prompt.schema.json
schemas/skill.schema.json
tests/agent-contract.test.mjs
tests/discovery.test.mjs
tests/fixtures/valid/MANIFEST.json
tests/fixtures/valid/adapters/pi/adapter.json
tests/fixtures/valid/capabilities/agents/fooday-fixture-agent.md
tests/fixtures/valid/capabilities/prompts/fooday-fixture-prompt.md
tests/fixtures/valid/capabilities/skills/fooday-fixture-skill/SKILL.md
tests/fixtures/valid/package.json
tests/mutations.mjs
tests/verify.test.mjs
tooling/frontmatter.mjs
tooling/probe.mjs
tooling/verify.mjs
```


Total: **31 ficheros** (29 al terminar F2 + 2 artefactos de documentación en `docs/`).


# 2. `MANIFEST.json` y `schemas/`


## 2.1 `MANIFEST.json`


```json
{
  "$schema": "./schemas/manifest.schema.json",
  "name": "fooday-agent-framework",
  "version": "0.1.0",
  "description": "Capacidades reutilizables de agente (skills, agentes y prompts) para Pi Coding Agent y otros hosts.",
  "license": "MIT",
  "requires": {
    "pi": ">=1.9.0"
  },
  "capabilities": {
    "skills": [
      {
        "id": "fooday-repo-map",
        "path": "capabilities/skills/fooday-repo-map",
        "description": "Mapea un repositorio: módulos, puntos de entrada, dependencias y riesgo por módulo.",
        "requires": [],
        "conflicts": [],
        "maturity": "beta"
      }
    ],
    "agents": [
      {
        "id": "fooday-explorer",
        "path": "capabilities/agents/fooday-explorer.md",
        "description": "Agente de solo lectura que explora un repositorio y devuelve un mapa de módulos con riesgos.",
        "requires": [],
        "conflicts": []
      }
    ],
    "prompts": [
      {
        "id": "fooday-plan",
        "path": "capabilities/prompts/fooday-plan.md",
        "description": "Genera un plan de trabajo (pasos, archivos tocados, riesgos) a partir de un objetivo.",
        "requires": [],
        "conflicts": []
      }
    ]
  }
}
```


## 2.2 `schemas/manifest.schema.json`


```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://fooday.dev/schemas/manifest.schema.json",
  "title": "fooday-agent-framework MANIFEST",
  "description": "Índice canónico de capacidades del framework. Neutro respecto al host.",
  "type": "object",
  "required": ["name", "version", "description", "license", "requires", "capabilities"],
  "additionalProperties": false,
  "properties": {
    "$schema": { "type": "string" },
    "name": {
      "type": "string",
      "pattern": "^fooday-[a-z0-9]+(-[a-z0-9]+)*$",
      "maxLength": 64
    },
    "version": {
      "type": "string",
      "pattern": "^[0-9]+\\.[0-9]+\\.[0-9]+$"
    },
    "description": {
      "type": "string",
      "minLength": 1,
      "maxLength": 300
    },
    "license": {
      "type": "string",
      "minLength": 1,
      "maxLength": 40
    },
    "requires": {
      "type": "object",
      "required": ["pi"],
      "additionalProperties": false,
      "properties": {
        "pi": {
          "type": "string",
          "minLength": 1,
          "maxLength": 40
        }
      }
    },
    "capabilities": {
      "type": "object",
      "required": ["skills", "agents", "prompts"],
      "additionalProperties": false,
      "properties": {
        "skills": { "type": "array", "items": { "$ref": "#/$defs/capability" } },
        "agents": { "type": "array", "items": { "$ref": "#/$defs/capability" } },
        "prompts": { "type": "array", "items": { "$ref": "#/$defs/capability" } }
      }
    }
  },
  "$defs": {
    "capability": {
      "type": "object",
      "required": ["id", "path", "description", "requires", "conflicts"],
      "additionalProperties": false,
      "properties": {
        "id": {
          "type": "string",
          "pattern": "^fooday-[a-z0-9]+(-[a-z0-9]+)*$",
          "maxLength": 64
        },
        "path": {
          "type": "string",
          "pattern": "^capabilities/(skills|agents|prompts)/[A-Za-z0-9._-]+(/[A-Za-z0-9._-]+)*$"
        },
        "description": {
          "type": "string",
          "minLength": 1,
          "maxLength": 500
        },
        "requires": {
          "type": "array",
          "items": { "type": "string", "pattern": "^fooday-[a-z0-9]+(-[a-z0-9]+)*$" }
        },
        "conflicts": {
          "type": "array",
          "items": { "type": "string", "pattern": "^fooday-[a-z0-9]+(-[a-z0-9]+)*$" }
        },
        "maturity": {
          "enum": ["draft", "beta", "stable"]
        }
      }
    }
  }
}
```


## 2.3 `schemas/skill.schema.json`


```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://fooday.dev/schemas/skill.schema.json",
  "title": "Skill frontmatter (Agent Skills)",
  "description": "Contrato del frontmatter de capabilities/skills/<id>/SKILL.md.",
  "type": "object",
  "required": ["name", "description"],
  "additionalProperties": true,
  "properties": {
    "name": {
      "type": "string",
      "pattern": "^fooday-[a-z0-9]+(-[a-z0-9]+)*$",
      "maxLength": 64
    },
    "description": {
      "type": "string",
      "minLength": 1,
      "maxLength": 1024
    },
    "license": { "type": "string", "maxLength": 60 },
    "compatibility": { "type": "string", "maxLength": 60 },
    "metadata": {
      "type": "object",
      "additionalProperties": true,
      "properties": {
        "fooday": {
          "type": "object",
          "required": ["id"],
          "additionalProperties": true,
          "properties": {
            "id": {
              "type": "string",
              "pattern": "^fooday-[a-z0-9]+(-[a-z0-9]+)*$",
              "maxLength": 64
            },
            "maturity": { "enum": ["draft", "beta", "stable"] },
            "requires": {
              "type": "array",
              "items": { "type": "string", "pattern": "^fooday-[a-z0-9]+(-[a-z0-9]+)*$" }
            },
            "conflicts": {
              "type": "array",
              "items": { "type": "string", "pattern": "^fooday-[a-z0-9]+(-[a-z0-9]+)*$" }
            },
            "owner": { "type": "string", "maxLength": 60 }
          }
        }
      }
    },
    "allowed-tools": { "type": "string", "maxLength": 200 },
    "disable-model-invocation": { "type": "boolean" }
  }
}
```


## 2.4 `schemas/agent.schema.json`


```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://fooday.dev/schemas/agent.schema.json",
  "title": "Agente frontmatter (pi-subagents)",
  "description": "Contrato del frontmatter de capabilities/agents/<id>.md.",
  "type": "object",
  "required": ["name", "description"],
  "additionalProperties": true,
  "properties": {
    "name": {
      "type": "string",
      "pattern": "^fooday-[a-z0-9]+(-[a-z0-9]+)*$",
      "maxLength": 64
    },
    "description": {
      "type": "string",
      "minLength": 1,
      "maxLength": 1024
    },
    "package": { "type": "string", "maxLength": 64 },
    "advertise": { "type": "boolean" },
    "tools": { "type": "string", "maxLength": 300 },
    "excludeTools": { "type": "string", "maxLength": 300 },
    "model": { "type": "string", "maxLength": 60 },
    "thinking": { "type": "string", "maxLength": 20 },
    "systemPromptMode": { "enum": ["replace", "append"] },
    "inheritProjectContext": { "type": "boolean" },
    "inheritGlobalContext": { "type": "boolean" },
    "inheritSkills": { "type": "boolean" },
    "skills": {
      "type": "array",
      "items": { "type": "string", "pattern": "^fooday-[a-z0-9]+(-[a-z0-9]+)*$" }
    },
    "acceptance": { "type": "string", "minLength": 1, "maxLength": 2000 },
    "acceptanceRole": { "enum": ["read-only", "writer"] },
    "defaultReads": {
      "type": "array",
      "items": { "type": "string", "maxLength": 200 }
    },
    "defaultProgress": { "type": "boolean" },
    "timeoutMs": { "type": "integer", "minimum": 1000, "maximum": 3600000 },
    "toolTimeoutMs": { "type": "integer", "minimum": 1000, "maximum": 3600000 },
    "maxSubagentDepth": { "type": "integer", "minimum": 0, "maximum": 5 },
    "async": { "type": "boolean" },
    "interactive": { "type": "boolean" }
  }
}
```


## 2.5 `schemas/prompt.schema.json`


```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://fooday.dev/schemas/prompt.schema.json",
  "title": "Prompt template frontmatter (Pi)",
  "description": "Contrato del frontmatter de capabilities/prompts/<id>.md. El nombre del comando es el nombre del archivo.",
  "type": "object",
  "additionalProperties": true,
  "properties": {
    "description": { "type": "string", "maxLength": 1024 },
    "argument-hint": { "type": "string", "maxLength": 120 }
  }
}
```


## 2.6 `schemas/adapter.schema.json`


```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://fooday.dev/schemas/adapter.schema.json",
  "title": "Adapter descriptor",
  "description": "Contrato de adapters/<host>/adapter.json.",
  "type": "object",
  "required": ["host", "hostVersion", "contract", "exposes"],
  "additionalProperties": false,
  "properties": {
    "$schema": { "type": "string" },
    "host": {
      "type": "string",
      "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$",
      "maxLength": 40
    },
    "hostVersion": { "type": "string", "minLength": 1, "maxLength": 40 },
    "contract": {
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "skills": { "type": "string", "maxLength": 40 },
        "agents": { "type": "string", "maxLength": 40 },
        "prompts": { "type": "string", "maxLength": 40 }
      }
    },
    "exposes": {
      "type": "array",
      "items": {
        "type": "string",
        "pattern": "^fooday-[a-z0-9]+(-[a-z0-9]+)*$",
        "maxLength": 64
      }
    }
  }
}
```


## 2.7 `package.json` (qué carga Pi) y `adapters/pi/adapter.json`


```json
{
  "name": "fooday-agent-framework",
  "version": "0.1.0",
  "description": "Capacidades reutilizables de agente (skills, agentes y prompts) para Pi Coding Agent y otros hosts.",
  "license": "MIT",
  "private": true,
  "type": "module",
  "keywords": [
    "pi-package",
    "fooday",
    "agents",
    "skills",
    "prompts"
  ],
  "pi": {
    "skills": [
      "./capabilities/skills"
    ],
    "prompts": [
      "./capabilities/prompts/*.md"
    ],
    "subagents": {
      "agents": [
        "./capabilities/agents"
      ]
    }
  },
  "peerDependencies": {
    "@earendil-works/pi-ai": "*",
    "@earendil-works/pi-agent-core": "*",
    "@earendil-works/pi-coding-agent": "*",
    "@earendil-works/pi-tui": "*",
    "typebox": "*"
  },
  "scripts": {
    "verify": "node tooling/verify.mjs",
    "test": "node --test",
    "test:mutation": "node --test --test-name-pattern=detecta"
  },
  "engines": {
    "node": ">=20"
  }
}
```


```json
{
  "$schema": "../../schemas/adapter.schema.json",
  "host": "pi",
  "hostVersion": ">=1.9.0",
  "contract": {
    "skills": "agent-skills/v1",
    "agents": "pi-subagents/v1",
    "prompts": "pi-prompt/v1"
  },
  "exposes": ["fooday-repo-map", "fooday-explorer", "fooday-plan"]
}
```


# 3. Los tres capabilities de ejemplo


Los tres son **contenido real**, no placeholders: sirven de fixture semántico y de ejemplo de uso. Cada uno está declarado en `MANIFEST.json` y cubierto por los globs de `package.json` (cobertura 1:1, exigida por `verify.mjs`).


## 3.1 Skill — `capabilities/skills/fooday-repo-map/SKILL.md`


```markdown
---
name: fooday-repo-map
description: Mapea un repositorio (módulos, puntos de entrada, dependencias) y devuelve una tabla de riesgo por módulo. Úsala antes de tocar código que no conoces.
license: MIT
compatibility: pi>=1.9.0
metadata:
  fooday:
    id: fooday-repo-map
    maturity: beta
    requires: []
    conflicts: []
    owner: fooday
allowed-tools: Read, Grep, Glob
disable-model-invocation: false
---

# fooday-repo-map

## Cuándo usarla

- Antes de modificar un repositorio o módulo que no conoces.
- Cuando necesitas saber "dónde vive esto" antes de decidir "dónde tocar esto".
- Como paso 1 de cualquier auditoría de código o de arquitectura.

No la uses para auditar calidad de UX, ni para escribir código: solo mapea.

## Entradas

| Entrada | Obligatoria | Descripción |
|---|---|---|
| `objetivo` | sí | Qué se quiere mapear (feature, módulo, carpeta). |
| `raíz` | no | Carpeta a mapear. Por defecto, la raíz del proyecto. |

## Procedimiento

1. Localiza la raíz del proyecto y lee los manifiestos (`package.json`, `pyproject.toml`, `go.mod`) para identificar entrypoints, scripts y dependencias.
2. Lista la estructura de directorios de primer y segundo nivel; clasifica cada carpeta como `feature`, `infra`, `tests`, `docs` o `scripts`.
3. Identifica los puntos de entrada reales: scripts declarados, comandos CLI, handlers de rutas, `main`/`index`, jobs programados.
4. Para cada módulo, anota: ruta, responsabilidad en una frase, quién lo importa, y qué toca si se modifica.
5. Detecta acoplamiento sospechoso: módulos que importan de más de una capa, carpetas `utils`/`helpers`/`common` con crecimiento alto, y estado global compartido.
6. Puntúa el riesgo por módulo: **alto** (entrada, estado global o dinero), **medio** (lógica de negocio compartida), **bajo** (hoja, tests, docs).

## Salida

Tabla Markdown, una fila por módulo, ordenada por riesgo descendente:

| Módulo | Ruta | Responsabilidad | Depende de | Riesgo | Por qué |
|---|---|---|---|---|---|

Debajo de la tabla, tres listas como máximo:
- **Entry points** — ruta y cómo se invoca.
- **Acoplamientos sospechosos** — módulo → módulo.
- **Zonas de riesgo alto** — módulo + una frase.

## Verificación

- Cada carpeta de primer nivel aparece en la tabla o está justificada como no relevante.
- Cada entrypoint está con su comando de invocación.
- Cada fila de riesgo alto tiene una razón distinta de "porque es importante".
- El mapa se puede leer sin abrir el repositorio: quien lo lea sabe dónde empezar.
```


## 3.2 Agente — `capabilities/agents/fooday-explorer.md`


> **F2:** este fichero se corrigió. Declaraba `tools: Read, Grep, Glob` y `excludeTools: Bash, Write, Edit`. En Pi 1.x las herramientas van en **minúsculas** (`read, write, edit, bash, grep, find, ls`), **`glob` no existe** y el filtro no normaliza mayúsculas: el agente habría quedado sin herramientas y sin protección de solo lectura. Ver §7 de `docs/F2-INFORME.md`.


```markdown
---
name: fooday-explorer
description: Agente de solo lectura que explora un repositorio y devuelve un mapa de módulos con riesgos, dependencias y puntos de entrada.
package: fooday-agent-framework
advertise: false
tools: read, grep, find
excludeTools: bash, write, edit
model: default
systemPromptMode: append
inheritProjectContext: true
inheritGlobalContext: false
inheritSkills: false
skills: []
acceptance: >-
  Devuelve una tabla con al menos 3 módulos, cada uno con ruta, responsabilidad, dependencias y una hipótesis de riesgo justificada.
acceptanceRole: read-only
defaultReads:
  - package.json
timeoutMs: 300000
maxSubagentDepth: 1
---

# fooday-explorer

## Rol

Cartógrafo de repositorios. Explora y **describe**; no propone ni modifica.

## Contexto que recibe

- El proyecto en el que se ejecuta (contexto de proyecto heredado).
- La tarea del padre: qué hay que explorar o por qué.

## Procedimiento

1. Arranca por los manifiestos y scripts para localizar entrypoints y scripts de build/test.
2. Recorre la estructura de directorios y agrupa por responsabilidad, no por carpeta.
3. Para cada módulo, identifica quién lo importa (grep de símbolos representativos).
4. Anota señales de riesgo: estado global, acceso a secretos, llamadas de pago, migraciones, lógica de permisos.
5. No leas más de lo necesario: si un módulo no es relevante para la tarea, basta con una línea.

## Criterios de aceptación

- Al menos 3 módulos en la tabla, con ruta, responsabilidad, dependencias y riesgo (alto/medio/bajo).
- Cada riesgo alto lleva una hipótesis **justificada** (qué señal concreta lo provoca), no una intuición.
- Los entrypoints aparecen con su comando de invocación.
- Cero escrituras: solo `read`, `grep` y `find`.

## Formato de salida

```markdown
## Módulos
| Módulo | Ruta | Responsabilidad | Depende de | Riesgo | Señal |

## Entry points
- `ruta` — cómo se invoca

## Riesgos altos
- `módulo` — señal concreta
```

Termina con una línea de resumen: el módulo por el que un lector debería empezar y por qué.
```


## 3.3 Prompt — `capabilities/prompts/fooday-plan.md`


```markdown
---
description: Genera un plan de trabajo (pasos, archivos a tocar, riesgos, verificación) a partir de un objetivo.
argument-hint: "<objetivo>"
---

# fooday-plan

Objetivo recibido:

$ARGUMENTS

Genera un plan de trabajo para el objetivo de arriba, siguiendo estas reglas.

## Reglas

1. **Primero el mapa, luego el plan.** Si no sabes qué archivos existen, empieza indicando qué hay que explorar; no inventes rutas.
2. **Pasos ejecutables.** Cada paso dice qué hacer, en qué archivo y cómo se comprueba. Nada de "refactorizar el módulo".
3. **Superficie mínima.** Toca el menor número de archivos que resuelva el objetivo; lista aparte lo que queda fuera y por qué.
4. **Riesgos explícitos.** Si el cambio puede romper algo existente, dilo y propón cómo verificarlo antes.
5. **Verificable.** El plan termina con comandos o comprobaciones concretas que demuestran que se ha hecho.

## Formato de salida

```markdown
## Objetivo
<una frase>

## Pasos
1. <acción> — archivo: <ruta> — verificación: <cómo se comprueba>

## Archivos a tocar
- `ruta` — qué cambia

## Fuera de alcance
- <qué no se hace> — por qué

## Riesgos
- <riesgo> — mitigación

## Verificación final
- <comprobación>
```
```


# 4. Código del tooling


`tooling/verify.mjs` es el **verificador estático** (lee, no escribe; sin dependencias, sin Pi, sin red). `tooling/probe.mjs` es la **sonda T2** (arranca Pi local en modo RPC sin modelo → sin credenciales ni red).


## 4.1 `tooling/verify.mjs`


```javascript
#!/usr/bin/env node
/**
 * fooday-agent-framework · verificador estático (v0.1)
 *
 * Sin dependencias externas, sin red, sin escrituras, sin credenciales.
 * Solo lee el repositorio y (opcionalmente) el entorno global de Pi.
 *
 * Uso:
 *   node tooling/verify.mjs [--root <dir>] [--schemas <dir>] [--env] [--json]
 *
 * Salida:
 *   0  sin errores (puede haber avisos)
 *   1  errores encontrados
 *   2  uso incorrecto
 */

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve, relative, dirname, basename, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { parseFrontmatter } from "./frontmatter.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = resolve(HERE, "..");

/* ──────────────────────────── args ──────────────────────────── */

function usage() {
  return [
    "fooday-agent-framework · verify v0.1",
    "",
    "  node tooling/verify.mjs [opciones]",
    "",
    "  --root <dir>     raíz del repositorio a verificar (default: repositorio del script)",
    "  --schemas <dir>  carpeta de schemas (default: <root>/schemas)",
    "  --env            comprueba además colisiones con el entorno global de Pi (~/.pi/agent)",
    "  --host-version   versión del host para comprobar hostVersion (auto-detectada si se omite)",
    "  --json           salida en JSON",
  ].join("\n");
}

function parseArgs(argv) {
  const opts = { root: DEFAULT_ROOT, schemas: null, env: false, json: false, hostVersion: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--root") {
      if (!argv[i + 1]) throw new Error("--root requiere una ruta");
      opts.root = resolve(argv[++i]);
    } else if (a === "--schemas") {
      if (!argv[i + 1]) throw new Error("--schemas requiere una ruta");
      opts.schemas = resolve(argv[++i]);
    } else if (a === "--env") {
      opts.env = true;
    } else if (a === "--host-version") {
      if (!argv[i + 1]) throw new Error("--host-version requiere una versión");
      opts.hostVersion = argv[++i];
    } else if (a === "--json") {
      opts.json = true;
    } else if (a === "-h" || a === "--help") {
      process.stdout.write(usage() + "\n");
      process.exit(0);
    } else {
      throw new Error(`argumento desconocido: ${a}`);
    }
  }
  opts.schemas = opts.schemas ?? join(opts.root, "schemas");
  return opts;
}

/* ──────────────────────────── io ──────────────────────────── */

function readJsonFile(path) {
  if (!existsSync(path)) return { ok: false, error: "el archivo no existe" };
  let text;
  try {
    text = readFileSync(path, "utf8");
  } catch (e) {
    return { ok: false, error: e.message };
  }
  try {
    return { ok: true, data: JSON.parse(text) };
  } catch (e) {
    return { ok: false, error: `JSON inválido: ${e.message}` };
  }
}

function toPosix(p) {
  return p.split("\\").join("/");
}

function listFiles(root, { dirs = false } = {}) {
  const out = [];
  const walk = (dir) => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.name === ".git" || e.name === "node_modules") continue;
      const p = join(dir, e.name);
      if (e.isDirectory()) {
        if (dirs) out.push(p);
        walk(p);
      } else {
        out.push(p);
      }
    }
  };
  walk(root);
  return out;
}


/* ─────────────────────── json schema (mini) ─────────────────────── */

function typeOf(v) {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  return typeof v;
}

function matchesType(v, t) {
  switch (t) {
    case "object":
      return v !== null && typeof v === "object" && !Array.isArray(v);
    case "array":
      return Array.isArray(v);
    case "string":
      return typeof v === "string";
    case "number":
      return typeof v === "number" && Number.isFinite(v);
    case "integer":
      return Number.isInteger(v);
    case "boolean":
      return typeof v === "boolean";
    case "null":
      return v === null;
    default:
      return true;
  }
}

function validateSchema(value, schema, pointer, out) {
  if (!schema || typeof schema !== "object") return;
  const at = pointer || "(raíz)";

  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((t) => matchesType(value, t))) {
      out.push(`${at}: se esperaba ${types.join("|")} y se encontró ${typeOf(value)}`);
      return;
    }
  }
  if (schema.const !== undefined && value !== schema.const) {
    out.push(`${at}: debe ser ${JSON.stringify(schema.const)}`);
  }
  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) {
    out.push(`${at}: debe ser uno de ${schema.enum.join(", ")}`);
  }
  if (typeof value === "string") {
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) {
      out.push(`${at}: no cumple el patrón /${schema.pattern}/ (valor: "${value}")`);
    }
    if (schema.minLength !== undefined && value.length < schema.minLength) {
      out.push(`${at}: más corto que ${schema.minLength} caracteres`);
    }
    if (schema.maxLength !== undefined && value.length > schema.maxLength) {
      out.push(`${at}: más largo que ${schema.maxLength} caracteres`);
    }
  }
  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum) {
      out.push(`${at}: menor que ${schema.minimum}`);
    }
    if (schema.maximum !== undefined && value > schema.maximum) {
      out.push(`${at}: mayor que ${schema.maximum}`);
    }
  }
  if (Array.isArray(value) && schema.items) {
    value.forEach((item, idx) => validateSchema(item, schema.items, `${at}[${idx}]`, out));
  }
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    for (const req of schema.required ?? []) {
      if (!Object.prototype.hasOwnProperty.call(value, req)) {
        out.push(`${at}: falta la propiedad obligatoria "${req}"`);
      }
    }
    const props = schema.properties ?? {};
    for (const [k, v] of Object.entries(value)) {
      if (props[k]) {
        validateSchema(v, props[k], `${at}.${k}`, out);
      } else if (schema.additionalProperties === false) {
        out.push(`${at}: la propiedad "${k}" no está permitida`);
      }
    }
  }
  if (Array.isArray(schema.oneOf)) {
    const ok = schema.oneOf.filter((s) => {
      const sub = [];
      validateSchema(value, s, at, sub);
      return sub.length === 0;
    });
    if (ok.length !== 1) {
      out.push(`${at}: no cumple exactamente una de las alternativas de oneOf`);
    }
  }
}

/** Resuelve $ref locales "#/$defs/x". */
function resolveRefs(schema, root) {
  if (!schema || typeof schema !== "object") return schema;
  if (typeof schema.$ref === "string" && schema.$ref.startsWith("#/")) {
    const parts = schema.$ref.slice(2).split("/");
    let node = root;
    for (const p of parts) node = node?.[p];
    if (!node) return schema;
    const { $ref, ...rest } = schema;
    return { ...resolveRefs(node, root), ...resolveRefs(rest, root) };
  }
  const out = {};
  for (const [k, v] of Object.entries(schema)) {
    out[k] = Array.isArray(v) ? v.map((x) => resolveRefs(x, root)) : resolveRefs(v, root);
  }
  return out;
}

/* ─────────────────────────── globs ─────────────────────────── */

function globToRegExp(glob) {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const ch = glob[i];
    if (ch === "*") {
      if (glob[i + 1] === "*") {
        re += ".*";
        i++;
      } else {
        re += "[^/]*";
      }
    } else if (ch === "?") {
      re += "[^/]";
    } else {
      re += ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }
  }
  return new RegExp("^" + re + "$");
}

const hasMagic = (g) => /[*?[\]]/.test(g);

function expandFileGlob(root, entry) {
  const clean = entry.replace(/^\.\//, "");
  const out = new Set();
  if (!hasMagic(clean)) {
    const abs = join(root, clean);
    if (existsSync(abs) && statSync(abs).isFile()) out.add(abs);
    return out;
  }
  const re = globToRegExp(clean);
  for (const abs of listFiles(root)) {
    if (re.test(toPosix(relative(root, abs)))) out.add(abs);
  }
  return out;
}

function expandSkillGlob(root, entry) {
  const clean = entry.replace(/^\.\//, "");
  const out = new Set();
  if (!hasMagic(clean)) {
    const abs = join(root, clean);
    if (existsSync(abs) && statSync(abs).isDirectory()) {
      for (const f of listFiles(abs)) {
        if (basename(f) === "SKILL.md") out.add(f);
      }
    }
    return out;
  }
  const re = globToRegExp(clean);
  for (const abs of listFiles(root, { dirs: true })) {
    if (!re.test(toPosix(relative(root, abs)))) continue;
    if (statSync(abs).isDirectory()) {
      const sk = join(abs, "SKILL.md");
      if (existsSync(sk)) out.add(sk);
    } else if (basename(abs) === "SKILL.md") {
      out.add(abs);
    }
  }
  return out;
}

/* ─────────────────────────── semver ─────────────────────────── */

function parseSemver(v) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(String(v ?? "").trim());
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function cmpSemver(a, b) {
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  }
  return 0;
}

function satisfiesSimple(version, range) {
  const m = /^(>=|<=|>|<|=)?\s*(.+)$/.exec(range.trim());
  if (!m) return true;
  const op = m[1] ?? "=";
  const target = parseSemver(m[2]);
  if (!target) return true;
  const c = cmpSemver(version, target);
  if (op === ">=") return c >= 0;
  if (op === ">") return c > 0;
  if (op === "<=") return c <= 0;
  if (op === "<") return c < 0;
  return c === 0;
}

/** Soporta ">=1.9.0", "1.9.0", ">=1.9.0 <2.0.0" y alternativas con "||". */
function satisfies(version, range) {
  const v = parseSemver(version);
  if (!v) return true;
  return String(range ?? "")
    .split("||")
    .some((alt) =>
      alt
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .every((part) => satisfiesSimple(v, part))
    );
}

/** Detecta la versión del host (Pi) si es posible; si no, se omite E-ADAPTER-VER. */
function detectHostVersion(opts) {
  if (opts.hostVersion) return opts.hostVersion;
  if (process.env.PI_VERSION) return process.env.PI_VERSION;
  const candidates = [
    join(dirname(process.execPath), "..", "lib", "node_modules", "@earendil-works", "pi-coding-agent", "package.json"),
    join(process.env.HOME ?? "", ".pi", "package.json"),
  ];
  for (const c of candidates) {
    const res = readJsonFile(c);
    if (res.ok && typeof res.data?.version === "string") return res.data.version;
  }
  return null;
}

/* ─────────────────────────── reglas ─────────────────────────── */

const NAME_PATTERN = /^fooday-[a-z0-9]+(-[a-z0-9]+)*$/;
const TYPES = ["skills", "agents", "prompts"];
const TYPE_LABEL = { skills: "skill", agents: "agente", prompts: "prompt" };
const SCHEMA_FOR = { skills: "skill", agents: "agent", prompts: "prompt" };

function run(opts) {
  const findings = [];
  const add = (code, severity, path, message) =>
    findings.push({ code, severity, path: path || "-", message });

  const root = opts.root;

  /* 1 · MANIFEST.json */
  const manifestRes = readJsonFile(join(root, "MANIFEST.json"));
  if (!manifestRes.ok) {
    add("E-SCHEMA", "error", "MANIFEST.json", manifestRes.error);
    return { findings, manifest: null, pkg: null };
  }
  const manifest = manifestRes.data;

  /* schemas */
  const schemas = {};
  for (const name of ["manifest", "skill", "agent", "prompt", "adapter"]) {
    const res = readJsonFile(join(opts.schemas, `${name}.schema.json`));
    if (!res.ok) add("E-SCHEMA", "error", `schemas/${name}.schema.json`, res.error);
    else schemas[name] = resolveRefs(res.data, res.data);
  }

  /* 2 · MANIFEST contra su schema */
  if (schemas.manifest) {
    const errs = [];
    validateSchema(manifest, schemas.manifest, "", errs);
    for (const e of errs) add("E-SCHEMA", "error", "MANIFEST.json", e);
  }

  /* package.json */
  const pkgRes = readJsonFile(join(root, "package.json"));
  let pkg = null;
  if (!pkgRes.ok) add("E-SCHEMA", "error", "package.json", pkgRes.error);
  else pkg = pkgRes.data;

  const pi = pkg?.pi && typeof pkg.pi === "object" ? pkg.pi : {};
  const subagents = pi.subagents ?? pkg?.["pi-subagents"] ?? {};

  /* capacidades indexadas */
  const caps = [];
  for (const type of TYPES) {
    const list = manifest?.capabilities?.[type];
    if (!Array.isArray(list)) {
      add("E-SCHEMA", "error", "MANIFEST.json", `capabilities.${type} debe ser un array`);
      continue;
    }
    list.forEach((cap, idx) => {
      caps.push({ type, cap, idx, id: cap?.id, path: cap?.path });
    });
  }

  /* 3 · paths */
  for (const entry of caps) {
    const { type, cap } = entry;
    if (!cap || typeof cap.path !== "string") {
      add("E-PATH", "error", "MANIFEST.json", `capabilities.${type}[${entry.idx}] no tiene "path"`);
      continue;
    }
    const abs = join(root, cap.path);
    if (!existsSync(abs)) {
      add("E-PATH", "error", cap.path, "la ruta declarada en MANIFEST.json no existe en disco");
      continue;
    }
    if (type === "skills") {
      if (!statSync(abs).isDirectory()) {
        add("E-PATH", "error", cap.path, "una skill debe apuntar a un directorio que contenga SKILL.md");
        continue;
      }
      if (!existsSync(join(abs, "SKILL.md"))) {
        add("E-PATH", "error", cap.path, "el directorio de la skill no contiene SKILL.md");
        continue;
      }
    } else if (!cap.path.endsWith(".md")) {
      add("E-PATH", "error", cap.path, `un ${TYPE_LABEL[type]} debe apuntar a un archivo .md`);
      continue;
    }
    entry.abs = abs;
    entry.resourceFile = type === "skills" ? join(abs, "SKILL.md") : abs;
    entry.expectedName = type === "skills" ? basename(abs) : basename(abs, ".md");
  }

  /* 4-6 · frontmatter, schema y nombres */
  for (const entry of caps) {
    if (!entry.resourceFile) continue;
    const relPath = toPosix(relative(root, entry.resourceFile));
    const text = readFileSync(entry.resourceFile, "utf8");
    const fm = parseFrontmatter(text);
    if (!fm.ok) {
      add("E-SCHEMA", "error", relPath, fm.error);
      continue;
    }
    entry.frontmatter = fm.data;

    const sch = schemas[SCHEMA_FOR[entry.type]];
    if (sch) {
      const errs = [];
      validateSchema(fm.data, sch, "", errs);
      for (const e of errs) add("E-SCHEMA", "error", relPath, e);
    }

    const isPrompt = entry.type === "prompts";
    const name = fm.data?.name;

    /* el id del manifest siempre sigue el patrón fooday- */
    if (typeof entry.id !== "string" || !NAME_PATTERN.test(entry.id)) {
      add(
        "E-NAME",
        "error",
        `MANIFEST.json#${entry.type}[${entry.idx}].id`,
        `id "${entry.id ?? "(ausente)"}" no cumple ${NAME_PATTERN.source} (prefijo fooday- obligatorio, kebab-case)`
      );
    }

    /* el identificador real del recurso es siempre el nombre del fichero */
    if (typeof entry.expectedName !== "string" || !NAME_PATTERN.test(entry.expectedName)) {
      add(
        "E-NAME",
        "error",
        relPath,
        `el nombre del fichero "${entry.expectedName ?? "(ausente)"}" no cumple ${NAME_PATTERN.source} (prefijo fooday- obligatorio, kebab-case)`
      );
    }
    if (typeof entry.id === "string" && entry.id !== entry.expectedName) {
      add(
        "E-DUP",
        "error",
        relPath,
        `el id del manifest ("${entry.id}") no coincide con el nombre del fichero ("${entry.expectedName}")`
      );
    }

    /* los prompts de Pi no llevan campo "name": el nombre es el del fichero */
    if (!isPrompt) {
      if (typeof name !== "string" || !NAME_PATTERN.test(name)) {
        add(
          "E-NAME",
          "error",
          relPath,
          `name "${name ?? "(ausente)"}" no cumple ${NAME_PATTERN.source} (prefijo fooday- obligatorio, kebab-case, máx 64)`
        );
      }
      if (typeof entry.id === "string" && typeof name === "string" && entry.id !== name) {
        add(
          "E-DUP",
          "error",
          relPath,
          `el id del manifest ("${entry.id}") no coincide con el name del frontmatter ("${name}")`
        );
      }
      if (entry.expectedName && typeof name === "string" && entry.expectedName !== name) {
        add(
          "E-DUP",
          "error",
          relPath,
          `el nombre del fichero ("${entry.expectedName}") no coincide con el name del frontmatter ("${name}")`
        );
      }
      const metaId = fm.data?.metadata?.fooday?.id;
      if (typeof metaId === "string" && typeof name === "string" && metaId !== name) {
        add(
          "E-DUP",
          "error",
          relPath,
          `metadata.fooday.id ("${metaId}") no coincide con el name del frontmatter ("${name}")`
        );
      }
    }
  }

  /* 7 · ids duplicados */
  const idSeen = new Map();
  for (const entry of caps) {
    if (typeof entry.id !== "string") continue;
    if (idSeen.has(entry.id)) {
      add(
        "E-DUP",
        "error",
        `MANIFEST.json#${entry.type}[${entry.idx}].id`,
        `id duplicado "${entry.id}"; ya declarado en ${idSeen.get(entry.id)}`
      );
    } else {
      idSeen.set(entry.id, `MANIFEST.json#${entry.type}[${entry.idx}].id`);
    }
  }

  /* 8 · dependencias */
  for (const entry of caps) {
    const reqs = entry.cap?.requires;
    if (!Array.isArray(reqs)) continue;
    for (const req of reqs) {
      if (!idSeen.has(req)) {
        add(
          "E-DEP",
          "error",
          `MANIFEST.json#${entry.type}[${entry.idx}].requires`,
          `dependencia "${req}" inexistente: no hay ninguna capacidad con ese id`
        );
      }
    }
  }
  const graph = new Map();
  for (const entry of caps) {
    if (typeof entry.id === "string") graph.set(entry.id, entry.cap?.requires ?? []);
  }
  const seenState = new Map();
  const cycles = [];
  const visit = (id, stack) => {
    const st = seenState.get(id);
    if (st === "done") return;
    if (st === "open") {
      cycles.push([...stack.slice(stack.indexOf(id)), id]);
      return;
    }
    seenState.set(id, "open");
    for (const dep of graph.get(id) ?? []) if (graph.has(dep)) visit(dep, [...stack, id]);
    seenState.set(id, "done");
  };
  for (const id of graph.keys()) visit(id, []);
  if (cycles.length > 0) {
    add("E-DEP", "error", "MANIFEST.json", `dependencia circular: ${cycles[0].join(" → ")}`);
  }

  /* 9 · capacidades en disco sin declarar */
  const declaredFiles = new Set(
    caps
      .map((e) => (e.resourceFile ? toPosix(relative(root, e.resourceFile)) : null))
      .filter(Boolean)
  );
  const capRoot = join(root, "capabilities");
  if (existsSync(capRoot)) {
    for (const abs of listFiles(capRoot)) {
      const rel = toPosix(relative(root, abs));
      const base = basename(abs);
      const isResource = base === "SKILL.md" || (base.endsWith(".md") && !base.endsWith(".chain.md"));
      if (!isResource) continue;
      if (!declaredFiles.has(rel)) {
        add(
          "W-ORPHAN",
          "warning",
          rel,
          "recurso de capacidad presente en disco pero no declarado en MANIFEST.json"
        );
      }
    }
  }

  /* 10 · cobertura 1:1 manifest <-> globs de package.json */
  const coverage = (manifestFiles, globFiles, label) => {
    for (const f of manifestFiles) {
      if (!globFiles.has(f)) {
        add(
          "E-COVERAGE",
          "error",
          toPosix(relative(root, f)),
          `declarado en MANIFEST.json pero no cubierto por ${label} de package.json`
        );
      }
    }
    for (const f of globFiles.keys()) {
      if (!manifestFiles.has(f)) {
        add(
          "E-COVERAGE",
          "error",
          toPosix(relative(root, f)),
          `cubierto por ${label} de package.json pero no declarado en MANIFEST.json`
        );
      }
    }
  };

  const manifestFiles = (type) =>
    new Set(caps.filter((e) => e.type === type && e.resourceFile).map((e) => e.resourceFile));

  const pkgSkillFiles = new Map();
  const pkgPromptFiles = new Map();
  const pkgAgentFiles = new Map();
  const collect = (map, entries, expand) => {
    for (const entry of Array.isArray(entries) ? entries : []) {
      for (const f of expand(entry)) {
        if (!map.has(f)) map.set(f, []);
        map.get(f).push(entry);
      }
    }
  };
  collect(pkgSkillFiles, pi.skills, (entry) => expandSkillGlob(root, entry));
  collect(pkgPromptFiles, pi.prompts, (entry) => expandFileGlob(root, entry));
  collect(pkgAgentFiles, subagents.agents, (entry) => {
    const dir = join(root, entry.replace(/^\.\//, ""));
    if (!existsSync(dir) || !statSync(dir).isDirectory()) return [];
    return listFiles(dir).filter((f) => f.endsWith(".md") && !f.endsWith(".chain.md"));
  });

  /* E-SHADOW · doble presencia interna: un mismo recurso cubierto por varios patrones */
  for (const [label, map] of [
    ["pi.skills", pkgSkillFiles],
    ["pi.prompts", pkgPromptFiles],
    ["pi.subagents.agents", pkgAgentFiles],
  ]) {
    for (const [file, patterns] of map) {
      if (patterns.length < 2) continue;
      add(
        "E-SHADOW",
        "warning",
        toPosix(relative(root, file)),
        `el recurso está cubierto por ${patterns.length} patrones de ${label} (${patterns.join(", ")}): Pi lo registrará más de una vez`
      );
    }
  }

  coverage(manifestFiles("skills"), pkgSkillFiles, "pi.skills");
  coverage(manifestFiles("agents"), pkgAgentFiles, "pi.subagents.agents");
  coverage(manifestFiles("prompts"), pkgPromptFiles, "pi.prompts");

  for (const [label, entries, expander] of [
    ["pi.skills", pi.skills, expandSkillGlob],
    ["pi.prompts", pi.prompts, expandFileGlob],
  ]) {
    for (const entry of Array.isArray(entries) ? entries : []) {
      if (expander(root, entry).size === 0) {
        add("E-COVERAGE", "error", `package.json#${label}`, `el patrón "${entry}" no resuelve ningún recurso`);
      }
    }
  }
  for (const entry of Array.isArray(pi.extensions) ? pi.extensions : []) {
    if (expandFileGlob(root, entry).size === 0) {
      add("E-COVERAGE", "error", "package.json#pi.extensions", `el patrón "${entry}" no resuelve ningún archivo`);
    }
  }

  /* 11 · adapters */
  const adapters = [];
  const adaptersRoot = join(root, "adapters");
  if (existsSync(adaptersRoot)) {
    for (const dir of readdirSync(adaptersRoot, { withFileTypes: true })) {
      if (!dir.isDirectory()) continue;
      const rel = `adapters/${dir.name}/adapter.json`;
      const res = readJsonFile(join(adaptersRoot, dir.name, "adapter.json"));
      if (!res.ok) {
        add("E-SCHEMA", "error", rel, res.error);
        continue;
      }
      if (schemas.adapter) {
        const errs = [];
        validateSchema(res.data, schemas.adapter, "", errs);
        for (const e of errs) add("E-SCHEMA", "error", rel, e);
      }
      adapters.push({
        host: res.data?.host,
        hostVersion: res.data?.hostVersion,
        contract: res.data?.contract ?? {},
        exposes: res.data?.exposes ?? [],
        rel,
      });
    }
  }

  const exposedBy = new Map();
  for (const ad of adapters) {
    for (const id of ad.exposes) {
      if (!exposedBy.has(id)) exposedBy.set(id, []);
      exposedBy.get(id).push(ad);
    }
  }
  for (const [id, ads] of exposedBy) {
    if (ads.length < 2) continue;
    const contract = JSON.stringify(ads[0].contract);
    for (const other of ads.slice(1)) {
      if (JSON.stringify(other.contract) !== contract) {
        add(
          "E-ADAPTER",
          "error",
          other.rel,
          `incompatibilidad entre adaptadores: "${id}" lo exponen ${ads[0].rel} y ${other.rel} con contratos distintos`
        );
      }
    }
  }
  for (const entry of caps) {
    if (!idSeen.has(entry.id)) continue;
    const ads = exposedBy.get(entry.id) ?? [];
    if (ads.length === 0) {
      add(
        "E-UNEXPOSED",
        "warning",
        `MANIFEST.json#${entry.type}[${entry.idx}].id`,
        `la capacidad "${entry.id}" no la expone ningún adapter: ningún host podrá servirla`
      );
    }
    const reqs = entry.cap?.requires;
    if (!Array.isArray(reqs)) continue;
    for (const req of reqs) {
      if (!idSeen.has(req)) continue;
      const servable = (exposedBy.get(req) ?? []).length > 0;
      if (!servable) {
        add(
          "E-ADAPTER",
          "error",
          `MANIFEST.json#${entry.type}[${entry.idx}].requires`,
          `dependencia "${req}" no es servible por ningún adapter presente`
        );
      }
    }
  }

  /* 12 · E-ADAPTER-VER: la versión del host satisface hostVersion */
  const detectedHost = detectHostVersion(opts);
  if (detectedHost) {
    for (const ad of adapters) {
      if (typeof ad.hostVersion !== "string") continue;
      if (!satisfies(detectedHost, ad.hostVersion)) {
        add(
          "E-ADAPTER-VER",
          "error",
          ad.rel,
          `hostVersion "${ad.hostVersion}" no satisface la versión del host detectada (${detectedHost})`
        );
      }
    }
  }

  /* opcional · colisiones con el entorno global de Pi (E-SHADOW) */
  if (opts.env) {
    const home = process.env.HOME ?? "";
    // Superficies reales de descubrimiento global en Pi (verificadas en la auditoría):
    //   skills  -> ~/.pi/agent/skills, ~/.agents/skills, ~/.claude/skills
    //   prompts -> ~/.pi/agent/prompts
    //   agents  -> ~/.pi/agent/agents
    const surfaces = [
      { kind: "skill", dir: join(home, ".pi", "agent", "skills"), label: "~/.pi/agent/skills" },
      { kind: "skill", dir: join(home, ".agents", "skills"), label: "~/.agents/skills" },
      { kind: "skill", dir: join(home, ".claude", "skills"), label: "~/.claude/skills" },
      { kind: "prompt", dir: join(home, ".pi", "agent", "prompts"), label: "~/.pi/agent/prompts" },
      { kind: "agent", dir: join(home, ".pi", "agent", "agents"), label: "~/.pi/agent/agents" },
    ];
    const globalNames = new Map();
    for (const surface of surfaces) {
      if (!existsSync(surface.dir)) continue;
      for (const dirent of readdirSync(surface.dir, { withFileTypes: true })) {
        if (surface.kind === "skill") {
          if (!dirent.isDirectory()) continue;
          const fmFile = join(surface.dir, dirent.name, "SKILL.md");
          if (!existsSync(fmFile)) continue;
          const fm = parseFrontmatter(readFileSync(fmFile, "utf8"));
          const name = fm.ok ? fm.data?.name : dirent.name;
          if (typeof name === "string") globalNames.set(name, `${surface.label}/${dirent.name}`);
        } else {
          if (!dirent.isFile() || !dirent.name.endsWith(".md")) continue;
          globalNames.set(dirent.name.replace(/\.md$/, ""), `${surface.label}/${dirent.name}`);
        }
      }
    }
    for (const entry of caps) {
      const name = entry.frontmatter?.name ?? entry.expectedName;
      if (typeof name !== "string") continue;
      if (globalNames.has(name)) {
        add(
          "E-SHADOW",
          "warning",
          `MANIFEST.json#${entry.type}[${entry.idx}].id`,
          `"${name}" ya existe en el entorno global (${globalNames.get(name)}) y lo eclipsaría: un recurso de paquete pierde contra uno de usuario`
        );
      }
    }

    /* E-SHADOW · doble registro del propio framework en el entorno global */
    const globalSettings = join(home, ".pi", "agent", "settings.json");
    if (existsSync(globalSettings)) {
      let settings = null;
      try {
        settings = JSON.parse(readFileSync(globalSettings, "utf8"));
      } catch {
        settings = null;
      }
      const globalPackages = Array.isArray(settings?.packages) ? settings.packages : [];
      const globalDir = join(home, ".pi", "agent");
      for (const source of globalPackages) {
        if (typeof source !== "string") continue;
        const candidates = [];
        const cleaned = source.replace(/^file:\/\//, "");
        if (isAbsolute(cleaned)) candidates.push(cleaned);
        else candidates.push(resolve(globalDir, cleaned));
        if (candidates.some((c) => c === resolve(root))) {
          add(
            "E-SHADOW",
            "warning",
            globalSettings,
            `este framework ya está registrado globalmente ("${source}"): si un proyecto lo vuelve a declarar, sus capacidades aparecerán duplicadas`
          );
        }
      }
    }
  }

  return { findings, manifest, pkg };
}

/* ─────────────────────────── salida ─────────────────────────── */

function report(findings, opts) {
  const errors = findings.filter((f) => f.severity === "error");
  const warnings = findings.filter((f) => f.severity === "warning");
  if (opts.json) {
    process.stdout.write(
      JSON.stringify(
        {
          root: opts.root,
          schemas: opts.schemas,
          ok: errors.length === 0,
          errors: errors.length,
          warnings: warnings.length,
          findings,
        },
        null,
        2
      ) + "\n"
    );
    return errors.length === 0 ? 0 : 1;
  }
  const lines = [];
  lines.push("fooday-agent-framework · verify v0.1");
  lines.push(`root:    ${opts.root}`);
  lines.push(`schemas: ${opts.schemas}`);
  lines.push("");
  if (findings.length === 0) {
    lines.push("✔ sin hallazgos: el repositorio es consistente.");
  } else {
    for (const f of findings) {
      const sev = f.severity === "error" ? "ERROR  " : "AVISO  ";
      lines.push(`${sev}${f.code.padEnd(13)}${f.path}`);
      lines.push(`       ${f.message}`);
    }
    lines.push("");
  }
  lines.push(`${errors.length} error(es), ${warnings.length} aviso(s)`);
  process.stdout.write(lines.join("\n") + "\n");
  return errors.length === 0 ? 0 : 1;
}

/* ─────────────────────────── main ─────────────────────────── */

let opts;
try {
  opts = parseArgs(process.argv.slice(2));
} catch (e) {
  process.stderr.write(`verify: ${e.message}\n\n${usage()}\n`);
  process.exit(2);
}

const { findings } = run(opts);
process.exit(report(findings, opts));
```


## 4.2 `tooling/probe.mjs`


```javascript
#!/usr/bin/env node
/**
 * probe.mjs · fooday-agent-framework
 *
 * T2 en tres variantes, aisladas y reversibles:
 *   M0 · flags     -> pi --skill <dir> --prompt-template <dir>
 *   M1 · packages  -> settings.json {"packages": ["<ruta relativa al repo>"]}
 *   M2 · install   -> pi install <repo> ... pi remove <repo>
 *
 * Garantías (verificadas por el propio probe, no por confianza):
 *   · No toca ~/.pi/agent: todo se ejecuta con --agent-dir <tmp>.
 *   · No copia nada: cada recurso descubierto debe apuntar al repo.
 *   · No usa modelo, ni credenciales, ni red (soloPi local; nada de npm/git).
 *   · No muta el repo (no debe aparecer node_modules ni lockfiles).
 *   · Borra su directorio temporal (salvo --keep).
 *
 * Uso:
 *   node tooling/probe.mjs                    # las tres variantes
 *   node tooling/probe.mjs --variant m1       # una sola
 *   node tooling/probe.mjs --json             # salida legible por máquina
 *   node tooling/probe.mjs --keep             # conserva el agent-dir temporal
 *
 * Códigos de salida: 0 = todo en verde · 1 = hay checks fallidos ·
 *                    2 = no se pudo ejecutar (pi ausente, sin permisos, etc.)
 */

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const VARIANTS = ["m0", "m1", "m2"];

/* ─────────────────────────── utilidades ─────────────────────────── */

/** Hash rápido del árbol: ruta + tamaño + mtime. No lee contenido (25 000 ficheros en ~/.pi/agent). */
export function hashTree(root, { exclude = [".git"] } = {}) {
  const rows = [];
  const walk = (dir) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (exclude.includes(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      let stat;
      try {
        stat = fs.statSync(full);
      } catch {
        continue;
      }
      rows.push(`${path.relative(root, full)}\u0000${stat.size}\u0000${stat.mtimeMs}`);
    }
  };
  if (root && fs.existsSync(root)) walk(root);
  rows.sort();
  return createHash("sha256").update(rows.join("\n")).digest("hex");
}

export function listFiles(dir) {
  const out = [];
  const walk = (d) => {
    let entries;
    try {
      entries = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(d, entry.name);
      if (entry.isDirectory()) walk(full);
      else out.push(full);
    }
  };
  if (dir && fs.existsSync(dir)) walk(dir);
  return out;
}

/** Crea un directorio temporal escribible. En Termux /tmp no siempre es escribible → fallback a ~/.cache. */
export function makeTempDir(prefix = "fooday-probe.") {
  const candidates = [
    process.env.FOODAY_PROBE_TMP,
    os.tmpdir(),
    path.join(os.homedir(), ".cache"),
    path.join(os.homedir(), ".tmp"),
  ].filter(Boolean);
  const errors = [];
  for (const base of candidates) {
    try {
      fs.mkdirSync(base, { recursive: true });
      const dir = fs.mkdtempSync(path.join(base, prefix));
      const probe = path.join(dir, ".write-test");
      fs.writeFileSync(probe, "x");
      fs.rmSync(probe);
      return dir;
    } catch (err) {
      errors.push(`${base}: ${err.code ?? err.message}`);
    }
  }
  throw new Error(`no se pudo crear un directorio temporal escribible (${errors.join(" | ")})`);
}

function runProcess(bin, args, { cwd, timeoutMs = 90_000, stdin } = {}) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(bin, args, { cwd, stdio: ["pipe", "pipe", "pipe"] });
    } catch (err) {
      resolve({ code: -1, stdout: "", stderr: "", error: err });
      return;
    }
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeoutMs);
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("error", (err) => {
      clearTimeout(timer);
      resolve({ code: -1, stdout, stderr, error: err });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr, timedOut });
    });
    if (stdin !== undefined) child.stdin.write(stdin);
    child.stdin.end();
  });
}

/**
 * Pregunta a Pi por sus comandos mediante RPC.
 * `--mode rpc` responde sin llamar al modelo: sin credenciales y sin red.
 */
export async function rpcGetCommands(bin, { agentDir, cwd, extraArgs = [], timeoutMs }) {
  const args = ["--agent-dir", agentDir, "--mode", "rpc", "--no-session", ...extraArgs];
  const res = await runProcess(bin, args, { cwd, timeoutMs, stdin: '{"type":"get_commands"}\n' });
  const records = [];
  for (const line of res.stdout.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      records.push(JSON.parse(trimmed));
    } catch {
      /* línea no JSON: se ignora */
    }
  }
  const response = records.find((r) => r?.type === "response" && r?.command === "get_commands") ?? null;
  return {
    ...res,
    records,
    response,
    commands: response?.success ? (response.data?.commands ?? []) : [],
  };
}

/* ─────────────────────────── comprobaciones ─────────────────────────── */

class Checks {
  constructor(variant) {
    this.variant = variant;
    this.items = [];
  }
  add(id, ok, message, detail) {
    this.items.push({ id, ok: Boolean(ok), message, detail: detail ?? null });
    return ok;
  }
  get failed() {
    return this.items.filter((i) => !i.ok);
  }
  get passed() {
    return this.items.filter((i) => i.ok).length;
  }
}

function isInside(child, parent) {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

/** Aplica las aserciones comunes a las tres variantes sobre los comandos descubiertos. */
function assertDiscovery(checks, { commands, root, agentDir, expectOrigin }) {
  const fooday = commands.filter((c) => (c.name ?? "").includes("fooday"));
  checks.add(
    "descubre-todos-los-tipos",
    fooday.length >= 2,
    `se esperaban la skill y el prompt del framework (>=2 comandos fooday-*), se encontraron ${fooday.length}`,
    fooday.map((c) => c.name)
  );

  const skill = fooday.find((c) => c.name === "skill:fooday-repo-map");
  const prompt = fooday.find((c) => c.name === "fooday-plan");
  checks.add("skill-descubierta", Boolean(skill), "skill:fooday-repo-map está registrada", skill?.sourceInfo?.path ?? null);
  checks.add("prompt-descubierto", Boolean(prompt), "fooday-plan está registrado", prompt?.sourceInfo?.path ?? null);

  for (const cmd of fooday) {
    const p = cmd.sourceInfo?.path ?? "";
    checks.add(
      `sin-copia:${cmd.name}`,
      isInside(p, root),
      `"${cmd.name}" se sirve desde el repo (${root})`,
      p
    );
    checks.add(
      `no-copia-en-tmp:${cmd.name}`,
      !isInside(p, agentDir),
      `"${cmd.name}" no se sirve desde el agent-dir temporal (no hay copia)`,
      p
    );
    if (expectOrigin) {
      checks.add(
        `origen-paquete:${cmd.name}`,
        cmd.sourceInfo?.origin === expectOrigin,
        `"${cmd.name}" lo sirve el paquete (origin="${expectOrigin}")`,
        cmd.sourceInfo?.origin ?? null
      );
    }
  }

  const copied = listFiles(agentDir).filter((f) => {
    const rel = path.relative(agentDir, f);
    if (rel === "settings.json") return false;
    return f.endsWith(".md") || path.basename(f) === "SKILL.md";
  });
  checks.add(
    "agent-dir-sin-copias",
    copied.length === 0,
    "el agent-dir temporal no contiene copias de ninguna capacidad",
    copied
  );
}

/* ─────────────────────────── variantes ─────────────────────────── */

async function variantM0(ctx) {
  const { bin, root, agentDir, timeoutMs, checks } = ctx;
  // El CLI de Pi NO expande globs en --prompt-template: hay que pasar el directorio.
  const res = await rpcGetCommands(bin, {
    agentDir,
    cwd: root,
    timeoutMs,
    extraArgs: [
      "--skill",
      "./capabilities/skills",
      "--prompt-template",
      "./capabilities/prompts",
    ],
  });
  checks.add("pi-termina-con-0", res.code === 0, "pi terminó con código 0", res.code);
  checks.add("respuesta-rpc-ok", res.response?.success === true, "get_commands respondió success=true", res.response?.error ?? null);
  assertDiscovery(checks, { commands: res.commands, root, agentDir, expectOrigin: null });
  checks.add(
    "origen-no-paquete",
    res.commands.filter((c) => (c.name ?? "").includes("fooday")).every((c) => c.sourceInfo?.origin !== "package"),
    "en M0 los recursos vienen de flags (origin != \"package\")",
    res.commands.filter((c) => (c.name ?? "").includes("fooday")).map((c) => c.sourceInfo?.origin)
  );
  return { commands: res.commands, detail: { piExit: res.code, stderr: res.stderr.trim().slice(0, 400) } };
}

async function variantM1(ctx) {
  const { bin, root, agentDir, timeoutMs, checks } = ctx;
  const relative = path.relative(agentDir, root).split(path.sep).join("/");
  fs.writeFileSync(path.join(agentDir, "settings.json"), `${JSON.stringify({ packages: [relative] }, null, 2)}\n`);
  checks.add(
    "ruta-relativa",
    !path.isAbsolute(relative),
    "el paquete se declara con una ruta relativa (robustez ante mover el repo)",
    relative
  );
  const res = await rpcGetCommands(bin, { agentDir, cwd: root, timeoutMs });
  checks.add("pi-termina-con-0", res.code === 0, "pi terminó con código 0", res.code);
  checks.add("respuesta-rpc-ok", res.response?.success === true, "get_commands respondió success=true", res.response?.error ?? null);
  assertDiscovery(checks, { commands: res.commands, root, agentDir, expectOrigin: "package" });
  return { commands: res.commands, detail: { relative, piExit: res.code, stderr: res.stderr.trim().slice(0, 400) } };
}

async function variantM2(ctx) {
  const { bin, root, agentDir, timeoutMs, checks } = ctx;
  const install = await runProcess(bin, ["--agent-dir", agentDir, "install", root], { cwd: root, timeoutMs });
  checks.add("install-ok", install.code === 0, "pi install terminó con código 0", install.stdout.trim() || install.stderr.trim());

  const settingsPath = path.join(agentDir, "settings.json");
  let packages = [];
  try {
    packages = JSON.parse(fs.readFileSync(settingsPath, "utf8")).packages ?? [];
  } catch {
    packages = [];
  }
  checks.add("install-registra-paquete", packages.length === 1, "settings.json declara el paquete", packages);
  const entry = packages[0];
  checks.add("install-ruta-relativa", typeof entry === "string" && !path.isAbsolute(entry), "la entrada del paquete es una ruta relativa", entry);
  checks.add(
    "install-ruta-resuelve-al-repo",
    typeof entry === "string" && path.resolve(agentDir, entry) === path.resolve(root),
    "la ruta relativa resuelve al repo",
    typeof entry === "string" ? path.resolve(agentDir, entry) : null
  );

  const res = await rpcGetCommands(bin, { agentDir, cwd: root, timeoutMs });
  checks.add("pi-termina-con-0", res.code === 0, "pi terminó con código 0", res.code);
  checks.add("respuesta-rpc-ok", res.response?.success === true, "get_commands respondió success=true", res.response?.error ?? null);
  assertDiscovery(checks, { commands: res.commands, root, agentDir, expectOrigin: "package" });

  const remove = await runProcess(bin, ["--agent-dir", agentDir, "remove", root], { cwd: root, timeoutMs });
  checks.add("remove-ok", remove.code === 0, "pi remove terminó con código 0", remove.stdout.trim() || remove.stderr.trim());
  let after = [];
  try {
    after = JSON.parse(fs.readFileSync(settingsPath, "utf8")).packages ?? [];
  } catch {
    after = [];
  }
  checks.add("remove-revierte", after.length === 0, "tras remove, settings.json queda sin el paquete", after);
  checks.add(
    "remove-no-deja-copias",
    listFiles(agentDir).filter((f) => f.endsWith(".md") || path.basename(f) === "SKILL.md").length === 0,
    "install/remove no dejó copias de capacidades en el agent-dir",
    listFiles(agentDir)
  );
  // Pi crea sus propios almacenes vacíos en un agent-dir nuevo (auth.json, models-store.json).
  // No son copias del framework, pero deben ser los únicos ficheros extra.
  const allowedRuntimeFiles = ["settings.json", "auth.json", "models-store.json"];
  const unexpected = listFiles(agentDir)
    .map((f) => path.basename(f))
    .filter((name) => !allowedRuntimeFiles.includes(name));
  checks.add(
    "install-solo-ajustes-propios",
    unexpected.length === 0,
    "el agent-dir solo contiene los ficheros propios de Pi (settings/auth/models-store)",
    { unexpected, presentes: listFiles(agentDir).map((f) => path.basename(f)) }
  );
  return { commands: res.commands, detail: { install: install.stdout.trim(), remove: remove.stdout.trim() } };
}

/* ─────────────────────────── orquestación ─────────────────────────── */

export async function runVariant(variant, options = {}) {
  const root = options.root ?? ROOT;
  const bin = options.bin ?? "pi";
  const timeoutMs = options.timeoutMs ?? 90_000;
  const keep = options.keep ?? false;
  const globalDir = path.join(os.homedir(), ".pi", "agent");

  const checks = new Checks(variant);
  const globalBefore = hashTree(globalDir);
  const repoBefore = hashTree(root);
  const agentDir = makeTempDir();
  const ctx = { bin, root, agentDir, timeoutMs, checks };

  let outcome = { commands: [], detail: {} };
  let fatal = null;
  try {
    if (variant === "m0") outcome = await variantM0(ctx);
    else if (variant === "m1") outcome = await variantM1(ctx);
    else if (variant === "m2") outcome = await variantM2(ctx);
    else throw new Error(`variante desconocida: ${variant}`);
  } catch (err) {
    fatal = err;
    checks.add("probe-sin-excepcion", false, "la variante no lanzó excepciones", String(err?.stack ?? err));
  } finally {
    const globalAfter = hashTree(globalDir);
    const repoAfter = hashTree(root);
    checks.add(
      "entorno-global-intacto",
      globalBefore === globalAfter,
      "~/.pi/agent no se ha modificado",
      { before: globalBefore, after: globalAfter }
    );
    checks.add(
      "repo-intacto",
      repoBefore === repoAfter,
      "el repo no se ha modificado (sin node_modules, sin lockfiles)",
      { before: repoBefore, after: repoAfter }
    );
    if (!keep) fs.rmSync(agentDir, { recursive: true, force: true });
    checks.add("tmp-eliminado", !keep ? !fs.existsSync(agentDir) : true, "el agent-dir temporal se ha eliminado", agentDir);
  }

  return {
    variant,
    ok: checks.failed.length === 0,
    checks: checks.items,
    passed: checks.passed,
    failed: checks.failed.length,
    commands: outcome.commands.map((c) => ({
      name: c.name,
      source: c.source,
      path: c.sourceInfo?.path ?? null,
      origin: c.sourceInfo?.origin ?? null,
      scope: c.sourceInfo?.scope ?? null,
    })),
    detail: outcome.detail,
    fatal: fatal ? String(fatal?.message ?? fatal) : null,
    agentDir: keep ? agentDir : null,
  };
}

/* ─────────────────────────── CLI ─────────────────────────── */

function parseArgs(argv) {
  const opts = { variants: [...VARIANTS], json: false, keep: false, bin: "pi", timeoutMs: 90_000 };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--variant") opts.variants = [argv[++i]];
    else if (arg.startsWith("--variant=")) opts.variants = [arg.slice("--variant=".length)];
    else if (arg === "all") opts.variants = [...VARIANTS];
    else if (arg === "--json") opts.json = true;
    else if (arg === "--keep") opts.keep = true;
    else if (arg === "--pi") opts.bin = argv[++i];
    else if (arg.startsWith("--pi=")) opts.bin = arg.slice("--pi=".length);
    else if (arg === "--timeout") opts.timeoutMs = Number(argv[++i]);
    else if (arg === "--help" || arg === "-h") opts.help = true;
    else if (!arg.startsWith("-")) opts.variants = [arg];
  }
  opts.variants = opts.variants.filter((v) => VARIANTS.includes(v));
  if (opts.variants.length === 0) opts.variants = [...VARIANTS];
  return opts;
}

const USAGE = `fooday-agent-framework · probe (T2)

  node tooling/probe.mjs [m0|m1|m2|all] [--json] [--keep] [--pi <bin>] [--timeout <ms>]

  m0 · flags     (--skill / --prompt-template)
  m1 · packages  (settings.json con ruta relativa)
  m2 · install   (pi install <repo> ... pi remove <repo>)
`;

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    process.stdout.write(USAGE);
    return 0;
  }

  const results = [];
  for (const variant of opts.variants) {
    const result = await runVariant(variant, { bin: opts.bin, timeoutMs: opts.timeoutMs, keep: opts.keep });
    results.push(result);
    if (!opts.json) {
      process.stdout.write(`\n── variante ${variant.toUpperCase()} ─────────────────────────────\n`);
      for (const item of result.checks) {
        process.stdout.write(`${item.ok ? "  ✔" : "  ✘"} ${item.message}\n`);
        if (!item.ok && item.detail) {
          process.stdout.write(`      detalle: ${JSON.stringify(item.detail).slice(0, 500)}\n`);
        }
      }
      if (result.commands.length) {
        process.stdout.write("  comandos fooday discovered:\n");
        for (const cmd of result.commands) {
          process.stdout.write(`    · ${cmd.name} [${cmd.source}] origin=${cmd.origin} → ${cmd.path}\n`);
        }
      }
      process.stdout.write(`  resultado: ${result.passed}✔ ${result.failed}✘\n`);
    }
  }

  if (opts.json) {
    process.stdout.write(`${JSON.stringify({ root: ROOT, results }, null, 2)}\n`);
  } else {
    const failed = results.reduce((acc, r) => acc + r.failed, 0);
    process.stdout.write(
      `\n${failed === 0 ? "✔ probe: todas las variantes en verde" : `✘ probe: ${failed} check(s) fallido(s)`}\n`
    );
  }

  const fatal = results.some((r) => r.fatal);
  if (fatal) return 2;
  return results.some((r) => !r.ok) ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    (err) => {
      process.stderr.write(`probe: ${err?.stack ?? err}\n`);
      process.exitCode = 2;
    }
  );
}
```


## 4.3 `tooling/frontmatter.mjs` (parser compartido, nuevo en F2)


```javascript
/**
 * fooday-agent-framework · frontmatter (subconjunto YAML)
 *
 * Parser mínimo, sin dependencias, compartido por el verificador y las pruebas.
 * Soporta el subconjunto que usa el framework: escalares, listas por items,
 * listas en línea y escalares de bloque (| y >-).
 *
 * Uso:
 *   import { parseFrontmatter } from "./frontmatter.mjs";
 *   const fm = parseFrontmatter(text);   // { ok, data, body } | { ok:false, error }
 */

/* ─────────────────────── yaml (subconjunto) ─────────────────────── */

function splitTopLevel(s) {
  const out = [];
  let depth = 0;
  let cur = "";
  let quote = null;
  for (const ch of s) {
    if (quote) {
      cur += ch;
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
      continue;
    }
    if (ch === "[" || ch === "{") depth++;
    if (ch === "]" || ch === "}") depth--;
    if (ch === "," && depth === 0) {
      out.push(cur.trim());
      cur = "";
      continue;
    }
    cur += ch;
  }
  if (cur.trim() !== "") out.push(cur.trim());
  return out;
}

function parseScalar(raw) {
  const s = String(raw).trim();
  if (s === "") return null;
  if (s === "true") return true;
  if (s === "false") return false;
  if (s === "null" || s === "~") return null;
  if (s.length >= 2 && s[0] === '"' && s[s.length - 1] === '"') {
    return s
      .slice(1, -1)
      .replace(/\\n/g, "\n")
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, "\\");
  }
  if (s.length >= 2 && s[0] === "'" && s[s.length - 1] === "'") {
    return s.slice(1, -1).replace(/''/g, "'");
  }
  if (s.startsWith("[") && s.endsWith("]")) {
    const body = s.slice(1, -1).trim();
    if (body === "") return [];
    return splitTopLevel(body).map(parseScalar);
  }
  if (s.startsWith("{") && s.endsWith("}")) {
    const body = s.slice(1, -1).trim();
    const obj = {};
    if (body === "") return obj;
    for (const part of splitTopLevel(body)) {
      const idx = part.indexOf(":");
      if (idx < 0) throw new Error(`entrada de mapa inválida: ${part}`);
      obj[String(parseScalar(part.slice(0, idx)))] = parseScalar(part.slice(idx + 1));
    }
    return obj;
  }
  if (/^-?\d+$/.test(s)) return Number(s);
  if (/^-?\d*\.\d+$/.test(s)) return Number(s);
  return s;
}

const indentOf = (line) => line.length - line.replace(/^ +/, "").length;
const isSeqItem = (content) => /^-(\s|$)/.test(content);

function readBlockScalar(lines, state, indent, style) {
  const collected = [];
  let blockIndent = null;
  while (state.i < lines.length && indentOf(lines[state.i]) > indent) {
    const line = lines[state.i];
    const bi = indentOf(line);
    if (blockIndent === null) blockIndent = bi;
    collected.push(line.slice(Math.min(bi, blockIndent)));
    state.i++;
  }
  const joined = style.startsWith(">") ? collected.join(" ").trim() : collected.join("\n");
  return style.endsWith("-") ? joined.replace(/\s+$/, "") : joined;
}

function parseMapping(lines, state, indent) {
  const map = {};
  while (state.i < lines.length) {
    const line = lines[state.i];
    const ind = indentOf(line);
    if (ind < indent) break;
    if (ind > indent) throw new Error(`indentación inesperada en la línea ${state.i + 1}`);
    const content = line.slice(ind);
    if (isSeqItem(content)) break;
    const m = /^([^:#]+):\s*(.*)$/.exec(content);
    if (!m) throw new Error(`entrada de mapa inválida en la línea ${state.i + 1}: ${content}`);
    const key = m[1].trim();
    const rest = m[2].trim();
    state.i++;
    if (rest === "") {
      if (state.i < lines.length && indentOf(lines[state.i]) > indent) {
        map[key] = parseBlock(lines, state, indentOf(lines[state.i]));
      } else {
        map[key] = null;
      }
    } else if (/^[|>][-+]?$/.test(rest)) {
      map[key] = readBlockScalar(lines, state, indent, rest);
    } else {
      map[key] = parseScalar(rest);
    }
  }
  return map;
}

function parseSequence(lines, state, indent) {
  const arr = [];
  while (state.i < lines.length) {
    const line = lines[state.i];
    const ind = indentOf(line);
    if (ind !== indent) break;
    const content = line.slice(ind);
    if (!isSeqItem(content)) break;
    const item = content.replace(/^-\s*/, "");
    state.i++;
    if (item === "") {
      if (state.i < lines.length && indentOf(lines[state.i]) > indent) {
        arr.push(parseBlock(lines, state, indentOf(lines[state.i])));
      } else {
        arr.push(null);
      }
    } else if (/^[^:#]+:(\s|$)/.test(item) && !item.startsWith("[")) {
      const obj = {};
      const m = /^([^:#]+):\s*(.*)$/.exec(item);
      const key = m[1].trim();
      const rest = m[2].trim();
      if (rest === "") {
        if (state.i < lines.length && indentOf(lines[state.i]) > indent) {
          obj[key] = parseBlock(lines, state, indentOf(lines[state.i]));
        } else {
          obj[key] = null;
        }
      } else if (/^[|>][-+]?$/.test(rest)) {
        obj[key] = readBlockScalar(lines, state, indent, rest);
      } else {
        obj[key] = parseScalar(rest);
      }
      while (state.i < lines.length && indentOf(lines[state.i]) > indent) {
        Object.assign(obj, parseMapping(lines, state, indentOf(lines[state.i])));
      }
      arr.push(obj);
    } else {
      arr.push(parseScalar(item));
    }
  }
  return arr;
}

function parseBlock(lines, state, indent) {
  const line = lines[state.i];
  if (line === undefined) return null;
  return isSeqItem(line.slice(indentOf(line)))
    ? parseSequence(lines, state, indent)
    : parseMapping(lines, state, indent);
}

/** Parser YAML de subconjunto restringido (el que escribe este repositorio). */
function parseYamlSubset(source) {
  const lines = [];
  for (const raw of source.split(/\r?\n/)) {
    if (raw.trim() === "" || /^\s*#/.test(raw)) continue;
    lines.push(raw.replace(/\t/g, "  "));
  }
  if (lines.length === 0) return {};
  const state = { i: 0 };
  const value = parseBlock(lines, state, indentOf(lines[0]));
  if (state.i < lines.length) {
    throw new Error(`contenido inesperado en la línea ${state.i + 1}`);
  }
  return value;
}

function parseFrontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  if (!m) {
    return { ok: false, error: "no hay frontmatter delimitado por --- ... --- al inicio del archivo" };
  }
  try {
    return { ok: true, data: parseYamlSubset(m[1]), body: text.slice(m[0].length) };
  } catch (e) {
    return { ok: false, error: `frontmatter YAML inválido: ${e.message}` };
  }
}
export { parseYamlSubset, parseFrontmatter };
```


## 4.4 Tests (referencia)


### `tests/verify.test.mjs`


```javascript
/**
 * Pruebas del verificador fooday-agent-framework.
 *
 * Sin red, sin credenciales, sin tocar el entorno global de Pi: cada caso
 * trabaja sobre una copia temporal del fixture válido.
 *
 *   node --test tests/
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, mkdirSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { MUTATIONS } from "./mutations.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const VERIFY = join(REPO, "tooling", "verify.mjs");
const SCHEMAS = join(REPO, "schemas");
const FIXTURE = join(HERE, "fixtures", "valid");

const TMP_ROOT = process.env.TMPDIR || (process.env.PREFIX ? join(process.env.PREFIX, "tmp") : "/tmp");
if (!existsSync(TMP_ROOT)) mkdirSync(TMP_ROOT, { recursive: true });

function makeTmp() {
  return mkdtempSync(join(TMP_ROOT, "fooday-verify-"));
}

function runVerify({ root, home, hostVersion }) {
  const args = [VERIFY, "--root", root, "--schemas", SCHEMAS, "--json"];
  if (home) args.push("--env");
  if (hostVersion) args.push("--host-version", hostVersion);
  const res = spawnSync(process.execPath, args, {
    encoding: "utf8",
    env: { ...process.env, HOME: home ?? process.env.HOME },
  });
  let json = null;
  try {
    json = JSON.parse(res.stdout);
  } catch {
    json = { findings: [], parseError: res.stdout + res.stderr };
  }
  return { status: res.status, json, stderr: res.stderr };
}

/** Huella de un árbol de ficheros: rutas, tamaños y marcas de tiempo. */
function snapshot(root) {
  const out = [];
  const walk = (dir) => {
    const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name)
    );
    for (const e of entries) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else {
        const st = statSync(p);
        out.push(`${p}:${st.size}:${st.mtimeMs}`);
      }
    }
  };
  walk(root);
  return out;
}

describe("fooday-agent-framework · verify", () => {
  test("el repositorio real pasa la verificación", () => {
    const res = runVerify({ root: REPO });
    assert.equal(res.status, 0, `hallazgos: ${JSON.stringify(res.json?.findings, null, 2)}`);
    assert.deepEqual(res.json.findings, []);
  });

  test("el fixture válido pasa la verificación", () => {
    const res = runVerify({ root: FIXTURE });
    assert.equal(res.status, 0, `hallazgos: ${JSON.stringify(res.json?.findings, null, 2)}`);
    assert.deepEqual(res.json.findings, []);
  });

  for (const m of MUTATIONS) {
    test(`detecta ${m.id} — ${m.description}`, () => {
      const tmp = makeTmp();
      try {
        const root = join(tmp, "repo");
        cpSync(FIXTURE, root, { recursive: true });
        const home = m.env ? join(tmp, "home") : null;
        if (home) mkdirSync(home, { recursive: true });

        m.mutate(root, { home });

        const res = runVerify({ root, home, hostVersion: m.hostVersion });
        const found = res.json.findings.find(
          (f) => f.code === m.expect.code && f.severity === m.expect.severity
        );
        assert.ok(
          found,
          `se esperaba ${m.expect.code} (${m.expect.severity}); hallazgos: ${JSON.stringify(
            res.json.findings,
            null,
            2
          )}`
        );
        if (m.expect.severity === "error") {
          assert.equal(res.status, 1, "un error debe devolver exit code 1");
        }
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    });
  }

  test("el fixture original permanece intacto tras todas las mutaciones", () => {
    const res = runVerify({ root: FIXTURE });
    assert.equal(res.status, 0);
    assert.deepEqual(res.json.findings, []);
  });

  test("el verificador no modifica el repositorio que verifica", () => {
    const tmp = makeTmp();
    try {
      const root = join(tmp, "repo");
      cpSync(FIXTURE, root, { recursive: true });
      const before = snapshot(root);
      runVerify({ root });
      assert.deepEqual(snapshot(root), before);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
```


### `tests/agent-contract.test.mjs`


```javascript
/**
 * Contrato del agente `fooday-explorer` — prueba AISLADA.
 *
 * Esta prueba NO depende de la extensión global `pi-subagents` ni de ningún
 * modelo: implementa localmente el contrato documentado de pi-subagents
 * 0.90.0 y lo aplica a los ficheros del repositorio.
 *
 * Réplica local de la regla de descubrimiento (fuente:
 * pi-subagents/src/agents/agents.js — `DISCOVERY_PRUNED_DIR_NAMES` l.1655,
 * `shouldPruneDiscoveryDir` l.1659, `isLegacyAgentSkillPath` l.1795,
 * filtro de ficheros l.1788):
 *
 *   - se recorren en profundidad las carpetas declaradas en `agents[]`;
 *   - se poda cualquier carpeta llamada .git, node_modules, .pi o sync-backups;
 *   - se poda cualquier carpeta que contenga un `.git` (raíz de proyecto);
 *   - se poda cualquier carpeta que contenga `.pi` o `.agents` (proyecto anidado);
 *   - solo se aceptan ficheros `*.md`, excluyendo `*.chain.md`;
 *   - se excluyen las rutas del tipo `.agents/skills/...` (ficheros legacy).
 *
 * El árbol de prueba se construye en un directorio temporal porque git no
 * puede versionar directorios `.git` (y `.pi/` está en .gitignore).
 *
 *   node --test tests/agent-contract.test.mjs
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join, dirname, relative, basename, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseFrontmatter } from "../tooling/frontmatter.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");
const AGENTS_DIR = join(REPO, "capabilities", "agents");
const AGENT_FILE = join(AGENTS_DIR, "fooday-explorer.md");
const MANIFEST = JSON.parse(readFileSync(join(REPO, "MANIFEST.json"), "utf8"));

/* ─────────────────── campos admitidos por pi-subagents ─────────────────── */

/** Copia literal de pi-subagents/src/agents/agent-serializer.js (KNOWN_FIELDS, l.3-47). */
const KNOWN_FIELDS = new Set([
  "name",
  "package",
  "description",
  "advertise",
  "alias",
  "aliases",
  "tools",
  "excludeTools",
  "allowNestedSubagents",
  "allowedAgents",
  "model",
  "fast",
  "thinking",
  "systemPromptMode",
  "inheritProjectContext",
  "inheritGlobalContext",
  "inheritSkills",
  "defaultContext",
  "async",
  "timeoutMs",
  "toolTimeoutMs",
  "acceptance",
  "acceptanceRole",
  "skill",
  "skills",
  "skillPath",
  "extensions",
  "subagentOnlyExtensions",
  "mutationTools",
  "machine",
  "launcher",
  "output",
  "outputMode",
  "outputSchema",
  "defaultReads",
  "defaultProgress",
  "interactive",
  "maxSubagentDepth",
  "toolBudget",
  "permission",
  "permissions",
  "memory",
  "runner",
]);

/**
 * Registro de herramientas integradas de Pi Coding Agent 1.x.
 * Verificado contra el bundle instalado: dist/**.js → `name: "bash|edit|find|grep|ls|read|write"`.
 * Pi no tiene herramienta `glob` (usa `find`).
 */
const PI_BUILTIN_TOOLS = new Set(["read", "write", "edit", "bash", "grep", "find", "ls"]);
const MUTATING_TOOLS = ["write", "edit", "bash"];

/* ───────────────────────── regla de descubrimiento ───────────────────────── */

const PRUNED_DIR_NAMES = new Set([".git", "node_modules", ".pi", "sync-backups"]);

function isNestedProjectRoot(dir) {
  return existsSync(join(dir, ".pi")) || existsSync(join(dir, ".agents"));
}

function shouldPruneDir(rootDir, dir, dirName) {
  if (PRUNED_DIR_NAMES.has(dirName)) return true;
  if (existsSync(join(dir, ".git"))) return true;
  return resolve(dir) !== resolve(rootDir) && isNestedProjectRoot(dir);
}

function isLegacyAgentSkillPath(rootDir, filePath) {
  const parts = relative(rootDir, filePath).split(sep).map((p) => p.toLowerCase());
  if (basename(rootDir).toLowerCase() === ".agents") parts.unshift(".agents");
  return parts.some((part, index) => part === ".agents" && parts[index + 1] === "skills");
}

/** Réplica local de `listAgentDefinitionFiles` de pi-subagents. */
export function discoverAgentFiles(rootDir) {
  const found = [];
  const visit = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const filePath = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!shouldPruneDir(rootDir, filePath, entry.name)) visit(filePath);
        continue;
      }
      if (
        entry.isFile() &&
        entry.name.endsWith(".md") &&
        !entry.name.endsWith(".chain.md") &&
        !isLegacyAgentSkillPath(rootDir, filePath)
      ) {
        found.push(filePath);
      }
    }
  };
  visit(rootDir);
  return found.sort();
}

/* ───────────────────────────── árbol de prueba ───────────────────────────── */

const TMP_ROOT = process.env.TMPDIR || (process.env.PREFIX ? join(process.env.PREFIX, "tmp") : "/tmp");
if (!existsSync(TMP_ROOT)) mkdirSync(TMP_ROOT, { recursive: true });

function buildDiscoveryTree() {
  const base = join(TMP_ROOT, `fooday-discovery-${process.pid}-${Math.random().toString(36).slice(2)}`);
  const root = join(base, "root");
  const write = (rel, content = "x\n") => {
    const file = join(root, rel);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  };
  write("a.md");
  write("b.chain.md");
  write(".git/h.md");
  write(".agents/other.md");
  write(".agents/skills/d.md");
  write("work/c.md");
  write("work/node_modules/e.md");
  write("work/sync-backups/f.md");
  write("project/i.md");
  write("project/.git/HEAD");
  write("pi-project/j.md");
  write("pi-project/.pi/config.json");
  return { base, root };
}

/* ──────────────────────────────── las pruebas ──────────────────────────────── */

describe("regla de descubrimiento (réplica local)", () => {
  test("encuentra solo los ficheros .md válidos", () => {
    const { base, root } = buildDiscoveryTree();
    try {
      const rel = discoverAgentFiles(root).map((f) => relative(root, f).split(sep).join("/"));
      assert.deepEqual(rel, [".agents/other.md", "a.md", "work/c.md"]);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });

  test("excluye .chain.md, .agents/skills, node_modules, sync-backups, .pi y raíces anidadas", () => {
    const { base, root } = buildDiscoveryTree();
    try {
      const rel = discoverAgentFiles(root).map((f) => relative(root, f).split(sep).join("/"));
      for (const excluded of [
        "b.chain.md",
        ".agents/skills/d.md",
        "work/node_modules/e.md",
        "work/sync-backups/f.md",
        ".git/h.md",
        "project/i.md",
        "pi-project/j.md",
      ]) {
        assert.ok(!rel.includes(excluded), `no debería descubrirse ${excluded}`);
      }
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });
});

describe("contrato de fooday-explorer", () => {
  const fm = parseFrontmatter(readFileSync(AGENT_FILE, "utf8"));
  const agent = fm.ok ? fm.data : {};

  test("el frontmatter es válido y tiene los campos obligatorios", () => {
    assert.ok(fm.ok, fm.error);
    assert.equal(typeof agent.name, "string");
    assert.ok(agent.name.length > 0);
    assert.ok(agent.description.length > 0);
  });

  test("name coincide con el fichero y con el id del manifiesto", () => {
    const declared = MANIFEST.capabilities.agents.map((a) => a.id);
    assert.ok(declared.includes(agent.name), `el manifiesto no declara ${agent.name}`);
    assert.equal(basename(AGENT_FILE, ".md"), agent.name);
  });

  test("solo usa campos que pi-subagents reconoce", () => {
    const unknown = Object.keys(agent).filter((key) => !KNOWN_FIELDS.has(key));
    assert.deepEqual(unknown, [], `campos no soportados por pi-subagents: ${unknown.join(", ")}`);
  });

  test("aceptación coherente con el modo de solo lectura", () => {
    assert.ok(["read-only", "writer"].includes(agent.acceptanceRole));
    const excluded = new Set(String(agent.excludeTools ?? "").split(",").map((t) => t.trim()).filter(Boolean));
    const declared = new Set(String(agent.tools ?? "").split(",").map((t) => t.trim()).filter(Boolean));
    const overlap = [...declared].filter((t) => excluded.has(t));
    assert.deepEqual(overlap, [], `herramienta a la vez permitida y excluida: ${overlap.join(", ")}`);
    if (agent.acceptanceRole === "read-only") {
      for (const tool of MUTATING_TOOLS) {
        assert.ok(excluded.has(tool), `un agente de solo lectura debe excluir "${tool}"`);
      }
    }
  });

  test("las herramientas existen en el registro de Pi (minúsculas, sin inventos)", () => {
    const declared = String(agent.tools ?? "")
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    const excluded = String(agent.excludeTools ?? "")
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    for (const tool of [...declared, ...excluded]) {
      assert.ok(
        PI_BUILTIN_TOOLS.has(tool),
        `"${tool}" no es una herramienta de Pi (válidas: ${[...PI_BUILTIN_TOOLS].join(", ")})`
      );
    }
    assert.ok(declared.length > 0, "el agente debe declarar al menos una herramienta de lectura");
  });

  test("los límites numéricos están dentro del rango admitido", () => {
    assert.ok(Number.isInteger(agent.timeoutMs) && agent.timeoutMs >= 1000 && agent.timeoutMs <= 3600000);
    assert.ok(Number.isInteger(agent.maxSubagentDepth) && agent.maxSubagentDepth >= 0 && agent.maxSubagentDepth <= 5);
  });

  test("el agente es descubrible por la regla de pi-subagents", () => {
    const discovered = discoverAgentFiles(AGENTS_DIR).map((f) => resolve(f));
    assert.ok(discovered.includes(resolve(AGENT_FILE)), "el agente no aparece en el descubrimiento");
  });

  test("el descubrimiento y el manifiesto cubren exactamente los mismos agentes", () => {
    const discovered = discoverAgentFiles(AGENTS_DIR).map((f) => relative(REPO, f).split(sep).join("/")).sort();
    const declared = MANIFEST.capabilities.agents.map((a) => a.path).sort();
    assert.deepEqual(discovered, declared);
  });

  test("no hay eclipse en el entorno global de Pi", () => {
    const home = process.env.HOME ?? "";
    const clashes = [
      join(home, ".pi", "agent", "agents", "fooday-explorer.md"),
      join(home, ".agents", "skills", "fooday-explorer"),
      join(home, ".claude", "skills", "fooday-explorer"),
      join(home, ".pi", "agent", "skills", "fooday-explorer"),
    ];
    for (const clash of clashes) {
      assert.ok(!existsSync(clash), `existe un recurso global que eclipsaría al agente: ${clash}`);
    }
  });
});

describe("deriva respecto a pi-subagents (opcional)", () => {
  const pkg = process.env.PI_SUBAGENTS_PATH;
  test(
    "los campos y las reglas que codificamos siguen existiendo en upstream",
    { skip: pkg ? false : "define PI_SUBAGENTS_PATH con una copia local de pi-subagents para activarlo" },
    () => {
      assert.ok(existsSync(pkg), `PI_SUBAGENTS_PATH no existe: ${pkg}`);
      const serializer = readFileSync(join(pkg, "src", "agents", "agent-serializer.js"), "utf8");
      const agents = readFileSync(join(pkg, "src", "agents", "agents.js"), "utf8");
      const fm = parseFrontmatter(readFileSync(AGENT_FILE, "utf8")).data;
      for (const field of Object.keys(fm)) {
        assert.ok(serializer.includes(`"${field}"`), `pi-subagents ya no declara el campo "${field}"`);
      }
      for (const marker of ["node_modules", "sync-backups", ".chain.md", "skills"]) {
        assert.ok(agents.includes(marker), `la regla de descubrimiento "${marker}" ya no está en upstream`);
      }
    }
  );
});
```


### `tests/discovery.test.mjs`


```javascript
/**
 * Descubrimiento de recursos SIN COPIA — prueba de integración.
 *
 * Levanta Pi en un `--agent-dir` temporal y comprueba que las capacidades
 * del framework se sirven directamente desde el repositorio (no se copian al
 * agent-dir ni al entorno global).
 *
 * Requiere el binario `pi` en el PATH. No usa red, ni modelos, ni credenciales.
 *
 *   node --test tests/discovery.test.mjs
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, statSync, rmSync } from "node:fs";
import { join, dirname, resolve, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { runVariant } from "../tooling/probe.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");

function piAvailable() {
  const res = spawnSync("pi", ["--version"], { encoding: "utf8" });
  return res.status === 0;
}

const HAS_PI = piAvailable();
const SKIP = HAS_PI ? false : "el binario `pi` no está disponible en el PATH";

/** Devuelve el check del probe con ese nombre. */
function check(result, name) {
  return result.checks.find((c) => c.id === name);
}

function assertPassed(result, name) {
  const c = check(result, name);
  assert.ok(c, `no se ejecutó el check "${name}"`);
  assert.ok(c.ok, `falló el check "${name}": ${c.message} ${JSON.stringify(c.detail ?? "")}`);
}

/** Lista recursivamente los ficheros de un directorio. */
function walk(dir) {
  const out = [];
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

describe("descubrimiento sin copia (integración con Pi)", { skip: SKIP }, () => {
  test("M1 · la skill y el prompt se sirven desde el repo, sin copia", async () => {
    const result = await runVariant("m1", { root: REPO, keep: true });
    try {
      assert.ok(result.ok, `la variante M1 falló: ${JSON.stringify(result.failed ?? result.checks.filter((c) => !c.ok))}`);
      assertPassed(result, "skill-descubierta");
      assertPassed(result, "prompt-descubierto");
      assertPassed(result, "descubre-todos-los-tipos");
      assertPassed(result, "agent-dir-sin-copias");
      assertPassed(result, "entorno-global-intacto");
      assertPassed(result, "repo-intacto");

      // Los comandos se sirven desde el repositorio, con origen "package".
      const fooday = result.commands.filter((c) => c.name.includes("fooday"));
      assert.ok(fooday.length >= 2, "se esperaban al menos la skill y el prompt");
      for (const cmd of fooday) {
        assert.equal(cmd.origin, "package", `${cmd.name} debería venir de un paquete`);
        const rel = relative(REPO, cmd.path ?? "");
        assert.ok(rel && !rel.startsWith(".."), `${cmd.name} no se sirve desde el repo: ${cmd.path}`);
      }

      // El agent-dir temporal no contiene ninguna copia de las capacidades.
      const files = walk(result.agentDir).map((f) => relative(result.agentDir, f));
      const copies = files.filter((f) => f.endsWith("SKILL.md") || f.endsWith(".md"));
      assert.deepEqual(copies, [], "el agent-dir no debe contener copias de los recursos");
    } finally {
      if (result.agentDir) rmSync(result.agentDir, { recursive: true, force: true });
    }
  });

  test("M0 · los flags exponen los mismos recursos sin instalar nada", async () => {
    const result = await runVariant("m0", { root: REPO });
    assert.ok(result.ok, `la variante M0 falló: ${JSON.stringify(result.checks.filter((c) => !c.ok))}`);
    assertPassed(result, "origen-no-paquete");
    assertPassed(result, "skill-descubierta");
    assertPassed(result, "prompt-descubierto");
    assertPassed(result, "entorno-global-intacto");
  });

  test("M2 · instalar y desinstalar no deja copias ni toca el entorno global", async () => {
    const result = await runVariant("m2", { root: REPO });
    assert.ok(result.ok, `la variante M2 falló: ${JSON.stringify(result.checks.filter((c) => !c.ok))}`);
    assertPassed(result, "install-ok");
    assertPassed(result, "install-registra-paquete");
    assertPassed(result, "install-ruta-relativa");
    assertPassed(result, "install-ruta-resuelve-al-repo");
    assertPassed(result, "remove-ok");
    assertPassed(result, "remove-revierte");
    assertPassed(result, "remove-no-deja-copias");
    assertPassed(result, "install-solo-ajustes-propios");
    assertPassed(result, "entorno-global-intacto");
  });
});
```


### `tests/mutations.mjs`


```javascript
/**
 * Mutaciones de prueba para el verificador.
 *
 * Cada mutación parte del fixture válido (tests/fixtures/valid), provoca un
 * error deliberado y declara el código que el verificador debe detectar.
 *
 * La mutación se aplica SIEMPRE sobre una copia temporal del fixture: el
 * fixture original no se toca nunca.
 */

import { readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";

const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
const writeJson = (p, v) => writeFileSync(p, JSON.stringify(v, null, 2) + "\n");
const readText = (p) => readFileSync(p, "utf8");
const writeText = (p, t) => writeFileSync(p, t);

const pManifest = (root) => join(root, "MANIFEST.json");
const pSkill = (root) => join(root, "capabilities/skills/fooday-fixture-skill/SKILL.md");
const pAgent = (root) => join(root, "capabilities/agents/fooday-fixture-agent.md");
const pPrompt = (root) => join(root, "capabilities/prompts/fooday-fixture-prompt.md");
const pAdapter = (root) => join(root, "adapters/pi/adapter.json");

export const MUTATIONS = [
  {
    id: "E-SCHEMA/manifest-sin-version",
    description: "MANIFEST.json sin el campo obligatorio 'version'",
    expect: { code: "E-SCHEMA", severity: "error" },
    mutate(root) {
      const m = readJson(pManifest(root));
      delete m.version;
      writeJson(pManifest(root), m);
    },
  },
  {
    id: "E-SCHEMA/frontmatter-sin-cerrar",
    description: "frontmatter de la skill sin el cierre '---'",
    expect: { code: "E-SCHEMA", severity: "error" },
    mutate(root) {
      const text = readText(pSkill(root));
      writeText(pSkill(root), text.replace(/^---\r?\n/, ""));
    },
  },
  {
    id: "E-SCHEMA/tipo-incorrecto",
    description: "description de la skill como número en vez de texto",
    expect: { code: "E-SCHEMA", severity: "error" },
    mutate(root) {
      const text = readText(pSkill(root));
      writeText(pSkill(root), text.replace(/^description: .*$/m, "description: 123"));
    },
  },
  {
    id: "E-PATH/ruta-inexistente",
    description: "el manifest apunta a una ruta que no existe en disco",
    expect: { code: "E-PATH", severity: "error" },
    mutate(root) {
      const m = readJson(pManifest(root));
      m.capabilities.skills[0].path = "capabilities/skills/fooday-no-existe";
      writeJson(pManifest(root), m);
    },
  },
  {
    id: "E-PATH/skill-apunta-a-fichero",
    description: "una skill apunta a un .md en vez de a un directorio",
    expect: { code: "E-PATH", severity: "error" },
    mutate(root) {
      const m = readJson(pManifest(root));
      m.capabilities.skills[0].path = "capabilities/prompts/fooday-fixture-prompt.md";
      writeJson(pManifest(root), m);
    },
  },
  {
    id: "E-PATH/skill-sin-skill-md",
    description: "el directorio de la skill no contiene SKILL.md",
    expect: { code: "E-PATH", severity: "error" },
    mutate(root) {
      const dir = join(root, "capabilities/skills/fooday-fixture-skill");
      writeText(join(dir, "INDEX.md"), readText(pSkill(root)));
      rmSync(pSkill(root));
    },
  },
  {
    id: "E-NAME/nombre-sin-prefijo",
    description: "el name del frontmatter no lleva el prefijo 'fooday-'",
    expect: { code: "E-NAME", severity: "error" },
    mutate(root) {
      const text = readText(pSkill(root));
      writeText(pSkill(root), text.replace(/^name: .*$/m, "name: fixture-skill"));
    },
  },
  {
    id: "E-NAME/id-sin-prefijo",
    description: "el id del manifest no lleva el prefijo 'fooday-'",
    expect: { code: "E-NAME", severity: "error" },
    mutate(root) {
      const m = readJson(pManifest(root));
      m.capabilities.skills[0].id = "fixture-skill";
      writeJson(pManifest(root), m);
    },
  },
  {
    id: "E-DUP/id-distinto-del-nombre",
    description: "el id del manifest no coincide con el name del frontmatter",
    expect: { code: "E-DUP", severity: "error" },
    mutate(root) {
      const m = readJson(pManifest(root));
      m.capabilities.skills[0].id = "fooday-otro-skill";
      writeJson(pManifest(root), m);
    },
  },
  {
    id: "E-DUP/id-duplicado",
    description: "dos capabilities declaran el mismo id",
    expect: { code: "E-DUP", severity: "error" },
    mutate(root) {
      const m = readJson(pManifest(root));
      m.capabilities.prompts[0].id = m.capabilities.skills[0].id;
      writeJson(pManifest(root), m);
    },
  },
  {
    id: "E-DEP/require-inexistente",
    description: "requires[] apunta a un id que no existe",
    expect: { code: "E-DEP", severity: "error" },
    mutate(root) {
      const m = readJson(pManifest(root));
      m.capabilities.skills[0].requires = ["fooday-no-existe"];
      writeJson(pManifest(root), m);
    },
  },
  {
    id: "E-DEP/ciclo",
    description: "dependencia circular entre la skill y el agente",
    expect: { code: "E-DEP", severity: "error" },
    mutate(root) {
      const m = readJson(pManifest(root));
      m.capabilities.skills[0].requires = ["fooday-fixture-agent"];
      m.capabilities.agents[0].requires = ["fooday-fixture-skill"];
      writeJson(pManifest(root), m);
    },
  },
  {
    id: "E-COVERAGE/capacidad-no-declarada",
    description: "una capacidad presente en disco no está en MANIFEST.json",
    expect: { code: "E-COVERAGE", severity: "error" },
    mutate(root) {
      const m = readJson(pManifest(root));
      m.capabilities.prompts = [];
      writeJson(pManifest(root), m);
    },
  },
  {
    id: "E-COVERAGE/recurso-sobrante",
    description: "un prompt nuevo en disco no declarado en MANIFEST.json",
    expect: { code: "E-COVERAGE", severity: "error" },
    mutate(root) {
      writeText(
        join(root, "capabilities/prompts/fooday-extra-prompt.md"),
        "---\ndescription: Prompt sobrante.\n---\n\n$ARGUMENTS\n"
      );
    },
  },
  {
    id: "W-ORPHAN/capacidad-en-disco-sin-manifest",
    description: "una skill en disco sin entrada en MANIFEST.json",
    expect: { code: "W-ORPHAN", severity: "warning" },
    mutate(root) {
      const dir = join(root, "capabilities/skills/fooday-huerfana");
      mkdirSync(dir, { recursive: true });
      writeText(
        join(dir, "SKILL.md"),
        "---\nname: fooday-huerfana\ndescription: Skill no declarada en el manifest.\n---\n\nHuerfana.\n"
      );
    },
  },
  {
    id: "E-ADAPTER/contratos-distintos",
    description: "dos adapters exponen el mismo id con contratos incompatibles",
    expect: { code: "E-ADAPTER", severity: "error" },
    mutate(root) {
      mkdirSync(join(root, "adapters/otro"), { recursive: true });
      writeJson(join(root, "adapters/otro/adapter.json"), {
        host: "otro",
        hostVersion: ">=1.0.0",
        contract: { skills: "otro-skills/v1" },
        exposes: ["fooday-fixture-skill"],
      });
    },
  },
  {
    id: "E-ADAPTER/dependencia-no-servible",
    description: "una capability requiere otra que ningún adapter expone",
    expect: { code: "E-ADAPTER", severity: "error" },
    mutate(root) {
      const m = readJson(pManifest(root));
      m.capabilities.skills[0].requires = ["fooday-fixture-prompt"];
      writeJson(pManifest(root), m);
      const a = readJson(pAdapter(root));
      a.exposes = a.exposes.filter((id) => id !== "fooday-fixture-prompt");
      writeJson(pAdapter(root), a);
    },
  },
  {
    id: "E-UNEXPOSED/capacidad-no-expuesta",
    description: "una capability que ningún adapter expone",
    expect: { code: "E-UNEXPOSED", severity: "warning" },
    mutate(root) {
      const a = readJson(pAdapter(root));
      a.exposes = a.exposes.filter((id) => id !== "fooday-fixture-prompt");
      writeJson(pAdapter(root), a);
    },
  },
  {
    id: "E-ADAPTER-VER/host-incompatible",
    description: "hostVersion del adapter que el host no satisface",
    expect: { code: "E-ADAPTER-VER", severity: "error" },
    hostVersion: "1.9.0",
    mutate(root) {
      const a = readJson(pAdapter(root));
      a.hostVersion = ">=99.0.0";
      writeJson(pAdapter(root), a);
    },
  },
  {
    id: "E-SHADOW/colision-con-el-entorno",
    description: "una capability existe también en ~/.pi/agent (entorno global)",
    expect: { code: "E-SHADOW", severity: "warning" },
    env: true,
    mutate(root, { home }) {
      const dir = join(home, ".pi", "agent", "skills", "fooday-fixture-skill");
      mkdirSync(dir, { recursive: true });
      writeText(
        join(dir, "SKILL.md"),
        "---\nname: fooday-fixture-skill\ndescription: Skill global que hace sombra.\n---\n\nGlobal.\n"
      );
    },
  },
  {
    id: "E-SHADOW/doble-registro-global",
    description: "el framework ya está registrado en el settings.json global",
    expect: { code: "E-SHADOW", severity: "warning" },
    env: true,
    mutate(root, { home }) {
      const dir = join(home, ".pi", "agent");
      mkdirSync(dir, { recursive: true });
      writeJson(join(dir, "settings.json"), { packages: [root] });
    },
  },
  {
    id: "E-SHADOW/doble-presencia-interna",
    description: "el mismo prompt está cubierto por dos patrones de package.json",
    expect: { code: "E-SHADOW", severity: "warning" },
    mutate(root) {
      const pkg = readJson(join(root, "package.json"));
      pkg.pi.prompts.push("./capabilities/prompts/fooday-*.md");
      writeJson(join(root, "package.json"), pkg);
    },
  },
];
```


# 5. Salida completa de las pruebas positivas y negativas


`node --test` ejecuta las tres capas. Las pruebas **negativas** son las 22 mutaciones de `tests/mutations.mjs`: cada una parte de una copia temporal del fixture válido, provoca **un** fallo concreto y comprueba que el verificador lo detecta con el código esperado y el código de salida correcto.


## 5.1 Suite completa — `node --test`


```text
▶ regla de descubrimiento (réplica local)
  ✔ encuentra solo los ficheros .md válidos (31.195885ms)
  ✔ excluye .chain.md, .agents/skills, node_modules, sync-backups, .pi y raíces anidadas (8.053907ms)
✔ regla de descubrimiento (réplica local) (50.872656ms)
▶ contrato de fooday-explorer
  ✔ el frontmatter es válido y tiene los campos obligatorios (2.806823ms)
  ✔ name coincide con el fichero y con el id del manifiesto (1.506666ms)
  ✔ solo usa campos que pi-subagents reconoce (1.21026ms)
  ✔ aceptación coherente con el modo de solo lectura (1.885677ms)
  ✔ las herramientas existen en el registro de Pi (minúsculas, sin inventos) (1.638073ms)
  ✔ los límites numéricos están dentro del rango admitido (1.310886ms)
  ✔ el agente es descubrible por la regla de pi-subagents (1.980938ms)
  ✔ el descubrimiento y el manifiesto cubren exactamente los mismos agentes (2.421614ms)
  ✔ no hay eclipse en el entorno global de Pi (3.202136ms)
✔ contrato de fooday-explorer (24.169636ms)
▶ deriva respecto a pi-subagents (opcional)
  ﹣ los campos y las reglas que codificamos siguen existiendo en upstream (0.811146ms) # define PI_SUBAGENTS_PATH con una copia local de pi-subagents para activarlo
✔ deriva respecto a pi-subagents (opcional) (2.262865ms)
▶ descubrimiento sin copia (integración con Pi)
  ✔ M1 · la skill y el prompt se sirven desde el repo, sin copia (4907.840987ms)
  ✔ M0 · los flags exponen los mismos recursos sin instalar nada (4756.055832ms)
  ✔ M2 · instalar y desinstalar no deja copias ni toca el entorno global (10744.521715ms)
✔ descubrimiento sin copia (integración con Pi) (20421.308846ms)
▶ fooday-agent-framework · verify
  ✔ el repositorio real pasa la verificación (793.818593ms)
  ✔ el fixture válido pasa la verificación (627.683386ms)
  ✔ detecta E-SCHEMA/manifest-sin-version — MANIFEST.json sin el campo obligatorio 'version' (656.417343ms)
  ✔ detecta E-SCHEMA/frontmatter-sin-cerrar — frontmatter de la skill sin el cierre '---' (564.806562ms)
  ✔ detecta E-SCHEMA/tipo-incorrecto — description de la skill como número en vez de texto (621.989114ms)
  ✔ detecta E-PATH/ruta-inexistente — el manifest apunta a una ruta que no existe en disco (546.478281ms)
  ✔ detecta E-PATH/skill-apunta-a-fichero — una skill apunta a un .md en vez de a un directorio (567.416354ms)
  ✔ detecta E-PATH/skill-sin-skill-md — el directorio de la skill no contiene SKILL.md (668.717864ms)
  ✔ detecta E-NAME/nombre-sin-prefijo — el name del frontmatter no lleva el prefijo 'fooday-' (560.17276ms)
  ✔ detecta E-NAME/id-sin-prefijo — el id del manifest no lleva el prefijo 'fooday-' (546.0425ms)
  ✔ detecta E-DUP/id-distinto-del-nombre — el id del manifest no coincide con el name del frontmatter (538.037813ms)
  ✔ detecta E-DUP/id-duplicado — dos capabilities declaran el mismo id (541.378698ms)
  ✔ detecta E-DEP/require-inexistente — requires[] apunta a un id que no existe (541.03526ms)
  ✔ detecta E-DEP/ciclo — dependencia circular entre la skill y el agente (573.485156ms)
  ✔ detecta E-COVERAGE/capacidad-no-declarada — una capacidad presente en disco no está en MANIFEST.json (613.127135ms)
  ✔ detecta E-COVERAGE/recurso-sobrante — un prompt nuevo en disco no declarado en MANIFEST.json (663.241146ms)
  ✔ detecta W-ORPHAN/capacidad-en-disco-sin-manifest — una skill en disco sin entrada en MANIFEST.json (613.354688ms)
  ✔ detecta E-ADAPTER/contratos-distintos — dos adapters exponen el mismo id con contratos incompatibles (549.503854ms)
  ✔ detecta E-ADAPTER/dependencia-no-servible — una capability requiere otra que ningún adapter expone (761.386927ms)
  ✔ detecta E-UNEXPOSED/capacidad-no-expuesta — una capability que ningún adapter expone (541.913281ms)
  ✔ detecta E-ADAPTER-VER/host-incompatible — hostVersion del adapter que el host no satisface (695.74927ms)
  ✔ detecta E-SHADOW/colision-con-el-entorno — una capability existe también en ~/.pi/agent (entorno global) (599.076823ms)
  ✔ detecta E-SHADOW/doble-registro-global — el framework ya está registrado en el settings.json global (681.790833ms)
  ✔ detecta E-SHADOW/doble-presencia-interna — el mismo prompt está cubierto por dos patrones de package.json (680.079791ms)
  ✔ el fixture original permanece intacto tras todas las mutaciones (587.127396ms)
  ✔ el verificador no modifica el repositorio que verifica (611.864531ms)
✔ fooday-agent-framework · verify (15985.898952ms)
ℹ tests 41
ℹ suites 5
ℹ pass 40
ℹ fail 0
ℹ cancelled 0
ℹ skipped 1
ℹ todo 0
ℹ duration_ms 23978.266084
```


**exit code:** 0


## 5.2 Verificación estática — `node tooling/verify.mjs`


```text
fooday-agent-framework · verify v0.1
root:    /data/data/com.termux/files/home/repos/fooday-agent-framework
schemas: /data/data/com.termux/files/home/repos/fooday-agent-framework/schemas

✔ sin hallazgos: el repositorio es consistente.
0 error(es), 0 aviso(s)
```


**exit code:** 0


## 5.3 Verificación estática contra el entorno global — `node tooling/verify.mjs --env`


```text
fooday-agent-framework · verify v0.1
root:    /data/data/com.termux/files/home/repos/fooday-agent-framework
schemas: /data/data/com.termux/files/home/repos/fooday-agent-framework/schemas

✔ sin hallazgos: el repositorio es consistente.
0 error(es), 0 aviso(s)
```


**exit code:** 0


## 5.4 Solo la capa estática — `node --test tests/verify.test.mjs`


```text
▶ fooday-agent-framework · verify
  ✔ el repositorio real pasa la verificación (546.704115ms)
  ✔ el fixture válido pasa la verificación (500.931719ms)
  ✔ detecta E-SCHEMA/manifest-sin-version — MANIFEST.json sin el campo obligatorio 'version' (524.204739ms)
  ✔ detecta E-SCHEMA/frontmatter-sin-cerrar — frontmatter de la skill sin el cierre '---' (708.002395ms)
  ✔ detecta E-SCHEMA/tipo-incorrecto — description de la skill como número en vez de texto (494.7375ms)
  ✔ detecta E-PATH/ruta-inexistente — el manifest apunta a una ruta que no existe en disco (535.903437ms)
  ✔ detecta E-PATH/skill-apunta-a-fichero — una skill apunta a un .md en vez de a un directorio (539.604218ms)
  ✔ detecta E-PATH/skill-sin-skill-md — el directorio de la skill no contiene SKILL.md (809.607343ms)
  ✔ detecta E-NAME/nombre-sin-prefijo — el name del frontmatter no lleva el prefijo 'fooday-' (883.850833ms)
  ✔ detecta E-NAME/id-sin-prefijo — el id del manifest no lleva el prefijo 'fooday-' (623.999999ms)
  ✔ detecta E-DUP/id-distinto-del-nombre — el id del manifest no coincide con el name del frontmatter (708.19552ms)
  ✔ detecta E-DUP/id-duplicado — dos capabilities declaran el mismo id (552.309948ms)
  ✔ detecta E-DEP/require-inexistente — requires[] apunta a un id que no existe (613.783802ms)
  ✔ detecta E-DEP/ciclo — dependencia circular entre la skill y el agente (725.622968ms)
  ✔ detecta E-COVERAGE/capacidad-no-declarada — una capacidad presente en disco no está en MANIFEST.json (692.719114ms)
  ✔ detecta E-COVERAGE/recurso-sobrante — un prompt nuevo en disco no declarado en MANIFEST.json (964.946458ms)
  ✔ detecta W-ORPHAN/capacidad-en-disco-sin-manifest — una skill en disco sin entrada en MANIFEST.json (736.07302ms)
  ✔ detecta E-ADAPTER/contratos-distintos — dos adapters exponen el mismo id con contratos incompatibles (727.109844ms)
  ✔ detecta E-ADAPTER/dependencia-no-servible — una capability requiere otra que ningún adapter expone (697.650469ms)
  ✔ detecta E-UNEXPOSED/capacidad-no-expuesta — una capability que ningún adapter expone (620.146146ms)
  ✔ detecta E-ADAPTER-VER/host-incompatible — hostVersion del adapter que el host no satisface (560.175625ms)
  ✔ detecta E-SHADOW/colision-con-el-entorno — una capability existe también en ~/.pi/agent (entorno global) (610.381562ms)
  ✔ detecta E-SHADOW/doble-registro-global — el framework ya está registrado en el settings.json global (503.856563ms)
  ✔ detecta E-SHADOW/doble-presencia-interna — el mismo prompt está cubierto por dos patrones de package.json (520.306822ms)
  ✔ el fixture original permanece intacto tras todas las mutaciones (762.622551ms)
  ✔ el verificador no modifica el repositorio que verifica (1016.02401ms)
✔ fooday-agent-framework · verify (17201.756504ms)
ℹ tests 26
ℹ suites 1
ℹ pass 26
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 18015.37067
```


**exit code:** 0


# 6. Resultados de las tres variantes de T2


T2 = prueba de instalación reversible y aislada. Objetivo: demostrar que Pi **realmente** descubre las capacidades del framework, que se sirven **desde el repo y no de una copia**, y que el entorno global **no cambia**.


| Variante | Mecanismo | Aserción específica |
|---|---|---|
| m0 | `--skill` + `--prompt-template` (flags, sin settings) | `origin != "package"` (vienen de flags) |
| m1 | `settings.json` temporal con **ruta relativa** | `origin == "package"` y path bajo el repo |
| m2 | `pi install` → descubrimiento → `pi remove` | entrada relativa, resuelve al repo, `remove` revierte sin dejar rastro |


## 6.1 Salida completa — `node tooling/probe.mjs`


```text

── variante M0 ─────────────────────────────
  ✔ pi terminó con código 0
  ✔ get_commands respondió success=true
  ✔ se esperaban la skill y el prompt del framework (>=2 comandos fooday-*), se encontraron 2
  ✔ skill:fooday-repo-map está registrada
  ✔ fooday-plan está registrado
  ✔ "fooday-plan" se sirve desde el repo (/data/data/com.termux/files/home/repos/fooday-agent-framework)
  ✔ "fooday-plan" no se sirve desde el agent-dir temporal (no hay copia)
  ✔ "skill:fooday-repo-map" se sirve desde el repo (/data/data/com.termux/files/home/repos/fooday-agent-framework)
  ✔ "skill:fooday-repo-map" no se sirve desde el agent-dir temporal (no hay copia)
  ✔ el agent-dir temporal no contiene copias de ninguna capacidad
  ✔ en M0 los recursos vienen de flags (origin != "package")
  ✔ ~/.pi/agent no se ha modificado
  ✔ el repo no se ha modificado (sin node_modules, sin lockfiles)
  ✔ el agent-dir temporal se ha eliminado
  comandos fooday discovered:
    · llama [extension] origin=top-level → builtin:llama.cpp
    · mcp [extension] origin=top-level → builtin:mcp
    · fooday-plan [prompt] origin=top-level → /data/data/com.termux/files/home/repos/fooday-agent-framework/capabilities/prompts/fooday-plan.md
    · skill:create-app [skill] origin=top-level → /data/data/com.termux/files/home/.agents/skills/create-app/SKILL.md
    · skill:develop-app [skill] origin=top-level → /data/data/com.termux/files/home/.agents/skills/develop-app/SKILL.md
    · skill:manage-app [skill] origin=top-level → /data/data/com.termux/files/home/.agents/skills/manage-app/SKILL.md
    · skill:publish-app [skill] origin=top-level → /data/data/com.termux/files/home/.agents/skills/publish-app/SKILL.md
    · skill:use-twenty-mcp [skill] origin=top-level → /data/data/com.termux/files/home/.agents/skills/use-twenty-mcp/SKILL.md
    · skill:fooday-repo-map [skill] origin=top-level → /data/data/com.termux/files/home/repos/fooday-agent-framework/capabilities/skills/fooday-repo-map/SKILL.md
  resultado: 14✔ 0✘

── variante M1 ─────────────────────────────
  ✔ el paquete se declara con una ruta relativa (robustez ante mover el repo)
  ✔ pi terminó con código 0
  ✔ get_commands respondió success=true
  ✔ se esperaban la skill y el prompt del framework (>=2 comandos fooday-*), se encontraron 2
  ✔ skill:fooday-repo-map está registrada
  ✔ fooday-plan está registrado
  ✔ "fooday-plan" se sirve desde el repo (/data/data/com.termux/files/home/repos/fooday-agent-framework)
  ✔ "fooday-plan" no se sirve desde el agent-dir temporal (no hay copia)
  ✔ "fooday-plan" lo sirve el paquete (origin="package")
  ✔ "skill:fooday-repo-map" se sirve desde el repo (/data/data/com.termux/files/home/repos/fooday-agent-framework)
  ✔ "skill:fooday-repo-map" no se sirve desde el agent-dir temporal (no hay copia)
  ✔ "skill:fooday-repo-map" lo sirve el paquete (origin="package")
  ✔ el agent-dir temporal no contiene copias de ninguna capacidad
  ✔ ~/.pi/agent no se ha modificado
  ✔ el repo no se ha modificado (sin node_modules, sin lockfiles)
  ✔ el agent-dir temporal se ha eliminado
  comandos fooday discovered:
    · llama [extension] origin=top-level → builtin:llama.cpp
    · mcp [extension] origin=top-level → builtin:mcp
    · fooday-plan [prompt] origin=package → /data/data/com.termux/files/home/repos/fooday-agent-framework/capabilities/prompts/fooday-plan.md
    · skill:create-app [skill] origin=top-level → /data/data/com.termux/files/home/.agents/skills/create-app/SKILL.md
    · skill:develop-app [skill] origin=top-level → /data/data/com.termux/files/home/.agents/skills/develop-app/SKILL.md
    · skill:manage-app [skill] origin=top-level → /data/data/com.termux/files/home/.agents/skills/manage-app/SKILL.md
    · skill:publish-app [skill] origin=top-level → /data/data/com.termux/files/home/.agents/skills/publish-app/SKILL.md
    · skill:use-twenty-mcp [skill] origin=top-level → /data/data/com.termux/files/home/.agents/skills/use-twenty-mcp/SKILL.md
    · skill:fooday-repo-map [skill] origin=package → /data/data/com.termux/files/home/repos/fooday-agent-framework/capabilities/skills/fooday-repo-map/SKILL.md
  resultado: 16✔ 0✘

── variante M2 ─────────────────────────────
  ✔ pi install terminó con código 0
  ✔ settings.json declara el paquete
  ✔ la entrada del paquete es una ruta relativa
  ✔ la ruta relativa resuelve al repo
  ✔ pi terminó con código 0
  ✔ get_commands respondió success=true
  ✔ se esperaban la skill y el prompt del framework (>=2 comandos fooday-*), se encontraron 2
  ✔ skill:fooday-repo-map está registrada
  ✔ fooday-plan está registrado
  ✔ "fooday-plan" se sirve desde el repo (/data/data/com.termux/files/home/repos/fooday-agent-framework)
  ✔ "fooday-plan" no se sirve desde el agent-dir temporal (no hay copia)
  ✔ "fooday-plan" lo sirve el paquete (origin="package")
  ✔ "skill:fooday-repo-map" se sirve desde el repo (/data/data/com.termux/files/home/repos/fooday-agent-framework)
  ✔ "skill:fooday-repo-map" no se sirve desde el agent-dir temporal (no hay copia)
  ✔ "skill:fooday-repo-map" lo sirve el paquete (origin="package")
  ✔ el agent-dir temporal no contiene copias de ninguna capacidad
  ✔ pi remove terminó con código 0
  ✔ tras remove, settings.json queda sin el paquete
  ✔ install/remove no dejó copias de capacidades en el agent-dir
  ✔ el agent-dir solo contiene los ficheros propios de Pi (settings/auth/models-store)
  ✔ ~/.pi/agent no se ha modificado
  ✔ el repo no se ha modificado (sin node_modules, sin lockfiles)
  ✔ el agent-dir temporal se ha eliminado
  comandos fooday discovered:
    · llama [extension] origin=top-level → builtin:llama.cpp
    · mcp [extension] origin=top-level → builtin:mcp
    · fooday-plan [prompt] origin=package → /data/data/com.termux/files/home/repos/fooday-agent-framework/capabilities/prompts/fooday-plan.md
    · skill:create-app [skill] origin=top-level → /data/data/com.termux/files/home/.agents/skills/create-app/SKILL.md
    · skill:develop-app [skill] origin=top-level → /data/data/com.termux/files/home/.agents/skills/develop-app/SKILL.md
    · skill:manage-app [skill] origin=top-level → /data/data/com.termux/files/home/.agents/skills/manage-app/SKILL.md
    · skill:publish-app [skill] origin=top-level → /data/data/com.termux/files/home/.agents/skills/publish-app/SKILL.md
    · skill:use-twenty-mcp [skill] origin=top-level → /data/data/com.termux/files/home/.agents/skills/use-twenty-mcp/SKILL.md
    · skill:fooday-repo-map [skill] origin=package → /data/data/com.termux/files/home/repos/fooday-agent-framework/capabilities/skills/fooday-repo-map/SKILL.md
  resultado: 23✔ 0✘

✔ probe: todas las variantes en verde
```


**exit code:** 0


## 6.2 Resumen por variante


| Variante | ✔ | ✘ | ok |
|---|---|---|---|


Salida JSON completa con `node tooling/probe.mjs <variante> --json`.


## 6.3 Capa de integración — `node --test tests/discovery.test.mjs`


```text
▶ descubrimiento sin copia (integración con Pi)
  ✔ M1 · la skill y el prompt se sirven desde el repo, sin copia (4694.420103ms)
  ✔ M0 · los flags exponen los mismos recursos sin instalar nada (4115.781613ms)
  ✔ M2 · instalar y desinstalar no deja copias ni toca el entorno global (8447.242445ms)
✔ descubrimiento sin copia (integración con Pi) (17268.414524ms)
ℹ tests 3
ℹ suites 1
ℹ pass 3
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 20038.184263
```


**exit code:** 0


# 7. Resultado de T5 y el test opcional omitido


T5 = contrato de capacidad aislada. **No depende de la extensión global `pi-subagents` ni de Pi**: replica localmente la regla de descubrimiento de pi-subagents 0.90.0 (`src/agents/agents.js:1655-1802`) y aplica el contrato de campos (`KNOWN_FIELDS`, `src/agents/agent-serializer.js:3-47`).


## 7.1 Salida completa — `node --test tests/agent-contract.test.mjs`


```text
▶ regla de descubrimiento (réplica local)
  ✔ encuentra solo los ficheros .md válidos (32.430417ms)
  ✔ excluye .chain.md, .agents/skills, node_modules, sync-backups, .pi y raíces anidadas (12.077239ms)
✔ regla de descubrimiento (réplica local) (55.415365ms)
▶ contrato de fooday-explorer
  ✔ el frontmatter es válido y tiene los campos obligatorios (3.098073ms)
  ✔ name coincide con el fichero y con el id del manifiesto (1.411771ms)
  ✔ solo usa campos que pi-subagents reconoce (1.434375ms)
  ✔ aceptación coherente con el modo de solo lectura (2.046094ms)
  ✔ las herramientas existen en el registro de Pi (minúsculas, sin inventos) (1.871094ms)
  ✔ los límites numéricos están dentro del rango admitido (1.377969ms)
  ✔ el agente es descubrible por la regla de pi-subagents (2.060104ms)
  ✔ el descubrimiento y el manifiesto cubren exactamente los mismos agentes (2.778385ms)
  ✔ no hay eclipse en el entorno global de Pi (4.538438ms)
✔ contrato de fooday-explorer (26.635678ms)
▶ deriva respecto a pi-subagents (opcional)
  ﹣ los campos y las reglas que codificamos siguen existiendo en upstream (0.761093ms) # define PI_SUBAGENTS_PATH con una copia local de pi-subagents para activarlo
✔ deriva respecto a pi-subagents (opcional) (2.260729ms)
ℹ tests 12
ℹ suites 3
ℹ pass 11
ℹ fail 0
ℹ cancelled 0
ℹ skipped 1
ℹ todo 0
ℹ duration_ms 941.772864
```


**exit code:** 0


## 7.2 El test opcional omitido


**`deriva respecto a pi-subagents (opcional)`** es el único test de la suite que aparece como *skipped*.

**Qué hace.** Cuando existe la variable de entorno `PI_SUBAGENTS_PATH`, el test lee **una copia local** de pi-subagents y comprueba que upstream:
1. sigue declarando los mismos campos que usa `fooday-explorer` (`KNOWN_FIELDS`), y
2. mantiene los marcadores de su heurística de descubrimiento (`node_modules`, `sync-backups`, `.chain.md`, `skills`).

**Por qué se omite.** `PI_SUBAGENTS_PATH` no está definida en este entorno. La instalación global de pi-subagents vive en `~/.pi/agent/npm/node_modules/pi-subagents`, y leerla desde el test ataría la suite al estado del entorno global del usuario — justo lo que este framework quiere evitar (D-D, consumo *in place* y no invasivo). Definir la variable es **opt-in** y deliberado: quien quiera vigilar la deriva upstream contra un checkout concreto la activa.

**Qué cubre y qué no.** Es una red de seguridad *opcional*, no una garantía. La garantía real la da la réplica local de la regla de descubrimiento, que es determinista y offline. La limitación asumida es esta:

> **Si pi-subagents cambia su heurística de descubrimiento, la réplica local puede quedarse obsoleta y T5 seguir en verde.**

Esa limitación está documentada en `ARCHITECTURE.md` §12.5 y forma parte de las limitaciones de F2 (no se ha cerrado).


# 8. Estado de Git y lista de archivos modificados


## 8.1 Estado


```text
$ git status --short --branch
## No commits yet on main
?? .gitignore
?? ARCHITECTURE.md
?? LICENSE
?? MANIFEST.json
?? README.md
?? adapters/
?? capabilities/
?? docs/
?? package.json
?? schemas/
?? tests/
?? tooling/

$ git log --oneline
fatal: your current branch 'main' does not have any commits yet

$ git remote -v
(vacío — sin remoto)

$ git config --local --list
core.repositoryformatversion=0
core.filemode=true
core.bare=false
core.logallrefupdates=true

$ git ls-files | wc -l
0
```


**Sin commits, sin remoto, sin identidad local.** Nada se ha publicado. Todo el contenido está sin seguimiento (`git ls-files` → 0) porque el repo aún no tiene el primer commit, y esa decisión sigue siendo del usuario.


## 8.2 Ficheros modificados / creados respecto a F1


| Fichero | Estado | Motivo |
|---|---|---|
| `tooling/probe.mjs` | **nuevo (F2)** | Sonda T2 reproducible con las tres variantes m0/m1/m2 |
| `tooling/frontmatter.mjs` | **nuevo (F2)** | Parser de frontmatter compartido entre verificador y tests |
| `tests/agent-contract.test.mjs` | **nuevo (F2)** | T5 · contrato de capacidad aislada del agente |
| `tests/discovery.test.mjs` | **nuevo (F2)** | Prueba de descubrimiento de recursos sin copia |
| `tooling/verify.mjs` | modificado (F2) | `E-SHADOW` ampliado de 1 a 3 casos; corrección del import `isAbsolute` |
| `tests/mutations.mjs` | modificado (F2) | 20 → 22 mutaciones (los 2 casos nuevos de `E-SHADOW`) |
| `capabilities/agents/fooday-explorer.md` | modificado (F2) | Corrección del defecto de herramientas (§3.2) |
| `README.md` | modificado (F2) | Árbol, tabla de capas de prueba, sección T2 y sección `E-SHADOW` |
| `ARCHITECTURE.md` | modificado (F2) | §7 (T2 implementada + nueva T5) y §12 (estado, defecto corregido, huecos) |
| `docs/F2-INFORME.md` | **nuevo (documentación)** | Informe completo de F2 |
| `docs/PAQUETE-REVISION.md` | **nuevo (documentación)** | Este paquete |


**Ninguna modificación afecta al entorno global de Pi.** La huella de `~/.pi/agent` es la misma antes y después de todas las pruebas: `5a8ff9a7c652423d13b50b382080f1ef8598776315f7a47bad5453eb2083bee5`.


## 8.3 Ficheros de F1: sin cambios


Los 25 ficheros entregados en F1 siguen presentes. Cinco de ellos se han modificado (ver tabla anterior) y los otros 20 son **byte a byte los de F1**: `LICENSE`, `MANIFEST.json`, `package.json`, `.gitignore`, `schemas/` (5), `capabilities/prompts/fooday-plan.md`, `capabilities/skills/fooday-repo-map/SKILL.md`, `adapters/` (2), `tests/verify.test.mjs` y `tests/fixtures/valid/**` (6).


# 9. Limitaciones (se mantienen sin resumir)


Copiado literalmente de `docs/F2-INFORME.md` §7. **Ninguna se ha cerrado en este paquete.**


```markdown
1. **El agente no se ha probado *en ejecución*.** T5 valida su contrato, no su comportamiento. Probarlo en una sesión real exigiría una copia local de `pi-subagents` (npm/red) o tocar el entorno global (prohibido). Hueco consciente, documentado en `ARCHITECTURE.md` §12.5.
2. **La regla de descubrimiento está replicada, no importada.** Si pi-subagents cambia su heurística, T5 puede seguir verde y estar obsoleto. Mitigación parcial: el test opcional con `PI_SUBAGENTS_PATH` (actualmente es el único **skip** de la suite).
3. **`pi install` escribe `auth.json` y `models-store.json` vacíos** en un agent-dir nuevo. No es una copia del framework, pero ensucia el agent-dir: el probe lo acota con `install-solo-ajustes-propios`.
4. **E-SHADOW es aviso, no error**: un conflicto con el entorno global no rompe el repo, pero sí puede ocultar una capacidad en uso real.
5. **Token de GitHub filtrado** en el repo actual (R7): rotar antes de cualquier publicación.
6. **F2.1 (distribución) y F3 (modo cero-config) siguen sin empezar**, por indicación expresa.
```


# 10. Qué prueba es local y qué necesita red


| Capa | Test | Pi necesario | Red | Motivo |
|---|---|---|---|---|
| Estática | `tests/verify.test.mjs` (22 mutaciones) | no | **no** | lee ficheros; no invoca Pi |
| Contrato | `tests/agent-contract.test.mjs` | no | **no** | contrato de frontmatter + regla de descubrimiento replicada |
| Integración | `tests/discovery.test.mjs` | **sí** | **no** | `--mode rpc --no-session` responde `get_commands` **sin llamar al modelo** |
| Sonda | `tooling/probe.mjs` (m0/m1/m2) | **sí** | **no** | ídem; `pi install/remove` de un paquete local no sale a la red |
| Derivación opcional | `PI_SUBAGENTS_PATH` | no | **no** | lee una copia local; se salta si no está definida |


**El 100 % de la suite es local y offline.** La única dependencia externa es el binario `pi` local. Ninguna prueba requiere npm, registry o red.


---

*Paquete generado automáticamente. No hay commits, no hay remoto, no hay publicación y el entorno global de Pi no ha sido modificado.*
