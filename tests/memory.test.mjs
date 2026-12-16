import { test, describe, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createMemoryStore, MEMORY_KINDS, MEMORY_SCOPES } from "../core/memory/index.mjs";

let temp;
let store;
const globalScope = { level: "global" };
const projectScope = { level: "project", key: "fooday-core" };
const taskScope = { level: "task", key: "issue-1" };

beforeEach(async () => {
  temp = await mkdtemp(join(tmpdir(), "fooday-memory-"));
  store = createMemoryStore({ root: join(temp, "memory") });
});
afterEach(async () => rm(temp, { recursive: true, force: true }));

describe("FOODAY memory store", () => {
  test("declares the supported scopes and memory kinds", () => {
    assert.deepEqual(MEMORY_SCOPES, ["global", "project", "task"]);
    assert.deepEqual(MEMORY_KINDS, ["fact", "preference", "decision", "hypothesis", "pending"]);
  });

  test("persists an entry and retrieves it in a new store instance", async () => {
    const created = await store.create({
      scope: projectScope, kind: "decision", content: "Usar Node ESM sin dependencias externas",
      source: "decisión aprobada en la issue #1", confidence: 1,
    });
    const reopened = createMemoryStore({ root: store.root });
    assert.deepEqual(await reopened.get({ scope: projectScope, id: created.id }), created);
  });

  test("isolates global, project and task scopes", async () => {
    const g = await store.create({ scope: globalScope, content: "Preferencia global", source: "usuario" });
    const p = await store.create({ scope: projectScope, content: "Dato de proyecto", source: "README" });
    const t = await store.create({ scope: taskScope, content: "Estado de tarea", source: "ejecución" });
    assert.deepEqual((await store.list({ scope: globalScope })).map((x) => x.id), [g.id]);
    assert.deepEqual((await store.list({ scope: projectScope })).map((x) => x.id), [p.id]);
    assert.deepEqual((await store.list({ scope: taskScope })).map((x) => x.id), [t.id]);
    assert.equal(await store.get({ scope: projectScope, id: g.id }), null);
  });

  test("searches only inside the requested scope and ranks matching terms", async () => {
    await store.create({ scope: projectScope, content: "El framework usa módulos Node", source: "architecture" });
    await store.create({ scope: projectScope, content: "La interfaz visual llegará después", source: "roadmap" });
    await store.create({ scope: globalScope, content: "El framework no debe crecer sin necesidad", source: "preferencia" });
    const results = await store.search("framework módulos", { scope: projectScope });
    assert.equal(results.length, 1);
    assert.equal(results[0].score, 1);
    assert.equal((await store.search("framework", { scope: globalScope })).length, 1);
  });

  test("updates allowed fields but protects identity, scope and timestamps", async () => {
    const entry = await store.create({ scope: projectScope, content: "Hipótesis inicial", source: "análisis" });
    const updated = await store.update({ scope: projectScope, id: entry.id, patch: { content: "Hecho verificado", kind: "fact", confidence: 1 } });
    assert.equal(updated.id, entry.id);
    assert.equal(updated.scope.key, projectScope.key);
    assert.equal(updated.content, "Hecho verificado");
    assert.ok(Date.parse(updated.updatedAt) >= Date.parse(entry.updatedAt));
    await assert.rejects(store.update({ scope: projectScope, id: entry.id, patch: { scope: globalScope } }), /no modificable/);
  });

  test("archives and deletes entries explicitly", async () => {
    const entry = await store.create({ scope: projectScope, content: "Obsoleto", source: "test" });
    await store.archive({ scope: projectScope, id: entry.id });
    assert.equal((await store.list({ scope: projectScope })).length, 0);
    assert.equal((await store.list({ scope: projectScope, includeArchived: true })).length, 1);
    assert.equal(await store.remove({ scope: projectScope, id: entry.id }), true);
    assert.equal(await store.remove({ scope: projectScope, id: entry.id }), false);
  });

  test("excludes expired entries by default", async () => {
    const entry = await store.create({
      scope: projectScope, content: "Temporal", source: "test",
      expiresAt: "2000-01-01T00:00:00.000Z",
    });
    assert.equal((await store.list({ scope: projectScope })).length, 0);
    assert.equal((await store.list({ scope: projectScope, includeExpired: true }))[0].id, entry.id);
  });

  test("rejects malformed scopes, path traversal and invalid metadata", async () => {
    assert.throws(() => createMemoryStore(), /root es obligatorio/);
    await assert.rejects(store.create({ scope: { level: "project", key: "../other" }, content: "x", source: "y" }), /scope.key/);
    await assert.rejects(store.create({ scope: globalScope, kind: "guess", content: "x", source: "y" }), /kind/);
    await assert.rejects(store.create({ scope: globalScope, content: "x", source: "y", confidence: 2 }), /confidence/);
    await assert.rejects(store.create({ scope: globalScope, content: "x", source: "y".repeat(1001) }), /source/);
  });

  test("requires explicit scope for every retrieval operation", async () => {
    await assert.rejects(store.list(), /scope.level/);
    await assert.rejects(store.get({ id: "00000000-0000-0000-0000-000000000000" }), /scope.level/);
    await assert.rejects(store.search("dato"), /scope.level/);
  });
});
