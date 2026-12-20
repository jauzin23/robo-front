import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { after, afterEach, before, beforeEach, test } from "node:test";
import express from "express";
import { signAccessToken } from "../src/auth/jwt.js";
import { sessionEventsBus as bus } from "../src/lib/sessionEventsBus.js";
import { clienteSessoesRoutes } from "../src/routes/cliente-sessoes.js";

const userId = randomUUID();
const sessionId = randomUUID();
const image = { screenshot_b64: "dGVzdGU=", width: 10, height: 5 };
const failure = { error: "texto privado de teste" };
let server, token, session, requestId, result, audit;

const db = {
  async query(sql, params) {
    if (sql.includes("FROM usuarios")) {
      return { rowCount: 1, rows: [{ id: userId, chave_tipo: "vitalicio" }] };
    }
    if (sql.includes("FROM sessoes")) {
      assert.match(sql, /fim_em/);
      assert.equal(params[0], sessionId);
      return session ? { rowCount: 1, rows: [session] } : { rowCount: 0, rows: [] };
    }
    assert.match(sql, /INSERT INTO session_events/);
    audit.push(params);
  },
};

before(async () => {
  Object.assign(process.env, {
    NODE_ENV: "test", DATABASE_URL: "mock", JWT_SECRET: randomUUID(), REFRESH_SECRET: randomUUID(),
  });
  token = signAccessToken({ sub: userId, role: "cliente" });
  const app = express();
  app.use(express.json(), clienteSessoesRoutes({ db }));
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
});

after(() => server.close());

beforeEach(() => {
  session = { id: sessionId, id_utilizador: userId, fim_em: null };
  audit = [];
  requestId = randomUUID();
  result = bus.registerScreenshotRequest(requestId, sessionId).catch(err => err);
});

afterEach(() => bus.cancelScreenshotRequest(requestId));

async function post(payload, status) {
  const response = await fetch(`http://127.0.0.1:${server.address().port}/${sessionId}/screenshot`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, Connection: "close" },
    body: JSON.stringify({ requestId, ...payload }),
  });
  const body = await response.json();
  assert.equal(response.status, status);
  if (status !== 200) {
    assert.equal(body.delivered, false);
    assert.equal(body.ok, false);
  }
  return body;
}

for (const [name, status, prepare] of [
  ["sessão inexistente", 404, () => { session = null; }],
  ["sessão alheia", 403, () => { session.id_utilizador = randomUUID(); }],
  ["sessão terminada", 410, () => { session.fim_em = new Date(); }],
  ["pedido de outra sessão", 410, entry => { entry.sessionId = randomUUID(); }],
  ["prazo esgotado antes de o temporizador correr", 410, entry => { entry.expiresAt = Date.now(); }],
]) {
  test(`rejeita imagem e erro sem consumir o pedido — ${name}`, async () => {
    const pending = bus.pendingScreenshotRequests.get(requestId);
    prepare(pending);
    await post(image, status);
    await post(failure, status);
    assert.equal(bus.pendingScreenshotRequests.get(requestId), pending);
    assert.deepEqual(audit, []);
  });
}

test("rejeita respostas inválidas e desconhecidas sem registar conteúdo", async () => {
  for (const payload of [image, failure]) {
    await post({ ...payload, requestId: "inválido" }, 400);
    await post({ ...payload, requestId: randomUUID() }, 410);
  }
  await post({ ...image, ...failure }, 400);
  await post({ ...image, width: failure.error }, 400);
  await post({ screenshot_b64: "" }, 400);
  assert.ok(bus.pendingScreenshotRequests.has(requestId));
  assert.deepEqual(audit, []);
});

test("consome uma única resposta e regista apenas metadados", async () => {
  assert.deepEqual(await post(image, 200), { ok: true, delivered: true });
  assert.equal((await result).screenshot_b64, image.screenshot_b64);
  await post(image, 410);
  await post(failure, 410);
  assert.equal(audit.length, 1);
  assert.equal(audit[0][0], sessionId);
  assert.deepEqual(JSON.parse(audit[0][1]), {
    request_id: requestId, width: image.width, height: image.height, source: "python_bot",
  });
});

test("confirma a entrega do erro sem propagar texto livre ou aceitar duplicados", async () => {
  assert.deepEqual(await post(failure, 200), {
    ok: false, delivered: true, error: "screenshot_failed",
  });
  const err = await result;
  assert.ok(err instanceof Error);
  assert.ok(!err.message.includes(failure.error));
  await post(failure, 410);
  await post(image, 410);
  assert.deepEqual(audit, []);
});
