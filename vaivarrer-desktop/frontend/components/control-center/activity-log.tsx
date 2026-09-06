"use client";

import { useEffect, useState } from "react";
import { RefreshCw, History } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { clienteSessoes, type ClienteSessao } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { NumberTicker } from "@/components/ui/number-ticker";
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
  const limit = 20;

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

  const totalPages = Math.ceil(total / limit) || 1;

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
                  <RefreshCw className="size-3 animate-spin" />
                  A sincronizar registos...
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
                      <NumberTicker value={total} className="font-semibold text-foreground" />{" "}
                      <span>{total === 1 ? "sessão registada" : "sessões registadas"}</span>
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
          <RefreshCw className={cn("size-3.5 transition-transform", (loading || isRefreshing) && "animate-spin text-primary")} />
          <span>Atualizar</span>
        </Button>
      </CardHeader>

      <CardContent className="p-0">
        {/* HEADER DA TABELA - FIXO FORA DO SCROLL CONTAINER */}
        <div className="grid grid-cols-12 gap-3 px-5 py-3 border-b border-border bg-muted/40 text-xs font-medium text-muted-foreground select-none">
          <div className="col-span-4">Servidor</div>
          <div className="col-span-4">Início</div>
          <div className="col-span-2">Duração</div>
          <div className="col-span-2 text-right">Estado</div>
        </div>

        {/* CONTAINER DO SCROLL */}
        <div className="relative">
          <div className="max-h-[300px] overflow-y-auto overscroll-contain divide-y divide-border/40">
            {loading ? (
              <div className="px-5 py-10 text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
                <RefreshCw className="size-4 animate-spin text-primary" />
                A carregar histórico...
              </div>
            ) : !sessions || sessions.length === 0 ? (
              <div className="px-5 py-10 text-center text-xs text-muted-foreground">
                Sem sessões registadas ainda.
              </div>
            ) : (
              sessions.map((s) => (
                <div
                  key={s.id}
                  className="grid grid-cols-12 gap-3 px-5 py-3.5 items-center hover:bg-muted/30 transition-colors text-xs"
                >
                  <div className="col-span-4 font-semibold text-foreground truncate">
                    {s.servidor || "N/A"}
                  </div>
                  <div className="col-span-4 text-muted-foreground font-mono">
                    {formatDateTime(s.inicio_em)}
                  </div>
                  <div className="col-span-2 text-foreground font-mono tabular-nums">
                    {formatDuration(s.duracao_segundos)}
                  </div>
                  <div className="col-span-2 flex justify-end">
                    <OutcomeBadge value={s.estado} />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </CardContent>

      {total > limit && (
        <div className="border-t border-border px-4 py-2.5 flex items-center justify-between bg-muted/20 text-xs">
          <div className="text-[11px] text-muted-foreground font-mono flex items-center gap-1">
            Página <NumberTicker value={page} className="text-foreground font-semibold" /> de{" "}
            <NumberTicker value={totalPages} className="text-foreground font-semibold" />
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              className="h-7 px-2.5 text-xs"
              disabled={page === 1 || loading || isRefreshing}
              onClick={() => setPage((p) => p - 1)}
            >
              Anterior
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-7 px-2.5 text-xs"
              disabled={page >= totalPages || loading || isRefreshing}
              onClick={() => setPage((p) => p + 1)}
            >
              Próxima
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
