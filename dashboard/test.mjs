import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { mountDashboard } from "../vaivarrer-api/src/routes/web.js";
import { signAccessToken } from "../vaivarrer-api/src/auth/jwt.js";
import { createHash, randomBytes } from "node:crypto";
const require = createRequire(
  new URL("../vaivarrer-api/package.json", import.meta.url),
);
const express = require("express"),
  sharp = require("sharp");
Object.assign(process.env, {
  JWT_SECRET: randomBytes(32).toString("hex"),
  REFRESH_SECRET: randomBytes(32).toString("hex"),
  DATABASE_URL: "test",
});
const pool = process.argv.includes("--postgres")
  ? new (require("pg").Pool)({
      connectionString: "postgresql://test:test@127.0.0.1:55432/dashboard_test",
      max: 10,
    })
  : null;
const pg = pool
  ? {
      query: pool.query.bind(pool),
      exec: pool.query.bind(pool),
      close: pool.end.bind(pool),
    }
  : new PGlite();
const db = {
  async query(...args) {
    const result = await pg.query(...args);
    return {
      ...result,
      rowCount: result.rowCount ?? (result.rows.length || result.affectedRows),
    };
  },
};
for (const file of ["init", "dashboard", "dashboard", "diagnostics", "diagnostics"])
  await pg.exec(
    readFileSync(
      new URL("../docker/" + file + ".sql", import.meta.url),
      "utf8",
    ),
  );
const app = express(),
  origin = "https://dashboard.test";
mountDashboard(app, db, origin, true);
app.use(
  express.static(
    new URL("./dist", import.meta.url).pathname.replace(/^\/(.:)/, "$1"),
  ),
);
const server = app.listen(0, "127.0.0.1");
await new Promise((r) => server.once("listening", r));
const base = "http://127.0.0.1:" + server.address().port;
const api = (path, cookie = "", data, headers = {}) =>
  fetch(base + path, {
    method: Buffer.isBuffer(data) ? "PUT" : data ? "POST" : "GET",
    headers: {
      origin,
      cookie,
      "content-type": Buffer.isBuffer(data) ? "image/jpeg" : "application/json",
      ...headers,
    },
    body: Buffer.isBuffer(data) ? data : JSON.stringify(data),
  });
const login = async (chave) => {
  const r = await api("/api/web/login", "", { chave });
  assert.equal(r.status, 204);
  const c = r.headers.get("set-cookie");
  assert.match(c, /Max-Age=21600.*HttpOnly.*Secure.*SameSite=Strict/);
  return c.split(";")[0];
};
try {
  await pg.exec(
    "INSERT INTO usuarios(id,chave) VALUES ('a','aaa'),('b','bbb')",
  );
  const a = await login("aaa"),
    b = await login("bbb");
  const state = "/api/me/session",
    preview = "/api/me/preview";
  assert.equal((await api(state)).status, 401);
  assert.equal(
    (
      await api(
        "/api/web/login",
        "",
        { chave: "aaa" },
        { origin: "https://other.invalid" },
      )
    ).status,
    403,
  );
  assert.equal((await (await api(state, a)).json()).state, "idle");
  const id = (
    await db.query(
      "INSERT INTO sessoes(id_utilizador,servidor) VALUES ('a','Atlantic RP') RETURNING id",
    )
  ).rows[0].id;
  await pg.query(
    "INSERT INTO session_events(session_id,tipo,meta) VALUES($1,'ACTIONS_UPDATE',$2)",
    [id, JSON.stringify({ remaining: 120 })],
  );
  const terminal = (await db.query("INSERT INTO sessoes(id_utilizador,servidor,fim_em) VALUES ('a','Atlantic RP',now()) RETURNING id")).rows[0].id;
  for (const [type, reason] of [["BOT_STOP","USER_KEY_STOP"],["TIMEOUT","max_relocations_exceeded"],["BOT_STOP","SESSION_CLOSED"],["BOT_STOP","USER_KEY_STOP"]]) {
    const row = await db.query("INSERT INTO session_events(session_id,tipo,meta,ts) VALUES ($1,$2,$3,now()+interval '87 seconds') RETURNING received_at,ts", [terminal,type,JSON.stringify({reason})]);
    assert.ok(row.rows[0].ts-row.rows[0].received_at > 86000);
  }
  assert.equal((await db.query("SELECT terminal_reason FROM sessoes WHERE id=$1",[terminal])).rows[0].terminal_reason,"TIMEOUT_MAX_RELOCATIONS");
  const legacy = await (await api(state, a)).json();
  assert.equal(legacy.left, 120);
  assert.equal(legacy.images, false);
  assert.equal(legacy.state, "offline");
  assert.equal(legacy.previewReason, "no_presence");
  assert.equal((await (await api(state, a)).json()).ms, legacy.ms);
  const path = "/cliente/sessoes/" + id;
  const auth = {
    Authorization: "Bearer " + signAccessToken({ sub: "a", role: "cliente" }),
  };
  const ping = (seq) =>
    api(
      path + "/presenca",
      "",
      { paused: seq === 4, ms: 5132000, seq, left: 42, total: 120 },
      auth,
    );
  assert.equal((await ping(1)).status, 200);
  assert.equal((await ping(1)).status, 409);
  const s = await (await api(state, a)).json();
  assert.equal(s.left, 42);
  assert.equal((await (await api(state, b)).json()).state, "idle");
  const image = (c) => api(preview, c, undefined, { "X-Session": s.version });
  assert.equal((await image(a)).status, 204);
  assert.ok((await (await ping(2)).json()).previewForMs > 0);
  const jpg = await sharp({
    create: { width: 320, height: 180, channels: 3, background: "#125a58" },
  })
    .jpeg()
    .toBuffer();
  assert.equal(
    (await api(path + "/preview", "", jpg, { ...auth, "X-Frame": "1" })).status,
    204,
  );
  assert.equal((await image(a)).status, 200);
  assert.equal((await (await api(state,a)).json()).previewReason,"available");
  assert.equal((await image(b)).status, 204);
  if (process.argv.includes("--browser")) {
    const { chromium } = await import("playwright-core");
    const browser = await chromium.launch({
      channel: process.env.BROWSER_CHANNEL || "msedge",
    });
    try {
      const page = await browser.newPage();
      page.setDefaultTimeout(5000);
      page.on("pageerror", (err) => {
        throw err;
      });
      await page.route("https://dashboard.test/**", async (route) => {
        const req = route.request();
        const url = new URL(req.url());
        const response = await route.fetch({
          url: base + url.pathname,
          headers: { ...req.headers(), origin },
        });
        await route.fulfill({ response });
      });
      await page.goto(origin);
      await page.locator("input").fill("aaa", { timeout: 5000 });
      // Browser startup can outlast both the presence and the six-second frame lease.
      assert.equal((await ping(3)).status, 200);
      assert.ok([200, 204].includes((await image(a)).status));
      assert.equal(
        (await api(path + "/preview", "", jpg, { ...auth, "X-Frame": "2" })).status,
        204,
      );
      await page.getByText("Entrar", { exact: true }).click();
      await page.getByText("Faltam 42 cocos").waitFor({ timeout: 5000 });
      await page.getByLabel("Ampliar imagem").waitFor();
      const timer = page.locator(".timer");
      const time = await timer.innerText();
      await page.waitForFunction(t => document.querySelector(".timer")?.textContent !== t, time);
      assert.ok(await timer.isVisible());
      for (const width of [375, 768, 1440]) {
        await page.setViewportSize({ width, height: 840 });
        if (process.env.VV_SCREENSHOT)
          await page.screenshot({
            path: process.env.VV_SCREENSHOT + width + ".png",
          });
        assert.ok(
          await page.evaluate(() => document.body.scrollWidth <= innerWidth),
        );
      }
      await page.getByLabel("Ampliar imagem").click({ timeout: 4000 });
      await page.keyboard.press("Escape");
      await page.getByText("Sair").click();
      await page.locator("input").waitFor({ timeout: 4000 });
      console.log("Browser OK");
    } finally {
      await browser.close();
    }
  }
  assert.equal((await ping(4)).status, 200);
  assert.equal((await image(a)).status, 204);
  assert.equal((await (await api(state, a)).json()).state, "paused");
  await pg.query("UPDATE sessoes SET web_paused=false, web_seen=now()-interval '16 seconds' WHERE id=$1", [id]);
  const stale = await (await api(state, a)).json();
  assert.equal(stale.state,"offline");
  assert.equal(stale.previewReason,"stale");
  assert.equal(stale.images,false);
  assert.equal((await ping(5)).status,200);
  assert.equal((await (await api(state,a)).json()).state,"running");
  await pg.exec("UPDATE usuarios SET chave='new' WHERE id='a'");
  assert.equal((await api(state, a)).status, 401);
  await pg.exec("UPDATE dashboard_tokens SET expires_at=now()");
  assert.equal((await api(state, b)).status, 401);
  const c = await login("bbb");
  await api("/api/web/logout", c, {});
  assert.equal((await api(state, c)).status, 401);
  for (let i = 0; i < (process.argv.includes("--browser") ? 1 : 2); i++)
    assert.equal(
      (await api("/api/web/login", "", { chave: "wrong" })).status,
      401,
    );
  assert.equal(
    (await api("/api/web/login", "", { chave: "wrong" })).status,
    429,
  );
  console.log("API OK");
  const clients = [];
  for (let i = 0; i < 25; i++) {
    const owner = "load" + i,
      raw = randomBytes(32).toString("hex");
    await pg.query("INSERT INTO usuarios(id,chave) VALUES($1,$1)", [owner]);
    await pg.query(
      "INSERT INTO dashboard_tokens(owner_id,digest) VALUES($1,$2)",
      [owner, createHash("sha256").update(raw).digest("hex")],
    );
    await pg.query(
      "INSERT INTO sessoes(id_utilizador,web_seen,web_left) VALUES($1,now(),$2)",
      [owner, i],
    );
    clients.push("__Host-vv_dashboard=" + raw);
  }
  for (const n of [10, 25]) {
    const times = await Promise.all(
      clients.slice(0, n).map(async (cookie, i) => {
        const start = performance.now();
        const snapshot = await (await api(state, cookie)).json();
        assert.equal(snapshot.left, i);
        const elapsed = performance.now() - start;
        assert.equal(
          (
            await api(preview, cookie, undefined, {
              "X-Session": snapshot.version,
            })
          ).status,
          204,
        );
        return elapsed;
      }),
    );
    console.log(
      n,
      "concurrent state requests, local p95 (ms)",
      Math.round(times.sort((a, b) => a - b)[Math.ceil(0.95 * n) - 1]),
    );
  }
} finally {
  server.closeAllConnections();
  server.close();
  await pg.close();
}
