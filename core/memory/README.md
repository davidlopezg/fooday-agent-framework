# Memoria general

Módulo local, opcional y neutral respecto al host. No captura conversaciones, no llama a modelos y no sincroniza datos. La aplicación que lo integra decide explícitamente qué guardar, qué fuente declarar y qué ámbito consultar.

## Uso

```js
import { createMemoryStore } from "./index.mjs";

const memory = createMemoryStore({ root: "/ruta/local/fooday-memory" });

const saved = await memory.create({
  scope: { level: "project", key: "fooday-intelligence-core" },
  kind: "decision",
  content: "El comando /contexto debe recuperar contexto relevante, no todo el historial.",
  source: "decisión confirmada por el usuario",
  confidence: 1,
});

const relevant = await memory.search("recuperar contexto", {
  scope: { level: "project", key: "fooday-intelligence-core" },
  limit: 5,
});
```

## Ámbitos

- `global`: preferencias y criterios transversales.
- `project`: información aislada por clave de proyecto.
- `task`: decisiones y estado de una tarea concreta, aislados por clave.

Toda lectura exige indicar el ámbito. No existe una búsqueda implícita que mezcle proyectos. Para construir contexto combinado, el consumidor consulta explícitamente cada ámbito autorizado.

## Tipos de memoria

`fact`, `preference`, `decision`, `hypothesis`, `pending`.

Cada registro contiene `id`, `scope`, `kind`, `content`, `source`, `confidence`, `createdAt`, `updatedAt`, `expiresAt` y `archived`.

## API

- `create(input)`: crea un registro.
- `get({ scope, id })`: recupera uno.
- `list({ scope, includeArchived?, includeExpired? })`: lista un ámbito.
- `search(query, { scope, limit?, includeArchived? })`: búsqueda textual sencilla, limitada al ámbito indicado.
- `update({ scope, id, patch })`: modifica contenido, tipo, fuente, confianza o caducidad.
- `archive({ scope, id })`: archiva sin borrar.
- `remove({ scope, id })`: elimina explícitamente.

El almacén usa JSON legible, un fichero por registro y escritura temporal seguida de renombrado. Los ficheros se crean con permisos restrictivos cuando el sistema operativo lo permite.

## Límites deliberados de esta primera versión

- Sin embeddings, vector DB, RAG, ranking semántico ni dependencias externas.
- Sin captura automática, extracción por LLM, inferencias ni reglas automáticas de sensibilidad.
- Sin sincronización entre dispositivos ni coordinación multi-proceso.
- La búsqueda es léxica y la confianza es metadato declarado por el consumidor, no una probabilidad calculada.
- La ruta de almacenamiento debe decidirla el integrador; el módulo no escribe por defecto en el home del usuario.

No guardar secretos, credenciales, datos personales sensibles ni contenido íntegro de conversaciones. La integración futura debe solicitar confirmación cuando el contenido no sea claramente apto para persistir.
