# F4 · Informe de publicación en GitHub

**Fecha:** 2026-12-12 · **Alcance:** publicar `fooday-agent-framework` en GitHub y habilitar la
instalación por repositorio (`pi install git:github.com/davidlopezg/fooday-agent-framework`).

**Restricciones respetadas:** no se tocó `~/.pi/agent` durante la prueba (se usó un `--agent-dir`
temporal aislado), no se migró ningún agente nuevo, `fooday-n8n` quedó intacto, no hubo cambios de
credenciales ni de modelos.

---

## 1 · Qué se publicó

| elemento | valor |
|---|---|
| Repositorio | <https://github.com/davidlopezg/fooday-agent-framework> |
| Visibilidad | **PÚBLICA** (MIT; el objetivo del framework es ser compartible y que cualquiera pueda instalarlo por `git:`) |
| Rama | `main` — 4 commits (`59920d5` → `ae0601a`) |
| Etiqueta | `v0.1.0` → `59920d5` |
| Descripción | «Marco reutilizable de capacidades de agente (skills, agentes y prompts) para Pi y otros hosts: contrato declarado, verificación automática y consumo sin copias.» |

El remoto se añadió con `gh repo create --source=. --push` (protocolo `https`, credenciales vía
`gh auth git-credential`) y la etiqueta con `git push --tags`.

## 2 · Por qué el repositorio es apto para publicarse

- **Sin secretos**: barrido del árbol **y del historial** de `git` → **0** tokens de GitHub, 0 claves
  de API, 0 claves privadas. Las apariciones de «secret» en el árbol son *fixtures sintéticos* del
  piloto (un repo de ejemplo con `process.env.ADMIN_PW` y `STRIPE_SECRET_KEY`).
- **Sin datos de terceros**: `docs/` contiene informes de verificación y evidencia **saneada**
  (el piloto F6 usa un repo de fábrica de 8 ficheros, no un repo real).
- **Autosuficiente**: la copia clonada pasa su propio `verify.mjs` (0 errores, 0 avisos).
- **Licencia MIT** en la raíz.

## 3 · Verificación de la instalación por GitHub

```bash
TMPD=$(mktemp -d)
pi --agent-dir "$TMPD" install git:github.com/davidlopezg/fooday-agent-framework
```

Pi **clona** (no copia a mano) en `<agent-dir>/git/github.com/davidlopezg/fooday-agent-framework`
y ejecuta `npm install --omit=dev --omit=peer` (los `peerDependencies` de Pi se omiten a propósito:
el host ya los trae).

Resultado en el agent-dir temporal (RPC `get_commands`, sin modelo ni red):

| recurso | resultado |
|---|---|
| `skill:fooday-repo-map` | descubierto |
| `fooday-plan` (prompt) | descubierto |
| `fooday-doctor` (extensión) | descubierto |
| `verify.mjs` de la copia clonada | 0 errores, 0 avisos, 0 info |

La prueba **no tocó** `~/.pi/agent` ni el repositorio de trabajo.

## 4 · Estado del registro global

El framework quedó registrado en `~/.pi/agent/settings.json` con la **ruta local**
(`"../../repos/fooday-agent-framework"`), no con la fuente `git:`. Motivo: la forma local se
consume *in place* (sin copia) y cualquier cambio en el repo se ve al instante; registrar las dos
fuentes duplicaría los recursos (`E-SHADOW`).

Para cambiar a la fuente de GitHub:

```bash
pi remove /data/data/com.termux/files/home/repos/fooday-agent-framework
pi install git:github.com/davidlopezg/fooday-agent-framework
```

## 5 · R7 · Token de GitHub filtrado — **pendiente de rotación**

El riesgo R7 (token filtrado) **no afectaba al contenido publicado**: los tokens filtrados no están
en el repo ni en su historial, sino en transcripciones **locales** de sesiones de Pi
(`~/.pi/agent/sessions/**.jsonl`). Lo que sí hay que hacer:

| token | estado | acción recomendada |
|---|---|---|
| PAT clásico (`ghp_…`) | **sigue activo** (la API de GitHub lo acepta) | **revocar** en GitHub → Settings → Developer settings → Personal access tokens |
| Token OAuth de `gh` (`gho_…`) | es el **activo en este dispositivo** y aparece en una transcripción | **rotar**: `gh auth refresh -h github.com` (flujo interactivo) |

Nada de esto se publica con el repo; es higiene local del dispositivo.

## 6 · Decisiones que quedan abiertas

- `package.json` mantiene `"private": true`: impide un `npm publish` accidental. La publicación en
  npm es una decisión aparte (no formó parte de F4).
- El repositorio quedó **público**. Si la política del usuario es lo contrario, se hace privado
  (`gh repo edit --visibility private`) y la instalación por `git:` pasa a requerir credenciales.
