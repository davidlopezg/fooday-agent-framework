---
name: fooday-fixture-agent
description: Agente mínimo usado por las pruebas del verificador.
package: fooday-fixture
advertise: false
tools: Read, Grep, Glob
excludeTools: Bash, Write, Edit
systemPromptMode: append
inheritProjectContext: true
inheritGlobalContext: false
acceptance:
  level: attested
  criteria:
    - id: resumen
      must: Devuelve un resumen fijo del archivo solicitado.
      severity: required
  evidence:
    - manual-notes
acceptanceRole: read-only
timeoutMs: 120000
maxSubagentDepth: 1
---

# fooday-fixture-agent

Fixture de pruebas. No ejecuta acciones reales.
