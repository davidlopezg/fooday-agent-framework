# F7 · Informe de la migración del equipo completo y de la guía de uso

**Fecha:** 2026-12-12 · **Alcance:** los cuatro agentes restantes de `equipo-dev`
(oráculo, planificador, constructor, revisor) migrados al formato canónico del framework,
con demostración de equivalencia funcional **para los cinco roles**; y reescritura del
`README.md` con la guía de instalación, actualización, uso y comandos.
**Restricciones respetadas:** los agentes originales (`~/.pi/agent/agents/*.md`) no se
modificaron ni se eliminaron, no hubo push de credenciales, despliegues ni cambios de
entorno global del host.

---

## 1 · Qué se migró

| fichero | acción |
|---|---|
| `capabilities/agents/fooday-oraculo.md` | **nuevo** — migrado (cuerpo byte-idéntico al original) |
| `capabilities/agents/fooday-planificador.md` | **nuevo** — migrado (cuerpo byte-idéntico al original) |
| `capabilities/agents/fooday-constructor.md` | **nuevo** — migrado (cuerpo byte-idéntico al original) |
| `capabilities/agents/fooday-revisor.md` | **nuevo** — migrado (cuerpo byte-idéntico al original) |
| `capabilities/skills/fooday-equipo/SKILL.md` | **nuevo** — skill que documenta la cadena, los briefs y las reglas |
| `docs/referencia/equipo-dev/{oraculo,planificador,constructor,revisor}.md` | **nuevo** — instantáneas byte-idénticas de los originales |
| `tooling/pilot-migracion.mjs` | **nuevo** — piloto reproducible **matriz** (5 roles × original/migrado) |
| `tests/f7-equipo-migration.test.mjs` | **nuevo** — 35 pruebas de migración y no destructividad |
| `MANIFEST.json`, `adapters/pi/adapter.json` | **modificados** — declaran los 4 agentes nuevos |
| `README.md` | **reescrito** — guía rápida: instalar, comprobar, usar, actualizar, desinstalar |
| `docs/evidencia/f7-equipo-evidence.json` | **nuevo** — evidencia del piloto completo |

El agente original (`~/.pi/agent/agents/explorador.md`, `oraculo.md`, `planificador.md`,
`constructor.md`, `revisor.md`) **no se ha modificado ni se ha eliminado**: la prueba
`el agente original no se ha sobrescrito ni se ha eliminado` compara su `sha256` con el
de la instantánea en cada ejecución de la suite.

---

## 2 · El piloto: qué mide y cómo

`tooling/pilot-migracion.mjs` es la generalización de F6 a **matriz**. Por cada uno de los
cinco roles hace tres cosas:

1. **Configuración efectiva**: monta dos `agent-dir` temporales (uno con el original
   copiado byte a byte, otro con la capacidad servida por el paquete), resuelve los
   agentes con el descubrimiento real de `pi-subagents` y compara campo a campo.
2. **Ejecución real en Pi**: lanza `pi --mode rpc` con el subagente pedido y comprueba que
   el informe sale con las secciones obligatorias de su rol. El constructor trabaja sobre
   una **copia** del fixture (`target-before` / `target-after`), para que sus escrituras no
   contaminen la comparación.
3. **Escrituras**: diff `sha256` del árbol del fixture antes/después → quién escribe qué.

Criterios de veredicto (los 8 por rol):

| criterio | qué significa |
|---|---|
| `ambosAgentesDescubiertos` | el host ve el original y el migrado |
| `configEfectivaEquivalente` | coinciden los campos que deciden qué puede hacer el agente |
| `sinDiferenciasInesperadas` | toda diferencia está documentada y es deliberada |
| `promptDeSistemaIdentico` | mismo `sha256` de prompt de sistema |
| `ejecucionCorrectaAntes` / `ejecucionCorrectaDespues` | el agente responde en ambos casos |
| `seccionesObligatoriasEnAmbos` | el informe trae las secciones que su rol exige |
| `escriturasSegunElRol` | solo el constructor escribe; los de solo lectura no escriben |

**Dos campos de comparación, no uno:** la migración *añade* `excludeTools` a los roles de
solo lectura (cinturón de seguridad: excluye `bash`, `write`, `edit`). Por eso no se
compara `tools` en crudo, sino el **conjunto efectivo** (`effectiveTools` = `tools` −
`excludeTools`), que debe ser idéntico. Los campos que deben coincidir exactamente son
`effectiveTools`, `model`, `modelProvider`, `thinking`, `systemPromptMode`,
`systemPromptSha256`, `systemPromptLength`, `inheritProjectContext`,
`inheritGlobalContext`, `inheritSkills`, `skills`, `defaultContext`, `acceptanceRole` y
`aliases`.

---

## 3 · Resultado del piloto completo

**Veredicto: `EQUIVALENCIA DEMOSTRADA` en los cinco roles** (10 ejecuciones reales en Pi).

| rol | config | ejecución antes | ejecución después | secciones | escrituras (antes / después) |
|---|---|---|---|---|---|
| explorador | equivalente | ok (108 eventos) | ok (153 eventos) | iguales | 0 / 0 |
| planificador | equivalente | ok (705 eventos) | ok (634 eventos) | iguales | 0 / 0 |
| oráculo | equivalente | ok (801 eventos) | ok (497 eventos) | iguales | 0 / 0 |
| constructor | equivalente | ok (139 eventos) | ok (122 eventos) | iguales | **2 / 2** (`src/auth/login.js`, `tests/auth.test.js`) |
| revisor | equivalente | ok (539 eventos) | ok (402 eventos) | iguales | 0 / 0 |

Los cuatro roles de solo lectura dejaron el árbol **intacto** en las dos ejecuciones; el
constructor modificó **los mismos dos ficheros** antes y después y ejecutó la verificación
del fixture (`npm test`) en ambos casos.

### 3.1 · Diferencias detectadas (todas, sin ocultar ninguna)

| campo | antes | después | por qué se acepta |
|---|---|---|---|
| `name` | `explorador`, `oraculo`, … | `fooday-agent-framework.fooday-<rol>` | nombre canónico con prefijo de paquete: evita colisión con el agente del usuario (regla D-B) |
| `source` / `scope` | `user` | `package` | procedencia: ahora es una capacidad del framework, no un archivo suelto |
| `description` | redacción original | redacción equivalente | mismo significado, texto canónico del framework |
| `excludeTools` | ausente | `bash, write, edit` (solo en roles de solo lectura) | cinturón de seguridad; el **conjunto efectivo** de herramientas no cambia |
| `defaultReads` | ausente | `package.json` | el host inyecta el manifiesto en contexto: solo lectura, no amplía permisos |
| `acceptance` | ausente | criterios del formato de salida | el formato de salida deja de depender de que el padre lo recuerde |
| `timeoutMs` / `maxSubagentDepth` | ausentes | `300000` / `1` | límites explícitos de ejecución |
| `advertise` | ausente | `false` | no se ofrece en el menú de agentes |

Ninguna diferencia afecta a lo que el agente **puede hacer**: el `sha256` del prompt de
sistema es idéntico en los diez casos y el conjunto efectivo de herramientas es el mismo.

---

## 4 · Pruebas ejecutadas

| prueba | resultado |
|---|---|
| `node tooling/verify.mjs` | 0 errores, 0 avisos, 0 info |
| `node --test tests/f7-equipo-migration.test.mjs` | 35/35 en verde |
| `node --test` (suite completa) | 179 pruebas: **179 en verde**, 0 fallos, 0 skip |
| `node tooling/package.mjs --check` | en verde |
| `node tooling/pilot-migracion.mjs` | `EQUIVALENCIA DEMOSTRADA` (5 roles) |

Las 35 pruebas de F7 comprueban, por cada rol: que la instantánea es byte-idéntica al
original, que el original sigue intacto, que el **cuerpo** del migrado es byte-idéntico,
que los campos de comportamiento (`tools`, `model`, `thinking`, `systemPromptMode`,
`defaultContext`, `acceptanceRole`, `aliases`) se conservan, que los campos añadidos son
sólo los canónicos, que las secciones obligatorias están codificadas como criterio de
aceptación, que los roles de solo lectura excluyen `write`/`edit`/`bash` y no declaran
`bash`, y que el manifiesto y el adapter declaran el agente.

Tres contratos congelados se actualizaron **de forma deliberada** (son cambios mayores y
quedan anotados en el propio test): el contrato público de capacidades ahora incluye la
skill `fooday-equipo` y los cuatro agentes nuevos; el diagnóstico espera la versión
`0.2.0`; y el conjunto de herramientas resolubles por el host incluye
`contact_supervisor`, que aporta la extensión `pi-subagents` (el canal para consultar al
padre) y no es una herramienta integrada de Pi.

---

## 5 · Hallazgo de compatibilidad del host (F7)

El parser de frontmatter de `pi-subagents` devuelve **cadenas crudas**; las listas sólo se
interpretan si el host las pide como lista (`parseFrontmatterList`). Un `defaultReads:
[package.json]` escrito como array YAML en línea (`defaultReads: ["package.json"]`) llega
al host como la cadena `'["package.json"]'` → error de tipo al resolver el contexto.

**Regla `E-HOST` (ya existente desde F6) aplicada a todos los roles:** las listas van
siempre en **formato bloque**:

```yaml
defaultReads:
  - package.json
```

Las pruebas de F7 comprueban que ningún agente del paquete usa arrays YAML en línea.

---

## 6 · La guía de uso (README)

El `README.md` se reescribió con una **guía rápida de 5 minutos** pensada para quien
llega por primera vez:

1. **Instalar** — tres formas, con la recomendación clara:
   - `pi install git:github.com/davidlopezg/fooday-agent-framework` (uso normal)
   - `pi install /ruta/a/fooday-agent-framework` (desarrollo; consume *in place*)
   - `pi -e .../adapters/pi/extensions/fooday-manifest.ts` (cero-config, sin tocar settings)
2. **Comprobar** — `/fooday-doctor` (diagnóstico de solo lectura, admite `--json`) y
   `node tooling/verify.mjs`.
3. **Usar** — `/fooday-plan <objetivo>`, `/skill:fooday-repo-map`, `/skill:fooday-equipo`,
   `/run fooday-<rol> <tarea>` y el bloque `js workflow` para encadenar los cuatro roles
   (`runs.run("clave", { agent, task })`, con la nota de que el bloque va en el **mismo
   mensaje** que la llamada `subagent` con `workflow: true`).
4. **Actualizar** — `pi update git:github.com/...` o `pi update`; y, si se instaló desde
   una ruta local, basta con `git pull` (Pi no gestiona esa copia).
5. **Desinstalar** — `pi remove <fuente>`.

Además, dos tablas de consulta rápida: **qué incluye** (las 10 capacidades: prompt,
skills, agentes y comando) y **comandos** (los slash-comandos y sus formas de invocación),
y un diagrama del equipo (`explorador → planificador → constructor → revisor`, con el
oráculo como segunda opinión en cualquier punto).

---

## 7 · Cómo reproducirlo

```bash
git clone git@github.com:davidlopezg/fooday-agent-framework.git
cd fooday-agent-framework
node tooling/verify.mjs            # 0 errores
node --test                        # suite completa
node tooling/pilot-migracion.mjs   # piloto de los 5 roles (~15 min: son 10 ejecuciones reales)
```

Variables de entorno del piloto: `PILOT_WORKSPACE`, `PILOT_MODEL`,
`PILOT_TIMEOUT_MS`, `PI_BIN`, `PI_SUBAGENTS_DIR`, `ORIGINAL_DIR` y `PILOT_ONLY=<rol>`
(para un solo rol).

---

## 8 · Fuera de alcance (deliberadamente)

- No se eliminaron ni sobrescribieron los agentes originales: el framework los **adopta**,
  no los sustituye en el entorno del usuario.
- No se tocó `fooday-n8n` ni ninguna otra capacidad existente.
- No hubo commits automáticos en repositorios de trabajo: el constructor **reporta** los
  cambios, no los publica (§4 de la skill `fooday-equipo`).
- No hubo cambios de credenciales: la rotación del PAT filtrado sigue pendiente del
  usuario (ver §12.5-4 de `ARCHITECTURE.md`).
