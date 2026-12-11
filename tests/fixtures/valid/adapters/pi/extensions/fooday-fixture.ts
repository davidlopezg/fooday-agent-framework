/**
 * Extensión de fixture: imita el contrato del adaptador de Pi.
 *
 * Solo sirve para que el verificador tenga una extensión real que analizar
 * (descubrimiento de recursos en modo cero-config + un comando propio).
 */

export default function foodayFixture(pi) {
  pi.on("resources_discover", async () => ({
    skillPaths: [],
    promptPaths: [],
  }));

  pi.registerCommand("fooday-fixture-doctor", {
    description: "Diagnóstico del fixture",
    handler: async () => {
      /* no-op: el fixture no se ejecuta */
    },
  });
}
