Exploración completa (8 ficheros, sin dependencias instaladas). Aquí va el mapa.

## Módulos

| Módulo | Ruta | Responsabilidad | Depende de | Riesgo | Señal |
|---|---|---|---|---|---|
| Composition root / entrypoint | `src/index.js` | Orquesta el flujo pedido → cobro → migración; lee el SKU de `process.argv[2]` | `core/parser.js`, `services/payments.js`, `db/migrate.js` | medio | `main()` se invoca en la línea 9 a nivel de módulo (efecto lateral al importar); el cobro (l.7) ocurre **antes** de la migración (l.8) |
| Parseo de pedidos | `src/core/parser.js` | Normaliza el SKU y deriva `total = sku.length * 10` | `core/util.js` | bajo | Función pura y sin I/O; el importe se deduce de la longitud del string, sin fuente de precios |
| Utilidades core (estado global) | `src/core/util.js` | `normalizeSku()` (trim + mayúsculas) y contador de invocaciones | — | medio | `let counter = 0` a nivel de módulo, mutado por `normalizeSku`; `hits()` se exporta pero **no tiene ningún importador** (grep: 0 coincidencias fuera del propio fichero) |
| Servicio de pagos | `src/services/payments.js` | Cobra la tarjeta vía POST a `api.stripe.com/v1/charges` | `process.env.STRIPE_SECRET_KEY`, red externa | **alto** | Secreto leído en carga de módulo (l.1) y volcado en la cabecera `Authorization`; sin idempotency key, sin validación de `order`, sin comprobar `res.ok` (devuelve `res.json()` crudo). Además `package.json` declara `stripe@^14.2.0` pero el código usa `fetch` crudo → dependencia declarada no usada y contrato de API (form-encoded) no respetado |
| Migraciones / esquema | `src/db/migrate.js` | Crea la tabla `orders` | `pg` (`Pool`) | **alto** | `DROP TABLE IF EXISTS orders` incondicional (l.6), sin guard por entorno, sin transacción ni versionado; el `Pool` se crea en carga de módulo (l.3) con la config por defecto de `pg` (vars `PG*` / localhost) |
| Pruebas | `test/parser.test.js` | Comprueba que `parseOrder(" abc ").total === 30` | `core/parser.js` | bajo | Cubre solo el parser; **cero cobertura** sobre `payments.js`, `migrate.js` e `index.js`, que son los módulos de riesgo alto |

## Entry points

- `src/index.js` — `npm start` → `node src/index.js`; el SKU entra por argumento: `npm start -- " abc "`.
- `test/parser.test.js` — `npm test` → `node --test test/`.

## Riesgos altos

- **`src/db/migrate.js`** — señal concreta: `DROP TABLE IF EXISTS orders` se ejecuta en **cada** invocación de `npm start` (encadenado en `src/index.js:8`), sin comprobación de entorno, sin transacción y sin versionado de migraciones. Con el `Pool` por defecto de `pg`, el `DROP` puede alcanzar la base de datos de desarrollo local por accidente.
- **`src/services/payments.js`** — señal concreta: `SECRET` se interpola en la cabecera `Authorization` de una llamada de cobro real, y no hay idempotency key, ni validación del pedido, ni control de `res.ok`/`res.status`. Un reintento o un `order` malformado produce un cobro no idempotente; y la dependencia `stripe` declarada en `package.json` está sin usar, así que no hay ninguna capa de cliente que valide la respuesta.

## Señales secundarias

- No existen `.gitignore`, `.env`, `.env.example` ni lockfile: la plantilla de secretos para `STRIPE_SECRET_KEY` es **inexistente** (el valor sólo se lee en `payments.js:1`).
- El fallo del cobro no detiene la ejecución: en `src/index.js` no hay `try/catch`, así que un error de Stripe deja `runMigrations()` sin ejecutar (o al revés, según el punto de fallo).

**Resumen:** empieza por `src/services/payments.js` — es el módulo que cruza el límite externo (dinero + secreto) sin idempotencia, sin validación ni control de errores, y es el único punto que concentra el riesgo de negocio; `src/db/migrate.js` va紧随 por la misma razón (destrucción de datos sin guard).