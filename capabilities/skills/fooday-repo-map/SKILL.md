---
name: fooday-repo-map
description: Mapea un repositorio (módulos, puntos de entrada, dependencias) y devuelve una tabla de riesgo por módulo. Úsala antes de tocar código que no conoces.
license: MIT
compatibility: pi>=1.7.0
metadata:
  fooday:
    id: fooday-repo-map
    maturity: beta
    requires: []
    conflicts: []
    owner: fooday
allowed-tools: Read, Grep, Glob
disable-model-invocation: false
---

# fooday-repo-map

## Cuándo usarla

- Antes de modificar un repositorio o módulo que no conoces.
- Cuando necesitas saber "dónde vive esto" antes de decidir "dónde tocar esto".
- Como paso 1 de cualquier auditoría de código o de arquitectura.

No la uses para auditar calidad de UX, ni para escribir código: solo mapea.

## Entradas

| Entrada | Obligatoria | Descripción |
|---|---|---|
| `objetivo` | sí | Qué se quiere mapear (feature, módulo, carpeta). |
| `raíz` | no | Carpeta a mapear. Por defecto, la raíz del proyecto. |

## Procedimiento

1. Localiza la raíz del proyecto y lee los manifiestos (`package.json`, `pyproject.toml`, `go.mod`) para identificar entrypoints, scripts y dependencias.
2. Lista la estructura de directorios de primer y segundo nivel; clasifica cada carpeta como `feature`, `infra`, `tests`, `docs` o `scripts`.
3. Identifica los puntos de entrada reales: scripts declarados, comandos CLI, handlers de rutas, `main`/`index`, jobs programados.
4. Para cada módulo, anota: ruta, responsabilidad en una frase, quién lo importa, y qué toca si se modifica.
5. Detecta acoplamiento sospechoso: módulos que importan de más de una capa, carpetas `utils`/`helpers`/`common` con crecimiento alto, y estado global compartido.
6. Puntúa el riesgo por módulo: **alto** (entrada, estado global o dinero), **medio** (lógica de negocio compartida), **bajo** (hoja, tests, docs).

## Salida

Tabla Markdown, una fila por módulo, ordenada por riesgo descendente:

| Módulo | Ruta | Responsabilidad | Depende de | Riesgo | Por qué |
|---|---|---|---|---|---|

Debajo de la tabla, tres listas como máximo:
- **Entry points** — ruta y cómo se invoca.
- **Acoplamientos sospechosos** — módulo → módulo.
- **Zonas de riesgo alto** — módulo + una frase.

## Verificación

- Cada carpeta de primer nivel aparece en la tabla o está justificada como no relevante.
- Cada entrypoint está con su comando de invocación.
- Cada fila de riesgo alto tiene una razón distinta de "porque es importante".
- El mapa se puede leer sin abrir el repositorio: quien lo lea sabe dónde empezar.
