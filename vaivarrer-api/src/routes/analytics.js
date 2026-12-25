export async function analytics(db, period) {
  const hours = period === "24h" ? 24 : period === "30d" ? 720 : 168;
  const { rows } = await db.query(
    `
 WITH period AS MATERIALIZED (
 SELECT s.id_utilizador, s.inicio_em AT TIME ZONE 'UTC' started,
 s.acoes_recolhidas actions,s.duracao_segundos duration,s.tem_erro failed,s.estado='ativa' active
 FROM vv_sessions s WHERE inicio_em BETWEEN now()-make_interval(hours=>$1) AND now()+interval '5 minutes'
 )
 SELECT to_char(started,'YYYY-MM-DD') AS date,extract(hour from started)::int AS hour,
 id_utilizador AS "userId",max(u.nome_utilizador) AS username,
 count(*)::int AS total,sum(actions)::float8 AS cocos,sum(duration)::float8 AS "totalDuration",
 count(*) filter(where failed)::int AS falhadas,
 count(*) filter(where active AND NOT failed)::int AS ativas,
 count(*) filter(where NOT active AND NOT failed)::int AS concluidas
 FROM period JOIN usuarios u ON u.id=id_utilizador
 GROUP BY GROUPING SETS ((to_char(started,'YYYY-MM-DD')),(extract(hour from started)),(id_utilizador))
 ORDER BY date, hour, cocos DESC,total DESC`,
    [hours],
  );
  const days = rows
    .filter((r) => r.date)
    .map(({ date, total, cocos, ativas, concluidas, falhadas }) => ({
      date,
      total,
      cocos,
      ativas,
      concluidas,
      falhadas,
      sessoes: total,
    }));
  const hourly = Array.from({ length: 24 }, (_, i) => {
    const h = rows.find((r) => r.hour === i);
    return {
      hour: String(i).padStart(2, "0") + "h",
      count: h?.total ?? 0,
      cocos: h?.cocos ?? 0,
    };
  });
  const users = rows
    .filter((r) => r.userId != null)
    .slice(0, 10)
    .map(({ userId, username, cocos, total, totalDuration }) => ({
      userId,
      username: username || userId,
      cocos,
      sessionCount: total,
      totalDuration,
      avgCocos: Math.round((cocos / total) * 10) / 10,
    }));
  return { days, hourly, users };
}
