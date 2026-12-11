# Informe F2 — `fooday-agent-framework`

> **Documento persistido.** Contiene el informe de F2 tal y como se entregó, **sin resumir y sin eliminar ninguna limitación**.
> Nota de alcance: el recuento de "29 ficheros" corresponde al estado del repo **al terminar la implementación de F2**.
> Después de esta entrega se añadieron dos artefactos de documentación (`docs/F2-INFORME.md` y `docs/PAQUETE-REVISION.md`),
> que **no forman parte del framework** (no son capacidades, no están en `MANIFEST.json` y no afectan a `verify.mjs`).

**Repo:** `/data/data/com.termux/files/home/repos/fooday-agent-framework` · 29 ficheros · sin commits, sin remoto, sin identidad local
**Restricciones respetadas:** no se ejecutó F2.1 ni F3 · no hay commits, no hay publicación, no hay remoto · el entorno global de Pi no se ha modificado (`~/.pi/agent` con la misma huella SHA-256 antes y después: `5a8ff9a7…83bee5`)

---

## 1. Cierre formal de F1

### 1.1 Árbol del repo (estado actual, con el delta F2 marcado)

```text
fooday-agent-framework/
├── .gitignore
├── ARCHITECTURE.md              # ← modificado en F2 (§7, §12)
├── LICENSE                      # MIT
├── MANIFEST.json
├── README.md                    # ← modificado en F2
├── package.json
├── adapters/
│   ├── README.md
│   └── pi/adapter.json
├── capabilities/
│   ├── agents/fooday-explorer.md            # ← modificado en F2 (defecto de herramientas)
│   ├── prompts/fooday-plan.md
│   └── skills/fooday-repo-map/SKILL.md
├── schemas/
│   ├── adapter.schema.json
│   ├── agent.schema.json
│   ├── manifest.schema.json
│   ├── prompt.schema.json
│   └── skill.schema.json
├── tests/
│   ├── agent-contract.test.mjs   # ★ NUEVO en F2 (contrato aislado del agente)
│   ├── discovery.test.mjs        # ★ NUEVO en F2 (descubrimiento sin copia)
│   ├── mutations.mjs             # ← modificado en F2 (20 → 22 mutaciones)
│   ├── verify.test.mjs
│   └── fixtures/valid/
│       ├── MANIFEST.json
│       ├── package.json
│       ├── adapters/pi/adapter.json
│       ├── capabilities/agents/fooday-fixture-agent.md
│       ├── capabilities/prompts/fooday-fixture-prompt.md
│       └── capabilities/skills/fooday-fixture-skill/SKILL.md
└── tooling/
    ├── frontmatter.mjs           # ★ NUEVO en F2 (parser compartido)
    ├── probe.mjs                 # ★ NUEVO en F2 (T2 reproducible)
    └── verify.mjs                # ← modificado en F2 (E-SHADOW ampliado)
```

**Delta F1 → F2:** 25 → 29 ficheros. 4 nuevos (`tooling/frontmatter.mjs`, `tooling/probe.mjs`, `tests/agent-contract.test.mjs`, `tests/discovery.test.mjs`), 5 modificados (`tooling/verify.mjs`, `tests/mutations.mjs`, `capabilities/agents/fooday-explorer.md`, `README.md`, `ARCHITECTURE.md`). **Ningún fichero de F1 se ha movido, renombrado ni borrado.**

### 1.2 Salida completa de `node tooling/verify.mjs`

```text
fooday-agent-framework · verify v0.1
root:    /data/data/com.termux/files/home/repos/fooday-agent-framework
schemas: /data/data/com.termux/files/home/repos/fooday-agent-framework/schemas

✔ sin hallazgos: el repositorio es consistente.
0 error(es), 0 aviso(s)
exit=0
```

Y con `--env` (comprueba además colisiones con el entorno global): misma salida, `0 error(es), 0 aviso(s)`, `exit=0`.

### 1.3 Estado del repo y del entorno global

| Comprobación | Resultado |
|---|---|
| `git log` | `fatal: your current branch 'main' does not have any commits yet` |
| `git remote -v` | (vacío) |
| `git config --local user.name/email` | (vacío — la identidad de `~/.gitconfig` es preexistente, no se ha tocado) |
| `git ls-files` | `0` (todo sin seguimiento) |
| `find ~/.pi/agent -maxdepth 3 -type f \| sort \| sha256sum` | `5a8ff9a7c652423d13b50b382080f1ef8598776315f7a47bad5453eb2083bee5` — **igual que en F1** |
| `~/.pi/agent/settings.json` → `packages` | 7 entradas npm/git preexistentes; **el framework no está registrado** |
| Capacidades `fooday-*` en el entorno global | ninguna → no hay eclipse real |

---

## 2. Qué se ha implementado

### 2.1 `tooling/probe.mjs` — T2 reproducible (3 variantes)

Sustituye el procedimiento manual de F1 por un script repetible con código de salida (`0` verde · `1` fallos · `2` no ejecutable).

```bash
node tooling/probe.mjs              # las tres variantes
node tooling/probe.mjs m1 --json    # una variante, salida JSON
node tooling/probe.mjs --help
```

| Variante | Mecanismo | Aserciones específicas |
|---|---|---|
| **m0** | `--skill ./capabilities/skills --prompt-template ./capabilities/prompts` | los recursos vienen de flags: `origin != "package"` |
| **m1** | `settings.json` temporal con **ruta relativa** al repo | `origin == "package"` y el path sirve desde el repo |
| **m2** | `pi install <repo>` → descubrimiento → `pi remove <repo>` | entrada relativa, resuelve al repo, `remove` revierte sin dejar rastro |

Comunes a las tres: la skill y el prompt se descubren, cada capability se sirve **desde el repo** (`sin-copia:<cmd>`), ninguna desde el agent-dir temporal (`no-copia-en-tmp:<cmd>`), el agent-dir no contiene copias, `~/.pi/agent` no cambia (`entorno-global-intacto`), el repo no cambia (`repo-intacto`), y el agent-dir temporal se borra.

**API reutilizable** (la usa el test de descubrimiento): `runVariant(variant, options)` → `{ variant, ok, checks[], passed, failed, commands[], detail, agentDir }`, más `hashTree()`, `listFiles()`, `makeTempDir()`, `rpcGetCommands()`, `runProcess()`.

### 2.2 Test de contrato aislado del agente — `tests/agent-contract.test.mjs`

**No depende de la extensión global `pi-subagents` ni de Pi.** Replica localmente la regla de descubrimiento documentada de pi-subagents 0.90.0 (`src/agents/agents.js:1655-1802`: `DISCOVERY_PRUNED_DIR_NAMES`, `shouldPruneDiscoveryDir`, `isLegacyAgentSkillPath`) y aplica el contrato de campos (`KNOWN_FIELDS` de `src/agents/agent-serializer.js:3-47`).

12 tests (11 pasan + 1 skip opcional):

| Aserción | Origen del contrato |
|---|---|
| Frontmatter válido con campos obligatorios | `KNOWN_FIELDS` |
| `name` == fichero == `id` del manifest | D-C |
| Solo campos que pi-subagents reconoce | `KNOWN_FIELDS` |
| `acceptanceRole` ∈ {read-only, writer} y coherente | contrato del rol |
| `tools` ∩ `excludeTools` = ∅ | contrato del rol |
| read-only ⇒ excluye `write`, `edit`, `bash` | `runs/shared/acceptance.js` |
| Herramientas ∈ registro de Pi (`read, write, edit, bash, grep, find, ls`) | registro de herramientas de Pi 1.x |
| `timeoutMs` / `maxSubagentDepth` en rango | upstream |
| Agente descubrible por la regla de pi-subagents | `agents.js:1655-1802` |
| Descubrimiento ≡ manifest (cobertura 1:1) | D-C |
| Sin eclipse en `~/.pi/agent`, `~/.agents`, `~/.claude` | D-B / `E-SHADOW` |
| *Deriva opcional*: upstream sigue declarando lo que usamos | se salta sin `PI_SUBAGENTS_PATH` |

El árbol de prueba se **genera en un directorio temporal** (git no versiona directorios `.git` y `.pi/` está en `.gitignore`) cubriendo: `.chain.md`, `.agents/other.md`, `.agents/skills/…`, `node_modules/`, `sync-backups/`, `.pi/`, raíz de proyecto con `.git` y proyecto anidado con `.pi`. Resultado: se descubren exactamente `[".agents/other.md", "a.md", "work/c.md"]`.

> **Lección documentada en el propio test:** un directorio con `.git`, `.pi` o `.agents` *dentro* hace que **su padre** se pode como raíz de proyecto. Por eso los marcadores van en ramas separadas.

### 2.3 Prueba de descubrimiento sin copia — `tests/discovery.test.mjs`

3 tests que consumen `runVariant` de `probe.mjs` (se saltan si no hay binario `pi`):

- **M1**: se descubre skill y prompt, `origin === "package"`, el path cae dentro del repo, y **cero** ficheros `.md`/`SKILL.md` en el agent-dir → no-copia probado de forma explícita.
- **M0**: los recursos vienen de flags (`origin != "package"`).
- **M2**: `install` ok, entrada de paquete presente, **relativa**, resuelve al repo, `remove` ok, revierte y no deja copias, y el agent-dir solo contiene ficheros propios de Pi (`settings.json`, `auth.json`, `models-store.json`).

### 2.4 `E-SHADOW` — detección y documentación

Ampliado de 1 a 3 casos, todos como **aviso** (no rompen el repo, pero ocultan capacidades):

| Caso | Dónde se mira | Aviso |
|---|---|---|
| Colisión por nombre | `~/.pi/agent/skills`, `~/.agents/skills`, `~/.claude/skills`, `~/.pi/agent/prompts`, `~/.pi/agent/agents` | `"<id>" ya existe en el entorno global … y lo eclipsaría` |
| Doble registro | `~/.pi/agent/settings.json` → `packages` (ruta absoluta o relativa, `file://` tolerado) | `este framework ya está registrado globalmente …` |
| Doble presencia interna | `package.json` → globs de `pi.skills` / `pi.prompts` / `pi.subagents.agents` | `el recurso está cubierto por N patrones …` |

Documentado en `README.md` (sección *Detección de eclipses*), `ARCHITECTURE.md` §7 y §12.5. Cada caso tiene **mutación propia** (`E-SHADOW/colision-con-el-entorno`, `/doble-registro-global`, `/doble-presencia-interna`).

> Bug corregido durante la ampliación: `path.isAbsolute` no estaba importado en `verify.mjs` → `ReferenceError: path is not defined`. Resuelto importando `isAbsolute` de `node:path`.

---

## 3. Defecto real encontrado y corregido

`capabilities/agents/fooday-explorer.md` declaraba:

```yaml
tools: Read, Grep, Glob
excludeTools: Bash, Write, Edit
```

En Pi 1.x las herramientas se registran en **minúsculas** (`read, write, edit, bash, grep, find, ls`), **`glob` no existe**, y el filtro de `tools` no normaliza mayúsculas (`src/runs/shared/child-tool-plan.js:197-213`). Resultado: el agente habría quedado **sin ninguna herramienta**, y `excludeTools` sin efecto (es decir, **sin protección de solo lectura**).

Corregido a `tools: read, grep, find` / `excludeTools: bash, write, edit`, con el cuerpo alineado ("Cero escrituras: solo `read`, `grep` y `find`") y con cobertura en `tests/agent-contract.test.mjs`.

---

## 4. Resultados

| Ejecución | Resultado |
|---|---|
| `node tooling/verify.mjs` | 0 errores, 0 avisos · exit 0 |
| `node tooling/verify.mjs --env` | 0 errores, 0 avisos · exit 0 |
| `node --test` | **41 tests · 40 pass · 1 skip · 0 fail** (5 suites, ~15,6 s) |
| `node tooling/probe.mjs` | **M0 14✔ 0✘ · M1 16✔ 0✘ · M2 23✔ 0✘** · exit 0 |

Desglose de la suite: 26 verify (2 positivos + 22 mutaciones + 2 de invariancia) + 12 contrato-agente (1 skip) + 3 descubrimiento.

Comandos servidos por Pi en las tres variantes (path real, siempre bajo el repo):

```text
fooday-plan         [prompt] origin=package → …/fooday-agent-framework/capabilities/prompts/fooday-plan.md
skill:fooday-repo-map [skill] origin=package → …/fooday-agent-framework/capabilities/skills/fooday-repo-map/SKILL.md
```

---

## 5. Qué prueba es local y qué necesita red

| Capa | Test | Pi necesario | Red | Motivo |
|---|---|---|---|---|
| Estática | `tests/verify.test.mjs` (22 mutaciones) | no | **no** | lee ficheros; no invoca Pi |
| Contrato | `tests/agent-contract.test.mjs` | no | **no** | contrato de frontmatter + regla de descubrimiento replicada |
| Integración | `tests/discovery.test.mjs` | **sí** | **no** | `--mode rpc --no-session`: responde `get_commands` **sin llamar al modelo**, luego no hay credenciales ni red |
| Sonda | `tooling/probe.mjs` (m0/m1/m2) | **sí** | **no** | ídem; `pi install/remove` de un paquete local no sale a la red |
| Derivación opcional | `PI_SUBAGENTS_PATH` | no | **no** | lee una copia local; se salta si no está definida |

**Conclusión: el 100 % de la suite es local y offline.** La única dependencia externa es el binario `pi` local. No hay ninguna prueba que requiera npm, registry o red.

---

## 6. Evidencias reproducibles

```bash
cd ~/repos/fooday-agent-framework

# 1. verificación estática (sin Pi, sin red)
node tooling/verify.mjs
node tooling/verify.mjs --env

# 2. suite completa (offline; ~16 s)
node --test
node --test tests/agent-contract.test.mjs
node --test tests/discovery.test.mjs

# 3. T2 reproducible (Pi local, sin modelo, sin red)
node tooling/probe.mjs
node tooling/probe.mjs m2 --json

# 4. entorno global intacto
find ~/.pi/agent -maxdepth 3 -type f | sort | sha256sum
# esperado: 5a8ff9a7c652423d13b50b382080f1ef8598776315f7a47bad5453eb2083bee5

# 5. repo sin commits ni remoto
git log; git remote -v; git ls-files | wc -l   # → error "does not have any commits yet" / vacío / 0
```

---

## 7. Limitaciones y huecos (honestos)

1. **El agente no se ha probado *en ejecución*.** T5 valida su contrato, no su comportamiento. Probarlo en una sesión real exigiría una copia local de `pi-subagents` (npm/red) o tocar el entorno global (prohibido). Hueco consciente, documentado en `ARCHITECTURE.md` §12.5.
2. **La regla de descubrimiento está replicada, no importada.** Si pi-subagents cambia su heurística, T5 puede seguir verde y estar obsoleto. Mitigación parcial: el test opcional con `PI_SUBAGENTS_PATH` (actualmente es el único **skip** de la suite).
3. **`pi install` escribe `auth.json` y `models-store.json` vacíos** en un agent-dir nuevo. No es una copia del framework, pero ensucia el agent-dir: el probe lo acota con `install-solo-ajustes-propios`.
4. **E-SHADOW es aviso, no error**: un conflicto con el entorno global no rompe el repo, pero sí puede ocultar una capacidad en uso real.
5. **Token de GitHub filtrado** en el repo actual (R7): rotar antes de cualquier publicación.
6. **F2.1 (distribución) y F3 (modo cero-config) siguen sin empezar**, por indicación expresa.

---

## 8. Estado de fases

| Fase | Estado |
|---|---|
| F1 · estructura + verificador | ✅ cerrada (revisión abierta hasta tu visto bueno) |
| **F2 · verificabilidad** | ✅ **implementada**, a la espera de tu revisión |
| F2.1 · distribución / publicación | ⛔ no iniciada |
| F3 · modo cero-config | ⛔ no iniciada |

**Quedo a la espera de tu revisión.** Si la apruebas, los siguientes candidatos son F2.1 (empaquetado y publicación) y F3 (modo cero-config, que hoy exige tocar `settings.json`). Dime cuál, o si prefieres que persista este informe como fichero en el repo (`docs/F2-INFORME.md`) para el expediente.
