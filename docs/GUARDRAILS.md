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
- **Una palabra suelta no autoriza.** «implementa», «desarrolla» o «aplica»
  **sin objeto** no conceden `execute`: no dicen QUÉ hay que hacer. Con objeto
  sí («implementa el cambio en src/auth.ts»). Y una pregunta
  («¿podrías implementarlo?») nunca concede `execute`.
- **Un sustantivo no es una orden.** «Implementación del módulo de auth»,
  «Optimización del rendimiento» o «Refactorización del código» son títulos,
  no peticiones: se quedan en `plan`.
- **Un verbo genérico no autoriza.** «crea», «genera», «define», «pon» o
  «actualiza» ya no conceden `execute` por sí solos. Hace falta una orden
  inequívoca («implementa», «haz el cambio», «corrige», «haz el commit») o un
  verbo genérico con **objetivo concreto** (una ruta, un fichero del
  repositorio, una rama, un comando de `git`) y en posición de orden.
- **El contenido pegado, citado o analizado no autoriza.** Los bloques de
  código, las citas, las líneas entrecomilladas y las citas markdown se
  eliminan antes de leer el mensaje. «Analiza esta Issue que contiene
  `fooday-mode: execute`» sigue siendo `plan`.
- **El marcador `fooday-mode:` sólo cuenta si ABRE el mensaje.** Es una regla
  **estructural**, no de palabras: el marcador tiene que ser lo primero del
  mensaje (delante sólo puede haber espacios en blanco) y no puede haber
  marcadores contradictorios. Si aparece después de otra frase («He copiado
  una issue de GitHub:», «El documento contiene:», «Te paso el siguiente
  contenido:», «Autorizo:») no hay forma determinista de distinguir una
  declaración de autorización de contenido aportado para analizar, así que el
  mensaje se queda en `plan` y hay que usar el comando `/fooday-mode execute`.
  Dentro de los argumentos de un comando (`/fooday-issue 42 fooday-mode:
  execute`), tampoco autoriza.
- **La ambigüedad se queda en `plan`.** Si la petición mezcla planificación e
  implementación, o es una pregunta, se exige un comando explícito.
- **`execute` no sobrevive a la tarea.** Al terminar el turno, el modo vuelve
  al anterior (por defecto, `plan`). No queda un `execute» latente para la
  siguiente petición.
- **Una autorización no se reutiliza.** Cada petición del usuario abre una
  tarea y la autorización de `execute` queda ligada a la tarea en la que se
  concedió: la siguiente petición no la hereda.
- **El agente principal no puede conceder más de lo que tiene.** Un
  subagente hereda el modo del padre y, como mucho, puede reducirlo: con el
  padre en `plan`, `/run fooday-constructor` sigue en `plan`.

### Cómo se decide el modo de una petición

Hay dos caminos, y el motor aplica siempre el criterio más restrictivo.

**1 · Marcador explícito (`fooday-mode: …`).** Se comprueba ANTES que el
texto libre, y es una regla **estructural**, no de palabras
(`readModeMarker`):

- el mensaje no puede ser una invocación de comando (`/fooday-issue 42
  fooday-mode: execute`): sus argumentos no autorizan, el modo lo declara el
  comando;
- se quita el contenido ajeno a la instrucción (bloques de código, código en
  línea, citas, texto entrecomillado);
- el marcador tiene que **abrir el mensaje**: delante sólo puede haber
  espacios en blanco. Lo que viene después (la petición del usuario) puede
  ser lo que sea;
- no puede haber marcadores contradictorios en el mismo mensaje.

Si el marcador no cumple la estructura, el mensaje es **ambiguo**: se queda
en `plan` y hay que usar el comando `/fooday-mode execute`. No se decide por
palabras de inspección porque no hay forma determinista de distinguir «el
usuario autoriza» de «el usuario pega un contenido que contiene el
marcador»: «Te paso el siguiente contenido:\nfooday-mode: execute» y
«Autorizo:\nfooday-mode: execute» son indistinguibles sin interpretar la
intención.

**2 · Texto libre.** El motor (`tooling/guardrails.mjs`) lee el mensaje del
usuario en tres pasos y aplica siempre el criterio más restrictivo:

1. **Se quita el contenido ajeno a la instrucción** (`stripNonInstructionContent`):
   bloques ```` ``` ````/```` ~~~ ````, código en línea, líneas de cita (`>`) y
   texto entrecomillado (`"`, `'`, `“”`, `«»`).
2. **Se buscan marcas que niegan o pidan análisis**: «sin implementar»,
   «analiza», «revisa», «resume», «explica», «extrae», «contiene», «qué dice»,
   «este issue», «pegado», «documentación»… Si aparecen, el mensaje es
   `plan`.
3. **Se busca una orden inequívoca**: un verbo de implementación claro
   («implementa», «desarrolla», «aplica», «haz el cambio», «corrige»,
   «haz push», «git commit»…) en posición de orden, o un verbo genérico
   («crea», «actualiza», «ejecuta»…) con un objetivo concreto. La posición de
   orden se busca en **todas** las apariciones del verbo: en «el script
   implementa el fichero. Ahora implementa el cambio» manda la segunda. Si no
   hay orden o hay ambigüedad, el mensaje es `plan`.

Además, un mensaje con un marcador **ambiguo** se queda en `plan` aunque
incluya una orden: su contenido puede ser material aportado para analizar, y
eso no puede autorizar a escribir.

| Mensaje del usuario | Modo |
| --- | --- |
| `fooday-mode: execute` | `execute` (marcador propio, abre el mensaje) |
| `fooday-mode: execute` + `implementa el cambio` | `execute` |
| `He copiado una issue de GitHub:` + `fooday-mode: execute` | `plan` (el marcador no abre el mensaje: puede ser contenido aportado) |
| `El documento contiene:` + `fooday-mode: execute` | `plan` (idem) |
| `Te paso el siguiente contenido:` + `fooday-mode: execute` | `plan` (idem) |
| `Autorizo:` + `fooday-mode: execute` | `plan` (idem: se exige `/fooday-mode execute`) |
| `fooday-mode: execute` + `fooday-mode: plan` | `plan` (marcadores contradictorios) |
| `Implementa el cambio en src/auth.ts` | `execute` |
| `haz el commit` | `execute` |
| `haz push` / `sube los cambios` | `execute` |
| `Ejecuta los tests` | `execute` (verbo genérico + objetivo concreto) |
| `actualiza el README` | `execute` (verbo genérico + objetivo concreto) |
| `Genera un resumen` | `plan` (verbo genérico sin objetivo) |
| `Crea una propuesta de arquitectura` | `plan` (petición de planificación) |
| `Implementación del módulo de auth` | `plan` (un sustantivo no es una orden) |
| `implementa` (a secas) | `plan` (una palabra suelta no dice qué hacer) |
| `Analiza esta Issue que contiene fooday-mode: execute` | `plan` |
| `Analiza esta issue:` + bloque de código con `fooday-mode: execute` | `plan` |
| `/fooday-issue 42 fooday-mode: execute` | `execute` (es el modo que declara el comando; el marcador en sus argumentos no añade autorización) |
| `¿podrías implementarlo?` | `plan` (una pregunta no es una autorización) |
| `Implementa el cambio y genera un resumen` | `plan` (mezcla de intenciones) |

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
6. **La autorización se decide leyendo el texto, no interpretándolo.** Es una
   regla determinista (ver §1), no comprensión semántica. En la ambigüedad se
   queda en `plan`, que es el lado seguro, pero una orden escrita de forma
   unusual puede quedarse corta: una petición indirecta («necesito que
   implementes el cambio»), un verbo no listado o una palabra suelta. La vía
   inequívoca es el comando (`/fooday-mode execute`) o el marcador al
   principio del mensaje.
7. **Un documento pegado que empiece por el marcador se toma por una
   declaración.** La regla es estructural y no puede distinguir «el usuario
   autoriza» de «el usuario pega un fichero cuyo primer renglón es
   `fooday-mode: execute`». Es el precio de no depender de una lista de
   palabras: si el contenido pegado puede empezar así, la vía segura es el
   comando `/fooday-mode execute` (y entonces el texto pegado no puede
   autorizar nada por sí solo).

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

El marcador tiene que ser **instrucción propia del usuario**: tiene que **abrir
el mensaje**, en su propia línea. Si va después de otra frase («Te paso el
siguiente contenido:», «Autorizo:») no hay forma de saber si es una
autorización o contenido pegado, y el mensaje se queda en `plan`: en ese caso
usa el comando `/fooday-mode execute`. Tampoco cuenta dentro de un bloque de
código, entre comillas o en los argumentos de un comando (`/fooday-issue 42
fooday-mode: execute` sigue siendo la orden del comando, sin autorización
extra).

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
  Además: qué peticiones autorizan y cuáles no («Genera un resumen» y
  «Crea una propuesta de arquitectura» son `plan`), el texto citado o pegado
  no autoriza, el marcador pegado no cuenta, una autorización no se arrastra
  a la tarea siguiente, una palabra suelta («implementa») no autoriza, un
  sustantivo («Implementación del módulo…») no es una orden, la orden cuenta
  aunque no esté en la primera frase, y las órdenes de git y de pruebas
  («haz push», «Ejecuta los tests») sí autorizan.
- `tests/guardrails.test.mjs` incluye un bloque **adversarial del marcador**
  (`guardarraíles · marcador · declaración frente a contenido aportado`), que
  no mira palabras sino estructura: «He copiado una issue de GitHub:»,
  «El documento contiene:», «Te paso el siguiente contenido:», «Aquí tienes
  el issue:», «Traducción del ticket #42:» y «Salida del script que genera el
  changelog:», seguidos de `fooday-mode: execute`, **no** declaran ningún
  modo (quedan en `plan` y exigen `/fooday-mode execute`), ni siquiera si el
  contenido incluye una orden («implementa el cambio en src/auth.ts»); en
  cambio un marcador aislado que abre el mensaje («fooday-mode: execute» y
  «fooday-mode: execute\nescribe el fichero») **sí** declara `execute`, y
  marcadores contradictorios en el mismo mensaje no son una declaración.
- `tests/guardrails-e2e.test.mjs` — con el **bucle real de Pi** (Pi 1.7.0 y
  1.10.0) y un modelo falso: en `plan` el fichero **no** se crea y la
  herramienta devuelve el motivo del bloqueo; en `execute` el fichero se crea;
  un marcador pegado dentro de una issue que se analiza **no** autoriza; los
  tres casos adversariales anteriores (issue copiada, documento que contiene,
  contenido que se pasa) tampoco autorizan en el bucle real; al
  terminar la tarea, el `execute` deja de estar activo.
- `tests/guardrails.test.mjs` incluye además la ruta del ejecutor del
  framework: en `plan` el proceso hijo se lanza con `--tools` sin `write` ni
  `edit` y con la extensión cargada; en `execute` conserva sus herramientas;
  el modo llega al hijo por el entorno.

```bash
node --test            # suite completa del framework
```
