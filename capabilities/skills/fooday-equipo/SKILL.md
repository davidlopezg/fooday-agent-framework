---
name: fooday-equipo
description: Equipo de subagentes especializados (explorador, oráculo, planificador, constructor, revisor) para trabajar en cualquier repositorio — mapear, planificar, implementar y auditar en cadena. Úsala cuando la tarea toque varios archivos, sea exploratoria, pida segunda opinión o revisión, o tenga riesgos (datos, permisos, API pública, dinero).
license: MIT
compatibility: pi>=1.7.0
metadata:
  fooday:
    id: fooday-equipo
    maturity: beta
    requires: []
    conflicts: []
    owner: fooday
allowed-tools: Read, Grep, Glob, Bash, Write, Edit
disable-model-invocation: false
---

# fooday-equipo · equipo de desarrollo

Cinco subagentes con un rol cada uno. Pi delega cada tarea al especialista adecuado y tú
decides qué se acepta.

## Cuándo usarla

**Úsala cuando:** la tarea toca varios archivos o repos; es exploratoria («¿cómo funciona X?»);
el usuario pide segunda opinión o revisión; o el cambio tiene riesgos (datos, permisos, API
pública, dinero).

**NO la uses cuando:** es una pregunta de una línea; es un cambio trivial de un solo fichero; o el
usuario quiere que lo hagas tú directamente. Delegar cuesta tiempo y tokens: el equipo se amortiza
con trabajo real, no con formalismo.

> **Regla de proporcionalidad.** Antes de delegar, pregúntate: «¿puedo hacer esto yo con mis
> herramientas en un puñado de pasos?». Si la respuesta es sí, hazlo tú. Cada rol de la cadena
> cuesta **un proceso de agente y una sesión de modelo completa** (con su arranque, su contexto y
> su llamada al modelo). Una cadena de cuatro roles multiplica por cuatro el coste de una tarea
> sencilla, sin añadir valor. Delega sólo cuando el trabajo **se reparte de verdad**: hay que leer
> cosas distintas en paralelo, hace falta una segunda opinión, o el cambio es lo bastante grande
> como para que un plan escrito por otro rol ahorre más de lo que cuesta.
>
> El caso más común —una tarea sencilla— NO necesita equipo: la hace el agente principal.

## El equipo

| Rol | Agente | Modelo | Herramientas | Responsabilidad | Entrega |
|---|---|---|---|---|---|
| 🔍 Explorador | `fooday-explorador` | `minimax/MiniMax-M3.1-Flash` (thinking low) | read, grep, find, ls | Mapea el repo, localiza archivos, símbolos y puntos de entrada. No escribe. | *Resumen de la estructura*, *Archivos clave*, *Hallazgos importantes* |
| 🧠 Oráculo | `fooday-oraculo` | `minimax/MiniMax-M3` (thinking high) | read, grep, find, ls, contact_supervisor | Cuestiona el plan: suposiciones, casos límite, puntos ciegos. No escribe. | *Veredicto*, *Suposiciones a validar*, *Riesgos*, *Cambios recomendados* |
| 📋 Planificador | `fooday-planificador` | `minimax/MiniMax-M3` (thinking high) | read, grep, find, ls | Convierte objetivo + hallazgos en un plan verificable. No escribe código. | *Objetivo*, *Alcance*, *Pasos*, *Criterios de aceptación*, *Riesgos y orden* |
| 🛠️ Constructor | `fooday-constructor` | `minimax/MiniMax-M3` (thinking high) | read, write, edit, bash, grep, find, ls, contact_supervisor | Implementa el plan aprobado y lo verifica ejecutando comandos. **Único que escribe.** | *Cambios aplicados*, *Verificación*, *Desviaciones* |
| ✅ Revisor | `fooday-revisor` | `minimax/MiniMax-M3` (thinking medium) | read, grep, find, ls | Audita lo implementado: errores, seguridad, complejidad. No escribe. | *Hallazgos* por severidad, *Verificado*, *Por confirmar* |

Los cuatro roles de solo lectura **no tienen `bash` ni `write`**: no pueden tocar nada aunque
quieran. Solo el `fooday-constructor` modifica el repositorio.

## La cadena

```
objetivo
   │
   ▼
🔍 fooday-explorador ──▶ informe (estructura · archivos clave · hallazgos)
   │
   ▼
📋 fooday-planificador ──▶ plan (objetivo · alcance · pasos · criterios de aceptación)
   │
   ├──▶ 🧠 fooday-oraculo ──▶ ajustes al plan (solo si el plan toca datos, permisos, dinero,
   │                                API pública, migraciones o seguridad)
   ▼
🛠️ fooday-constructor ──▶ cambios aplicados + verificación ejecutada
   │
   ▼
✅ fooday-revisor ──▶ hallazgos por severidad
   │
   ▼
tú (padre): decides qué se acepta, qué se corrige y qué se le responde al usuario
```

Atajo cuando el repositorio ya conoces: salta al `fooday-planificador` (o al
`fooday-constructor` si el plan ya está escrito). El explorador se omite cuando el alcance está
acotado a rutas concretas.

**Atajo por defecto (tarea acotada):** si ya sabes qué ficheros hay que tocar, ve DIRECTO al
`fooday-constructor` con un brief cerrado. Saltarse explorador y planificador ahorra dos
procesos de agente y dos sesiones de modelo: es la diferencia entre «minutos» y «horas» en un
cambio de un solo fichero.

## Reglas invariables

1. **Un solo escritor.** En un directorio solo el `fooday-constructor` modifica archivos. Nunca
   lances dos constructores en paralelo sobre el mismo `cwd`.
2. **El padre decide.** Los hallazgos del revisor son propuestas, no acciones: no apliques
   correcciones sin criterio del usuario (o sin que el constructor las ejecute).
3. **Brief explícito.** Cada subagente recibe: objetivo, alcance (rutas incluidas y excluidas),
   formato de salida esperado y criterio de aceptación. Sin brief, el subagente inventa alcance.
4. **Sin publicación.** Ni el constructor ni el revisor hacen commit, push ni despliegue salvo que
   el objetivo lo pida literalmente.
5. **Nada de secretos.** Si el explorador encuentra credenciales o datos personales en el repo, los
   reporta como hallazgo y no los copia ni los reproduce en el informe final.

## Cómo lanzar

### 1) Un solo rol

Herramienta `subagent` con `agent` + `task`:

```json
{ "agent": "fooday-constructor", "task": "<brief>" }
```

Atajo equivalente: `/run fooday-constructor "<brief>"` (lanza un hijo y devuelve su salida).

### 2) La cadena completa (workflow script)

Para encadenar pasos dependientes, escribe **un bloque `js workflow`** y, **en ese mismo mensaje**,
llama a `subagent` con `workflow: true` (sin `agent` ni `task`):

```js workflow
const exploracion = await runs.run("exploracion", {
  label: "Mapear el proyecto",
  agent: "fooday-explorador",
  task: `Objetivo: <qué hay que conseguir>\nAlcance: <qué partes del repo mirar>\nDevuelve el informe con las tres secciones de tu rol.`
});
const plan = await runs.run("plan", {
  label: "Plan de trabajo",
  agent: "fooday-planificador",
  task: `Objetivo: <objetivo del trabajo>\n\nHallazgos de la exploración:\n${exploracion.output}\n\nDevuelve el plan con los pasos y criterios de aceptación de tu rol.`
});
const cambios = await runs.run("implementacion", {
  label: "Implementar el plan",
  agent: "fooday-constructor",
  task: `Implementa este plan y verifica cada paso:\n\n${plan.output}`
});
const revision = await runs.run("revision", {
  label: "Revisar los cambios",
  agent: "fooday-revisor",
  task: `Audita los cambios aplicados:\n\n${cambios.output}\n\nRutas tocadas según el constructor: ver informe de cambios aplicados.`
});
return { plan: plan.output, cambios: cambios.output, revision: revision.output };
```

Reglas del API (si las violas, el workflow falla sin lanzar hijos):

- Un solo bloque por respuesta y una sola llamada top-level a `subagent` con `workflow: true`.
- `runs.run` usa **claves estables** (`"exploracion"`, `"plan"`, ...) y se **espera** antes de leer
  `.output`. Nunca leas `.output` de un `runs.run` sin `await`.
- Los pasos encadenados se leen del `.output` del paso anterior; es lo que convierte pasos sueltos
  en cadena.
- `runs.all([{ key, agent, task }])` para revisiones **en paralelo sobre ficheros distintos**;
  devuelve un array ordenado (por índice, no por clave).
- `runs.lanes([{ key, stages: [...] }])` para varios carriles independientes con etapas.
- `runs.steer("clave", "mensaje")` para corregir a un hijo que sigue vivo.
- `output: "ruta.md"` en `runs.run` para guardar un informe como artefacto (cae en el directorio de
  artefactos del run, no en la raíz del repo). Devuelve `outputReference` / `artifactPaths`.
- `resume: <runId>` reutiliza un hijo retenido (útil para el ciclo constructor → revisor →
  constructor). Bucle: usa siempre el `runId` devuelto por la última resume.
- Para reintentar un hijo fallido: `subagent({ action: "resume", id: "<run-id>", message: "..." })`.

### 3) Oráculo insertado en la cadena

Añade un paso `fooday-oraculo` entre plan y constructor, y pasa su dictamen al constructor:

```js workflow
const plan = await runs.run("plan", { agent: "fooday-planificador", task: "..." });
const dictamen = await runs.run("dictamen", {
  agent: "fooday-oraculo",
  task: `Cuestiona este plan y di qué ajustar:\n\n${plan.output}`,
});
const cambios = await runs.run("implementacion", {
  agent: "fooday-constructor",
  task: `Implementa este plan, teniendo en cuenta el dictamen del oráculo:\n\nPLAN:\n${plan.output}\n\nDICTAMEN:\n${dictamen.output}`,
});
return { cambios: cambios.output };
```

## Brief: qué va en cada `task`

El `task` es un **contrato**: define qué se busca, con qué límites y cómo se entrega. Un brief vago
produce alcance inventado. Mínimo imprescindible:

```
Objetivo: <resultado observable, en una frase>
Alcance: <qué rutas/módulos>; fuera de alcance: <qué no se toca>
Contexto: <hechos verificados, con ruta y línea: path/file.ts:120>
Criterios de aceptación: <cómo se comprueba que está bien>
Formato de salida: <secciones exactas que debe devolver>
```

Plantillas por rol:

**🔍 Explorador** — `Mapea <objetivo> en <rutas>. Busca: <símbolos, rutas, funciones, comandos>.
No te importa: <lo que no es relevante>. Devuelve el informe con las tres secciones de tu rol.`

**🧠 Oráculo** — `Cuestiona este plan/diff: <pegar>. Contexto: <restricciones no negociables>.
Objetivo real: <qué quiere el usuario de verdad>.`

**📋 Planificador** — `Objetivo: <qué debe ser verdad al terminar>. Hallazgos de la exploración:
<pegar informe>. Restricciones: <no tocar X, mantener compatibilidad con Y>.`

**🛠️ Constructor** — `Implementa este plan: <pegar plan>. Es el único que escribe; no amplíes el
alcance. Verifica cada paso con su comando de aceptación. No hagas commit/push/despliegue salvo
orden explícita.`

**✅ Revisor** — `Audita estos cambios: <pegar resumen con rutas>. Rutas a revisar: <lista exacta>.
Contexto de la tarea: <qué se intentaba>. Foco: <opcional: seguridad, rendimiento, correctitud>.`

### Checklist de calidad del brief

- [ ] Objetivo observable («el endpoint devuelve 404 en X caso», no «mejora el código»).
- [ ] Alcance con rutas y exclusiones explícitas.
- [ ] Hechos con referencia `path/file.ts:120`, no apreciaciones.
- [ ] Criterio de aceptación comprobable (test, comando o comportamiento).
- [ ] Formato de salida nombrado (el rol lo exige; la tarea puede añadir secciones).
- [ ] Lo que el subagente no puede deducir solo (decisiones ya tomadas, restricciones del repo).
- [ ] Nada de secretos en claro: di *dónde* está el dato, no lo pegues.

**Anti-patrones:** «revisa el proyecto» (sin alcance ni foco → ruido), «arregla el bug» (sin pasos
ni criterio → el constructor cambia lo que quiere), pegar el diff entero al explorador (pide
archivos y símbolos), encadenar salidas sin contexto (encadena con `${salida_anterior.output}`).

## Modelos y cómo cambiarlos

Los modelos fijados son los **verificados hoy** en la máquina donde se validó este framework
(`minimax` es el único proveedor con credenciales; otros proveedores pueden dar 401 o 402).

- Por llamada: `subagent({ agent: "fooday-constructor", task: "...", model: "inherit" })`.
- Heredar el modelo del padre (si el tuyo es otro): `model: "inherit"`.
- Globalmente: `subagents.agentOverrides` en `~/.pi/agent/settings.json`.

Cambiar de forma permanente: edita el `model:`/`thinking:` del frontmatter en
`capabilities/agents/fooday-<rol>.md` y recarga con `/reload`.

## Cuando algo falla

| Síntoma | Causa probable | Qué hacer |
|---|---|---|
| Un rol no aparece al invocarlo | caché de agentes | `/reload` y comprueba `capabilities/agents/` |
| El hijo devuelve «no puedo» | brief vago o falta contexto | refina el `task` con rutas y criterios |
| El constructor se bloquea | decisión no prevista | que use `contact_supervisor` (el padre responde) o relanza con contexto |
| `Unknown subagent model '<x>'` | el modelo declarado no existe en el registro del host | usa `model: "inherit"` o un `provider/model` vigente |
