# Guardarraíles de ejecución

Este documento explica **qué queda bloqueado por código**, **qué depende de las
capacidades de Pi** y **qué limitaciones siguen existiendo**.

El objetivo es simple: **una petición de planificación, análisis o preparación
de issues no puede modificar el repositorio**, aunque el modelo intente
escribir, ejecutar comandos o llamar a GitHub.

La protección vive en la **capa de ejecución** (una extensión de Pi que
intercepta las herramientas antes de que se ejecuten), no en los prompts.

---

## 1. Los tres modos

| Modo | Qué puede hacer | Cómo se autoriza |
| --- | --- | --- |
| `plan` | Leer ficheros, consultar Git y analizar el repositorio. Ni escribir, ni ejecutar comandos con efectos, ni crear documentos temporales. | **Por defecto.** No hace falta autorizar nada. |
| `refine` | Leer el repositorio y consultar GitHub; desarrollar el contenido de una issue. Sin tocar código, sin ramas, sin worktrees. | Lo declara el comando `/fooday-issue-refine` o el marcador `fooday-mode: refine`. |
| `execute` | Implementar: escribir código, crear ramas/worktrees, abrir Pull Requests. | Lo declara el comando `/fooday-issue` (o `/fooday-mode execute`, o el marcador `fooday-mode: execute`). |

Reglas transversales:

- **El modo por defecto es `plan`.** Sin autorización inequívoca, la sesión es
  de sólo lectura.
- **Una palabra suelta no autoriza.** «planifica», «desarrolla», «implementa» o
  una pregunta («¿podrías implementarlo?») **nunca** conceden `execute`. Sólo
  un comando o una instrucción inequívoca.
- **`execute` no sobrevive a la tarea.** Al terminar el turno, el modo vuelve
  al anterior (por defecto, `plan`). No queda un `execute» latente para la
  siguiente petición.
- **El agente principal no puede conceder más de lo que tiene.** Un
  subagente hereda el modo del padre y, como mucho, puede reducirlo: con el
  padre en `plan`, `/run fooday-constructor` sigue en `plan`.

### Cómo se comprueba que el modo es el correcto

Cada capacidad del framework **declara** su modo en `MANIFEST.json`, en el
campo `mode` de la entrada de la capacidad:

```json
{ "id": "fooday-constructor", "path": "capabilities/agents/fooday-constructor.md", "mode": "execute" }
```

- `capabilities/prompts/fooday-plan.md` → `plan`
- `capabilities/agents/fooday-{explorador,explorer,oraculo,planificador,revisor}.md` → `plan`
- `capabilities/agents/fooday-refinador.md` → `refine`
- `capabilities/agents/fooday-constructor.md` → `execute`
- Comandos de Pi: `/fooday-plan` y `/fooday-doctor` → `plan`; `/fooday-issue-refine` → `refine`; `/fooday-issue` → `execute`.

La declaración se lee de los ficheros (`tooling/modes.mjs`); no se adivina por
el texto de la conversación.

> **Por qué el manifiesto y no el frontmatter.** El contrato de los agentes
> (`tests/agent-contract.test.mjs`) sólo admite en su frontmatter los campos que
> `pi-subagents` reconoce, y `tests/f7-equipo-migration.test.mjs` exige que el
> frontmatter migrado añada únicamente campos canónicos. Añadir ahí un campo
> propio rompería ese contrato, así que el modo vive en el manifiesto (que
> además es el índice canónico de capacidades) y el esquema
> `schemas/manifest.schema.json` lo admite como opcional.

---

## 2. Qué bloquea el código

### Capa 1 · Bloqueo de herramientas en el bucle de Pi

`adapters/pi/extensions/fooday-guardrails.ts` se engancha al evento
`tool_call` de Pi y devuelve `{ block: true, reason }` **antes** de que la
herramienta se ejecute. No es una instrucción al modelo: es un bloqueo en el
bucle del agente.

- `plan` bloquea `write`, `edit`, `multiedit`, `notebook_edit`, `apply_patch`…
- `plan` bloquea `bash` salvo que el comando esté en la **lista explícita de
  permitidos**.
- `plan` bloquea `powershell` y cualquier herramienta que no se pueda
  verificar como de sólo lectura (`shell-unverifiable`).
- `refine` bloquea además `gh issue edit`, `gh issue comment`, `gh pr create`,
  `git checkout -b`, `git worktree add` y `git push`.
- `execute` permite lo que el comando haya autorizado.

### Capa 2 · Lista explícita de operaciones permitidas (no lista de prohibidos)

`tooling/ro-allowlist.mjs` decide con una **allowlist**: un comando se
permite sólo si su binario, sus opciones y sus posicionales encajan en las
tablas de `tooling/ro-tables.mjs`. Lo que no está en la tabla, se rechaza.

- Binarios de lectura admitidos: `ls`, `cat`, `head`, `tail`, `grep`, `rg`,
  `find`, `diff`, `wc`, `jq`, `git` (subcomandos de lectura), `gh`
  (subcomandos de lectura)… con sus opciones permitidas una a una.
- `git` y `gh` tienen reglas propias (`tooling/ro-git.mjs`, `tooling/ro-gh.mjs`):
  `git status/log/diff/show`, `gh issue view/list`, `gh pr view`… y nada más.
- Se rechazan las opciones con efecto de escritura (`sed -i`, `find -exec`,
  `sort -o`, `xxd -r`…), las redirecciones (`>`), las tuberías hacia
  interpretes (`curl … | sh`), los metacarácteres (`;`, `&&`, `|`, `$()`) y
  las agrupaciones.

**Consecuencia práctica:** en `plan` no se puede ejecutar nada que no esté en
la lista blanca. No hay una lista negra que se pueda esquivar con shell.

### Capa 3 · Aprobación humana explícita para tocar GitHub

`tooling/approvals.mjs` emite **tokens de un solo uso** con ámbito. Actualizar
el cuerpo de una issue exige un token válido para `issue:<n>:body`
(`integrations/github/refine.mjs` rechaza la escritura sin él, con
`approval-required`). El token lo emite la persona que aprueba (el diálogo de
confirmación o `--apply`), se consume al usarlo y caduca a los 15 minutos.

### Capa 4 · Techo de capacidades de los subagentes

`tooling/ceiling.mjs` registra, mediante `pi-subagents`, un *capability
ceiling* por sesión: en `plan` y `refine` los subagentes heredan **sólo
herramientas de lectura** (`read`, `grep`, `find`, `ls`). Es una restricción en
el proceso padre, así que un subagente no puede escalarse ni aunque pida
herramientas de escritura.

El techo viaja a la sesión del subagente como `toolCeiling` en su
configuración: la restricción la aplica el propio host, no una instrucción.

### Capa 5 · Los hijos que lanza el ejecutor del framework

`integrations/github/agents.mjs` lanza cada agente en un proceso `pi` hijo.
Ese hijo hereda el modo del padre por el entorno (`FOODAY_MODE`) y, cuando el
padre no está en `execute`, se lanza con dos restricciones:

- `--tools read,find,grep,ls,bash`: el propio Pi no le ofrece `write` ni
  `edit` (la herramienta no existe para el hijo);
- `-e adapters/pi/extensions/fooday-guardrails.ts`: el hijo carga la
  extensión y aplica en su bucle la allowlist de comandos (sin `bash` de
  escritura ni Git con efectos).

En `execute` el hijo conserva sus herramientas: es lo que permite que
`fooday-constructor` implemente durante `/fooday-issue`.

---

## 3. Lo que depende de Pi

- **El evento `tool_call` y su `block`** es la capacidad de Pi que hace posible
  el bloqueo real. Está disponible desde Pi 1.7.0 (la versión mínima declarada
  por el framework) y se ha verificado con Pi 1.7.0 y Pi 1.10.0.
- **El techo de capacidades de subagentes** depende de `pi-subagents`
  (`capability-ceiling`). Si `pi-subagents` no está instalado, el registro se
  salta (`unavailable`) y la protección restante es la de la capa 1, que sigue
  bloqueando las herramientas del propio agente.
- **La ejecución de los subagentes** la hace `pi-subagents`; el framework le
  pasa el modo por `FOODAY_MODE` (heredado por el proceso hijo) y por el techo
  de capacidades.
- **`--tools` y `-e`** (flags del CLI de Pi) son los que permiten restringir
  las herramientas del proceso hijo. Están disponibles desde Pi 1.7.0
  (verificado en 1.7.0 y 1.10.0).

---

## 4. Limitaciones que siguen existiendo

1. **Herramientas ajenas a Pi.** Si un host registra una herramienta de
   escritura con otro nombre (por ejemplo una herramienta MCP), el modo
   `plan` la bloquea por inconnu (`tool-not-allowed`), pero no se puede
   garantizar que una herramienta externa sea inocua: lo que se garantiza es
   que **no se ejecuta** en `plan` salvo que esté en la allowlist.
2. **Procesos lanzados por otros procesos.** El bloqueo es de las *herramientas
   de la sesión*. Si dentro de `plan` un comando permitido (por ejemplo `git
   status`) invoca a otro binario, ese binario no se revalida. La allowlist lo
   evita en la práctica (los binarios permitidos son de lectura), pero no es
   una garantía formal de aislamiento.
3. **Los agentes del framework que se lanzan por su cuenta** (el ejecutor de
   `integrations/github/agents.mjs`) arrancan un proceso `pi` hijo: ese hijo
   hereda `FOODAY_MODE` y, si el padre no está en `execute`, se lanza sin
   `write`/`edit` y con la extensión cargada. Si un usuario lanzara su propio
   `pi` fuera del framework, ese proceso no heredaría nada: el guardarraíl
   protege la sesión del framework, no el sistema operativo.
4. **Un `execute` explícito permite escribir**, por definición. La protección
   es «no implementar sin autorización», no «no implementar nunca».
5. **La auditoría no es una barrera de seguridad**: es un registro para revisar
   después (ver §6).

---

## 5. Uso

```text
/fooday-mode             → muestra el modo actual
/fooday-mode plan        → fija plan para esta tarea
/fooday-mode refine      → fija refine para esta tarea
/fooday-mode execute     → fija execute para esta tarea
```

También funciona un marcador en el mensaje del usuario:

```text
fooday-mode: execute
implementa el cambio
```

Y los comandos del framework declaran su propio modo, de modo que no hace
falta escribir nada en cada operación normal: `/fooday-issue 42` ya autoriza
implementar durante esa tarea.

---

## 6. Auditoría

Cada bloqueo y cada cambio de modo se registra en JSON Lines, fuera del
repositorio:

```text
~/.fooday/audit/guardrails-YYYY-MM-DD.jsonl   (permisos 0600)
```

Se puede redirigir con `FOODAY_GUARDRAIL_AUDIT_DIR` y desactivar con
`FOODAY_GUARDRAIL_AUDIT=off`.

El registro contiene: fecha, sesión, modo, acción (`armed`, `blocked`,
`expired`, `approved`, `child-mode`), código de decisión, motivo, y el
comando o la ruta afectados **resumidos y redactados**: los secretos
conocidos (tokens de GitHub, claves) se sustituyen por su huella antes de
escribir (`integrations/github/redact.mjs`). Un intento de escribir con un
token en la línea de comandos deja el token fuera del log.

---

## 7. Pruebas

```bash
node --test tests/guardrails.test.mjs      # motor, modos, aprobaciones, extensión
node --test tests/guardrails-e2e.test.mjs   # bucle real de Pi, modelo falso
```

Las pruebas no comprueban el texto de un prompt: comprueban el **efecto**.

- `tests/guardrails.test.mjs` — `plan` bloquea la escritura y los comandos con
  efectos secundarios y permite las lecturas; `refine` no puede modificar
  código ni actualizar GitHub sin aprobación; `execute` permite lo autorizado;
  un `execute` no sobrevive a la tarea; un subagente no puede superar el modo
  del padre; los intentos bloqueados se registran sin filtrar secretos.
- `tests/guardrails-e2e.test.mjs` — con el **bucle real de Pi** (Pi 1.7.0 y
  1.10.0) y un modelo falso: en `plan` el fichero **no** se crea y la
  herramienta devuelve el motivo del bloqueo; en `execute` el fichero se crea;
  al terminar la tarea, el `execute` deja de estar activo.
- `tests/guardrails.test.mjs` incluye además la ruta del ejecutor del
  framework: en `plan` el proceso hijo se lanza con `--tools` sin `write` ni
  `edit` y con la extensión cargada; en `execute` conserva sus herramientas;
  el modo llega al hijo por el entorno.

```bash
node --test            # suite completa del framework
```
