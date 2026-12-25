import { maintenanceStatus } from "../lib/sessionMaintenance.js";
import { sessionReads } from "./sessionReads.js";
import { analytics } from "./analytics.js";
import { Router } from "express";
import { adminServers } from "./adminServers.js";
import { adminLicenses } from "./adminLicenses.js";
import { adminSessions } from "./adminSessions.js";
export function adminRoutes({ db }) {
  const router = Router();
  router.use(sessionReads(db));
  router.get("/system", async (_req, res) => {
    const start = performance.now();
    const client = await db.connect();
    const acquired = performance.now();
    try {
      const { rows } = await client.query(
        "SELECT pg_database_size(current_database())::float8 bytes,pg_total_relation_size('session_events')::float8 events",
      );
      res.json({
        ...rows[0],
        waitMs: Math.round(acquired - start),
        sqlMs: Math.round(performance.now() - acquired),
        connections: db.totalCount,
        waiting: db.waitingCount,
        rss: process.memoryUsage().rss,
        maintenance: maintenanceStatus,
      });
    } finally {
      client.release();
    }
  });
  router.get("/stats/analytics", async (req, res) =>
    res.json(await analytics(db, req.query.period)),
  );

  // ══════════════════════════════════════════════════════════════════════════
  // DASHBOARD & ESTATÍSTICAS UNIFICADAS
  // ══════════════════════════════════════════════════════════════════════════

  // GET /admin/stats/dashboard - Resumo global unificado do painel de administração
  router.get("/stats/dashboard", async (req, res) => {
    try {
      const [licRes, srvRes, sessRes] = await Promise.all([
        db.query(`
          SELECT
            COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE chave_tipo = 'vitalicio' OR (chave_expira_em IS NOT NULL AND chave_expira_em > now()))::int AS ativas,
            count(*) filter(where chave_tipo<>'vitalicio' and chave_expira_em between now() and now()+interval '7 days')::int AS expiram
          FROM usuarios
        `),
        db.query(`
          SELECT
            (SELECT COUNT(*)::int FROM gta_servers) AS servidores_total,
            (SELECT COUNT(*)::int FROM server_bots) AS modelos_total
        `),
        db.query(`
          WITH metrics AS MATERIALIZED (
            SELECT inicio_em,fim_em,estado,acoes_recolhidas FROM vv_sessions
          )
          SELECT count(*) FILTER(WHERE estado='ativa')::int AS sessoes_ativas,
          coalesce(sum(extract(epoch from coalesce(fim_em,now())-inicio_em)::int),0)::float8 AS tempo_total_segundos,
            coalesce(sum(acoes_recolhidas),0)::float8 AS cocos_totais,
            coalesce(sum(acoes_recolhidas) FILTER(WHERE inicio_em >= now()-interval '7 days'),0)::float8 AS cocos_semana,
            coalesce(round(avg(acoes_recolhidas),1),0) AS media_cocos_per_sessao
          FROM metrics
        `),
      ]);

      const lic = licRes.rows[0] || { total: 0, ativas: 0 };
      const srv = srvRes.rows[0] || { servidores_total: 0, modelos_total: 0 };
      const sess = sessRes.rows[0] || {
        sessoes_total: 0,
        sessoes_ativas: 0,
        tempo_total_segundos: 0,
      };
      const cocos = sessRes.rows[0] || {
        cocos_totais: 0,
        cocos_semana: 0,
        media_cocos_per_sessao: 0,
      };

      return res.json({
        licencasExpiram: lic.expiram,
        licencasTotal: lic.total ?? 0,
        licencasAtivas: lic.ativas ?? 0,
        sessoesAtivas: sess.sessoes_ativas ?? 0,
        servidoresTotal: srv.servidores_total ?? 0,
        modelosTotal: srv.modelos_total ?? 0,
        cocosTotais: cocos.cocos_totais ?? 0,
        cocosSemana: cocos.cocos_semana ?? 0,
        mediaCocosPerSessao: Number(cocos.media_cocos_per_sessao ?? 0),
        tempoTotalSegundos: sess.tempo_total_segundos ?? 0,
      });
    } catch (err) {
      console.error("Erro ao obter estatísticas unificadas do painel:", err);
      return res
        .status(500)
        .json({ error: "Erro interno ao carregar estatísticas do painel" });
    }
  });

  // ══════════════════════════════════════════════════════════════════════════
  // ══════════════════════════════════════════════════════════════════════════
  adminServers(router, db);
  adminLicenses(router, db);
  adminSessions(router, db);
  // ══════════════════════════════════════════════════════════════════════════
  // AUDITORIA
  // ══════════════════════════════════════════════════════════════════════════

  router.get("/auditoria", async (req, res) => {
    const { limit = 50, offset = 0 } = req.query;
    const lim = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200);
    const off = Math.max(parseInt(offset, 10) || 0, 0);

    const r = await db.query(
      `SELECT la.id, la.acao, la.detalhes, la.criado_em,
              la.id_utilizador_afetado, la.id_administrador,
              COUNT(*) OVER() AS total
       FROM logs_auditoria la
       ORDER BY la.criado_em DESC
       LIMIT $1 OFFSET $2`,
      [lim, off],
    );

    const total = r.rows.length > 0 ? parseInt(r.rows[0].total, 10) : 0;
    return res.json({
      rows: r.rows.map(({ total: _t, ...rest }) => rest),
      total,
    });
  });

  return router;
}
