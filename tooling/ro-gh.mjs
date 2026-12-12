/**
 * fooday-agent-framework · tooling · reglas de solo lectura para `gh` (GitHub CLI).
 *
 * Se admite un subconjunto explícito de subcomandos de lectura. `gh api` sólo
 * admite peticiones GET y `gh api graphql` rechaza cualquier `mutation`.
 */

/** Subcomandos de lectura admitidos y sus opciones. */
export const GH_SUBCOMMANDS = {
  pr: {
    view: ["--json", "--jq", "--template", "-t", "--fields", "-F", "--web", "--comments", "--comments-count", "--files", "--watch"],
    list: ["--json", "--jq", "--template", "-t", "--fields", "-F", "--limit", "-L", "--state", "--author", "--assignee", "--label", "--search", "-S", "--base", "--head", "--draft", "--updated", "--created", "--closed"],
    diff: ["--name-only", "--patch", "--color", "--web", "--word-diff"],
    checks: ["--json", "--jq", "--template", "-t", "--fields", "-F", "--watch", "--required", "--fail-fast", "--interval"],
  },
  issue: {
    view: ["--json", "--jq", "--template", "-t", "--fields", "-F", "--comments", "--comments-count", "--web"],
    list: ["--json", "--jq", "--template", "-t", "--fields", "-F", "--limit", "-L", "--state", "--author", "--assignee", "--label", "--search", "-S", "--milestone", "--updated", "--created", "--closed"],
    status: ["--json", "--jq", "--template", "-t", "--fields", "-F"],
  },
  repo: {
    view: ["--json", "--jq", "--template", "-t", "--fields", "-F", "--web"],
    list: ["--json", "--jq", "--template", "-t", "--fields", "-F", "--limit", "-L"],
  },
  release: {
    view: ["--json", "--jq", "--template", "-t", "--fields", "-F", "--web"],
    list: ["--json", "--jq", "--template", "-t", "--fields", "-F", "--limit", "-L"],
  },
  workflow: {
    list: ["--json", "--jq", "--template", "-t", "--fields", "-F", "--all", "-a", "--limit", "-L"],
    view: ["--json", "--jq", "--template", "-t", "--fields", "-F", "--web", "--yaml", "--ref"],
  },
  run: {
    list: ["--json", "--jq", "--template", "-t", "--fields", "-F", "--limit", "-L", "--workflow", "-w", "--branch", "--event", "--status", "--commit"],
    view: ["--json", "--jq", "--template", "-t", "--fields", "-F", "--log", "--log-failed", "--web", "--exit-status", "--job"],
  },
  search: {
    prs: ["--json", "--jq", "--template", "-t", "--fields", "-F", "--limit", "-L", "--order", "--sort", "--state", "--closed", "--owner", "--repo"],
    issues: ["--json", "--jq", "--template", "-t", "--fields", "-F", "--limit", "-L", "--order", "--sort", "--state", "--closed", "--owner", "--repo"],
    code: ["--json", "--jq", "--template", "-t", "--fields", "-F", "--limit", "-L", "--order", "--sort", "--owner", "--repo"],
    commits: ["--json", "--jq", "--template", "-t", "--fields", "-F", "--limit", "-L", "--order", "--sort", "--owner", "--repo"],
    repos: ["--json", "--jq", "--template", "-t", "--fields", "-F", "--limit", "-L", "--order", "--sort", "--owner"],
  },
  api: ["--method", "-X", "--header", "-H", "--include", "-i", "--jq", "--template", "-t", "--fields", "-F", "--paginate", "--slurp", "--cache", "--hostname", "--silent", "--verbose", "--input", "--hostname"],
  graphql: ["--field", "-F", "--raw-field", "-f", "--paginate", "--jq", "--template", "-t"],
  gist: {
    view: ["--json", "--jq", "--template", "-t", "--fields", "-F", "--raw", "--filename", "--web"],
    list: ["--json", "--jq", "--template", "-t", "--fields", "-F", "--limit", "-L", "--public", "--secret"],
  },
  label: {
    list: ["--json", "--jq", "--template", "-t", "--fields", "-F", "--limit", "-L", "--search", "-S", "--state"],
  },
  auth: {
    status: ["--json", "--jq", "--template", "-t", "--fields", "-F", "--hostname", "--active"],
  },
  status: ["--json", "--jq", "--template", "-t", "--fields", "-F"],
  variable: {
    list: ["--json", "--jq", "--template", "-t", "--fields", "-F", "--limit", "-L", "--env"],
  },
  secret: {
    list: ["--json", "--jq", "--template", "-t", "--fields", "-F", "--limit", "-L", "--env", "--org", "--app"],
  },
  extension: {
    list: ["--json", "--jq", "--template", "-t", "--fields", "-F"],
  },
  ruleset: {
    list: ["--json", "--jq", "--template", "-t", "--fields", "-F", "--limit", "-L", "--web"],
    view: ["--json", "--jq", "--template", "-t", "--fields", "-F", "--web"],
  },
  codespace: {
    list: ["--json", "--jq", "--template", "-t", "--fields", "-F", "--limit", "-L"],
  },
};

/** Subcomandos de `gh` explícitamente prohibidos (escriben en GitHub). */
export const GH_DENIED_COMMANDS = [
  "api", "graphql", "create", "edit", "delete", "close", "reopen", "comment", "merge",
  "ready", "review", "approve", "reject", "rerun", "cancel", "run", "watch", "fork",
  "clone", "repo", "issue", "pr", "release", "workflow", "ruleset", "label", "secret",
  "variable", "ssh-key", "gist", "extension", "alias", "config", "auth", "codespace",
  "status", "search", "attestation", "cache", "extension",
];

/** Subcomandos de `gh` permitidos globalmente (no aceptan subcomando). */
export const GH_TOP_LEVEL = new Set(["--version", "--help", "help", "version"]);

/** Opciones de `gh` que consumen el argumento siguiente. */
export const GH_VALUE_OPTIONS = {
  "--jq": [""], "--template": [""], "-t": [""], "--fields": [""], "-F": [""],
  "--method": [""], "-X": [""], "--header": [""], "-H": [""], "--limit": [""], "-L": [""],
  "--state": [""], "--author": [""], "--assignee": [""], "--label": [""], "--search": [""],
  "-S": [""], "--base": [""], "--head": [""], "--repo": [""], "--owner": [""], "--workflow": [""],
  "-w": [""], "--branch": [""], "--event": [""], "--status": [""], "--commit": [""], "--order": [""],
  "--sort": [""], "--milestone": [""], "--env": [""], "--org": [""], "--app": [""], "--host": [""],
  "--hostname": [""], "--field": [""], "--raw-field": [""], "-f": [""], "--input": [""], "--interval": [""],
  "--job": [""], "--ref": [""], "--filename": [""], "--after": [""], "--before": [""], "--tag": [""],
  "--log": [""], "--jq": [""],
};

/** Métodos HTTP admitidos en `gh api`. */
const GH_ALLOWED_METHODS = new Set(["GET", "HEAD"]);

/**
 * Comprueba el argv de `gh` (sin el binario).
 *
 * @param {string[]} args
 * @returns {{allowed: boolean, kind: string, reason?: string}}
 */
export function checkGh(args) {
  const list = Array.isArray(args) ? args : [];
  if (list.length === 0) return { allowed: false, kind: "unknown", reason: "gh sin subcomando" };

  const first = list[0];
  if (GH_TOP_LEVEL.has(first)) return { allowed: true, kind: "read" };

  const group = GH_SUBCOMMANDS[first];
  if (!group) {
    return { allowed: false, kind: "write", reason: `el subcomando "gh ${first}" puede modificar GitHub` };
  }

  const rest = list.slice(1);
  const subcommand = rest.find((arg) => !arg.startsWith("-"));
  if (!subcommand) {
    return { allowed: false, kind: "unknown", reason: `"gh ${first}" necesita un subcomando` };
  }
  const flags = group[subcommand];
  if (!flags) {
    return {
      allowed: false,
      kind: "write",
      reason: `el subcomando "gh ${first} ${subcommand}" puede modificar GitHub`,
    };
  }

  const tail = rest.filter((arg, index) => !(index === 0 && arg === subcommand));
  const denied = checkDeniedFlags(tail, flags);
  if (!denied.allowed) return denied;

  if (first === "api") return checkGhApi(tail);
  if (first === "graphql") return checkGhGraphql(tail);

  return { allowed: true, kind: "read" };
}

function checkDeniedFlags(args, flags) {
  for (const arg of args) {
    if (!arg.startsWith("-") || arg === "-") continue;
    const equals = arg.indexOf("=");
    const name = equals === -1 ? arg : arg.slice(0, equals);
    if (name === "--web" || name === "--delete" || name === "--confirm" || name === "--repo-set-default") {
      return { allowed: false, kind: "write", reason: `la opción "${name}" no está permitida en modo de solo lectura` };
    }
    if (GH_VALUE_OPTIONS[name] && name !== "--jq") {
      // consume valor: se validará el valor según el subcomando
      continue;
    }
    if (!flags.includes(name)) {
      return { allowed: false, kind: "unknown", reason: `la opción "${name}" no está permitida aquí` };
    }
  }
  return { allowed: true, kind: "read" };
}

function checkGhApi(args) {
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === "--method" || arg === "-X") {
      const method = String(args[i + 1] ?? "").toUpperCase();
      if (!GH_ALLOWED_METHODS.has(method)) {
        return { allowed: false, kind: "write", reason: `el método HTTP "${method}" modifica GitHub` };
      }
      i += 1;
      continue;
    }
    if (arg.startsWith("-X")) {
      const method = arg.slice(2).toUpperCase();
      if (!GH_ALLOWED_METHODS.has(method)) {
        return { allowed: false, kind: "write", reason: `el método HTTP "${method}" modifica GitHub` };
      }
      continue;
    }
    if (arg === "--field" || arg === "-f" || arg === "--raw-field" || arg === "--input" || arg === "--cache") {
      return {
        allowed: false,
        kind: "write",
        reason: `"gh api ${arg}" puede enviar datos a GitHub`,
      };
    }
    if (arg.startsWith("--field=") || arg.startsWith("-f=") || arg.startsWith("--raw-field=")) {
      return { allowed: false, kind: "write", reason: '"gh api --field" puede enviar datos a GitHub' };
    }
  }
  return { allowed: true, kind: "read" };
}

function checkGhGraphql(args) {
  for (const arg of args) {
    if (/mutation/i.test(arg)) {
      return { allowed: false, kind: "write", reason: '"gh api graphql" con mutation modifica GitHub' };
    }
  }
  const joined = args.join(" ");
  if (/\bmutation\b/i.test(joined)) {
    return { allowed: false, kind: "write", reason: '"gh api graphql" con mutation modifica GitHub' };
  }
  return { allowed: true, kind: "read" };
}
