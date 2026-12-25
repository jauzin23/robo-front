import { logger } from "./logger.js";

// A session row lock also fences late inserts (vv_late_event). The second
// statement gets a fresh READ COMMITTED snapshot after acquiring the lock.
export async function maintainSessions(
  db,
  { purge = false, closeStale = true } = {},
) {
  const client = await db.connect();
  const started = Date.now();
  try {
    await client.query("BEGIN");
    const lock = await client.query(
      "SELECT pg_try_advisory_xact_lock(290031) AS acquired",
    );
    if (!lock.rows[0].acquired) {
      await client.query("ROLLBACK");
      return { busy: true };
    }
    await client.query("SET LOCAL lock_timeout='1s'");
    await client.query("SET LOCAL statement_timeout='15s'");
    if (closeStale) {
      // Only lock stale candidates. Recheck activity after acquiring those locks.
      const stale = await client.query(`SELECT s.id FROM sessoes s
      JOIN vv_presence p ON p.id=s.id
      WHERE s.fim_em IS NULL AND p.last_seen < now()-interval '2 minutes'
      LIMIT 50 FOR UPDATE OF s SKIP LOCKED`);
      if (stale.rowCount)
        await client.query(
          `
      UPDATE sessoes s SET fim_em=p.last_seen FROM vv_presence p
      WHERE s.id=p.id AND s.id=ANY($1::uuid[]) AND p.fim_em IS NULL
      AND p.last_seen < now()-interval '2 minutes'`,
          [stale.rows.map((x) => x.id)],
        );
    }
    const batch =
      await client.query(`SELECT id FROM sessoes WHERE fim_em IS NOT NULL AND summary IS NULL
    ORDER BY fim_em LIMIT 25 FOR UPDATE SKIP LOCKED`);
    if (batch.rowCount)
      await client.query(
        "UPDATE sessoes SET summary=vv_snapshot(id) WHERE id=ANY($1::uuid[])",
        [batch.rows.map((r) => r.id)],
      );
    let deleted = 0;
    if (purge) {
      const { rows } = await client.query(`
    SELECT id,details_expired_at FROM sessoes s
    WHERE fim_em<=now()-interval '720 hours' AND summary IS NOT NULL AND summary->>'invalid'='0'
    AND NOT details_purged
    ORDER BY fim_em LIMIT 10 FOR UPDATE SKIP LOCKED`);
      for (const s of rows) {
        if (!s.details_expired_at) {
          const verified = await client.query(
            `UPDATE sessoes SET details_expired_at=now()
      WHERE id=$1 AND summary=vv_snapshot(id) RETURNING id`,
            [s.id],
          );
          if (!verified.rowCount)
            throw new Error("Session summary mismatch: " + s.id);
        }
        const result = await client.query(
          `DELETE FROM session_events WHERE id IN
     (SELECT id FROM session_events WHERE session_id=$1 LIMIT $2)`,
          [s.id, 1000 - deleted],
        );
        if (result.rowCount < 1000 - deleted)
          await client.query(
            "UPDATE sessoes SET details_purged=true WHERE id=$1",
            [s.id],
          );
        deleted += result.rowCount;
        if (deleted >= 1000) break;
      }
    }
    await client.query("COMMIT");
    const result = {
      summaries: batch.rowCount,
      deleted,
      ms: Date.now() - started,
    };
    if (deleted || batch.rowCount) logger.info(result, "Session maintenance");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export const maintenanceStatus = {
  enabled: false,
  lastRun: null,
  suspended: false,
  deleted: 0,
};
export function startSessionMaintenance(db) {
  let purge = process.env.SESSION_RETENTION_ENABLED === "true";
  maintenanceStatus.enabled = purge;
  async function tick() {
    try {
      const result = await maintainSessions(db, { purge });
      if (!result.busy) {
        maintenanceStatus.lastRun = new Date().toISOString();
        maintenanceStatus.deleted += result.deleted;
      }
    } catch (error) {
      maintenanceStatus.suspended = true;
      purge = false;
      logger.error(
        { err: error },
        "Session maintenance failed. Purging suspended until restart",
      );
    }
    setTimeout(tick, 60000).unref();
  }
  void tick();
}
