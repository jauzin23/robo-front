import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { sessionEventsBus as bus } from "../src/lib/sessionEventsBus.js";

function createFakeRes() {
  const res = new EventEmitter();
  res.writableEnded = false;
  res.chunks = [];
  res.write = chunk => {
    if (res.writableEnded) throw new Error("write after end");
    res.chunks.push(String(chunk));
    return true;
  };
  res.end = () => {
    res.writableEnded = true;
  };
  return res;
}

test("fecho tardio da ligação SSE anterior não derruba a nova ligação", t => {
  const sessionId = randomUUID();
  t.after(() => bus.unregisterSessionStream(sessionId));
  const resA = createFakeRes();
  const resB = createFakeRes();

  bus.registerSessionStream(sessionId, resA, "user-1");
  bus.registerSessionStream(sessionId, resB, "user-1");

  // Simular eventos tardios da ligação A após B já estar registada
  resA.on("error", () => {});
  resA.emit("close");
  resA.emit("finish");
  resA.emit("error", new Error("late reset"));

  assert.equal(bus.hasActiveSessionStream(sessionId), true);
  assert.equal(bus.dispatchSessionCommand(sessionId, { type: "TAKE_SCREENSHOT", requestId: "req-1" }), true);
  assert.ok(resB.chunks.some(c => c.includes("TAKE_SCREENSHOT")));

  bus.unregisterSessionStream(sessionId);
  assert.equal(bus.hasActiveSessionStream(sessionId), false);
});

test("reconexão substitui o stream sem cancelar pedido de captura em curso", async () => {
  const sessionId = randomUUID();
  const requestId = randomUUID();
  const resA = createFakeRes();
  const resB = createFakeRes();

  bus.registerSessionStream(sessionId, resA, "user-1");
  const pending = bus.registerScreenshotRequest(requestId, sessionId, 5000);

  // Cliente reconecta enquanto o pedido ainda está em curso
  bus.registerSessionStream(sessionId, resB, "user-1");
  resA.emit("close");

  assert.equal(bus.pendingScreenshotRequests.has(requestId), true);
  assert.equal(bus.resolveScreenshotRequest(requestId, { screenshot_b64: "abc", width: 100, height: 50 }), true);
  const resolved = await pending;
  assert.equal(resolved.screenshot_b64, "abc");

  bus.unregisterSessionStream(sessionId);
});

test("desconexão real sem substituição rejeita pedido de captura pendente", async () => {
  const sessionId = randomUUID();
  const requestId = randomUUID();
  const res = createFakeRes();

  bus.registerSessionStream(sessionId, res, "user-1");
  const pending = bus.registerScreenshotRequest(requestId, sessionId, 5000);

  res.emit("close");

  await assert.rejects(pending, err => err.cause === "disconnected");
  assert.equal(bus.hasActiveSessionStream(sessionId), false);
});
