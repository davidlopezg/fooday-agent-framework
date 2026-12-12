# Integración de GitHub (Issues + Pull Requests)

Módulo **opcional** del framework: convierte una issue de GitHub en un Pull Request listo
para revisión humana usando el equipo de agentes (`fooday-explorador` → `fooday-planificador`
→ `fooday-constructor` → `fooday-revisor`).

> **GitHub no es una dependencia del núcleo.** El framework (capacidades, adaptadores,
> tooling) no importa este módulo en ningún punto: sin `gh`, sin remoto y sin configuración,
> todo lo demás sigue funcionando igual.

---

## 1. Qué hace

```text
/fooday-issue 42
      │
      ├─ preflight   ¿gh autenticado? ¿repo con remoto origin? ¿base resoluble?
      ├─ issue      lee título, cuerpo, etiquetas, comentarios y criterios de aceptación
      ├─ branch     crea (o reutiliza) feat|fix|refactor/42-<slug>
      ├─ worktree   crea (o reutiliza) un worktree propio de esa issue
      ├─ exploracion  fooday-explorador   → mapa del repo y riesgos        (solo lectura)
      ├─ plan         fooday-planificador  → plan verificable              (solo lectura)
      ├─ implementacion fooday-constructor → cambios en el worktree        (único que escribe)
      ├─ tests        ejecuta el `test` del repo y guarda el resultado
      ├─ revision     fooday-revisor      → hallazgos por severidad        (solo lectura)
      ├─ pr           crea o actualiza el Pull Request con "Closes #42"
      └─ finalize    resumen; limpieza sólo si el PR consta fusionado
```

Regla de oro del ciclo de vida: **una issue = una rama = un Pull Request**. Ningún agente crea
su propia rama: los cuatro roles trabajan sobre la misma rama y el mismo worktree.

## 2. Requisitos

| Requisito | Detalle |
|---|---|
| Pi | ≥ 1.7.0 (el paquete lo carga como extensión) |
| `git` | En el `PATH` |
| `gh` | CLI de GitHub en el `PATH` (la integración **no** gestiona tokens) |
| `pi` | En el `PATH` para lanzar los subagentes en modo RPC |

### Instalación

```bash
# 1 · el paquete (igual que el resto del framework)
pi install git:github.com/davidlopezg/fooday-agent-framework

# 2 · la CLI de GitHub, si falta
gh auth login
```

La integración viaja dentro del paquete (`integrations/github/`), así que no hay nada más que
instalar. Si prefieres la forma cero-config:

```bash
pi -e /ruta/a/fooday-agent-framework/adapters/pi/extensions/fooday-manifest.ts \
   -e /ruta/a/fooday-agent-framework/adapters/pi/extensions/fooday-issue.ts
```

### Autenticación y permisos

La autenticación la resuelve **la CLI `gh` en el entorno**: la integración llama a `gh` y usa
su propio almacén de credenciales (o `GH_TOKEN`). El framework:

- **no** lee, copia ni escribe el token en ningún sitio;
- **no** lo incluye en briefs, prompts, logs, estado ni cuerpos de Pull Request
  (`integrations/github/redact.mjs` redacta tokens y cabeceras de autorización en todo lo que
  sale hacia fuera);
- usa el **mínimo privilegio**: sólo hace falta `issues:read` y `pull_requests:write` sobre el
  repositorio (el flujo escribe el PR, nunca fusiona).

Si `gh` no está autenticado, el comando lo dice y no hace nada:

```text
GitHub no está autenticado: not logged into any GitHub hosts. To log in, run: gh auth login
```

## 3. Configuración

Todo tiene valor por defecto; estas variables sólo ajustan el comportamiento.

| Variable | Por defecto | Para qué sirve |
|---|---|---|
| `FOODAY_GITHUB_BASE` | `main` (o `origin/HEAD`) | Rama base desde la que se parte |
| `FOODAY_GITHUB_REPO` | el remoto `origin` | Repositorio explícito (`owner/nombre`) si se trabaja sobre otro |
| `FOODAY_GITHUB_STATE_DIR` | `~/.fooday/github` | Dónde se guarda el estado de cada ejecución |
| `FOODAY_GITHUB_WORKTREE_ROOT` | `~/.fooday/worktrees/<owner>-<repo>` | Raíz de los worktrees por issue |
| `FOODAY_GITHUB_MODEL` | `minimax/MiniMax-M3.1-Flash` | Modelo con el que se lanzan los subagentes |
| `FOODAY_GITHUB_TIMEOUT_MS` | `300000` | Timeout de cada subagente |
| `FOODAY_GITHUB_DISABLE` | — | `1` desactiva la integración (el comando avisa y no hace nada) |
| `PI_BIN`, `PI_CODING_AGENT_DIR`, `PI_SUBAGENTS_DIR` | entorno | Dónde está Pi y sus subagentes |

El repositorio se deduce del remoto `origin` (HTTPS o SSH). Si el remoto no es de GitHub, el
comando lo dice y termina sin tocar nada.

## 4. Uso

### Desde Pi

```text
/fooday-issue 42                 # arranca el flujo
/fooday-issue 42 --resume        # reanuda una ejecución interrumpida
/fooday-issue 42 --skip-tests    # no ejecuta las pruebas (no recomendado)
```

El comando valida el número, comprueba autenticación y repositorio, **muestra el resumen de la
issue** (título, etiquetas, descripción y criterios de aceptación) y a partir de ahí informa de
cada fase:

```text
Issue #42: Añade el flujo de issues
Etiquetas: enhancement, feature

Necesitamos convertir una issue en un PR.

Criterios de aceptación (2):
  · La issue arranca el flujo
  · El PR referencia la issue

✓ exploracion · fooday-explorador
✓ plan
✓ implementacion
✓ tests · pass (npm test)
✓ revision · sin hallazgos bloqueantes
✓ pr · creado
✓ finalize

Rama: feat/42-anade-el-flujo-de-issues
Worktree: /home/usuario/.fooday/worktrees/davidlopezg-fooday-agent-framework/issue-42
Pruebas: pass
Pull Request: https://github.com/davidlopezg/fooday-agent-framework/pull/57 (creado)

Estado: listo para revisión humana (el merge requiere autorización).
```

### Desde la CLI (misma lógica)

```bash
node integrations/github/cli.mjs issue 42          # o el binario: fooday-issue 42
node integrations/github/cli.mjs status 42         # estado y bitácora
node integrations/github/cli.mjs cleanup 42        # limpia una issue ya fusionada
node integrations/github/cli.mjs doctor            # precondiciones, sin ejecutar nada
node integrations/github/cli.mjs issue 42 --json   # salida legible por máquina
```

Códigos de salida: `0` correcto · `1` error · `2` trabajo bloqueado (no hay PR).

### Desde código

```js
import { runIssue } from "./integrations/github/index.mjs";

const result = await runIssue({ issueNumber: 42, cwd: process.cwd() });
console.log(result.state.pr?.url, result.summary);
```

## 5. Ramas, worktrees y ciclo de vida

| Situación | Qué hace la integración |
|---|---|
| La rama no existe | La crea desde la rama base: `feat\|fix\|refactor/<número>-<slug>` |
| La rama ya existe (local o remota) | La **reutiliza**; no crea otra ni la sobrescribe |
| La remota tiene commits que la local no tiene | Se detiene con `diverged` y **no toca nada** |
| La base ha avanzado en el remoto | Avisa (`remoteAhead`); el flujo sigue y lo deja en el resumen |
| El worktree ya existe | Se reutiliza **con sus cambios intactos** |
| El directorio existe y no es un worktree | Se detiene con `conflict`; no pisa el directorio |
| Dos issues a la vez | Cada una con su rama y su worktree; el estado se guarda por issue |

### Limpieza

```bash
node integrations/github/cli.mjs cleanup 42
```

Sólo borra la rama remota y el worktree cuando **el Pull Request consta como `MERGED`** y la
rama no está protegida. Si el PR se cerró **sin** fusionar, no se borra nada: puede haber trabajo
recuperable.

## 6. El Pull Request

- Título: `feat|fix|refactor: <título de la issue> (#<número>)`.
- Cuerpo con las secciones exigidas: referencia a la issue (**`Closes #42`**), problema,
  solución, archivos modificados, pruebas y resultados, limitaciones y riesgos.
- Si ya existe un PR para esa rama, **se actualiza** en lugar de duplicarlo.
- **No se fusiona nunca.** No hay ninguna función de merge en el módulo (hay una prueba que lo
  comprueba sobre el código fuente).

## 7. Recuperación y concurrencia

- El estado de cada ejecución vive en `~/.fooday/github/<owner>-<repo>/issue-<n>/`:
  `state.json` (estado) y `journal.jsonl` (bitácora).
- Una ejecución interrumpida **conserva rama y worktree**: se reanuda con
  `/fooday-issue 42 --resume` y el orquestador salta las fases ya completadas.
- Un **cerrojo por issue** impide que dos ejecuciones simultáneas working sobre la misma issue.
- El trabajo de una issue nunca se pisa el de otra: ramas y worktrees son independientes.

## 8. Qué requiere autorización humana

| Acción | ¿Autónoma? |
|---|---|
| Leer issues, comentarios y etiquetas | Sí |
| Crear/reutilizar ramas y worktrees | Sí |
| Implementar, revisar y ejecutar las pruebas | Sí |
| Crear o actualizar el Pull Request | Sí |
| **Fusionar el Pull Request** | **No — siempre humano** |
| **Borrar una rama con trabajo sin integrar** | **No — hay que pedirlo explícitamente** |
| Cambiar permisos, ajustes del repo o despliegues | **No** |

El flujo, por diseño, **no publica**: el commit y el `push` de la rama los hace la integración
para poder abrir el PR, pero **el merge lo hace la persona**.

## 9. Desactivar GitHub

```bash
FOODAY_GITHUB_DISABLE=1 pi     # el comando avisa y no hace nada
```

O simplemente no usar `/fooday-issue`: el resto del framework (skills, agentes, prompts,
`/fooday-doctor`) no depende de GitHub. Para quitar el comando del host, basta con que la
extensión `fooday-issue.ts` no se cargue.

## 10. Ejemplo real de una ejecución

```text
$ node integrations/github/cli.mjs issue 42
▶ preflight
▶ issue
✓ issue · #42 "Añade el flujo de issues"
▶ branch
✓ branch · feat/42-anade-el-flujo-de-issues (creada)
▶ worktree
✓ worktree · ~/.fooday/worktrees/davidlopezg-fooday-agent-framework/issue-42
▶ exploracion
✓ exploracion · 6 módulos, 2 riesgos
▶ plan
✓ plan · 4 pasos, 3 ficheros
▶ implementacion
✓ implementacion · 3 ficheros modificados, npm test en verde
▶ tests
✓ tests · pass
▶ revision
✓ revision · sin hallazgos bloqueantes
▶ pr
✓ pr · https://github.com/davidlopezg/fooday-agent-framework/pull/57
▶ finalize

Issue #42: Añade el flujo de issues
Rama: feat/42-anade-el-flujo-de-issues
Worktree: ~/.fooday/worktrees/davidlopezg-fooday-agent-framework/issue-42
Base: main
Pruebas: pass
Pull Request: https://github.com/davidlopezg/fooday-agent-framework/pull/57 (creado)
Estado: listo para revisión humana (el merge requiere autorización).
```

## 11. Módulos

| Fichero | Responsabilidad |
|---|---|
| `gh-client.mjs` | Acceso a `gh` (issues, PRs, etiquetas, permisos). **Sin ninguna función de merge.** |
| `issues.mjs` | Issue → brief: resumen, criterios de aceptación, restricciones |
| `briefs.mjs` | Brief explícito por fase (explorador, planificador, constructor, revisor) |
| `branches.mjs` | Nombre de rama, creación/reutilización, detección de divergencia, base |
| `worktrees.mjs` | Worktree por issue: crear, reutilizar, no pisar, borrar con criterio |
| `pr.mjs` | Título y cuerpo del Pull Request (con redacción de secretos) |
| `agents.mjs` | Lanzador de los subagentes en modo RPC de Pi |
| `orchestrator.mjs` | El flujo: fases, reanudación, bloqueo, publicación y limpieza |
| `state.mjs` | Estado y bitácora por issue, con cerrojo |
| `redact.mjs` | Redacción de tokens y cabeceras de autorización |
| `config.mjs` | Resolución de repositorio, base y rutas |
| `exec.mjs` | Ejecutor de procesos y clasificación de errores |
| `cli.mjs` | Interfaz de línea de comandos |

## 12. Pruebas

```bash
node --test tests/github-client.test.mjs   # cliente, errores y permisos
node --test tests/github-issues.test.mjs  # brief y criterios de aceptación
node --test tests/github-git.test.mjs      # ramas, divergencia y worktrees
node --test tests/github-flow.test.mjs     # flujo completo con GitHub simulado
node --test tests/github-extension.test.mjs# interfaz: comando, CLI, nada de merge
```

El laboratorio (`tests/github-fixture.mjs`) simula `gh` y un remoto git **locales**: las pruebas
no necesitan red, ni credenciales, ni un repositorio real.
