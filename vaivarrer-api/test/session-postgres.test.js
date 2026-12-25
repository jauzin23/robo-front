import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import express from "express";
import pg from "pg";
import { adminRoutes } from "../src/routes/admin.js";
import { adminPanel } from "../src/middleware/adminPanel.js";
import { clienteSessoesRoutes } from "../src/routes/cliente-sessoes.js";
import { modelsRoutes } from "../src/routes/models.js";
import { signAccessToken } from "../src/auth/jwt.js";
import { maintainSessions } from "../src/lib/sessionMaintenance.js";

const connectionString = process.env.VV_TEST_DATABASE_URL;
test(
  "PostgreSQL: timeline, reporting, load and 30-day retention",
  { skip: !connectionString },
  async (t) => {
    const schema = "vv_test_" + randomUUID().replaceAll("-", "");
    const db = new pg.Pool({
      connectionString,
      options: "-c search_path=" + schema,
    });
    await db.query("CREATE SCHEMA " + schema);
    t.after(async () => {
      await db.query("DROP SCHEMA " + schema + " CASCADE");
      await db.end();
    });
    for (const file of [
      "init",
      "dashboard",
      "diagnostics",
      "session_summaries",
      "session_summaries",
    ]) {
      await db.query(
        await readFile(
          new URL("../../docker/" + file + ".sql", import.meta.url),
          "utf8",
        ),
      );
    }
    await db.query(`INSERT INTO usuarios(id,chave,nome_utilizador) SELECT i::text,'test'||i,'Pessoa '||i FROM generate_series(1,30) i;
 INSERT INTO sessoes(id_utilizador,inicio_em,fim_em) SELECT (i%30+1)::text,now()-interval '1 day',now()-interval '1 hour' FROM generate_series(1,300) i;`);
    Object.assign(process.env, {
      JWT_SECRET: randomUUID(),
      REFRESH_SECRET: randomUUID(),
      DATABASE_URL: connectionString,
    });
    const app = express(),
      key = randomUUID();
    app.set("trust proxy", "loopback");
    app.use(express.json());
    app.use("/admin", adminPanel(key), adminRoutes({ db }));
    app.use("/cliente", clienteSessoesRoutes({ db }));
    app.use("/models", modelsRoutes({ db }));
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = "http://127.0.0.1:" + server.address().port;
    const stop = new AbortController();
    t.after(() => {
      stop.abort();
      server.closeAllConnections();
      server.close();
    });
    async function request(path, headers = {}, data) {
      const response = await fetch(base + path, {
        headers: { "Content-Type": "application/json", ...headers },
        method: data ? "POST" : "GET",
        body: JSON.stringify(data),
        signal: AbortSignal.timeout(15000),
      });
      const body = await response.json();
      assert.ok(response.ok, path + " " + response.status + " " + body.error);
      return body;
    }
    const admin = {
      Authorization:
        "Bearer " + (await request("/admin/login", {}, { key })).token,
    };
    const clients = await Promise.all(
      Array.from({ length: 30 }, async (_, i) => {
        const headers = {
          Authorization:
            "Bearer " +
            signAccessToken({ sub: String(i + 1), role: "cliente" }),
          "X-Forwarded-For": "192.0.2." + (i + 1),
        };
        const { id } = await request("/cliente/iniciar", headers, {
          hwid: "test",
        });
        return { headers, id };
      }),
    );
    const id = clients[0].id;
    const path = "/admin/sessoes/" + id;
    await db.query(
      `INSERT INTO session_events(session_id,tipo,ts,received_at,meta)
 SELECT $1,'ACTIONS_UPDATE',now()-interval '12 hours'+i*interval '1 second',
 now()-interval '1 hour',jsonb_build_object('remaining',30000-i) FROM generate_series(1,25000) i`,
      [id],
    );
    await db.query(
      `INSERT INTO session_events(session_id,tipo,ts,meta)
 SELECT id,'ACTIONS_UPDATE',inicio_em+i*interval '1 second',jsonb_build_object('remaining',30000-i)
 FROM sessoes,generate_series(1,100) i WHERE id<>$1`,
      [id],
    );
    await db.query("ANALYZE session_events");
    await db.query("ANALYZE sessoes");
    for (let i = 0; i < 12; i++)
      await maintainSessions(db, { closeStale: false });
    assert.ok((await request("/admin/system", admin)).bytes > 0);
    const summary = await request(path + "/summary", admin);
    assert.equal(summary.acoes_recolhidas, 24999);
    const first = await request(path + "/timeline", admin);
    assert.equal(first.events.length, 50);
    const second = await request(
      path +
        "/timeline?before=" +
        encodeURIComponent(first.events.at(-1).cursor),
      admin,
    );
    assert.equal(
      new Set([...first.events, ...second.events].map((e) => e.id)).size,
      100,
    );
    await request("/cliente/" + id + "/events", clients[0].headers, {
      tipo: "ERROR",
      meta: { message: "teste tardio" },
      ts: "2020-01-01T00:00:00Z",
    });
    const delta = await request(
      path + "/timeline?after=" + encodeURIComponent(first.events[0].cursor),
      admin,
    );
    assert.equal(delta.events.length, 1);
    assert.equal(
      (await request(path + "/timeline?category=errors&q=tardio", admin)).events
        .length,
      1,
    );
    assert.equal(
      (await fetch(base + path + "/timeline?after=no", { headers: admin }))
        .status,
      400,
    );
    assert.equal((await fetch(base + path + "/summary")).status, 401);
    assert.equal(
      (await request("/admin/stats/analytics", admin)).days.reduce(
        (a, d) => a + d.total,
        0,
      ),
      330,
    );
    const connect = async (c) => {
      const r = await fetch(base + "/cliente/" + c.id + "/commands", {
        headers: c.headers,
        signal: stop.signal,
      });
      assert.equal(r.status, 200);
      const reader = r.body.getReader();
      assert.match(
        new TextDecoder().decode((await reader.read()).value),
        /CONNECTED/,
      );
      return reader;
    };
    if (process.env.VV_LOAD === "1") {
      for (const n of [0, 20, 30]) {
        const group = clients.slice(0, n);
        const streams = await Promise.all(group.map(connect));
        const times = new Map();
        const cpu = process.cpuUsage(),
          started = performance.now();
        for (let i = 0; i < 20; i++) {
          const tick = performance.now();
          const workload = group.map(async (c) => {
            if (i % 15 === 0)
              await request("/models/1/heartbeat", c.headers, { hwid: "test" });
            if (i % 5 === 0)
              await request("/cliente/" + c.id + "/events", c.headers, {
                tipo: "TARGET_LOCKED",
                meta: { confidence: 0.93 },
              });
          });
          await Promise.all([
            ...workload,
            ...[
              "/admin/stats/dashboard",
              "/admin/sessoes",
              path + "/summary",
              path + "/timeline",
            ].map(async (url) => {
              const start = performance.now();
              const result = await request(url, admin);
              const sample = times.get(url) ?? [];
              sample.push(performance.now() - start);
              times.set(url, sample);
              assert.ok(result);
            }),
          ]);
          await delay(Math.max(0, 1000 - (performance.now() - tick)));
        }
        const used = process.cpuUsage(cpu);
        t.diagnostic(
          JSON.stringify({
            clients: n,
            seconds: (performance.now() - started) / 1000,
            nodeCpuMs: (used.user + used.system) / 1000,
            rssMB: Math.round(process.memoryUsage().rss / 1048576),
            p95ms: Object.fromEntries(
              [...times].map(([k, v]) => [
                k,
                Math.ceil(v.sort((a, b) => a - b)[18]),
              ]),
            ),
          }),
        );
        await Promise.all(streams.map((s) => s.cancel()));
      }
    }
    const stream = await connect(clients[0]);
    const response = await request(path + "/parar", admin, {
      execute_action: false,
    });
    assert.equal(response.dispatched_realtime, true);
    assert.match(
      new TextDecoder().decode((await stream.read()).value),
      /ADMIN_STOP/,
    );
    await stream.cancel();
    await db.query(
      "UPDATE sessoes SET inicio_em=now()-interval '32 days',fim_em=now()-interval '31 days' WHERE id=$1",
      [id],
    );
    await db.query(
      "UPDATE sessoes SET inicio_em=now()-interval '32 days' WHERE id=$1",
      [clients[1].id],
    );
    const recent = (
      await db.query(
        "SELECT id FROM sessoes WHERE fim_em IS NOT NULL AND id<>$1 LIMIT 1",
        [id],
      )
    ).rows[0].id;
    await db.query(
      "UPDATE sessoes SET inicio_em=now()-interval '31 days',fim_em=now()-interval '719 hours' WHERE id=$1",
      [recent],
    );
    await db.query(
      "INSERT INTO session_events(session_id,tipo,meta) VALUES($1,'ERROR','{}')",
      [recent],
    );
    assert.equal(
      (await db.query("SELECT summary FROM sessoes WHERE id=$1", [recent]))
        .rows[0].summary,
      null,
    );
    const totals = () =>
      db.query(
        "SELECT id_utilizador,date_trunc('hour',inicio_em) AS h,sum(acoes_recolhidas),sum(duracao_segundos) FROM vv_sessions WHERE fim_em IS NOT NULL GROUP BY 1,2 ORDER BY 1,2",
      );
    const before = await totals();
    await maintainSessions(db, { closeStale: false });
    assert.equal((await request(path + "/summary", admin)).erros, 1);
    await db.query(
      "UPDATE sessoes SET summary=summary||'{\"actions\":1}' WHERE id=$1",
      [id],
    );
    await assert.rejects(
      maintainSessions(db, { purge: true, closeStale: false }),
      /mismatch/,
    );
    await db.query("UPDATE sessoes SET summary=vv_snapshot(id) WHERE id=$1", [
      id,
    ]);
    assert.equal(
      (await maintainSessions(db, { purge: true, closeStale: false })).deleted,
      1000,
    );
    for (let i = 0; i < 26; i++)
      await maintainSessions(db, { purge: true, closeStale: false });
    assert.deepEqual((await totals()).rows, before.rows);
    assert.equal((await request(path + "/timeline", admin)).events.length, 0);
    assert.equal(
      (
        await request(
          "/admin/sessoes/" + recent + "/timeline?category=errors",
          admin,
        )
      ).events.length,
      1,
    );
    await db.query(
      "UPDATE sessoes SET inicio_em=now()-interval '3 minutes' WHERE id=$1",
      [clients[2].id],
    );
    await maintainSessions(db);
    assert.equal(
      (
        await db.query("SELECT fim_em FROM sessoes WHERE id=$1", [
          clients[2].id,
        ])
      ).rows[0].fim_em,
      null,
    );
    const archived = await request(path + "/summary", admin);
    assert.equal(archived.acoes_recolhidas, 24999);
    assert.ok(archived.details_expired_at);
    assert.equal(archived.erros, 1);
    assert.equal(
      (await request("/cliente/", clients[0].headers)).rows.find(
        (s) => s.id === id,
      ).acoes_recolhidas,
      24999,
    );
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::int n FROM sessoes WHERE details_expired_at IS NOT NULL",
        )
      ).rows[0].n,
      1,
    );
  },
);
