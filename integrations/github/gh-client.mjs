/**
 * fooday-agent-framework · integraciones/github · cliente de GitHub.
 *
 * Acceso a Issues y Pull Requests mediante la CLI `gh`, que es el mecanismo
 * de autenticación que ya existe en el entorno: `gh` resuelve su propio
 * token (OAuth o `GH_TOKEN`) desde su almacén local. La integración NUNCA
 * lee ese token, no lo copia, no lo escribe en el repositorio y no lo
 * incluye en prompts, logs ni resultados de agentes. Si `gh` no está
 * autenticado, la operación falla con el código `auth` y el mensaje literal
 * de `gh`, sin credenciales propias.
 *
 * Deliberadamente NO existe ninguna función de merge: fusionar un Pull
 * Request exige autorización humana y está fuera del alcance autónomo de
 * esta integración (ver `integrations/github/README.md`).
 *
 * Tampoco existe ninguna función que cambie el título, las etiquetas, los
 * responsables o el estado de una issue: la única escritura permitida sobre
 * una issue es su cuerpo (`updateIssueBody`), y sólo la usa el refinamiento
 * de issues tras una aprobación humana explícita.
 */

import { redactText } from "./redact.mjs";

/** Campos de `gh issue view` que la integración necesita. */
const ISSUE_FIELDS = "number,title,body,labels,comments,state,url,assignees,milestone";

/** Campos de `gh pr view` / `gh pr list`. */
const PR_FIELDS = "number,url,title,body,state,mergedAt,baseRefName,headRefName,isDraft";

/**
 * @param {object} options
 * @param {object} options.exec  ejecutor de procesos
 * @param {string} [options.repo] "owner/name" (si se conoce)
 */
export function createGitHubClient({ exec, repo = null } = {}) {
  const withRepo = (args) => (repo ? [...args, "--repo", repo] : args);

  /** Estado de autenticación de `gh`. */
  async function auth() {
    const res = await exec.run("gh", ["auth", "status"], { allowFail: true });
    const text = `${res.stdout}\n${res.stderr}`;
    const account = /Logged in to [^ ]+ account ([A-Za-z0-9._-]+)/.exec(text)?.[1] ?? null;
    if (res.ok) return { ok: true, account };
    return {
      ok: false,
      account,
      error: res.error === "auth" ? "auth" : res.error ?? "failed",
      message: redactText(res.stderr.trim() || res.stdout.trim() || "gh auth status falló"),
    };
  }

  /** Lee una issue con título, cuerpo, etiquetas y comentarios. */
  async function issue(number) {
    const res = await exec.run("gh", withRepo(["issue", "view", String(number), "--json", ISSUE_FIELDS]), {
      allowFail: true,
    });
    if (!res.ok) {
      return { ok: false, error: res.error ?? "failed", message: redactText(res.stderr.trim()) };
    }
    let data;
    try {
      data = JSON.parse(res.stdout);
    } catch {
      return { ok: false, error: "parse", message: "gh issue view devolvió una salida no interpretable" };
    }
    return { ok: true, issue: normalizeIssue(data) };
  }

  /**
   * Actualiza el cuerpo de una issue.
   *
   * Es la única operación de escritura sobre issues de esta integración: la
   * usan el refinamiento de issues, y sólo después de una aprobación humana.
   *
   * @param {number} number
   * @param {string} body
   * @returns {Promise<{ok: boolean, output?: string, error?: string, message?: string}>}
   */
  async function updateIssueBody(number, body) {
    const res = await exec.run(
      "gh",
      withRepo(["issue", "edit", String(number), "--body", String(body ?? "")]),
      { allowFail: true },
    );
    if (!res.ok) {
      return { ok: false, error: res.error ?? "failed", message: redactText(res.stderr.trim()) };
    }
    return { ok: true, output: redactText(res.stdout.trim()) };
  }

  /** Pull Requests que ya existen para una rama (en cualquier estado). */
  async function prsForBranch(branch) {
    const res = await exec.run(
      "gh",
      withRepo(["pr", "list", "--head", branch, "--state", "all", "--json", PR_FIELDS]),
      { allowFail: true },
    );
    if (!res.ok) {
      return { ok: false, error: res.error ?? "failed", message: redactText(res.stderr.trim()) };
    }
    try {
      const list = JSON.parse(res.stdout);
      return { ok: true, prs: Array.isArray(list) ? list.map(normalizePr) : [] };
    } catch {
      return { ok: false, error: "parse", message: "gh pr list devolvió una salida no interpretable" };
    }
  }

  /** Estado de un Pull Request concreto. */
  async function pr(number) {
    const res = await exec.run("gh", withRepo(["pr", "view", String(number), "--json", PR_FIELDS]), {
      allowFail: true,
    });
    if (!res.ok) {
      return { ok: false, error: res.error ?? "failed", message: redactText(res.stderr.trim()) };
    }
    try {
      return { ok: true, pr: normalizePr(JSON.parse(res.stdout)) };
    } catch {
      return { ok: false, error: "parse", message: "gh pr view devolvió una salida no interpretable" };
    }
  }

  /** Crea un Pull Request. */
  async function createPR({ branch, base, title, body }) {
    const res = await exec.run(
      "gh",
      withRepo([
        "pr",
        "create",
        "--base",
        base,
        "--head",
        branch,
        "--title",
        title,
        "--body",
        body,
      ]),
      { allowFail: true },
    );
    if (!res.ok) {
      return { ok: false, error: res.error ?? "failed", message: redactText(res.stderr.trim()) };
    }
    const url = /https:\/\/github\.com\/\S+\/pull\/\d+/.exec(res.stdout)?.[0] ?? null;
    return { ok: true, url, output: redactText(res.stdout.trim()) };
  }

  /** Actualiza título y cuerpo de un Pull Request existente. */
  async function updatePR(number, { title, body }) {
    const args = withRepo(["pr", "edit", String(number)]);
    if (title) args.push("--title", title);
    if (body) args.push("--body", body);
    const res = await exec.run("gh", args, { allowFail: true });
    if (!res.ok) {
      return { ok: false, error: res.error ?? "failed", message: redactText(res.stderr.trim()) };
    }
    return { ok: true, output: redactText(res.stdout.trim()) };
  }

  /** ¿La rama está protegida en GitHub? */
  async function branchProtected(branch) {
    if (!repo) return { ok: true, protected: false, known: false };
    const res = await exec.run(
      "gh",
      ["api", `repos/${repo}/branches/${encodeURIComponent(branch)}`, "--jq", ".protected"],
      { allowFail: true },
    );
    if (!res.ok) {
      return { ok: false, error: res.error ?? "failed", message: redactText(res.stderr.trim()) };
    }
    return { ok: true, protected: res.stdout.trim() === "true", known: true };
  }

  /** Etiquetas de un repositorio (para elegir el prefijo de rama). */
  async function labels() {
    const res = await exec.run("gh", withRepo(["label", "list", "--json", "name"]), { allowFail: true });
    if (!res.ok) return { ok: true, labels: [] };
    try {
      const list = JSON.parse(res.stdout);
      return { ok: true, labels: Array.isArray(list) ? list.map((item) => item.name) : [] };
    } catch {
      return { ok: true, labels: [] };
    }
  }

  return { auth, issue, updateIssueBody, prsForBranch, pr, createPR, updatePR, branchProtected, labels };
}

/** Normaliza la forma de una issue devuelta por `gh`. */
export function normalizeIssue(data) {
  const labels = Array.isArray(data?.labels) ? data.labels.map((label) => (typeof label === "string" ? label : label?.name)).filter(Boolean) : [];
  const comments = Array.isArray(data?.comments)
    ? data.comments.map((comment) => ({
        author: comment?.author?.login ?? comment?.author ?? "desconocido",
        body: String(comment?.body ?? ""),
        createdAt: comment?.createdAt ?? null,
      }))
    : [];
  return {
    number: Number(data?.number ?? 0),
    title: String(data?.title ?? ""),
    body: String(data?.body ?? ""),
    state: String(data?.state ?? "OPEN").toUpperCase(),
    url: data?.url ?? null,
    labels,
    comments,
    assignees: Array.isArray(data?.assignees) ? data.assignees.map((a) => a?.login ?? a).filter(Boolean) : [],
    milestone: data?.milestone?.title ?? null,
  };
}

/** Normaliza la forma de un Pull Request devuelto por `gh`. */
export function normalizePr(data) {
  return {
    number: Number(data?.number ?? 0),
    url: data?.url ?? null,
    title: String(data?.title ?? ""),
    body: String(data?.body ?? ""),
    state: String(data?.state ?? "OPEN").toUpperCase(),
    mergedAt: data?.mergedAt ?? null,
    baseRefName: data?.baseRefName ?? null,
    headRefName: data?.headRefName ?? null,
    isDraft: Boolean(data?.isDraft),
  };
}
