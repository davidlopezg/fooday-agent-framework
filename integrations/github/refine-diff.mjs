/**
 * fooday-agent-framework · integraciones/github · diff de una descripción.
 *
 * Compara la descripción original de la issue con la propuesta y marca qué
 * ha cambiado. Es una herramienta de presentación: la persona tiene que ver
 * el cambio antes de aprobarlo, no después.
 *
 * Implementación propia y sin dependencias: el diff se calcula por líneas
 * (LCS), que es lo que se necesita para dos textos de Issue.
 */

/**
 * Calcula el diff por líneas entre dos textos.
 *
 * @param {string} before
 * @param {string} after
 * @returns {{type: "context"|"added"|"removed", text: string}[]}
 */
export function diffLines(before, after) {
  const left = splitLines(before);
  const right = splitLines(after);

  if (left.length * right.length > 4_000_000) {
    return [
      ...left.map((text) => ({ type: "removed", text })),
      ...right.map((text) => ({ type: "added", text })),
    ];
  }

  const table = lcsTable(left, right);
  const result = [];
  let i = 0;
  let j = 0;
  while (i < left.length && j < right.length) {
    if (left[i] === right[j]) {
      result.push({ type: "context", text: left[i] });
      i += 1;
      j += 1;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      result.push({ type: "removed", text: left[i] });
      i += 1;
    } else {
      result.push({ type: "added", text: right[j] });
      j += 1;
    }
  }
  while (i < left.length) {
    result.push({ type: "removed", text: left[i] });
    i += 1;
  }
  while (j < right.length) {
    result.push({ type: "added", text: right[j] });
    j += 1;
  }
  return result;
}

/**
 * Formatea el diff como texto legible: `+` añadido, `-` eliminado, `  `
 * sin cambios. Las líneas en blanco se marcan para que se distingan.
 *
 * @param {string} before
 * @param {string} after
 * @returns {string}
 */
export function formatDiff(before, after) {
  const lines = diffLines(before, after);
  const body = lines
    .map((line) => {
      if (line.type === "added") return `+ ${line.text}`;
      if (line.type === "removed") return `- ${line.text}`;
      return `  ${line.text}`;
    })
    .join("\n");
  const added = lines.filter((line) => line.type === "added").length;
  const removed = lines.filter((line) => line.type === "removed").length;
  return `+${added} / -${removed} líneas\n\n${body}`;
}

/** Divide un texto en líneas, sin dejar una línea final vacía. */
function splitLines(text) {
  const value = String(text ?? "");
  if (value === "") return [];
  return value.split(/\r?\n/);
}

/**
 * Tabla de longitudes de subsecuencia común entre dos listas de líneas.
 * @returns {number[][]}
 */
function lcsTable(left, right) {
  const table = Array.from({ length: left.length + 1 }, () => new Array(right.length + 1).fill(0));
  for (let i = left.length - 1; i >= 0; i -= 1) {
    for (let j = right.length - 1; j >= 0; j -= 1) {
      table[i][j] =
        left[i] === right[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  return table;
}
