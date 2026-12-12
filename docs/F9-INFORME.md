# F9 · Informe de la segunda modalidad: `/fooday-issue-refine`

**Fecha:** 2026-12-12 · **Alcance:** una modalidad de trabajo **independiente** que prepara
issues de GitHub (analizar → especificación → aprobación → actualizar el cuerpo), sin tocar
el flujo de implementación existente.
**Restricciones respetadas:** no se creó ninguna rama, ni worktree, ni Pull Request; no se
modificó ningún fichero del repositorio durante la ejecución del modo; no se tocó la
funcionalidad del flujo de desarrollo; **no se hizo commit ni push** (queda pendiente de
autorización expresa).

---

## 1 · Qué se añadió

| fichero | acción |
|---|---|
| `integrations/github/refine.mjs` | **nuevo** — el modo: `refineIssue()` (analiza y propone) y `applyRefinement()` (aplica el cuerpo aprobado) |
| `integrations/github/refine-sections.mjs` | **nuevo** — las diez secciones canónicas de una especificación (vocabulario único, compartido) |
| `integrations/github/refine-analysis.mjs` | **nuevo** — hechos, huecos, ambigüedades, contradicciones, preguntas y contexto del repositorio |
| `integrations/github/refine-briefs.mjs` | **nuevo** — brief del refinador (issue + análisis + repositorio) |
| `integrations/github/refine-proposal.mjs` | **nuevo** — propuesta de cuerpo y su validación (incluye el filtro de secretos) |
| `integrations/github/refine-diff.mjs` | **nuevo** — diferencias entre el cuerpo original y el propuesto |
| `integrations/github/gh-client.mjs` | **modificado** — nueva operación `updateIssueBody()` (la **única** escritura sobre issues) |
| `integrations/github/index.mjs` | **modificado** — exporta la modalidad |
| `integrations/github/cli.mjs` | **modificado** — subcomando `issue-refine` (`--apply`, `--no-agent`, `--json`) |
| `adapters/pi/extensions/fooday-issue-refine.ts` | **nuevo** — comando `/fooday-issue-refine` |
| `capabilities/agents/fooday-refinador.md` | **nuevo** — agente de sólo lectura que redacta la especificación |
| `adapters/pi/adapter.json`, `MANIFEST.json` | **modificados** — declaran el comando y el agente nuevos |
| `tests/github-refine.test.mjs` | **nuevo** — 9 pruebas del modo (incluye las 7 garantías pedidas) |
| `tests/github-extension.test.mjs` | **modificado** — 6 pruebas de la interfaz del comando nuevo |
| `tests/github-fixture.mjs` | **modificado** — el `gh` simulado ahora sabe ejecutar `gh issue edit` |
| `tests/no-regression.test.mjs` | **modificado** — el contrato congelado declara el agente nuevo (cambio deliberado) |
| `README.md`, `integrations/github/README.md` | **modificados** — comando, modos y diagrama de dos caminos |
| `docs/F9-INFORME.md` | **nuevo** — este informe |

## 2 · Cómo funciona

```text
/fooday-issue-refine 42
      │
      ├─ preflight   ¿gh autenticado? ¿repo con remoto origin?
      ├─ issue      lee título, cuerpo, etiquetas, comentarios y criterios de aceptación
      ├─ analisis   ambiguidades · contradicciones · requisitos ausentes · preguntas
      ├─ repositorio  consulta package.json, README.md y ARCHITECTURE.md (sólo lectura)
      ├─ refinador  fooday-refinador redacta la especificación (sólo lectura)
      ├─ propuesta  diez secciones + hechos verificados + pendientes + preguntas
      ├─ revision   muestra el cuerpo original y la propuesta, con los cambios marcados
      └─ aprobación  SIN aprobación no se toca GitHub; con aprobación, actualiza el cuerpo
```

Artefactos (modo `0600`): `~/.fooday/github/<owner>-<repo>/issue-<n>/refine/`
→ `analysis.json`, `proposal.md`, `proposal.json`.

## 3 · Garantías (comprobadas por pruebas)

| Garantía | Cómo se comprueba |
|---|---|
| Lee la issue (cuerpo, etiquetas, comentarios, criterios) | test «lee la issue con sus comentarios» |
| Produce una propuesta estructurada | test «produce una propuesta estructurada» (10 secciones canónicas) |
| Detecta la información pendiente | test «detecta la información pendiente» (ambigüedades, huecos, preguntas) |
| No modifica GitHub sin aprobación | test «no modifica GitHub mientras no haya aprobación humana» |
| No crea ramas ni worktrees | test «no crea ramas ni worktrees» |
| No ejecuta agentes de implementación | test «no ejecuta los agentes de implementación» (sólo `fooday-refinador`) |
| No crea Pull Requests | test «no crea Pull Requests ni toca el repositorio» |

Además: lo que no se sabe queda escrito como **pendiente**, nunca como suposición; el cuerpo
propuesto pasa por el filtro de secretos antes de publicarse; y tras aplicar la propuesta se
comprueba que el título, las etiquetas y el estado de la issue **no han cambiado**.

## 4 · Arquitectura

**Se reutiliza** (no se duplica): el cliente de GitHub (`gh-client.mjs`), el ejecutor de
procesos (`exec.mjs`), el lanzador de subagentes (`agents.mjs`), la resolución de configuración
(`config.mjs`), el brief de issue (`issues.mjs`) y la redacción de secretos (`redact.mjs`).

**Se mantiene separado**: la preparación y especificación de issues (`refine*.mjs`) y la
implementación de issues (`orchestrator.mjs`, `branches.mjs`, `worktrees.mjs`, `pr.mjs`). El
modo A **no importa** el orquestador, y el modo B **no importa** los módulos de refinamiento:
no hay ningún punto donde un flujo arranque el otro.

El único puente entre los dos es el cuerpo de la issue en GitHub, y pasa por una persona.

**Por qué un agente nuevo** (`fooday-refinador`) y no reutilizar `fooday-planificador`: el
planificador tiene un formato de salida fijo (Objetivo / Alcance / Pasos / Criterios / Riesgos)
que no cabe en una especificación de issue. Se prefirió un agente de sólo lectura con su
propio contrato antes que deformar el existente.

## 5 · Documentación

- `README.md`: tabla de comandos (fila nueva), sección «GitHub: dos modalidades
  independientes» con **dos diagramas** (A · preparar, B · ejecutar) **sin flecha entre el
  final de A y el inicio de B**, y estructura del repositorio actualizada.
- `integrations/github/README.md`: §1 describe los dos modos; §4 documenta el uso desde Pi,
  desde la CLI y desde código; §8 añade la tabla de autorización humana del modo A; §11 y §12
  listan los módulos y las pruebas nuevas.
- Los tres bloques mermaid se validan con `mermaid@10.9.1` (`3/3 bloques válidos`).

## 6 · Pruebas ejecutadas

```text
node --test tests/github-refine.test.mjs     →  9/9   ✔
node --test tests/github-extension.test.mjs  → 14/14  ✔
npm test                                     → 264/264 ✔ (37 suites)
node tooling/verify.mjs                      → 0 errores, 0 avisos, 0 info
mermaid (3 bloques de README.md e integraciones/github/README.md) → 3/3 válidos
```

Humo manual con `gh` simulado: `issue-refine 42 --no-agent --json` deja el cuerpo intacto, no
crea ramas ni Pull Requests; `issue-refine 42 --apply` actualiza **sólo** el cuerpo.

## 7 · Cómo reproducirlo

```bash
node --test tests/github-refine.test.mjs
node --test tests/github-extension.test.mjs
npm test
node tooling/verify.mjs

# humo manual con el `gh` simulado del laboratorio
node integrations/github/cli.mjs issue-refine 42 --no-agent --json
```

## 8 · Fuera de alcance (deliberadamente)

- **No** se toca título, etiquetas, asignaciones ni estado de la issue (ni siquiera con
  aprobación): la única escritura es el cuerpo.
- **No** se enlaza el final del modo A con el inicio del modo B: la decisión es de una persona.
- **No** se modifican los prompts de los agentes del flujo de desarrollo ni su orden.
- **No** se han escrito credenciales ni se ha leído el token de `gh` en ningún punto.

## 9 · Lo que queda pendiente

Sólo la publicación: **commit, push y etiqueta** requieren autorización expresa. En el árbol
de trabajo, sin commit, están los ficheros de la tabla de §1.
