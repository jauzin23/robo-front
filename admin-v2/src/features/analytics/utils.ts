import type { Sessao } from "../../api";

export interface CocosDayPoint {
  date: string;
  cocos: number;
  sessoes: number;
}

export interface HourlyDistributionPoint {
  hour: string;
  count: number;
  cocos: number;
}

export interface TopUser {
  userId: string;
  username: string;
  cocos: number;
  sessionCount: number;
  avgCocos: number;
  totalDuration: number;
}

export interface SessaoStatusPoint {
  date: string;
  concluidas: number;
  ativas: number;
  falhadas: number;
  total: number;
}

export interface AnalyticsKPIs {
  totalCocos: number;
  cocosNoPeriodo: number;
  mediaPorSessao: number;
  taxaSucesso: number;
}

/**
 * Normaliza uma data de início de sessão para a chave "YYYY-MM-DD".
 */
export function getDateKey(dateStr: string): string {
  if (!dateStr) return "";
  if (/^\d{4}-\d{2}-\d{2}/.test(dateStr)) {
    return dateStr.slice(0, 10);
  }
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

/**
 * Extrai a hora (0-23) de uma string de data de forma determinística.
 * Dá prioridade à hora explícita no ISO/timestamp para consistência em testes e timezones.
 */
export function getHourFromDateString(dateStr: string): number {
  if (!dateStr) return -1;
  const match = dateStr.match(/(?:T|\s)(\d{2}):/);
  if (match) {
    const h = parseInt(match[1], 10);
    if (h >= 0 && h < 24) return h;
  }
  const d = new Date(dateStr);
  if (!isNaN(d.getTime())) {
    return d.getHours();
  }
  return -1;
}

/**
 * Agrupa as sessões por dia, calculando o total de cócós recolhidos e o número de sessões.
 * Retorna array ordenado cronologicamente por data ("YYYY-MM-DD").
 */
export function aggregateCocosByDay(sessions: Sessao[]): CocosDayPoint[] {
  const map = new Map<string, { cocos: number; sessoes: number }>();

  for (const sess of sessions || []) {
    if (!sess.inicio_em) continue;
    const dateKey = getDateKey(sess.inicio_em);
    if (!dateKey) continue;

    const current = map.get(dateKey) || { cocos: 0, sessoes: 0 };
    current.cocos += Number(sess.acoes_recolhidas) || 0;
    current.sessoes += 1;
    map.set(dateKey, current);
  }

  return Array.from(map.entries())
    .map(([date, data]) => ({
      date,
      cocos: data.cocos,
      sessoes: data.sessoes,
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Agrupa as sessões pelas 24 horas do dia (00h a 23h), identificando picos de atividade
 * e volume de cócós recolhidos por horário.
 */
export function aggregateHourlyDistribution(
  sessions: Sessao[],
): HourlyDistributionPoint[] {
  const hours: HourlyDistributionPoint[] = Array.from(
    { length: 24 },
    (_, i) => ({
      hour: `${String(i).padStart(2, "0")}h`,
      count: 0,
      cocos: 0,
    }),
  );

  for (const sess of sessions || []) {
    if (!sess.inicio_em) continue;
    const hour = getHourFromDateString(sess.inicio_em);
    if (hour >= 0 && hour < 24) {
      hours[hour].count += 1;
      hours[hour].cocos += Number(sess.acoes_recolhidas) || 0;
    }
  }

  return hours;
}

/**
 * Calcula o ranking/leaderboard dos utilizadores com mais cócós recolhidos.
 * Agrupa por utilizador_id (ou nome_utilizador), computando volume total, sessões,
 * média por sessão e tempo total de execução.
 */
export function calculateTopUsers(sessions: Sessao[]): TopUser[] {
  const map = new Map<
    string,
    {
      username: string;
      cocos: number;
      sessionCount: number;
      totalDuration: number;
    }
  >();

  for (const sess of sessions || []) {
    const userId = sess.utilizador_id || sess.nome_utilizador || "desconhecido";
    const username =
      sess.nome_utilizador || sess.utilizador_id || "Desconhecido";

    const current = map.get(userId) || {
      username,
      cocos: 0,
      sessionCount: 0,
      totalDuration: 0,
    };

    if (
      sess.nome_utilizador &&
      (current.username === "Desconhecido" || !current.username)
    ) {
      current.username = sess.nome_utilizador;
    }

    current.cocos += Number(sess.acoes_recolhidas) || 0;
    current.sessionCount += 1;
    current.totalDuration += Number(sess.duracao_segundos) || 0;

    map.set(userId, current);
  }

  const users: TopUser[] = Array.from(map.entries()).map(([userId, data]) => ({
    userId,
    username: data.username,
    cocos: data.cocos,
    sessionCount: data.sessionCount,
    avgCocos:
      data.sessionCount > 0
        ? Math.round((data.cocos / data.sessionCount) * 10) / 10
        : 0,
    totalDuration: data.totalDuration,
  }));

  return users.sort((a, b) => {
    if (b.cocos !== a.cocos) {
      return b.cocos - a.cocos;
    }
    return b.sessionCount - a.sessionCount;
  });
}

/**
 * Agrupa o estado das sessões por dia (concluídas, ativas e falhadas com erro).
 */
export function aggregateSessoesByDay(sessions: Sessao[]): SessaoStatusPoint[] {
  const map = new Map<
    string,
    { concluidas: number; ativas: number; falhadas: number; total: number }
  >();

  for (const sess of sessions || []) {
    if (!sess.inicio_em) continue;
    const dateKey = getDateKey(sess.inicio_em);
    if (!dateKey) continue;

    const current = map.get(dateKey) || {
      concluidas: 0,
      ativas: 0,
      falhadas: 0,
      total: 0,
    };
    current.total += 1;

    if (sess.tem_erro || sess.estado === "falhada" || sess.estado === "erro") {
      current.falhadas += 1;
    } else if (sess.estado === "ativa") {
      current.ativas += 1;
    } else {
      current.concluidas += 1;
    }
    map.set(dateKey, current);
  }

  return Array.from(map.entries())
    .map(([date, data]) => ({
      date,
      concluidas: data.concluidas,
      ativas: data.ativas,
      falhadas: data.falhadas,
      total: data.total,
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Filtra as sessões pelo período selecionado ("24h" / "24 Horas", "7d" / "7 Dias", "30d" / "30 Dias").
 * Permite especificar uma data de referência (útil em testes e auditoria temporal).
 */
export function filterSessionsByPeriod(
  sessions: Sessao[],
  period: string,
  referenceDate?: Date | string,
): Sessao[] {
  const ref = referenceDate ? new Date(referenceDate) : new Date();
  const refTime = isNaN(ref.getTime()) ? Date.now() : ref.getTime();

  let maxAgeMs = 24 * 60 * 60 * 1000;
  const normalized = period.toLowerCase().trim();

  if (normalized.includes("30") || normalized === "30d") {
    maxAgeMs = 30 * 24 * 60 * 60 * 1000;
  } else if (normalized.includes("7") || normalized === "7d") {
    maxAgeMs = 7 * 24 * 60 * 60 * 1000;
  } else if (normalized.includes("24") || normalized === "24h") {
    maxAgeMs = 24 * 60 * 60 * 1000;
  }

  const startTime = refTime - maxAgeMs;

  return (sessions || []).filter((sess) => {
    if (!sess.inicio_em) return false;
    const sessTime = new Date(sess.inicio_em).getTime();
    if (isNaN(sessTime)) return false;
    return sessTime >= startTime && sessTime <= refTime + 5 * 60 * 1000;
  });
}

/**
 * Calcula os principais KPIs de produção:
 * - Total de cócós (lifetime)
 * - Cócós recolhidos no período
 * - Média de cócós por sessão
 * - Taxa de sucesso (percentagem de sessões sem erro)
 */
export function calculateAnalyticsKPIs(
  sessions: Sessao[],
  totalLifetimeCocos?: number,
): AnalyticsKPIs {
  const count = sessions.length;
  let cocosNoPeriodo = 0;
  let semErroCount = 0;

  for (const sess of sessions) {
    cocosNoPeriodo += Number(sess.acoes_recolhidas) || 0;
    if (!sess.tem_erro && sess.estado !== "falhada" && sess.estado !== "erro") {
      semErroCount += 1;
    }
  }

  const totalCocos =
    typeof totalLifetimeCocos === "number" && totalLifetimeCocos > 0
      ? Math.max(totalLifetimeCocos, cocosNoPeriodo)
      : cocosNoPeriodo;

  const mediaPorSessao =
    count > 0 ? Math.round((cocosNoPeriodo / count) * 10) / 10 : 0;

  const taxaSucesso =
    count > 0 ? Math.round((semErroCount / count) * 1000) / 10 : 100;

  return {
    totalCocos,
    cocosNoPeriodo,
    mediaPorSessao,
    taxaSucesso,
  };
}

/**
 * Formata duração em segundos para string legível (ex: "2h 15m" ou "45m").
 */
export function formatDuration(seconds?: number | null): string {
  if (
    seconds === undefined ||
    seconds === null ||
    isNaN(seconds) ||
    seconds < 0
  ) {
    return "—";
  }
  if (seconds === 0) return "0m";

  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  return `${minutes}m`;
}
