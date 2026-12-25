import { Router } from "express";

export async function readSummary(db, id) {
  const result = await db.query(
    `SELECT s.*,u.nome_utilizador,u.id utilizador_id FROM vv_sessions s
 JOIN usuarios u ON u.id=s.id_utilizador WHERE s.id=$1`,
    [id],
  );
  return result.rows[0];
}

const categories = {
  actions: "tipo ~ 'ACTION|COCO|GOAL'",
  targets: "tipo ~ 'TARGET|SWEEP'",
  errors: "tipo ~ 'ERROR|CRASH|FATAL|TIMEOUT|BOT_UNSTICK'",
  all: "true",
};

function parseCursor(value) {
  if (typeof value !== "string" || value.length > 120) return null;
  const [time, id, ...extra] = value.split("|");
  if (
    extra.length ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(time) ||
    !Number.isFinite(Date.parse(time)) ||
    !uuid.test(id)
  )
    return null;
  return [time, id];
}
const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;

export function sessionReads(db) {
  const router = Router();
  router.get("/sessoes/:id/summary", async (req, res) => {
    if (!uuid.test(req.params.id))
      return res.status(400).json({ error: "Identificador inválido" });
    const sessao = await readSummary(db, req.params.id);
    if (!sessao)
      return res.status(404).json({ error: "Sessão não encontrada" });
    res.json(sessao);
  });
  router.get("/sessoes/:id/timeline", async (req, res) => {
    const { before, after, q = "", category = "all" } = req.query;
    const forward = after !== undefined;
    const cursor = parseCursor(after ?? before);
    if (
      !uuid.test(req.params.id) ||
      typeof q !== "string" ||
      q.length > 160 ||
      typeof category !== "string" ||
      !Object.hasOwn(categories, category) ||
      (before !== undefined && forward) ||
      ((forward || before !== undefined) && !cursor)
    )
      return res.status(400).json({ error: "Filtro ou cursor inválido" });
    const args = [req.params.id];
    const where = [
      "session_id=$1",
      "EXISTS(SELECT FROM sessoes WHERE id=$1 AND details_expired_at IS NULL)",
      categories[category],
    ];
    if (cursor) {
      args.push(...cursor);
      where.push(
        `(coalesce(received_at,ts),id) ${forward ? ">" : "<"} ($2::timestamptz,$3::uuid)`,
      );
    }
    if (q.trim()) {
      const n = args.push(q.trim().toLowerCase());
      where.push(
        `(strpos(lower(tipo),$${n})>0 OR strpos(lower(meta::text),$${n})>0)`,
      );
    }
    // Preserve PostgreSQL microseconds. JS Date would round different events to the same millisecond.
    const order = forward ? "ASC" : "DESC";
    const { rows } = await db.query(
      `SELECT id,session_id,tipo,ts,meta,received_at,source,client_seq,
    to_char(coalesce(received_at,ts) AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')||'|'||id AS cursor
    FROM session_events WHERE ${where.join(" AND ")}
    ORDER BY coalesce(received_at,ts) ${order},id ${order} LIMIT 51`,
      args,
    );
    const events = rows.slice(0, 50);
    res.json({
      events: forward ? events.reverse() : events,
      has_more: rows.length > 50,
    });
  });
  return router;
}
