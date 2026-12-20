import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { after, afterEach, before, test } from "node:test";
import express from "express";
import { signAccessToken } from "../src/auth/jwt.js";
import { sessionEventsBus as bus } from "../src/lib/sessionEventsBus.js";
import { adminRoutes } from "../src/routes/admin.js";

const sessionId = randomUUID();
const adminId = randomUUID();
const session = { id: sessionId, id_utilizador: randomUUID(), fim_em: null };
const db = { async query() { return { rowCount: 1, rows: [session] }; } };
let server, endpoint, adminToken;

before(async () => {
  Object.assign(process.env, {
    NODE_ENV: "test", DATABASE_URL: "mock", JWT_SECRET: randomUUID(), REFRESH_SECRET: randomUUID(),
  });
  adminToken = signAccessToken({ sub: adminId, role: "admin" });
  const app = express();
  app.use(adminRoutes({ db }));
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  endpoint = `http://127.0.0.1:${server.address().port}/sessoes/${sessionId}/screenshot`;
});

after(() => server.close());
afterEach(() => assert.equal(bus.pendingScreenshotRequests.size, 0));

function post(token, signal) {
  const headers = { Connection: "close" };
  if (token) headers.Authorization = `Bearer ${token}`;
  return fetch(endpoint, { method: "POST", headers, signal });
}

test("bloqueia pedidos sem administrador antes de consultar a sessão", async t => {
  const query = t.mock.method(db, "query");
  const userToken = signAccessToken({ sub: session.id_utilizador, role: "cliente" });
  assert.equal((await post()).status, 401);
  assert.equal((await post(userToken)).status, 403);
  assert.equal(query.mock.callCount(), 0);
});

test("uma sessão sem canal responde de imediato e sem guardar em cache", async () => {
  const response = await post(adminToken);
  assert.equal(response.status, 400);
  assert.equal(response.headers.get("cache-control"), "no-store");
});

for (const stage of ["consulta", "auditoria"]) {
  test(`prazo total inclui a ${stage} e impede efeitos tardios`, async t => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    t.mock.method(bus, "hasActiveSessionStream", () => true);
    const dispatch = t.mock.method(bus, "dispatchSessionCommand", () => false);
    const started = Promise.withResolvers();
    const delayed = Promise.withResolvers();
    t.mock.method(db, "query", async sql => {
      if (stage === "auditoria" && sql.includes("SELECT")) {
        t.mock.timers.tick(10_000);
        return { rowCount: 1, rows: [session] };
      }
      started.resolve();
      return delayed.promise;
    });
    const response = post(adminToken);
    await started.promise;
    t.mock.timers.tick(stage === "auditoria" ? 15_000 : 25_000);
    assert.equal((await response).status, 504);
    delayed.resolve({ rowCount: 1, rows: [session] });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(dispatch.mock.callCount(), 0);
  });
}

test("falha de auditoria impede o pedido e não expõe o erro interno", async t => {
  t.mock.method(bus, "hasActiveSessionStream", () => true);
  const dispatch = t.mock.method(bus, "dispatchSessionCommand", () => false);
  let operator;
  t.mock.method(db, "query", async (sql, params) => {
    if (sql.includes("SELECT")) return { rowCount: 1, rows: [session] };
    operator = params[1];
    throw new Error("detalhes privados");
  });
  const response = await post(adminToken);
  assert.equal(operator, adminId);
  assert.equal(response.status, 500);
  assert.doesNotMatch(await response.text(), /privados/);
  assert.equal(dispatch.mock.callCount(), 0);
});

test("uma falha de envio limpa o pedido sem rejeições por tratar", async t => {
  t.mock.method(bus, "hasActiveSessionStream", () => true);
  t.mock.method(bus, "dispatchSessionCommand", () => false);
  assert.equal((await post(adminToken)).status, 500);
  assert.equal(bus.pendingScreenshotRequests.size, 0);
});

test("expiração do pedido liberta a sessão mesmo sem resposta", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.mock.method(bus, "hasActiveSessionStream", () => true);
  const started = Promise.withResolvers();
  t.mock.method(bus, "dispatchSessionCommand", () => {
    started.resolve();
    return true;
  });
  const response = post(adminToken);
  await started.promise;
  t.mock.timers.tick(25_000);
  assert.equal((await response).status, 504);
  assert.equal(bus.pendingScreenshotRequests.size, 0);
});

test("recusa um pedido simultâneo sem cancelar o anterior", async t => {
  t.mock.method(bus, "hasActiveSessionStream", () => true);
  const id = randomUUID();
  const result = bus.registerScreenshotRequest(id, sessionId).catch(err => err);
  try {
    assert.equal((await post(adminToken)).status, 409);
    assert.ok(bus.pendingScreenshotRequests.has(id));
  } finally {
    bus.cancelScreenshotRequest(id);
    await result;
  }
});

test("o fecho do painel cancela a espera e rejeita respostas posteriores", async t => {
  t.mock.method(bus, "hasActiveSessionStream", () => true);
  const started = Promise.withResolvers();
  const finished = Promise.withResolvers();
  const cancel = bus.cancelScreenshotRequest.bind(bus);
  t.mock.method(bus, "cancelScreenshotRequest", id => {
    const cancelled = cancel(id);
    finished.resolve(cancelled);
    return cancelled;
  });
  t.mock.method(bus, "dispatchSessionCommand", (_, command) => {
    started.resolve(command.requestId);
    return true;
  });
  const controller = new AbortController();
  const response = post(adminToken, controller.signal);
  const requestId = await started.promise;
  controller.abort();
  await assert.rejects(response, { name: "AbortError" });
  assert.equal(await finished.promise, true);
  assert.equal(bus.resolveScreenshotRequest(requestId, { error: "late" }), false);
});
