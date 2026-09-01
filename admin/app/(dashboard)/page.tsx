"use client";

import * as React from "react";
import Link from "next/link";
import { apiGet, resolveImageUrl } from "@/lib/api";
import { SectionCards, DashboardStats } from "@/components/section-cards";
import { ChartAreaInteractive } from "@/components/chart-area-interactive";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter, CardAction } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  ActivityIcon,
  ServerIcon,
  KeyRoundIcon,
  ShieldCheckIcon,
  ArrowUpRightIcon,
  RotateCwIcon,
  CpuIcon,
  ClockIcon,
  CheckCircle2Icon,
  RadioIcon,
  AlertTriangleIcon,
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
}

interface ServidorSummary {
  id: string;
  name: string;
  logo_url?: string | null;
  ativo: boolean;
  modelos: Array<{ id: string; version: string; is_latest: boolean }> | null;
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
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");

  const loadDashboardData = React.useCallback(async (showToast = false) => {
    try {
      setLoading(true);
      const [licRes, sessRes, ativasRes, servRes] = await Promise.all([
        apiGet("/admin/licencas?limit=1"),
        apiGet("/admin/sessoes?limit=5"),
        apiGet("/admin/sessoes?ativas_only=true&limit=1"),
        apiGet("/admin/servidores"),
      ]);

      const servList: ServidorSummary[] = Array.isArray(servRes) ? servRes : [];
      let totalMods = 0;
      servList.forEach((s) => {
        if (s.modelos && Array.isArray(s.modelos)) {
          totalMods += s.modelos.length;
        }
      });

      setStats({
        licencasTotal: licRes?.total ?? 0,
        licencasAtivas: licRes?.total ?? 0,
        sessoesAtivas: ativasRes?.total ?? 0,
        servidoresTotal: servList.length,
        modelosTotal: totalMods,
      });

      setRecentSessoes(sessRes?.rows || []);
      setServidores(servList);
      setError("");
      if (showToast) toast.success("Dados do dashboard atualizados!");
    } catch (err: any) {
      setError(err.message || "Erro ao carregar dados do dashboard");
      if (showToast) toast.error("Falha ao atualizar dados");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadDashboardData();
  }, [loadDashboardData]);

  function formatDuracao(segundos: number) {
    const mins = Math.floor(segundos / 60);
    const hrs = Math.floor(mins / 60);
    if (hrs > 0) return `${hrs}h ${mins % 60}m`;
    return `${mins}m ${segundos % 60}s`;
  }

  return (
    <div className="flex flex-1 flex-col gap-6">
      {/* Top Banner if error */}
      {error && (
        <div className="flex items-center justify-between rounded-2xl border border-destructive/30 bg-destructive/10 p-4 text-destructive backdrop-blur-xs">
          <div className="flex items-center gap-3">
            <AlertTriangleIcon className="size-5 shrink-0 text-destructive" />
            <div className="text-sm font-medium">{error}</div>
          </div>
          <Button
            variant="outline"
            size="sm"
            onPress={() => loadDashboardData(true)}
            className="gap-1.5 text-xs border-destructive/40 text-destructive hover:bg-destructive/10"
          >
            <RotateCwIcon className="size-3.5" /> Tentar Novamente
          </Button>
        </div>
      )}

      {/* 4 KPI Cards */}
      <SectionCards stats={stats} loading={loading} />

      {/* Interactive Activity Chart */}
      <ChartAreaInteractive />

      {/* Two Column Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left Column: Sessões Recentes / Ativas */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardDescription>Execuções e Clientes Conectados</CardDescription>
            <CardTitle className="flex items-center justify-between text-base font-semibold">
              <span className="flex items-center gap-2">
                <ActivityIcon className="size-4.5 text-primary" />
                Últimas Sessões Registadas
              </span>
              <Button
                variant="ghost"
                size="sm"
                onPress={() => loadDashboardData(true)}
                className="text-xs text-muted-foreground hover:text-foreground gap-1.5"
              >
                <RotateCwIcon className="size-3.5" /> Atualizar
              </Button>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y divide-border/60">
              {loading && recentSessoes.length === 0 ? (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  A carregar sessões...
                </div>
              ) : recentSessoes.length === 0 ? (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  Nenhuma sessão registada recentemente.
                </div>
              ) : (
                recentSessoes.map((s) => (
                  <div
                    key={s.id}
                    className="flex flex-wrap items-center justify-between gap-3 p-4 text-xs transition-colors hover:bg-muted/30 sm:px-6"
                  >
                    <div className="flex items-center gap-3">
                      <div className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary font-bold">
                        {s.nome_utilizador.slice(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <div className="font-semibold text-sm text-foreground">
                          {s.nome_utilizador}
                        </div>
                        <div className="text-[11px] text-muted-foreground font-mono">
                          HWID: {s.hwid ? `${s.hwid.slice(0, 10)}...` : "N/A"}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-4 font-mono">
                      <Badge variant="outline" className="text-[11px] font-sans">
                        {s.servidor || "Servidor Padrão"}
                      </Badge>

                      <div className="text-muted-foreground text-[11px]">
                        {formatDuracao(s.duracao_segundos)}
                      </div>

                      {s.estado === "ativa" ? (
                        <Badge
                          variant="outline"
                          className="gap-1.5 border-emerald-500/40 text-emerald-600 bg-emerald-500/10 dark:text-emerald-400 font-medium"
                        >
                          <span className="relative flex size-1.5">
                            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75"></span>
                            <span className="relative inline-flex size-1.5 rounded-full bg-emerald-500"></span>
                          </span>
                          Ativa
                        </Badge>
                      ) : (
                        <Badge variant="secondary" className="text-muted-foreground">
                          Concluída
                        </Badge>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </CardContent>
          <CardFooter className="justify-between border-t py-3 text-xs text-muted-foreground">
            <span>A exibir as 5 execuções mais recentes</span>
            <Link
              href="/sessoes"
              className="flex items-center gap-1 font-medium text-primary hover:underline"
            >
              Ver todas as sessões <ArrowUpRightIcon className="size-3" />
            </Link>
          </CardFooter>
        </Card>

        {/* Right Column: Servidores GTA & Modelos */}
        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardDescription>Perfis de Servidores</CardDescription>
              <CardTitle className="flex items-center justify-between text-base font-semibold">
                <span className="flex items-center gap-2">
                  <ServerIcon className="size-4.5 text-primary" />
                  Servidores & Modelos
                </span>
                <Link
                  href="/servidores"
                  className="text-xs text-primary hover:underline flex items-center gap-0.5"
                >
                  Gerir <ArrowUpRightIcon className="size-3" />
                </Link>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {servidores.length === 0 ? (
                <div className="py-4 text-center text-xs text-muted-foreground">
                  Nenhum servidor configurado.
                </div>
              ) : (
                servidores.map((srv) => {
                  const latestModel = srv.modelos?.find((m) => m.is_latest) || srv.modelos?.[0];
                  const resolvedLogo = resolveImageUrl(srv.logo_url);
                  return (
                    <div
                      key={srv.id}
                      className="flex items-center justify-between rounded-xl border bg-muted/20 p-3 text-xs"
                    >
                      <div className="flex items-center gap-2.5">
                        <div className="relative flex size-7 shrink-0 items-center justify-center rounded-md bg-secondary border overflow-hidden">
                          {resolvedLogo ? (
                            <img
                              src={resolvedLogo}
                              alt={srv.name}
                              className="size-full object-cover"
                              onError={(e) => {
                                (e.target as HTMLImageElement).style.display = "none";
                              }}
                            />
                          ) : (
                            <span className="font-mono font-bold text-[10px] text-foreground">
                              {srv.name.slice(0, 2).toUpperCase()}
                            </span>
                          )}
                        </div>
                        <div>
                          <div className="font-semibold text-foreground">{srv.name}</div>
                          <div className="text-[10px] text-muted-foreground font-mono">
                            ID: {srv.id}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {latestModel ? (
                          <Badge variant="outline" className="font-mono text-[10px] gap-1 border-primary/30 text-primary">
                            <CpuIcon className="size-2.5" /> v{latestModel.version}
                          </Badge>
                        ) : (
                          <span className="text-[10px] text-muted-foreground italic">Sem modelo</span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>

          {/* Security Architecture Highlights */}
          <Card className="bg-linear-to-b from-card to-muted/20">
            <CardHeader>
              <CardDescription>Blindagem de Código</CardDescription>
              <CardTitle className="flex items-center gap-2 text-base font-semibold">
                <ShieldCheckIcon className="size-4.5 text-emerald-500" />
                Proteção Anti-Reverse
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs text-muted-foreground">
              <div className="flex items-start gap-2">
                <CheckCircle2Icon className="size-3.5 text-emerald-500 mt-0.5 shrink-0" />
                <span>
                  <strong className="text-foreground">AES-256 no Disco:</strong> Pesos dos bots guardados encriptados com a chave mestra do servidor.
                </span>
              </div>
              <div className="flex items-start gap-2">
                <CheckCircle2Icon className="size-3.5 text-emerald-500 mt-0.5 shrink-0" />
                <span>
                  <strong className="text-foreground">Injeção em RAM:</strong> Desencriptação one-time transmitida em stream de memória para o cliente Wails/Go.
                </span>
              </div>
              <div className="flex items-start gap-2">
                <CheckCircle2Icon className="size-3.5 text-emerald-500 mt-0.5 shrink-0" />
                <span>
                  <strong className="text-foreground">HWID Lock:</strong> Bloqueio automático de partilha de chaves entre máquinas distintas.
                </span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
