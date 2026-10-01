"use client";

import * as React from "react";
import Link from "next/link";
import { apiGet, apiPost, resolveImageUrl } from "@/lib/api";
import { SectionCards, DashboardStats } from "@/components/section-cards";
import { ChartAreaInteractive } from "@/components/chart-area-interactive";
import { cn } from "@/lib/utils";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  ActivityIcon,
  ServerIcon,
  RotateCwIcon,
  AlertTriangleIcon,
  ShieldCheckIcon,
  ShieldAlertIcon,
  ArrowRightIcon,
  SquareIcon,
  KeyRoundIcon,
  PlusIcon,
} from "lucide-react";
import { toast } from "sonner";

interface RecentSessao {
  id: string;
  nome_utilizador: string;
  utilizador_id: string;
  servidor: string;
  hwid: string;
  inicio_em: string;
  duracao_segundos: number;
  estado: string;
  tem_erro?: boolean;
  acoes_recolhidas?: number | null;
  acoes_restantes?: number | null;
  configuracao?: {
    goalType?: string;
    goalValue?: number;
    goalTime?: string;
    goalAction?: string;
    emergencyKey?: string;
    notifyDiscord?: boolean;
    cameraSensitivity?: string;
  } | null;
}

interface ServidorSummary {
  id: string;
  name: string;
  logo_url?: string | null;
  ativo: boolean;
  modelos: Array<{ id: string; version: string; is_latest: boolean }> | null;
}

interface IncidenteSeguranca {
  id: string;
  tipo: string;
  detalhes?: string;
  criado_em: string;
}

export default function DashboardPage() {
  const [stats, setStats] = React.useState<DashboardStats>({
    licencasTotal: 0,
    licencasAtivas: 0,
    sessoesAtivas: 0,
    servidoresTotal: 0,
    modelosTotal: 0,
  });
  const [recentSessoes, setRecentSessoes] = React.useState<RecentSessao[]>([]);
  const [servidores, setServidores] = React.useState<ServidorSummary[]>([]);
  const [incidentes, setIncidentes] = React.useState<IncidenteSeguranca[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");
  const [chartRefreshKey, setChartRefreshKey] = React.useState(0);
  const [stoppingId, setStoppingId] = React.useState<string | null>(null);

  const loadDashboardData = React.useCallback(async (showToast = false) => {
    try {
      setLoading(true);
      setChartRefreshKey((prev) => prev + 1);

      const [licStatsRes, sessRes, ativasRes, servRes, incRes] =
        await Promise.all([
          apiGet("/admin/licencas/stats").catch(() => null),
          apiGet("/admin/sessoes?limit=6"),
          apiGet("/admin/sessoes?ativas_only=true&limit=1"),
          apiGet("/admin/servidores"),
          apiGet("/admin/seguranca/incidentes?limit=5").catch(() => ({ rows: [] })),
        ]);

      const servList: ServidorSummary[] = Array.isArray(servRes) ? servRes : [];
      let totalMods = 0;
      servList.forEach((s) => {
        if (s.modelos && Array.isArray(s.modelos)) {
          totalMods += s.modelos.length;
        }
      });

      const licStats = licStatsRes || { total: 0, ativas: 0 };

      setStats({
        licencasTotal: licStats.total ?? 0,
        licencasAtivas: licStats.ativas ?? 0,
        sessoesAtivas: ativasRes?.total ?? 0,
        servidoresTotal: servList.length,
        modelosTotal: totalMods,
      });

      setRecentSessoes(sessRes?.rows || []);
      setServidores(servList);
      setIncidentes(incRes?.rows || []);
      setError("");

      if (showToast) {
        toast.success("Dados do painel atualizados.");
      }
    } catch (err: any) {
      setError(err.message || "Erro ao carregar dados do painel");
      if (showToast) {
        toast.error("Falha ao atualizar dados.");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadDashboardData();
  }, [loadDashboardData]);

  async function handleStopSession(id: string) {
    try {
      setStoppingId(id);
      await apiPost(`/admin/sessoes/${id}/parar`);
      toast.success("Sessão finalizada.");
      loadDashboardData();
    } catch (err: any) {
      toast.error(err.message || "Não foi possível parar a sessão.");
    } finally {
      setStoppingId(null);
    }
  }

  function formatDuracao(segundos: number) {
    const mins = Math.floor(segundos / 60);
    const hrs = Math.floor(mins / 60);
    if (hrs > 0) return `${hrs}h ${mins % 60}m`;
    return `${mins}m ${segundos % 60}s`;
  }

  function formatGoalSummary(config?: any): string {
    if (!config || !config.goalType) return "";
    let goal = "";
    switch (config.goalType) {
      case "complete":
        goal = "Tudo";
        break;
      case "stop_at_one":
        goal = "Parar no 1";
        break;
      case "count":
        goal = `${config.goalValue ?? 0} cócós`;
        break;
      case "remaining":
        goal = `Restar ${config.goalValue ?? 0}`;
        break;
      case "time":
        goal = config.goalTime || "--:--";
        break;
      case "none":
        goal = "Sem meta";
        break;
      default:
        goal = config.goalType;
    }
    const action = config.goalAction === "f8_quit"
      ? "F8"
      : config.goalAction === "shutdown_pc"
      ? "Desligar"
      : config.goalAction === "lock_windows"
      ? "Bloquear"
      : config.goalAction === "stop_agent"
      ? "Parar"
      : "F8";
    return `${goal} (${action})`;
  }

  return (
    <div className="flex flex-1 flex-col gap-6">
      {/* Alerta de erro de conexão com a API */}
      {error && (
        <div className="flex items-center justify-between rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-destructive">
          <div className="flex items-center gap-3">
            <AlertTriangleIcon className="size-5 shrink-0" />
            <span className="text-sm font-medium">{error}</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onPress={() => loadDashboardData(true)}
            className="h-8 gap-1.5 text-xs border-destructive/30 text-destructive hover:bg-destructive/10"
          >
            <RotateCwIcon className="size-3.5" /> Recarregar
          </Button>
        </div>
      )}

      {/* Radar de Segurança e Integridade Operacional */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-lg border border-border bg-card px-4 py-3 text-xs">
        <div className="flex items-center gap-2.5">
          {incidentes.length > 0 ? (
            <>
              <ShieldAlertIcon className="size-4 shrink-0 text-amber-500" />
              <span className="font-medium text-foreground">
                {incidentes.length} {incidentes.length === 1 ? "alerta de segurança detetado" : "alertas de segurança detetados"} nas tentativas de conexão.
              </span>
            </>
          ) : (
            <>
              <ShieldCheckIcon className="size-4 shrink-0 text-emerald-500" />
              <span className="font-medium text-foreground">
                Integridade nominal. Zero tentativas de violação de HWID detetadas.
              </span>
            </>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onPress={() => loadDashboardData(true)}
            className="h-8 gap-1.5 text-xs text-muted-foreground hover:text-foreground"
          >
            <RotateCwIcon className="size-3.5" /> Atualizar
          </Button>
          <Link
            href="/licencas"
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "h-8 gap-1.5 text-xs"
            )}
          >
            <PlusIcon className="size-3.5" /> Nova Licença
          </Link>
        </div>
      </div>

      {/* 3 Cartões de Capacidade com hierarquia intencional */}
      <SectionCards stats={stats} loading={loading} />

      {/* Gráfico Técnico com pergunta explícita */}
      <ChartAreaInteractive refreshKey={chartRefreshKey} />

      {/* Grelha Operacional de Trabalho */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Coluna 1 & 2: Monitor de Execuções e Sessões Recentes */}
        <Card className="border-border bg-card lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <div>
              <CardTitle className="text-base font-semibold tracking-tight text-foreground">
                Últimas Execuções Registadas
              </CardTitle>
              <CardDescription className="text-xs text-muted-foreground mt-0.5">
                Histórico recente de sessões dos utilizadores.
              </CardDescription>
            </div>
            <Link
              href="/sessoes"
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "h-8 gap-1 text-xs"
              )}
            >
              Ver todas <ArrowRightIcon className="size-3.5" />
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y divide-border">
              {loading && recentSessoes.length === 0 ? (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  A carregar dados de telemetria...
                </div>
              ) : recentSessoes.length === 0 ? (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  Nenhuma sessão registada no sistema.
                </div>
              ) : (
                recentSessoes.map((s) => {
                  const isAtiva = s.estado === "ativa" && !s.tem_erro;
                  const isStopping = stoppingId === s.id;

                  return (
                    <div
                      key={s.id}
                      className="flex flex-col gap-3 p-4 text-xs sm:flex-row sm:items-center sm:justify-between sm:px-6 hover:bg-muted/40 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-muted font-mono font-medium text-xs text-foreground">
                          {s.nome_utilizador.slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <Link
                            href={`/sessoes/${s.id}`}
                            className="font-medium text-sm text-foreground hover:underline truncate block"
                          >
                            {s.nome_utilizador}
                          </Link>
                          <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-mono truncate">
                            <span>{s.servidor || "Servidor Padrão"}</span>
                            {s.configuracao?.goalType && (
                              <>
                                <span>•</span>
                                <span className="text-foreground font-medium">
                                  {formatGoalSummary(s.configuracao)}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 self-end sm:self-center font-mono">
                        {typeof s.acoes_recolhidas === "number" && s.acoes_recolhidas > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                            {s.acoes_recolhidas} recolhido(s)
                          </span>
                        )}

                        <span className="text-xs text-muted-foreground">
                          {formatDuracao(s.duracao_segundos)}
                        </span>

                        {isAtiva ? (
                          <Badge
                            variant="outline"
                            className="text-xs font-medium border-emerald-500/30 text-emerald-600 dark:text-emerald-400"
                          >
                            Ativa
                          </Badge>
                        ) : s.tem_erro ? (
                          <Badge
                            variant="destructive"
                            className="text-xs font-medium"
                          >
                            Erro
                          </Badge>
                        ) : (
                          <Badge
                            variant="secondary"
                            className="text-xs font-medium text-muted-foreground"
                          >
                            Concluída
                          </Badge>
                        )}

                        {isAtiva && (
                          <Button
                            variant="outline"
                            size="sm"
                            isDisabled={isStopping}
                            onPress={() => handleStopSession(s.id)}
                            className="h-7 px-2 text-xs border-destructive/30 text-destructive hover:bg-destructive/10"
                            title="Parar execução"
                          >
                            <SquareIcon className="size-3 mr-1" />
                            {isStopping ? "A parar..." : "Parar"}
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </CardContent>
          <CardFooter className="justify-between border-t border-border px-6 py-3 text-xs text-muted-foreground">
            <span>A exibir até 6 execuções recentes</span>
            <Link
              href="/sessoes"
              className="font-medium text-foreground hover:underline"
            >
              Consultar registo completo
            </Link>
          </CardFooter>
        </Card>

        {/* Coluna 3: Servidores e Modelos Ativos */}
        <div className="flex flex-col gap-4">
          <Card className="border-border bg-card">
            <CardHeader className="flex flex-row items-center justify-between pb-3">
              <div>
                <CardTitle className="text-base font-semibold tracking-tight text-foreground">
                  Servidores
                </CardTitle>
                <CardDescription className="text-xs text-muted-foreground mt-0.5">
                  Versões de pesos em produção.
                </CardDescription>
              </div>
              <Link
                href="/servidores"
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  "h-8 gap-1 text-xs"
                )}
              >
                Gerir <ArrowRightIcon className="size-3.5" />
              </Link>
            </CardHeader>
            <CardContent className="space-y-2">
              {servidores.length === 0 ? (
                <div className="py-6 text-center text-xs text-muted-foreground">
                  Nenhum servidor configurado.
                </div>
              ) : (
                servidores.map((srv) => {
                  const latestModel =
                    srv.modelos?.find((m) => m.is_latest) || srv.modelos?.[0];
                  const resolvedLogo = resolveImageUrl(srv.logo_url);

                  return (
                    <div
                      key={srv.id}
                      className="flex items-center justify-between rounded-lg border border-border bg-muted/30 p-3 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="relative flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-background overflow-hidden">
                          {resolvedLogo ? (
                            <img
                              src={resolvedLogo}
                              alt={srv.name}
                              className="size-full object-cover"
                              onError={(e) => {
                                (e.target as HTMLImageElement).style.display =
                                  "none";
                              }}
                            />
                          ) : (
                            <span className="font-mono font-medium text-xs text-foreground">
                              {srv.name.slice(0, 2).toUpperCase()}
                            </span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="font-medium text-foreground truncate">
                            {srv.name}
                          </div>
                          <div className="text-xs text-muted-foreground font-mono">
                            ID: {srv.id}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {latestModel ? (
                          <Badge
                            variant="secondary"
                            className="font-mono text-xs font-normal"
                          >
                            v{latestModel.version}
                          </Badge>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            Sem modelo
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
