# F8 · Informe de la integración de GitHub Issues + Pull Requests

**Fecha:** 2026-12-12 · **Alcance:** módulo opcional `integrations/github/` que convierte una
issue de GitHub en un Pull Request listo para revisión humana ejecutando el equipo de agentes
del framework (explorador → planificador → constructor → revisor), con comando `/fooday-issue`,
CLI propia, documentación y batería de pruebas con GitHub simulado.
**Restricciones respetadas:** GitHub no es dependencia del núcleo, no hay merge automático, no se
eliminan ramas con trabajo sin integrar, el framework nunca gestiona ni persiste credenciales, y
no se tocó ningún otro repositorio.

---

## 1 · Qué se construyó

| fichero | acción |
|---|---|
| `integrations/github/index.mjs` | **nuevo** — fachada: `runIssue`, `statusIssue`, `cleanupIssue` |
| `integrations/github/orchestrator.mjs` | **nuevo** — fases del flujo, reanudación, bloqueo, publicación y limpieza |
| `integrations/github/agents.mjs` | **nuevo** — lanzador de los subagentes en modo RPC de Pi |
| `integrations/github/gh-client.mjs` | **nuevo** — acceso a `gh` (issues, PRs, permisos). **Sin ninguna función de merge** |
| `integrations/github/issues.mjs` | **nuevo** — issue → brief: resumen, etiquetas, comentarios y criterios de aceptación |
| `integrations/github/briefs.mjs` | **nuevo** — brief explícito por fase (los cuatro roles) |
| `integrations/github/branches.mjs` | **nuevo** — nombre de rama, creación/reutilización, divergencia, rama base |
| `integrations/github/worktrees.mjs` | **nuevo** — worktree por issue: crear, reutilizar, no pisar, borrar con criterio |
| `integrations/github/pr.mjs` | **nuevo** — título y cuerpo del Pull Request (con redacción) |
| `integrations/github/state.mjs` | **nuevo** — estado, bitácora y cerrojo por issue |
| `integrations/github/config.mjs` | **nuevo** — repositorio, rama base y rutas |
| `integrations/github/redact.mjs` | **nuevo** — redacción de secretos y detección de ficheros que no deben subirse |
| `integrations/github/exec.mjs` | **nuevo** — ejecutor de procesos y clasificación de errores |
| `integrations/github/cli.mjs` | **nuevo** — CLI: `issue`, `status`, `cleanup`, `doctor` |
| `integrations/github/README.md` | **nuevo** — guía completa de la integración (286 líneas) |
| `adapters/pi/extensions/fooday-issue.ts` | **nuevo** — comando `/fooday-issue` (capa fina sobre el orquestador) |
| `tests/github-{client,issues,git,flow,extension}.test.mjs` | **nuevo** — 60 pruebas de la integración |
| `tests/github-fixture.mjs` | **nuevo** — laboratorio: `gh` y remoto git simulados (sin red) |
| `package.json` | **modificado** — `files[]` += `integrations`, `bin.fooday-issue`, versión `0.3.0` |
| `MANIFEST.json` | **modificado** — versión `0.3.0` |
| `adapters/pi/adapter.json` | **modificado** — `commands` += `fooday-issue` |
| `README.md` | **modificado** — sección de GitHub, árbol de estructura y tabla de capas |
| `ARCHITECTURE.md` | **modificado** — §17 (estado de implementación de F8) |
| `tests/doctor.test.mjs` | **modificado** — versión esperada `0.3.0` |

**El núcleo no se ha tocado.** Ni una sola línea del framework (capacidades, agentes, prompts,
skills, tooling) importa `integrations/`: sin `gh`, sin remoto y sin configuración, todo lo
demás funciona exactamente igual.

---

## 2 · El flujo

```text
preflight → issue → branch → worktree → exploracion → plan → implementacion → tests → revision → pr → finalize
```

| Fase | Qué hace | Si falla |
|---|---|---|
| `preflight` | comprueba `gh` autenticado, remoto `origin` de GitHub, rama base resoluble | se detiene antes de tocar nada |
| `issue` | lee título, cuerpo, etiquetas, comentarios y criterios de aceptación → brief | se detiene |
| `branch` | crea o reutiliza `feat\|fix\|refactor/<nº>-<slug>` desde la base | se detiene si la rama remota divergió |
| `worktree` | crea o reutiliza el worktree propio de la issue | se detiene si el directorio existe y no es un worktree |
| `exploracion` | `fooday-explorador` (sólo lectura) | se detiene |
| `plan` | `fooday-planificador` (sólo lectura) | se detiene |
| `implementacion` | `fooday-constructor` (**único que escribe**) | se detiene |
| `tests` | ejecuta el `test` del repositorio y guarda el resultado | **no crea PR** |
| `revision` | `fooday-revisor` (sólo lectura) | **no crea PR** si hay hallazgos bloqueantes |
| `pr` | commit + push de la rama, PR creado o actualizado con `Closes #42` | se detiene |
| `finalize` | resumen con rama, worktree, resultado de pruebas y URL | — |

El orquestador **no da por buena ninguna fase sin comprobar su resultado**: cada fase devuelve
`ok`, `blocked` o error, y el flujo se detiene en el primer fallo conservando rama y worktree.

---

## 3 · Ciclo de vida de ramas y worktrees

Regla principal: **una issue = una rama = un Pull Request**.

| Situación | Comportamiento |
|---|---|
| La rama no existe | se crea desde la rama base (`main` por defecto, o `origin/HEAD`) |
| La rama ya existe (local o remota) | se **reutiliza**; no se crea otra ni se sobrescribe |
| La remota tiene commits que la local no tiene | `diverged`: **se detiene sin tocar nada** |
| La base ha avanzado en el remoto | aviso `remoteAhead` en el resumen (no bloquea) |
| El worktree existe | se reutiliza **con sus cambios intactos** |
| El directorio existe y no es un worktree | `conflict`: se detiene, no se pisa |
| Dos issues en paralelo | rama y worktree distintos para cada una |

Limpieza (`fooday-issue cleanup <nº>`): sólo borra rama remota y worktree cuando **el PR consta
`MERGED`** y la rama no está protegida. Si el PR se cerró **sin** fusionar, no se borra nada
(puede haber trabajo recuperable). Una ejecución interrumpida conserva rama y worktree y se
reanuda con `--resume`.

---

## 4 · Seguridad y permisos

| Aspecto | Decisión |
|---|---|
| Credenciales | las resuelve `gh` en el entorno; el framework **no lee, copia ni persiste** el token |
| Fugas | redacción de tokens y cabeceras de autorización en briefs, prompts, logs, estado, bitácora y cuerpo del PR |
| Ficheros sensibles | guardia que **impide commitear y subir** ficheros que parecen credenciales (`.env`, `.envrc`, `*.pem`, `*.key`, `id_rsa`, `credentials.json`, `.netrc`, …) |
| Permisos | mínimo privilegio: `issues:read` + `pull_requests:write` |
| Autonomía | lectura, análisis, ramas, worktrees, implementación, revisión, pruebas, creación y actualización de PR |
| **Prohibido** | merge de PR, borrado de ramas con trabajo sin integrar, cambios de permisos o configuración del repositorio, publicaciones o despliegues, operaciones destructivas sin verificar |
| Aislamiento | todo ocurre en el worktree de la issue; nunca se tocan otros worktrees |

El **merge siempre lo hace una persona**: en el código de la integración no existe ninguna
llamada a `gh pr merge` (hay una prueba que lo comprueba sobre el código fuente).

---

## 5 · Pruebas ejecutadas

| Batería | Resultado |
|---|---|
| `node --test` (suite completa del framework) | **241 pass / 0 fail** |
| `node --test tests/github-*.test.mjs` | **60 pass / 0 fail** |
| `node tooling/verify.mjs` | 0 errores, 0 avisos, 0 info |
| `node tooling/verify.mjs --env` | 0 colisiones con el entorno global |
| `node tooling/package.mjs --check` | tarball reproducible y autosuficiente (46 ficheros, incluye `integrations/`) |

Cobertura de la integración (los catorce puntos del encargo): cliente de GitHub, lectura de
issues, creación y recuperación de ramas, creación y limpieza de worktrees, creación y
actualización de PR, vínculo `Closes #42`, flujo completo con GitHub simulado, errores de
autenticación y de permisos, interrupciones y recuperación, ejecuciones concurrentes, prevención
de ramas duplicadas, protección frente a eliminación accidental, ausencia de merge automático y
ausencia de fugas de credenciales.

**Sin red, sin credenciales y sin repositorio real**: `tests/github-fixture.mjs` simula la CLI
`gh` y usa un remoto git **local**; los worktrees se crean en un directorio temporal.

---

## 6 · Documentación

- `integrations/github/README.md`: qué hace, requisitos, instalación (`pi install git:…` +
  `gh auth login`), autenticación y mínimo privilegio, tabla de variables de entorno, uso desde
  Pi y desde la CLI, ciclo de vida de ramas y worktrees, generación del PR, recuperación y
  concurrencia, **qué requiere autorización humana**, cómo desactivar GitHub, ejemplo real y
  tabla de módulos.
- `README.md`: sección «GitHub: de una issue a un Pull Request», comando `/fooday-issue` en la
  tabla de comandos, `integrations/` en el árbol y fila en la tabla de capas.
- `ARCHITECTURE.md` §17: estado de implementación de F8.

---

## 7 · Cómo reproducirlo

```bash
# la integración completa, sin red ni credenciales
node --test tests/github-*.test.mjs

# el framework entero
node --test
node tooling/verify.mjs

# contra GitHub real (requiere gh autenticado y una issue de prueba)
pi                                   # y dentro: /fooday-issue <número>
node integrations/github/cli.mjs doctor
```

---

## 8 · Fuera de alcance (deliberadamente)

- **La prueba real del flujo contra GitHub** (issue → rama → agentes → PR) queda como validación
  posterior: crearía una rama y un Pull Request públicos, que es una publicación externa.
- **Publicación en npm**: el paquete se distribuye por `git:` y por tarball, no por npm.
- **Gestión de credenciales**: el módulo no registra, rota ni almacena tokens; usa `gh`.
- **GitLab u otros proveedores**: la estructura por capas (`gh-client` / dominio / orquestación)
  lo permite, pero no se ha implementado ninguno.
- **Rotación del PAT personal** (`gh auth refresh`): sigue siendo una tarea del entorno, no del
  framework.
