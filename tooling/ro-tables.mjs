/**
 * fooday-agent-framework · tooling · tablas de la lista de permitidos.
 *
 * Cada binario de solo lectura declara:
 *
 *   · flags    → opciones admitidas. Cualquier otra se RECHAZA (allowlist).
 *   · value    → opciones que consumen el argumento siguiente.
 *   · deny     → opciones explícitamente prohibidas (efectos de escritura).
 *   · positional → "any" (acepta rutas) o "none" (no admite posicionales).
 *
 * `git` y `gh` tienen reglas propias en `ro-git.mjs` y `ro-gh.mjs`.
 */

/** Opciones que consumen el argumento siguiente. */
export const VALUE_FLAGS = {
  head: ["-n", "-c", "--lines", "--bytes"],
  tail: ["-n", "-c", "--lines", "--bytes"],
  grep: [
    "-e", "-f", "-A", "-B", "-C", "--regexp", "--include", "--exclude", "--exclude-dir",
    "--max-count", "--context", "--label", "--devices", "--binary-files", "--colour",
  ],
  rg: [
    "-e", "-g", "-A", "-B", "-C", "-m", "--glob", "--type", "--max-count", "--context",
    "--replace", "--sort", "--pre", "--post", "--engine", "--field-match-separator",
  ],
  find: [
    "-type", "-name", "-iname", "-path", "-maxdepth", "-mindepth", "-size", "-mtime", "-mmin",
    "-newer", "-regex", "-iregex", "-regextype", "-links", "-inum", "-group", "-samefile",
    "-whogroup", "-amin", "-anewer", "-cnewer", "-cmin", "-ctime", "-newermt", "-not",
  ],
  sed: ["-e", "--expression"],
  sort: ["-k", "-t", "--key", "--field-separator", "--buffer-size", "--parallel"],
  diff: ["--exclude", "--ignore-matching-lines", "--label"],
  cut: ["-d", "-f", "-c", "--delimiter", "--fields", "--characters", "--complement"],
  tr: ["-d", "-s", "-c", "-t", "--delete", "--squeeze-repeats", "--complement"],
  basename: ["-s", "--suffix"],
  realpath: ["--relative-to", "--relative"],
  file: ["--separator", "-L"],
  stat: ["-c", "--format", "--printf"],
  du: ["--max-depth", "-d"],
  df: ["--type", "-T"],
  nl: ["-b", "-n", "-w", "-s", "-v", "--body-numbering", "--number-width", "--number-separator", "--number-format"],
  od: ["-A", "-t", "-N", "--address-radix", "--format", "--read-bytes"],
  xxd: ["-l", "-s", "-c", "-g", "--length", "--seek", "--cols"],
  jq: ["--arg", "--argjson", "--rawfile", "--indent", "--tab", "--args", "--jsonargs", "--seq", "--run-tests"],
  date: ["-r", "-d", "--date", "--iso-8601"],
  printf: ["-v"],
  seq: ["-s", "-f", "-w", "--separator", "--format", "--equal-width"],
  ps: ["-o", "-p", "-C", "--pid", "--ppid", "--user", "--sort"],
  md5sum: ["--check", "-c"],
  sha256sum: ["--check", "-c"],
  git: [],
  gh: [],
};

/** Opciones con efectos de escritura o de ejecución: prohibidas siempre. */
export const DENY_FLAGS = {
  find: ["-delete", "-exec", "-execdir", "-ok", "-okdir", "-fprint", "-fprintf", "-fls", "-fprint0"],
  sed: ["-i", "--in-place", "-w", "-f", "--file", "--sponge", "-s", "--separate"],
  sort: ["-o", "--output"],
  diff: ["--output", "-o", "--edit", "--ed"],
  tail: ["-f", "-F", "--follow", "--retry"],
  xxd: ["-r", "--reverse"],
  grep: ["--devices=read", "--exclude-from"],
  rg: ["--pre-glob", "--files-without-match"],
  git: [],
  gh: ["--web", "--delete", "--confirm"],
};

/** Opciones admitidas por binario. */
export const FLAGS = {
  ls: [
    "-l", "-a", "-A", "-h", "-t", "-S", "-1", "-R", "-r", "-d", "-f", "-i", "-s", "-C",
    "--all", "--almost-all", "--human-readable", "--time-style", "--color", "--directory",
    "--inode", "--sort", "--full-time", "--group-directories-first", "--block-size",
    "--context", "--quote-style", "--numeric-uid-gid", "--dereference", "--no-dereference",
  ],
  cat: ["-n", "-b", "-A", "-E", "-T", "-s", "--number", "--show-all", "--show-ends", "--squeeze-blank"],
  head: ["-n", "-c", "-q", "-v", "--lines", "--bytes", "--quiet", "--verbose", "--silent"],
  tail: ["-n", "-c", "-q", "-v", "--lines", "--bytes", "--quiet", "--verbose", "--silent"],
  wc: ["-l", "-w", "-c", "-m", "--lines", "--words", "--bytes", "--chars", "--max-line-length"],
  grep: [
    "-i", "-v", "-n", "-c", "-l", "-w", "-x", "-o", "-h", "-H", "-q", "-s", "-e", "-f",
    "-A", "-B", "-C", "-r", "-R", "-z", "--recursive", "--include", "--exclude", "--exclude-dir",
    "--max-count", "--color", "--colour", "--and", "--or", "--not", "--perl-regexp", "-P",
    "--extended-regexp", "-E", "--fixed-strings", "-F", "--ignore-case", "--invert-match",
    "--line-number", "--count", "--only-matching", "--no-messages", "--quiet", "--binary-files",
    "--text", "--word-regexp", "--line-regexp", "--null", "--label", "--devices", "--context",
    "--regexp", "--byte-offset", "--initial-tab", "--only-line-number",
  ],
  egrep: [],
  fgrep: [],
  rg: [
    "-n", "-i", "-v", "-c", "-l", "-w", "-x", "-o", "-h", "-H", "-q", "-s", "-e", "-g", "-t",
    "-A", "-B", "-C", "-m", "-z", "--hidden", "--no-ignore", "--ignore-case", "--invert-match",
    "--line-number", "--count", "--files-with-matches", "--files-without-match", "--count-matches",
    "--only-matching", "--fixed-strings", "-F", "--glob", "--type", "--max-count", "--context",
    "--color", "--sort", "--json", "--stats", "--no-messages", "--text", "--binary", "--passthru",
    "--replace", "--pre", "--post", "--regexp", "--quiet",
  ],
  find: [
    "-type", "-name", "-iname", "-path", "-maxdepth", "-mindepth", "-size", "-mtime", "-mmin",
    "-newer", "-regex", "-iregex", "-regextype", "-links", "-inum", "-group", "-samefile",
    "-whogroup", "-amin", "-anewer", "-cnewer", "-cmin", "-ctime", "-print", "-print0", "-ls",
    "-quit", "-prune", "-xdev", "-L", "-P", "-empty", "-readable", "-writable", "-executable",
    "-not", "-depth", "-ignore_readdir_race", "-newermt", "-false", "-true",
  ],
  sed: ["-n", "-e", "--quiet", "--silent", "--expression", "--line-number"],
  sort: [
    "-n", "-r", "-u", "-h", "-k", "-t", "-s", "-b", "-f", "-c", "--numeric-sort",
    "--reverse", "--unique", "--key", "--field-separator", "--stable", "--buffer-size",
    "--ignore-case", "--human-numeric-sort", "--general-numeric-sort", "--version-sort",
  ],
  uniq: ["-c", "-d", "-u", "-i", "-w", "--count", "--repeated", "--unique", "--ignore-case", "--all-repeated"],
  diff: [
    "-u", "-r", "-q", "-i", "-w", "-b", "-a", "-N", "-U", "--unified", "--recursive", "--quiet",
    "--ignore-case", "--ignore-all-space", "--ignore-space-change", "--ignore-blank-lines",
    "--side-by-side", "--suppress-common-lines", "--text", "--binary", "--color", "--no-color",
    "--brief", "--report-identical-files", "--speed-large-files", "--ignore-matching-lines",
  ],
  cut: ["-d", "-f", "-c", "--delimiter", "--fields", "--characters", "--complement"],
  tr: ["-d", "-s", "-c", "-t", "--delete", "--squeeze-repeats", "--complement"],
  basename: ["-a", "-s", "--multiple", "--suffix"],
  dirname: ["-z", "--zero"],
  realpath: ["-e", "-m", "-s", "--canonicalize-existing", "--canonicalize-missing", "--no-symlinks", "--relative-to", "--relative"],
  readlink: ["-f", "-e", "-m", "-s", "--canonicalize", "--no-symlinks"],
  file: ["-b", "-i", "-L", "-z", "--brief", "--mime-type", "--dereference", "--separator"],
  stat: ["-c", "-f", "-L", "--format", "--file-system", "--dereference", "--printf"],
  du: ["-h", "-s", "-a", "-c", "--human-readable", "--summarize", "--all", "--max-depth", "-d"],
  df: ["-h", "-i", "-T", "--human-readable", "--inodes", "--type"],
  nl: ["-b", "-n", "-w", "-s", "-v", "--body-numbering", "--number-width", "--number-separator", "--no-numbering", "--number-format"],
  od: ["-c", "-A", "-t", "-v", "-N", "--address-radix", "--format", "--read-bytes"],
  xxd: ["-l", "-s", "-c", "-g", "-p", "--length", "--seek", "--cols", "--plain"],
  jq: [
    "-r", "-c", "-e", "-s", "-n", "-j", "-a", "-R", "--raw-output", "--raw-input", "--compact-output",
    "--exit-status", "--slurp", "--null-input", "--join-output", "--tab", "--indent", "--sort-keys",
    "--monochrome", "--ascii-output", "--unbuffered", "--arg", "--argjson", "--rawfile", "--args",
    "--jsonargs", "--seq", "--stream",
  ],
  pwd: ["-P", "--physical"],
  // `cd` no escribe en el disco: sólo cambia el directorio de trabajo del
  // comando. El modelo lo usa en casi todas sus órdenes (`cd proyecto &&
  // ls`), y rechazarlo provocaba una ida y vuelta de modelo por cada una.
  cd: [],
  id: ["-u", "-g", "-n", "-r", "--user", "--group", "--name"],
  date: ["-u", "-I", "-R", "-r", "-d", "--utc", "--iso-8601", "--rfc-2822", "--date"],
  whoami: [],
  which: ["-a", "--all"],
  echo: ["-n", "-e", "-E"],
  printf: ["-v"],
  seq: ["-s", "-f", "-w", "--separator", "--format", "--equal-width"],
  test: ["-n", "-z", "-e", "-f", "-d", "-r", "-x", "-s", "-L", "-h", "-nt", "-ot", "-eq", "-ne", "-lt", "-le", "-gt", "-ge"],
  man: ["-w", "-k", "-h", "--where", "--apropos"],
  ps: ["-a", "-e", "-f", "-u", "-o", "-p", "-C", "--pid", "--ppid", "--user", "--forest", "--all", "--sort"],
  md5sum: ["--check", "-c", "--tag", "--ignore-missing", "--quiet"],
  sha256sum: ["--check", "-c", "--tag", "--ignore-missing", "--quiet"],
  git: [],
  gh: [],
};

/** Binarios que admiten posicionales (rutas) y los que no. */
export const POSITIONAL = {
  pwd: "none",
  id: "none",
  date: "none",
  whoami: "none",
};

/** Nombres de binario admitidos en modo de solo lectura. */
export const READ_ONLY_BINARIES = Object.keys(FLAGS).filter((name) => name !== "git" && name !== "gh");
