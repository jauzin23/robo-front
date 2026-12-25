import { z } from "zod";
import { api } from "./client";
import { getLicencaStats } from "./licencas";
import { listSessoes } from "./sessoes";
import { listServidores } from "./servidores";

export const statsKeys = {
  all: ["stats"] as const,
  dashboard: () => [...statsKeys.all, "dashboard"] as const,
};

export const DashboardStatsSchema = z.object({
  unavailable: z.array(z.string()).optional(),
  licencasTotal: z.number(),
  licencasExpiram: z.number().optional(),
  licencasAtivas: z.number(),
  sessoesAtivas: z.number(),
  servidoresTotal: z.number(),
  modelosTotal: z.number(),
  cocosTotais: z.number(), // soma de acoes_recolhidas (lifetime)
  cocosSemana: z.number(), // soma na última semana
  mediaCocosPerSessao: z.number(),
  tempoTotalSegundos: z.number(),
});
export type DashboardStats = z.infer<typeof DashboardStatsSchema>;

/**
 * Obtém as estatísticas agregadas do painel de administração.
 * Tenta primeiro o endpoint unificado `/admin/stats/dashboard`.
 * Caso o endpoint falhe ou não esteja disponível, recorre em fallback
 * à agregação paralela dos endpoints individuais (`/admin/licencas/stats`, `/admin/sessoes`, `/admin/servidores`).
 */
export async function getDashboardStats(): Promise<DashboardStats> {
  try {
    const raw = await api<unknown>("/admin/stats/dashboard");
    return DashboardStatsSchema.parse(raw);
  } catch (primaryErr) {
    console.warn(
      "Endpoint unificado /admin/stats/dashboard indisponível, a executar fallback agregado:",
      primaryErr,
    );

    const [licSettled, sessSettled, srvSettled] = await Promise.allSettled([
      getLicencaStats(),
      listSessoes({ ativas_only: true, limit: 1 }),
      listServidores(),
    ]);

    const lic =
      licSettled.status === "fulfilled"
        ? licSettled.value
        : { total: 0, ativas: 0 };
    const sessTotalAtivas =
      sessSettled.status === "fulfilled" ? sessSettled.value.total : 0;
    const servidores =
      srvSettled.status === "fulfilled" ? srvSettled.value : [];

    let totalModelos = 0;
    for (const srv of servidores) {
      if (Array.isArray(srv.modelos)) {
        totalModelos += srv.modelos.length;
      }
    }

    return {
      unavailable: [
        "activity",
        ...(licSettled.status === "rejected" ? ["licenses"] : []),
        ...(sessSettled.status === "rejected" ? ["sessions"] : []),
        ...(srvSettled.status === "rejected" ? ["servers"] : []),
      ],
      licencasTotal: lic.total ?? 0,
      licencasAtivas: lic.ativas ?? 0,
      sessoesAtivas: sessTotalAtivas ?? 0,
      servidoresTotal: servidores.length,
      modelosTotal: totalModelos,
      cocosTotais: 0,
      cocosSemana: 0,
      mediaCocosPerSessao: 0,
      tempoTotalSegundos: 0,
    };
  }
}

const AnalyticsSchema = z.object({
  days: z.array(
    z.object({
      date: z.string(),
      total: z.number(),
      cocos: z.number(),
      ativas: z.number(),
      concluidas: z.number(),
      falhadas: z.number(),
      sessoes: z.number(),
    }),
  ),
  hourly: z.array(
    z.object({ hour: z.string(), count: z.number(), cocos: z.number() }),
  ),
  users: z.array(
    z.object({
      userId: z.string(),
      username: z.string(),
      cocos: z.number(),
      sessionCount: z.number(),
      totalDuration: z.number(),
      avgCocos: z.number(),
    }),
  ),
});
export async function getAnalytics(period: string) {
  return AnalyticsSchema.parse(
    await api("/admin/stats/analytics?period=" + encodeURIComponent(period)),
  );
}
