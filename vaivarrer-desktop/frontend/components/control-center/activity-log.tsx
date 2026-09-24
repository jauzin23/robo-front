"use client";

import { useEffect, useState, useRef, useMemo, useCallback } from "react";
import {
  RefreshCw,
  History,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import {
  clienteSessoes,
  getModels,
  resolveImageUrl,
  type ClienteSessao,
  type ServerInfo,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

function formatDuration(totalSeconds: number) {
  if (!totalSeconds || totalSeconds <= 0) return "00:00:00";
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${hours.toString().padStart(2, "0")}:${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
}

function formatFriendlyDate(dateStr: string) {
  if (!dateStr) return "N/A";
  try {
    const d = new Date(dateStr);
    const now = new Date();
    const isToday = d.toDateString() === now.toDateString();

    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    const isYesterday = d.toDateString() === yesterday.toDateString();

    const timeStr = d.toLocaleTimeString("pt-PT", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });

    if (isToday) return `Hoje, ${timeStr}`;
    if (isYesterday) return `Ontem, ${timeStr}`;

    return d.toLocaleDateString("pt-PT", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return dateStr;
  }
}

function formatFullISO(dateStr: string) {
  if (!dateStr) return "";
  try {
    return new Date(dateStr).toLocaleString("pt-PT", {
      dateStyle: "full",
      timeStyle: "medium",
    });
  } catch {
    return dateStr;
  }
}

// 5 itens estritamente fixos por página
const PAGE_SIZE = 5;

export function ActivityLog() {
  const [sessions, setSessions] = useState<ClienteSessao[]>([]);
  const [servers, setServers] = useState<ServerInfo[]>([]);
  const [total, setTotal] = useState(0);
  const [initialLoading, setInitialLoading] = useState(true);
  const [isFetching, setIsFetching] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [page, setPage] = useState(1);

  // Carrega a lista de servidores em memória para mapear logos por nome (fallback)
  useEffect(() => {
    let active = true;
    getModels()
      .then((srvs) => {
        if (active && Array.isArray(srvs)) {
          setServers(srvs);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const serverLogoMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of servers) {
      if (s.name && s.logo_url) {
        map.set(s.name.toLowerCase().trim(), s.logo_url);
      }
    }
    return map;
  }, [servers]);

  // Cache em memória para troca de página instantânea (0ms)
  const cacheRef = useRef<
    Map<number, { rows: ClienteSessao[]; total: number }>
  >(new Map());

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  // Pré-carregamento em segundo plano da próxima página
  const prefetchPage = (nextPage: number, totalItems: number) => {
    if (nextPage <= Math.ceil(totalItems / PAGE_SIZE)) {
      if (!cacheRef.current.has(nextPage)) {
        const offset = (nextPage - 1) * PAGE_SIZE;
        clienteSessoes(PAGE_SIZE, offset)
          .then((res) => {
            const r = Array.isArray(res) ? res : res?.rows || [];
            const t = Array.isArray(res) ? res.length : res?.total || 0;
            cacheRef.current.set(nextPage, { rows: r, total: t });
          })
          .catch(() => {});
      }
    }
  };

  // Carregamento de página suave
  const loadPage = useCallback(
    async (targetPage: number, forceRefresh = false) => {
      // 1. Se já está na cache e não foi forçado refresh, troca em 0ms!
      if (!forceRefresh && cacheRef.current.has(targetPage)) {
        const cached = cacheRef.current.get(targetPage)!;
        setSessions(cached.rows);
        setTotal(cached.total);
        setInitialLoading(false);
        setIsFetching(false);

        prefetchPage(targetPage + 1, cached.total);
        return;
      }

      // 2. Primeira vez mostra esqueleto; trocas de página mantêm as linhas visíveis (sem colapsar a tabela)
      if (cacheRef.current.size === 0 && !forceRefresh) {
        setInitialLoading(true);
      } else {
        setIsFetching(true);
      }

      try {
        const offset = (targetPage - 1) * PAGE_SIZE;
        const data = await clienteSessoes(PAGE_SIZE, offset);

        let rows: ClienteSessao[] = [];
        let totalCount = 0;

        if (Array.isArray(data)) {
          rows = data;
          totalCount = data.length;
        } else {
          rows = data?.rows || [];
          totalCount = data?.total || 0;
        }

        cacheRef.current.set(targetPage, { rows, total: totalCount });
        setSessions(rows);
        setTotal(totalCount);

        // Pré-carrega a página seguinte para o próximo clique ser instantâneo
        prefetchPage(targetPage + 1, totalCount);
      } catch (err) {
        console.error("Falha ao carregar sessões:", err);
      } finally {
        setInitialLoading(false);
        setIsFetching(false);
        setIsRefreshing(false);
      }
    },
    [],
  );

  useEffect(() => {
    void loadPage(page);
  }, [page, loadPage]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    cacheRef.current.clear();
    await loadPage(page, true);
  };

  // Intervalo numérico inteligente de páginas
  const paginationRange = useMemo(() => {
    const delta = 1;
    const range: (number | "ellipsis")[] = [];

    for (
      let i = Math.max(2, page - delta);
      i <= Math.min(totalPages - 1, page + delta);
      i++
    ) {
      range.push(i);
    }

    if (page - delta > 2) {
      range.unshift("ellipsis");
    }
    if (page + delta < totalPages - 1) {
      range.push("ellipsis");
    }

    range.unshift(1);
    if (totalPages > 1) {
      range.push(totalPages);
    }

    return range;
  }, [page, totalPages]);

  return (
    <TooltipProvider delayDuration={200}>
      <Card className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
        {/* Cabeçalho Limpo */}
        <CardHeader className="flex flex-row items-center justify-between border-b border-border p-4 sm:p-5">
          <div className="flex items-center gap-3">
            <div>
              <CardTitle className="text-sm sm:text-base font-bold tracking-tight text-foreground">
                Histórico de Sessões
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                Registo de execuções do agente de automação.
              </p>
            </div>
          </div>

          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs gap-1.5 font-medium border-border/80 hover:bg-secondary/60 cursor-pointer"
            onClick={handleRefresh}
            disabled={isRefreshing || isFetching}
          >
            <RefreshCw
              className={cn(
                "size-3.5 transition-transform",
                (isRefreshing || isFetching) && "animate-spin text-primary",
              )}
            />
            <span>{isRefreshing ? "A sincronizar..." : "Atualizar"}</span>
          </Button>
        </CardHeader>

        {/* Linha Fina Indicadora de Carregamento (Zero salto de altura) */}
        <div className="h-0.5 w-full bg-border/40 overflow-hidden relative">
          {(isFetching || isRefreshing) && (
            <div className="absolute inset-0 bg-primary animate-pulse" />
          )}
        </div>

        {/* Tabela de Sessões */}
        <CardContent className="p-0">
          <div className="w-full overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-muted/50 border-b border-border text-muted-foreground font-medium select-none">
                <tr>
                  <th className="h-9 px-5 text-left font-medium w-[40%]">
                    Servidor
                  </th>
                  <th className="h-9 px-4 text-left font-medium w-[25%]">
                    Início
                  </th>
                  <th className="h-9 px-4 text-center font-medium w-[15%]">
                    Ações
                  </th>
                  <th className="h-9 px-5 text-right font-medium w-[20%]">
                    Duração
                  </th>
                </tr>
              </thead>

              <tbody
                className={cn(
                  "divide-y divide-border/40 transition-opacity duration-150",
                  isFetching && "opacity-60 pointer-events-none",
                )}
              >
                {initialLoading ? (
                  Array.from({ length: PAGE_SIZE }).map((_, idx) => (
                    <tr key={`skeleton-${idx}`} className="h-12">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2.5">
                          <Skeleton className="size-7 rounded-full shrink-0" />
                          <div className="space-y-1">
                            <Skeleton className="h-3.5 w-28 rounded-md" />
                            <Skeleton className="h-2.5 w-16 rounded-md" />
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Skeleton className="h-4 w-24 rounded-md" />
                      </td>
                      <td className="px-4 py-3 text-center">
                        <Skeleton className="h-4 w-10 mx-auto rounded-md" />
                      </td>
                      <td className="px-5 py-3 text-right">
                        <Skeleton className="h-4 w-16 ml-auto rounded-md" />
                      </td>
                    </tr>
                  ))
                ) : sessions.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="py-14 text-center text-xs text-muted-foreground"
                    >
                      <div className="flex flex-col items-center justify-center gap-2">
                        <div className="flex size-10 items-center justify-center rounded-full bg-muted/60 text-muted-foreground">
                          <History className="size-5" />
                        </div>
                        <p className="font-medium text-foreground">
                          Sem sessões registadas ainda.
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  sessions.map((s) => {
                    const rawLogo =
                      s.servidor_logo_url ||
                      (s.servidor
                        ? serverLogoMap.get(s.servidor.toLowerCase().trim())
                        : undefined);
                    const logoSrc = resolveImageUrl(rawLogo);
                    const serverInitials = (s.servidor || "VV")
                      .substring(0, 2)
                      .toUpperCase();

                    return (
                      <tr
                        key={s.id}
                        className="transition-colors hover:bg-muted/40"
                      >
                        {/* Servidor */}
                        <td className="px-5 py-3 font-semibold text-foreground">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Avatar className="size-7 border border-border ring-1 ring-border/50 shrink-0">
                              <AvatarImage
                                src={logoSrc}
                                alt={s.servidor || "Servidor"}
                                className="object-cover"
                              />
                              <AvatarFallback className="bg-secondary text-[10px] font-bold text-foreground">
                                {serverInitials}
                              </AvatarFallback>
                            </Avatar>
                            <div className="flex flex-col min-w-0">
                              <span className="truncate text-xs font-semibold text-foreground">
                                {s.servidor || "Servidor Personalizado"}
                              </span>
                              <span className="text-[10px] font-normal text-muted-foreground flex items-center gap-1">
                                {s.janela_processo || "FiveM"}
                              </span>
                            </div>
                          </div>
                        </td>

                        {/* Início */}
                        <td className="px-4 py-3 text-muted-foreground">
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span className="cursor-help hover:text-foreground transition-colors font-mono text-[11px]">
                                {formatFriendlyDate(s.inicio_em)}
                              </span>
                            </TooltipTrigger>
                            <TooltipContent side="top" className="text-xs">
                              {formatFullISO(s.inicio_em)}
                            </TooltipContent>
                          </Tooltip>
                        </td>

                        {/* Ações Recolhidas */}
                        <td className="px-4 py-3 text-center font-mono text-[11px] tabular-nums">
                          {typeof s.acoes_recolhidas === "number" && s.acoes_recolhidas > 0 ? (
                            <span className="font-semibold text-foreground">
                              {s.acoes_recolhidas}
                            </span>
                          ) : (
                            <span className="text-muted-foreground/50 select-none font-mono">
                              - -
                            </span>
                          )}
                        </td>

                        {/* Duração */}
                        <td className="px-5 py-3 text-right font-mono text-[11px] tabular-nums text-foreground font-medium">
                          {formatDuration(s.duracao_segundos)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </CardContent>

        {/* Rodapé: Paginação Rápida e Suave */}
        {total > 0 && (
          <div className="border-t border-border px-4 py-2.5 flex items-center justify-between bg-muted/20 text-xs select-none">
            {/* Texto de Contagem */}
            <div className="text-[11px] text-muted-foreground font-mono">
              Página <strong className="text-foreground">{page}</strong> de{" "}
              <strong className="text-foreground">{totalPages}</strong>{" "}
              <span className="text-muted-foreground/70">
                ({total} {total === 1 ? "sessão" : "sessões"})
              </span>
            </div>

            {/* Botões de Troca */}
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="sm"
                className="h-7 px-2.5 text-xs gap-1 cursor-pointer disabled:opacity-40"
                disabled={page <= 1 || isFetching}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="size-3.5" />
                <span>Anterior</span>
              </Button>

              <div className="flex items-center gap-1 mx-1">
                {paginationRange.map((item, idx) => {
                  if (item === "ellipsis") {
                    return (
                      <span
                        key={`ellipsis-${idx}`}
                        className="px-1 text-xs text-muted-foreground font-mono"
                      >
                        …
                      </span>
                    );
                  }
                  const isCurrent = item === page;
                  return (
                    <Button
                      key={`page-${item}`}
                      variant={isCurrent ? "default" : "ghost"}
                      size="sm"
                      className={cn(
                        "size-7 p-0 text-xs font-mono transition-all cursor-pointer",
                        isCurrent
                          ? "bg-primary text-primary-foreground font-bold shadow-xs"
                          : "text-muted-foreground hover:text-foreground hover:bg-muted",
                      )}
                      disabled={isFetching}
                      onClick={() => setPage(item)}
                    >
                      {item}
                    </Button>
                  );
                })}
              </div>

              <Button
                variant="outline"
                size="sm"
                className="h-7 px-2.5 text-xs gap-1 cursor-pointer disabled:opacity-40"
                disabled={page >= totalPages || isFetching}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                <span>Próxima</span>
                <ChevronRight className="size-3.5" />
              </Button>
            </div>
          </div>
        )}
      </Card>
    </TooltipProvider>
  );
}
