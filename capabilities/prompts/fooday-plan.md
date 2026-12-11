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
