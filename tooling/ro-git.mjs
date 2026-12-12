/**
 * fooday-agent-framework · tooling · reglas de solo lectura para `git`.
 *
 * Sólo se admiten subcomandos que NO modifican el repositorio. `git config`
 * y `git worktree` tienen reglas propias porque tienen subcomandos de
 * escritura (`--global`, `--edit`, `add`, `remove`, `move`…).
 */

/** Subcomandos de lectura y las opciones que aceptan. */
export const GIT_SUBCOMMANDS = {
  status: ["-s", "--short", "--porcelain", "-b", "--branch", "--long", "-u", "--untracked-files", "--ignored", "--verbose", "-v"],
  log: [
    "-n", "--max-count", "--oneline", "--graph", "--decorate", "--stat", "--shortstat", "-p",
    "--patch", "--name-only", "--name-status", "--numstat", "--since", "--until", "--author",
    "--grep", "--all", "--reverse", "--format", "--pretty", "--date", "--date-order",
    "--no-merges", "--merges", "--first-parent", "--follow", "--no-patch", "--abbrev-commit",
    "--relative", "--topo-order", "--simplify-by-decoration", "--branches", "--tags", "--remotes",
    "--color", "--no-color", "--cherry-mark", "--skip", "--source",
  ],
  diff: [
    "--stat", "--name-only", "--name-status", "--cached", "--staged", "--shortstat", "-p", "--patch",
    "--numstat", "--color", "--no-color", "--word-diff", "--ignore-all-space",
    "--ignore-space-change", "-w", "-b", "--ignore-space-at-eol", "--find-renames",
    "--exit-code", "--quiet", "--summary",
  ],
  show: ["-s", "--stat", "--name-only", "--name-status", "-p", "--patch", "--shortstat", "--numstat", "--format", "--pretty", "--no-patch", "--abbrev-commit", "--color", "--no-color"],
  branch: ["-a", "--all", "-r", "--remotes", "-v", "-vv", "--list", "--no-color", "--color", "--format", "--contains", "--no-contains", "--merged", "--no-merged", "--show-current", "--sort", "--points-at"],
  tag: ["-l", "--list", "-n", "--contains", "--no-contains", "--points-at", "--format", "--sort", "--merged", "--no-merged"],
  ls_files: ["-s", "-o", "--others", "-u", "--unmerged", "-m", "--modified", "-d", "--deleted", "-c", "--cached", "--exclude-standard", "--full-name", "--debug", "--eol", "--deduplicate", "--abbrev", "--error-unmatch"],
  ls_tree: ["-r", "-t", "-d", "-l", "--name-only", "--long", "--abbrev", "--full-name", "--full-tree"],
  ls_remote: ["--heads", "--tags", "--refs", "--get-url", "--symref", "--upload-pack"],
  rev_parse: ["--short", "--abbrev-ref", "--show-toplevel", "--git-dir", "--verify", "--quiet", "--is-inside-work-tree", "--symbolic-full-name", "--sq", "--revs-only", "--flags", "--no-revs", "--default", "--prefix", "--show-cdup"],
  show_ref: ["--heads", "--tags", "-d", "--dereference", "-s", "--hash", "--verify", "--abbrev"],
  for_each_ref: ["--format", "--count", "--sort", "--merged", "--no-merged", "--points-at", "--contains", "--no-contains"],
  describe: ["--tags", "--always", "--long", "--abbrev", "--dirty", "--contains", "--match"],
  blame: ["-l", "-L", "-w", "--show-stats", "--line-porcelain", "--root", "--incremental"],
  shortlog: ["-s", "-n", "--summary", "--numbered", "--email", "--group"],
  cat_file: ["-t", "-s", "-p", "-b", "--textconv"],
  check_ignore: ["-q", "-v", "--no-index", "--stdin"],
  merge_base: ["--is-ancestor", "--fork-point", "--octopus", "--independent", "--is-independent"],
  reflog: ["--date", "--format", "--all", "--grep-reflog"],
  var: ["-l"],
  name_rev: ["--name-only", "--tags", "--refs", "--always", "--exclude"],
  diff_tree: ["-r", "-p", "--stat", "--name-only", "--name-status", "--no-commit-id", "--root", "-c", "-m"],
  diff_files: ["-p", "--stat", "--name-only", "--name-status", "--raw"],
  diff_index: ["--cached", "--stat", "--name-only", "--name-status", "--raw"],
  rev_list: ["--count", "--max-count", "--all", "--objects", "--no-walk", "--reverse", "--topo-order", "--since", "--until", "--author", "--grep", "--header", "--parents", "--left-right", "--cherry-pick", "--simplify-merges"],
  grep: ["-n", "-i", "-l", "-w", "-v", "-e", "-f", "--and", "--or", "--not", "--cached", "--no-index", "--untracked", "--color", "--count", "--name-only", "-E", "-F", "-P"],
  cherry: ["-v"],
  help: ["-a", "-g"],
};

/** Opciones de git que consumen el argumento siguiente. */
export const GIT_VALUE_OPTIONS = {
  status: ["--untracked-files", "--ignored", "--porcelain"],
  log: ["-n", "--max-count", "--since", "--until", "--author", "--grep", "--format", "--pretty", "--date", "--date-order", "--skip"],
  diff: [],
  show: ["--format", "--pretty"],
  branch: ["--format", "--sort", "--points-at"],
  tag: ["--format", "--sort", "--points-at"],
  ls_files: [],
  ls_tree: [],
  ls_remote: ["--upload-pack"],
  rev_parse: ["--default", "--prefix", "--verify"],
  show_ref: ["--verify"],
  for_each_ref: ["--format", "--count", "--sort", "--points-at"],
  describe: ["--match", "--abbrev"],
  blame: ["-L", "--line-porcelain"],
  shortlog: ["-n"],
  cat_file: [],
  check_ignore: ["--stdin"],
  merge_base: [],
  reflog: ["--date", "--format", "--grep-reflog"],
  var: [],
  name_rev: [],
  diff_tree: [],
  diff_files: [],
  diff_index: [],
  rev_list: ["--max-count", "--since", "--until", "--author", "--grep", "--header"],
  grep: ["-e", "-f"],
  cherry: [],
  help: [],
};

/** Opciones de git prohibidas aunque el subcomando sea de lectura. */
export const GIT_DENY_OPTIONS = {
  diff: ["--output", "--ext-diff", "--textconv", "--no-index", "--find-object"],
  log: ["--output", "--ext-diff"],
  show: ["--output", "--ext-diff"],
  cat_file: ["--filters"],
  grep: ["--open-files-in-pager", "--ext-grep"],
  for_each_ref: ["--shell", "--python", "--perl", "--tcl"],
  blame: ["--contents"],
};

/** Opciones globales admitidas antes del subcomando. */
export const GIT_GLOBAL_FLAGS = ["--no-pager", "--paginate", "--literal-pathspecs"];

/** Subcomandos que crean objetos (rama, etiqueta) y por tanto no admiten posicionales. */
export const GIT_NO_POSITIONAL = new Set(["branch", "tag"]);

/**
 * Comprueba el argv de `git` (sin el binario).
 *
 * @param {string[]} args
 * @returns {{allowed: boolean, kind: string, reason?: string}}
 */
export function checkGit(args) {
  const list = Array.isArray(args) ? args : [];
  let index = 0;
  while (index < list.length && GIT_GLOBAL_FLAGS.includes(list[index])) index += 1;

  const subcommand = list[index];
  if (!subcommand) return { allowed: false, kind: "unknown", reason: "git sin subcomando" };
  if (subcommand.startsWith("-")) {
    return { allowed: false, kind: "write", reason: `opción global de git no permitida ("${subcommand}")` };
  }

  const key = subcommand.replace(/-/g, "_");
  if (key === "config") return checkGitConfig(list.slice(index + 1));
  if (key === "worktree") return checkGitWorktree(list.slice(index + 1));

  const flags = GIT_SUBCOMMANDS[key];
  if (!flags) {
    return {
      allowed: false,
      kind: "write",
      reason: `el subcomando "git ${subcommand}" puede modificar el repositorio`,
    };
  }

  const rest = list.slice(index + 1);
  const values = GIT_VALUE_OPTIONS[key] ?? [];
  const denied = GIT_DENY_OPTIONS[key] ?? [];
  let positionals = 0;
  let literal = false;

  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i];
    if (literal) {
      positionals += 1;
      continue;
    }
    if (arg === "--") {
      literal = true;
      continue;
    }
    if (arg.startsWith("-") && arg !== "-") {
      const equals = arg.indexOf("=");
      const name = equals === -1 ? arg : arg.slice(0, equals);
      if (denied.includes(name)) {
        return { allowed: false, kind: "write", reason: `la opción "${name}" de "git ${subcommand}" está prohibida` };
      }
      if (values.includes(name)) {
        i += 1;
        continue;
      }
      if (!flags.includes(name)) {
        return { allowed: false, kind: "unknown", reason: `la opción "${name}" no está permitida en "git ${subcommand}"` };
      }
      continue;
    }
    positionals += 1;
  }

  if (GIT_NO_POSITIONAL.has(subcommand) && positionals > 0) {
    return {
      allowed: false,
      kind: "write",
      reason: `"git ${subcommand}" con argumento crea ramas o etiquetas`,
    };
  }
  return { allowed: true, kind: "read" };
}

/** `git config`: sólo lectura de la configuración del repositorio. */
function checkGitConfig(rest) {
  const reads = ["--get", "--get-all", "--get-regexp", "--get-urlmatch", "--list", "-l"];
  const allowed = [...reads, "--local", "--show-origin", "--show-scope", "--type", "--bool", "--int", "--path", "--null"];
  const denied = ["--global", "--system", "--file", "-f", "--edit", "--add", "--unset", "--unset-all", "--remove-section", "--rename-section", "--replace-all"];

  let sawRead = false;
  for (const arg of rest) {
    if (!arg.startsWith("-")) continue;
    const equals = arg.indexOf("=");
    const name = equals === -1 ? arg : arg.slice(0, equals);
    if (denied.includes(name)) {
      return {
        allowed: false,
        kind: "write",
        reason: `"git config ${name}" escribe o lee configuración fuera del repositorio`,
      };
    }
    if (reads.includes(name)) {
      sawRead = true;
      continue;
    }
    if (allowed.includes(name)) continue;
    return { allowed: false, kind: "unknown", reason: `la opción "${name}" no está permitida en "git config"` };
  }
  if (!sawRead) {
    return { allowed: false, kind: "unknown", reason: `"git config" necesita una opción de lectura` };
  }
  return { allowed: true, kind: "read" };
}

/** `git worktree`: sólo listar. */
function checkGitWorktree(rest) {
  const sub = rest[0];
  if (sub !== "list") {
    return { allowed: false, kind: "write", reason: `"git worktree ${sub ?? ""}" modifica los worktrees` };
  }
  for (const arg of rest.slice(1)) {
    if (arg === "--porcelain" || arg === "--verbose" || arg === "-v" || arg === "-z") continue;
    if (!arg.startsWith("-")) continue;
    return { allowed: false, kind: "unknown", reason: `la opción "${arg}" no está permitida en "git worktree list"` };
  }
  return { allowed: true, kind: "read" };
}
