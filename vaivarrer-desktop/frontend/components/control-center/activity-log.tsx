"use client";

import { useEffect, useState } from "react";
import { RefreshCw, History } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { clienteSessoes, type ClienteSessao } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { NumberTicker } from "@/components/ui/number-ticker";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";

function formatDuration(totalSeconds: number) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${hours.toString().padStart(2, "0")}:${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
}

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("pt-PT", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(value));
}

function OutcomeBadge({ value }: { value: ClienteSessao["estado"] }) {
  if (value === "ativa") {
    return (
      <Badge
        variant="outline"
        className="font-mono text-[10px] uppercase gap-1 border-emerald-500/30 text-emerald-600 bg-emerald-500/10 dark:text-emerald-400 font-medium"
      >
        <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
        Ativa
      </Badge>
    );
  }
  if (value === "concluida") {
    return (
      <Badge
        variant="secondary"
        className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground bg-muted/60"
      >
        Concluída
      </Badge>
    );
  }
  return null;
}

export function ActivityLog() {
  const [sessions, setSessions] = useState<ClienteSessao[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [page, setPage] = useState(1);
  const limit = 5;

  useEffect(() => {
    let active = true;

    async function fetchData() {
      setLoading(true);
      try {
        const data = await clienteSessoes(limit, (page - 1) * limit);
        if (!active) return;

        if (Array.isArray(data)) {
          setSessions(data);
          setTotal(data.length);
        } else {
          setSessions(data?.rows || []);
          setTotal(data?.total || 0);
        }
      } catch (err) {
        if (!active) return;
        console.error("Failed to load sessions:", err);
        setSessions([]);
        setTotal(0);
      } finally {
        if (active) setLoading(false);
      }
    }

    void fetchData();

    return () => {
      active = false;
    };
  }, [page]);

  async function handleRefresh() {
    setIsRefreshing(true);
    try {
      const data = await clienteSessoes(limit, (page - 1) * limit);

      if (Array.isArray(data)) {
        setSessions(data);
        setTotal(data.length);
      } else {
        setSessions(data?.rows || []);
        setTotal(data?.total || 0);
      }
    } catch (err) {
      console.error("Failed to load sessions:", err);
      setSessions([]);
      setTotal(0);
    } finally {
      // Breve pausa para transição suave de rotação/estado
      setTimeout(() => {
        setIsRefreshing(false);
      }, 350);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / limit));

  useEffect(() => {
    if (total > 0 && page > totalPages) {
      setPage(totalPages);
    }
  }, [total, totalPages, page]);

  return (
    <Card className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
      <CardHeader className="flex flex-row items-center justify-between border-b border-border p-4 sm:p-5">
        <div className="flex flex-col gap-1">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <History className="size-4 text-primary" />
            Histórico de Sessões
          </CardTitle>
          <div className="text-xs text-muted-foreground min-h-[1.25rem] flex items-center">
            <AnimatePresence mode="wait">
              {loading ? (
                <motion.span
                  key="loading"
                  initial={{ opacity: 0, y: -2 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 2 }}
                  transition={{ duration: 0.2 }}
                >
                  A carregar registos...
                </motion.span>
              ) : isRefreshing ? (
                <motion.span
                  key="refreshing"
                  initial={{ opacity: 0, y: -2 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 2 }}
                  transition={{ duration: 0.2 }}
                  className="text-primary font-medium flex items-center gap-1.5"
                >
                  <RefreshCw className="size-3 animate-spin" />A sincronizar
                  registos...
                </motion.span>
              ) : (
                <motion.span
                  key={`loaded-${total}`}
                  initial={{ opacity: 0, y: -2 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 2 }}
                  transition={{ duration: 0.2 }}
                  className="flex items-center gap-1"
                >
                  {total > 0 ? (
                    <>
                      <NumberTicker
                        value={total}
                        className="font-semibold text-foreground"
                      />{" "}
                      <span>
                        {total === 1
                          ? "sessão registada"
                          : "sessões registadas"}
                      </span>
                    </>
                  ) : (
                    "Sem sessões registadas ainda."
                  )}
                </motion.span>
              )}
            </AnimatePresence>
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="h-8 text-xs gap-1.5 transition-all"
          onClick={() => void handleRefresh()}
          disabled={loading || isRefreshing}
        >
          <RefreshCw
            className={cn(
              "size-3.5 transition-transform",
              (loading || isRefreshing) && "animate-spin text-primary",
            )}
          />
          <span>Atualizar</span>
        </Button>
      </CardHeader>

      <CardContent className="p-0">
        <ScrollArea className="max-h-[640px] w-full">
          <table className="w-full text-xs">
            <thead className="sticky top-0 z-10 bg-muted/90 backdrop-blur-xs border-b border-border text-muted-foreground select-none">
              <tr className="border-b border-border/60">
                <th className="h-10 px-5 text-left font-medium w-[35%]">
                  Servidor
                </th>
                <th className="h-10 px-4 text-left font-medium w-[30%]">
                  Início
                </th>
                <th className="h-10 px-4 text-left font-medium w-[18%]">
                  Duração
                </th>
                <th className="h-10 px-5 text-right font-medium w-[17%]">
                  Estado
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {loading ? (
                <tr>
                  <td
                    colSpan={4}
                    className="py-14 text-center text-xs text-muted-foreground"
                  >
                    <div className="flex items-center justify-center gap-2">
                      <RefreshCw className="size-4 animate-spin text-primary" />
                      <span>A carregar histórico...</span>
                    </div>
                  </td>
                </tr>
              ) : !sessions || sessions.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="py-14 text-center text-xs text-muted-foreground"
                  >
                    Sem sessões registadas ainda.
                  </td>
                </tr>
              ) : (
                sessions.map((s) => (
                  <tr
                    key={s.id}
                    className="hover:bg-muted/30 transition-colors"
                  >
                    <td className="px-5 py-3.5 font-semibold text-foreground truncate max-w-[240px] xl:max-w-[400px]">
                      {s.servidor || "N/A"}
                    </td>
                    <td className="px-4 py-3.5 text-muted-foreground font-mono">
                      {formatDateTime(s.inicio_em)}
                    </td>
                    <td className="px-4 py-3.5 text-foreground font-mono tabular-nums">
                      {formatDuration(s.duracao_segundos)}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="flex justify-end">
                        <OutcomeBadge value={s.estado} />
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </ScrollArea>
      </CardContent>

      {total > 0 && (
        <div className="border-t border-border px-4 py-2.5 flex items-center justify-between bg-muted/20 text-xs">
          <div className="text-[11px] text-muted-foreground font-mono flex items-center gap-1">
            Página{" "}
            <NumberTicker
              value={page}
              className="text-foreground font-semibold"
            />{" "}
            de{" "}
            <NumberTicker
              value={totalPages}
              className="text-foreground font-semibold"
            />
            <span className="text-muted-foreground/70 ml-1">
              ({total} {total === 1 ? "sessão" : "sessões"})
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              className="h-7 px-2.5 text-xs"
              disabled={page <= 1 || loading || isRefreshing}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Anterior
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-7 px-2.5 text-xs"
              disabled={page >= totalPages || loading || isRefreshing}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Próxima
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
