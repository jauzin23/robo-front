import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import express from "express";
import { adminPanel } from "../src/middleware/adminPanel.js";
import { adminRoutes } from "../src/routes/admin.js";

async function setup(t, key, db = {}) {
  const app = express();
  app.use(express.json(), adminPanel(key));
  app.get("/private", (_req, res) => res.sendStatus(204));
  app.use(adminRoutes({ db }));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  return (path, token, body) => fetch(`http://127.0.0.1:${server.address().port}/${path}`, {
    method: path === "private" ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify(body),
  });
}

test("sem chave configurada não há acesso anónimo", async t => {
  const call = await setup(t, "");
  assert.equal((await call("private")).status, 401);
  assert.equal((await call("login", null, { key: "" })).status, 503);
});

test("sessão do painel é revogável e permite aceder à rota de captura", async t => {
  const key = randomUUID();
  const db = { async query() { return { rowCount: 0, rows: [] }; } };
  const call = await setup(t, key, db);
  assert.equal((await call("login", null, {key:"invalid"})).status, 401);
  const login = await call("login", null, {key});
  assert.equal(login.headers.get("cache-control"), "no-store");
  const {token} = await login.json();
  assert.notEqual(token, key);
  assert.equal((await call("private", key)).status, 401);
  assert.equal((await call("private", token)).status, 204);
  // Sessão inexistente devolve 404 (prova que passou a autenticação do painel sem 403)
  assert.equal((await call("sessoes/test/screenshot", token)).status, 404);
  assert.equal((await call("logout", token)).status, 204);
  assert.equal((await call("private", token)).status, 401);
});

test("o servidor recusa sessões expiradas", async t => {
  const key = randomUUID();
  const call = await setup(t, key);
  const {token, lifetimeMs} = await (await call("login", null, {key})).json();
  const later = Date.now() + lifetimeMs;
  t.mock.method(Date, "now", () => later);
  assert.equal((await call("private", token)).status, 401);
});
