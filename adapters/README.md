# Adaptadores (`adapters/<host>/adapter.json`)

Un adapter declara **cómo sirve un host las capacidades del framework**. El contenido de las
capacidades es único; lo que cambia por host es el contrato de exposición.

Sin adapter no hay reparto: una capacidad que ningún adapter expone no llega a ningún host
(el verificador lo avisa con `E-UNEXPOSED`).

---

## Formato

```json
{
  "host": "pi",
  "hostVersion": ">=1.7.0",
  "contract": {
    "skills": "agent-skills/v1",
    "agents": "pi-subagents/v1",
    "prompts": "pi-prompt/v1"
  },
  "exposes": ["fooday-repo-map", "fooday-explorer", "fooday-plan"]
}
```

| Campo | Obligatorio | Significado |
|---|---|---|
| `host` | sí | Identificador del host en `kebab-case` (`pi`, `claude-code`, `codex`…). |
| `hostVersion` | sí | Rango de versiones del host que este adapter soporta (`>=1.7.0`, `1.7.0`, `>=1.7.0 <2.0.0`, `1.x \|\| 2.x`). |
| `contract` | sí | **Versión del formato** en que el host sirve cada tipo de capacidad. |
| `exposes` | sí | `id`s de `MANIFEST.json` que este adapter sirve. |

Contrato disponible (schema: [`schemas/adapter.schema.json`](../schemas/adapter.schema.json)):

- `skills`, `agents`, `prompts` — todos opcionales dentro de `contract`; un host puede no servir
  uno de los tres tipos.

---

## Reglas de compatibilidad

1. El mismo `id` puede exponerse en varios adapters. Si sus `contract` son **idénticos**, es
   compatible (el mismo contenido sirve en varios hosts).
2. Si dos adapters exponen el mismo `id` con `contract` **distinto**, es incompatible →
   `E-ADAPTER`. El mismo texto no puede satisfacer dos contratos a la vez: hay que duplicar la
   capacidad o definir una variante.
3. Toda capacidad con `requires[]` necesita que el `id` requerido **exista** y **lo exponga** al
   menos un adapter con `hostVersion` compatible. Si no → `E-ADAPTER`.
4. `hostVersion` debe satisfacerse con la versión real del host → `E-ADAPTER-VER`
   (se comprueba contra la versión detectada de Pi o con `--host-version`).

---

## Añadir un host nuevo

1. Crear `adapters/<host>/adapter.json` con el formato de arriba.
2. Declarar en `exposes` los `id`s de `MANIFEST.json` que ese host sabe servir.
3. Si el host no consume el formato canónico (D-A), **no se adapta el contenido**: se declara
   que el host no sirve ese tipo y se deja fuera de `exposes`. El framework no mantiene
   variantes por host; las variantes son capacidades distintas, con id distinto.
4. `node tooling/verify.mjs` → 0 errores.

---

## Referencia rápida

| Código | Significado |
|---|---|
| `E-ADAPTER` | Dos adapters exponen el mismo `id` con contratos incompatibles, o una dependencia no es servible. |
| `E-ADAPTER-VER` | `hostVersion` no satisface la versión del host. |
| `E-UNEXPOSED` | Una capacidad del manifest no la expone ningún adapter (aviso). |
