"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { RefreshCwIcon, HistoryIcon } from "@/components/ui/icons";
import {
  clienteSessoes,
  resolveImageUrl,
  type ClienteSessao,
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

// 5 itens fixos por página para manter altura estável de 260px no corpo da tabela
const PAGE_SIZE = 5;

// Cache global em memória persistente entre transições de página/rotas (evita flash de skeletons ao voltar)
type PageCacheEntry = {
  rows: ClienteSessao[];
  total: number;
  fetchedAt: number;
};
const globalSessionCache = new Map<number, PageCacheEntry>();

export function ActivityLog() {
  const cachedPage1 = globalSessionCache.get(1);

  const [sessions, setSessions] = useState<ClienteSessao[]>(() => cachedPage1?.rows ?? []);
  const [total, setTotal] = useState<number>(() => cachedPage1?.total ?? 0);
  const [initialLoading, setInitialLoading] = useState<boolean>(() => !cachedPage1);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [page, setPage] = useState(1);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  // Pré-carregamento suave em segundo plano da página seguinte
  const prefetchNextPage = useCallback((nextPage: number, totalCount: number) => {
    if (nextPage <= Math.ceil(totalCount / PAGE_SIZE) && !globalSessionCache.has(nextPage)) {
      const offset = (nextPage - 1) * PAGE_SIZE;
      clienteSessoes(PAGE_SIZE, offset)
        .then((res) => {
          const r = Array.isArray(res) ? res : res?.rows || [];
          const t = Array.isArray(res) ? res.length : res?.total || 0;
          globalSessionCache.set(nextPage, { rows: r, total: t, fetchedAt: Date.now() });
        })
        .catch(() => {});
    }
  }, []);

  // Carregamento de página suave (padrão SWR: dados em cache aparecem em 0ms; revalidação ocorre em 2º plano)
  const loadPage = useCallback(
    async (targetPage: number, forceRefresh = false) => {
      const cached = globalSessionCache.get(targetPage);
      const isFresh = cached && Date.now() - cached.fetchedAt < 30_000;

      if (!forceRefresh && cached) {
        setSessions(cached.rows);
        setTotal(cached.total);
        setInitialLoading(false);

        // Se ainda está fresca, não faz novo pedido à rede
        if (isFresh) {
          prefetchNextPage(targetPage + 1, cached.total);
          return;
        }
      }

      // Se não há cache de todo para esta página, ativa o estado de carregamento
      if (!cached) {
        setInitialLoading(true);
      }

      try {
        const offset = (targetPage - 1) * PAGE_SIZE;
        const data = await clienteSessoes(PAGE_SIZE, offset);

        const rows: ClienteSessao[] = Array.isArray(data) ? data : data?.rows || [];
        const totalCount: number = Array.isArray(data) ? data.length : data?.total || 0;

        globalSessionCache.set(targetPage, { rows, total: totalCount, fetchedAt: Date.now() });
        setSessions(rows);
        setTotal(totalCount);

        prefetchNextPage(targetPage + 1, totalCount);
      } catch (err) {
        console.error("Falha ao carregar histórico de sessões:", err);
      } finally {
        setInitialLoading(false);
        setIsRefreshing(false);
      }
    },
    [prefetchNextPage],
  );

  // Efeito de mudança de página
  useEffect(() => {
    void loadPage(page);
  }, [page, loadPage]);

  // Atualização silenciosa pós-sessão (quando o bot termina, recarrega os dados sem flash de skeletons)
  useEffect(() => {
    const handleSessionCompleted = () => {
      globalSessionCache.clear();
      void loadPage(1, true);
    };

    if (typeof window !== "undefined") {
      window.addEventListener("vaivarrer:session_finished", handleSessionCompleted);
    }
    return () => {
      if (typeof window !== "undefined") {
        window.removeEventListener("vaivarrer:session_finished", handleSessionCompleted);
      }
    };
  }, [loadPage]);

  // Atualização manual pelo utilizador (anti-junky: mantém os dados atuais nítidos enquanto atualiza)
  const handleRefresh = async () => {
    setIsRefreshing(true);
    globalSessionCache.delete(page);
    await loadPage(page, true);
  };

  // Intervalo numérico inteligente de páginas para paginação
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
        {/* Cabeçalho */}
        <CardHeader className="flex flex-row items-center justify-between border-b border-border p-4 sm:p-5">
          <div>
            <CardTitle className="text-sm sm:text-base font-bold tracking-tight text-foreground">
              Histórico de Sessões
            </CardTitle>
            <p className="text-xs text-muted-foreground mt-0.5">
              Registo de execuções do agente de automação.
            </p>
          </div>

          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs gap-1.5 font-medium border-border/80 hover:bg-secondary/60 cursor-pointer focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 focus-visible:outline-none"
            onClick={handleRefresh}
            disabled={isRefreshing}
            aria-label="Atualizar histórico de sessões"
          >
            <RefreshCwIcon
              size={14}
              loading={isRefreshing}
              className={isRefreshing ? "text-primary" : undefined}
            />
            <span>{isRefreshing ? "A atualizar..." : "Atualizar"}</span>
          </Button>
        </CardHeader>

        {/* Linha Fina Indicadora de Atualização em Segundo Plano (Zero salto de altura) */}
        <div className="h-0.5 w-full bg-transparent overflow-hidden relative">
          {isRefreshing && (
            <div className="absolute inset-0 bg-primary/80 animate-pulse transition-opacity duration-200" />
          )}
        </div>

        {/* Tabela de Sessões com Geometria Fixa para Zero Layout Shift (CLS = 0) */}
        <CardContent className="p-0">
          <div className="w-full overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-muted/50 border-b border-border text-muted-foreground font-medium select-none">
                <tr>
                  <th scope="col" className="h-9 px-5 text-left font-medium w-[40%]">
                    Servidor
                  </th>
                  <th scope="col" className="h-9 px-4 text-left font-medium w-[25%]">
                    Início
                  </th>
                  <th scope="col" className="h-9 px-4 text-center font-medium w-[15%]">
                    Ações
                  </th>
                  <th scope="col" className="h-9 px-5 text-right font-medium w-[20%]">
                    Duração
                  </th>
                </tr>
              </thead>

              {/* Altura mínima consistente de 260px (5 linhas x 52px) */}
              <tbody className="divide-y divide-border/40 min-h-[260px]">
                {initialLoading ? (
                  Array.from({ length: PAGE_SIZE }).map((_, idx) => (
                    <tr key={`skeleton-${idx}`} className="h-[52px]">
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
                  <tr className="h-[260px]">
                    <td
                      colSpan={4}
                      className="py-14 text-center text-xs text-muted-foreground"
                    >
                      <div className="flex flex-col items-center justify-center gap-2">
                        <div className="flex size-10 items-center justify-center rounded-full bg-muted/60 text-muted-foreground">
                          <HistoryIcon size={20} />
                        </div>
                        <p className="font-semibold text-foreground">
                          Ainda não existem sessões registadas
                        </p>
                        <p className="text-[11px] text-muted-foreground max-w-xs">
                          Inicia o agente de automação num servidor para veres aqui o teu histórico de execuções.
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  sessions.map((s) => {
                    const logoSrc = resolveImageUrl(s.servidor_logo_url);
                    const serverInitials = (s.servidor || "VV")
                      .substring(0, 2)
                      .toUpperCase();

                    return (
                      <tr
                        key={s.id}
                        className="h-[52px] transition-colors hover:bg-muted/30"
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
                              <span className="cursor-help hover:text-foreground transition-colors font-mono text-[11px] tabular-nums">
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
                            <span className="text-muted-foreground/60 select-none font-mono">
                              -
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

        {/* Rodapé: Paginação Acessível e Suave */}
        {total > 0 && (
          <div className="border-t border-border px-4 py-2.5 flex items-center justify-between bg-muted/20 text-xs select-none">
            {/* Texto de Contagem com Numeração Tabular */}
            <div className="text-[11px] text-muted-foreground font-mono tabular-nums">
              Página <strong className="text-foreground">{page}</strong> de{" "}
              <strong className="text-foreground">{totalPages}</strong>{" "}
              <span className="text-muted-foreground/70">
                ({total} {total === 1 ? "sessão" : "sessões"})
              </span>
            </div>

            {/* Botões de Troca com Foco Visível */}
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="sm"
                className="h-7 px-2.5 text-xs gap-1 cursor-pointer disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 focus-visible:outline-none"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                aria-label="Ir para a página anterior"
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
                        aria-hidden="true"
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
                        "size-7 p-0 text-xs font-mono transition-all cursor-pointer focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 focus-visible:outline-none",
                        isCurrent
                          ? "bg-primary text-primary-foreground font-bold shadow-xs"
                          : "text-muted-foreground hover:text-foreground hover:bg-muted",
                      )}
                      onClick={() => setPage(item)}
                      aria-label={`Ir para a página ${item}`}
                      aria-current={isCurrent ? "page" : undefined}
                    >
                      {item}
                    </Button>
                  );
                })}
              </div>

              <Button
                variant="outline"
                size="sm"
                className="h-7 px-2.5 text-xs gap-1 cursor-pointer disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 focus-visible:outline-none"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                aria-label="Ir para a página seguinte"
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
