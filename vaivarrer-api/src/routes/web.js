import express from "express";
import cookieParser from "cookie-parser";
import { createHash, randomBytes } from "node:crypto";
import { rateLimit } from "express-rate-limit";
import { requireRole } from "../middleware/auth.js";
import { requireActiveLicense } from "../middleware/requireLicense.js";

const name = "__Host-vv_dashboard";
const options = { secure: true, httpOnly: true, sameSite: "strict", path: "/" };
const digest = (v) => createHash("sha256").update(v).digest("hex");
const valid =
  "role='cliente' AND NOT bloqueado AND (chave_expira_em IS NULL OR chave_expira_em>now())";
const limit = (n, keyGenerator) =>
  rateLimit({
    windowMs: 60000,
    limit: n,
    keyGenerator,
    standardHeaders: "draft-7",
    legacyHeaders: false,
  });
const account = (req) => req.owner;
const desktop = (req) => req.auth.sub;
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

export function mountDashboard(
  app,
  db,
  origin = process.env.DASHBOARD_ORIGIN,
  images = process.env.DASHBOARD_IMAGES === "true",
) {
  if (
    !origin ||
    !origin.startsWith("https://") ||
    new URL(origin).origin !== origin
  )
    return;
  const web = express.Router(),
    leases = new Map(),
    busy = new Set();
  const alive = (entry) => entry && entry.until > Date.now();
  function prune() {
    for (const [id, item] of leases) {
      for (const [token, until] of item.viewers)
        if (until <= Date.now()) item.viewers.delete(token);
      if (!item.viewers.size) leases.delete(id);
      else if (item.frame && !alive(item.frame)) delete item.frame;
    }
  }
  setInterval(prune, 1000).unref();
  web.use((req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    if (
      (req.method !== "GET" && req.get("origin") !== origin) ||
      (req.get("sec-fetch-site") && req.get("sec-fetch-site") !== "same-origin")
    )
      return res.sendStatus(403);
    next();
  }, cookieParser());
  web.post(
    "/web/login",
    limit(5),
    express.json({ limit: "1kb" }),
    limit(10, (req) =>
      digest(
        String(
          typeof req.body?.chave === "string" ? req.body.chave.trim() : "",
        ),
      ),
    ),
    async (req, res) => {
      const key = req.body?.chave;
      if (typeof key !== "string" || !key.trim() || key.length > 256)
        return res.sendStatus(400);
      const token = randomBytes(32).toString("hex");
      const result = await db.query(
        `INSERT INTO dashboard_tokens(owner_id,digest)
 SELECT id,$2 FROM usuarios WHERE chave=$1 AND ${valid} FOR UPDATE RETURNING owner_id`,
        [key.trim(), digest(token)],
      );
      if (!result.rowCount) return res.sendStatus(401);
      await db.query("DELETE FROM dashboard_tokens WHERE expires_at<=now()");
      res.cookie(name, token, { ...options, maxAge: 21600000 }).sendStatus(204);
    },
  );
  web.post("/web/logout", limit(30), async (req, res) => {
    const token = digest(req.cookies[name] || "");
    await db.query("DELETE FROM dashboard_tokens WHERE digest=$1", [token]);
    for (const item of leases.values()) item.viewers.delete(token);
    prune();
    res.clearCookie(name, options).sendStatus(204);
  });
  web.use("/me", limit(300), async (req, res, next) => {
    const token = req.cookies[name];
    if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token))
      return res.sendStatus(401);
    req.token = digest(token);
    const { rows } = await db.query(
      `SELECT owner_id, expires_at FROM dashboard_tokens JOIN usuarios ON usuarios.id=owner_id WHERE digest=$1 AND expires_at>now() AND ${valid}`,
      [req.token],
    );
    if (!rows.length) return res.sendStatus(401);
    req.owner = rows[0].owner_id;
    req.expires = +rows[0].expires_at;
    next();
  });
  async function current(owner) {
    const { rows } = await db.query(
      `SELECT id,inicio_em,servidor,web_total,web_left,web_paused,web_ms,web_seen,
 web_seen>now()-interval '15 seconds' AS fresh,now() AS clock FROM sessoes WHERE id_utilizador=$1 AND fim_em IS NULL ORDER BY inicio_em DESC LIMIT 1`,
      [owner],
    );
    return rows[0];
  }
  web.get("/me/session", limit(30, account), async (req, res) => {
    const s = await current(req.owner);
    const remainingMs = Math.max(0, req.expires - Date.now());
    if (!s)
      return res.json({ state: "idle", expires: req.expires, remainingMs });
    // Older clients only publish change events. Never infer a live image from them.
    const hasPresence = Boolean(s.web_seen);
    if (!hasPresence) {
      const { rows } = await db.query(
        `SELECT ts, meta->>'remaining' AS remaining,
        MAX((meta->>'remaining')::int) OVER () AS total FROM session_events
        WHERE session_id=$1 AND tipo='ACTIONS_UPDATE' AND meta->>'remaining' ~ '^[0-9]{1,6}$'
        ORDER BY ts DESC LIMIT 1`,
        [s.id],
      );
      if (rows.length) {
        s.web_left = Number(rows[0].remaining);
        s.web_total = rows[0].total;
        s.web_seen = rows[0].ts;
        s.web_ms = Math.max(0, s.web_seen - s.inicio_em);
      }
    }
    const state = !s.web_seen
      ? "waiting"
      : !s.fresh
        ? "offline"
        : s.web_paused
          ? "paused"
          : "running";
    res.json({
      state,
      remainingMs,
      version: digest(s.id),
      server: s.servidor?.slice(0, 70),
      total: s.web_total,
      left: s.web_left,
      ms:
        Number(s.web_ms) +
        (state === "running" ? Math.max(0, s.clock - s.web_seen) : 0),
      seen: s.web_seen,
      clock: s.clock,
      expires: req.expires,
      images: images && state === "running",
      previewReason: !hasPresence ? "no_presence"
        : state === "offline" ? "stale"
        : state === "paused" ? "paused"
        : !images ? "disabled"
        : alive(leases.get(s.id)?.frame) ? "available" : "awaiting_frame",
    });
  });
  web.get("/me/preview", limit(75, account), async (req, res) => {
    if (!images) return res.sendStatus(204);
    const s = await current(req.owner);
    if (!s?.fresh || s.web_paused || req.get("X-Session") !== digest(s.id))
      return res.sendStatus(204);
    prune();
    const item = leases.get(s.id) ?? { viewers: new Map() };
    if (!leases.has(s.id) && leases.size >= 64)
      return res.set("Retry-After", "6").sendStatus(429);
    if (!item.viewers.has(req.token) && item.viewers.size >= 2)
      return res.set("Retry-After", "6").sendStatus(429);
    item.viewers.set(req.token, Math.min(req.expires, Date.now() + 6000));
    leases.set(s.id, item);
    if (!alive(item.frame)) return res.sendStatus(204);
    res
      .set({
        "X-Remaining-Ms": String(item.frame.until - Date.now()),
        "X-Content-Type-Options": "nosniff",
      })
      .type("jpeg")
      .send(item.frame.data);
  });
  web.use((_req, res) => res.sendStatus(404));
  const safeError = (err, _req, res, _next) =>
    res.sendStatus([400, 413, 415].includes(err.status) ? err.status : 500);
  web.use(safeError);
  app.use("/api", web);

  const path = "/cliente/sessoes/:id";
  const auth = [
    requireRole("cliente"),
    (req, res, next) =>
      uuid.test(req.params.id) ? next() : res.sendStatus(400),
  ];
  app.post(
    path + "/presenca",
    ...auth,
    limit(20, desktop),
    requireActiveLicense({ db }),
    express.json({ limit: "1kb" }),
    async (req, res) => {
      const { seq, paused, ms, left, total } = req.body ?? {};
      const count = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 1000000;
      if (
        !Number.isSafeInteger(seq) ||
        seq < 0 ||
        typeof paused !== "boolean" ||
        !Number.isSafeInteger(ms) ||
        ms < 0 ||
        !(
          (left === null && total === null) ||
          (count(left) && count(total) && left <= total)
        )
      )
        return res.sendStatus(400);
      const id = req.params.id;
      const result = await db.query(
        `UPDATE sessoes SET web_seen=now(),web_seq=$3,web_paused=$4,web_ms=$5,web_left=$6,web_total=$7
 WHERE id=$1 AND id_utilizador=$2 AND fim_em IS NULL AND web_seq<$3 AND web_ms<=$5`,
        [id, req.auth.sub, seq, paused, ms, left, total],
      );
      if (!result.rowCount) return res.sendStatus(409);
      if (paused) leases.delete(id);
      prune();
      res.json({
        previewForMs: Math.max(
          0,
          ...Array.from(
            leases.get(id)?.viewers.values() ?? [],
            (v) => v - Date.now(),
          ),
        ),
      });
    },
  );
  app.put(
    path + "/preview",
    ...auth,
    limit(30, desktop),
    requireActiveLicense({ db }),
    express.raw({ type: "image/jpeg", limit: "100kb" }),
    async (req, res) => {
      const id = req.params.id;
      prune();
      const item = leases.get(id);
      if (
        !images ||
        !item ||
        busy.has(id) ||
        busy.size >= 10 ||
        !Buffer.isBuffer(req.body)
      )
        return res.sendStatus(409);
      const seq = Number(req.get("X-Frame"));
      if (
        !req.get("X-Frame") ||
        !Number.isSafeInteger(seq) ||
        seq < 0 ||
        seq <= (item.seq ?? -1)
      )
        return res.sendStatus(400);
      busy.add(id);
      try {
        const s = await current(req.auth.sub);
        if (s?.id !== id || !s.fresh || s.web_paused)
          return res.sendStatus(403);
        if (req.body[0] !== 0xff || req.body[1] !== 0xd8)
          return res.sendStatus(415);
        const { default: sharp } = await import("sharp");
        const image = sharp(req.body, {
          limitInputPixels: 640 * 360,
          failOn: "warning",
        });
        const meta = await image.metadata();
        if (meta.format !== "jpeg" || meta.width > 640 || meta.height > 360)
          return res.sendStatus(415);
        const data = await image.jpeg({ quality: 75 }).toBuffer();
        if (data.length > 102400 || leases.get(id) !== item)
          return res.sendStatus(409);
        item.frame = { data, until: Date.now() + 6000 };
        item.seq = seq;
        res.sendStatus(204);
      } catch {
        res.sendStatus(422);
      } finally {
        busy.delete(id);
      }
    },
  );
  app.use(
    ["/cliente/sessoes/:id/presenca", "/cliente/sessoes/:id/preview"],
    safeError,
  );
}
