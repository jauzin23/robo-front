"use client";

import { useEffect, useState } from "react";
import { RefreshCw, History } from "lucide-react";
import { clienteSessoes, type ClienteSessao } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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
  const [page, setPage] = useState(1);
  const limit = 8;

  useEffect(() => {
    void loadSessions();
  }, [page]);

  async function loadSessions() {
    setLoading(true);
    try {
      const data = await clienteSessoes(limit, (page - 1) * limit);

      if (Array.isArray(data)) {
        // Legacy array format
        setSessions(data);
        setTotal(data.length);
      } else {
        // New paginated object format
        setSessions(data?.rows || []);
        setTotal(data?.total || 0);
      }
    } catch (err) {
      console.error("Failed to load sessions:", err);
      setSessions([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
      <CardHeader className="flex flex-row items-center justify-between border-b border-border p-4 sm:p-5">
        <div className="flex flex-col gap-1">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <History className="size-4 text-primary" />
            Histórico de Sessões
          </CardTitle>
          <CardDescription className="text-xs">
            {loading
              ? "A carregar registos..."
              : total > 0
              ? `${total} sessões registadas`
              : "Sem sessões registadas ainda."}
          </CardDescription>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="h-8 text-xs gap-1.5"
          onClick={() => void loadSessions()}
          disabled={loading}
        >
          <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
          Atualizar
        </Button>
      </CardHeader>
      <CardContent className="p-0">
        <div className="max-h-[300px] overflow-y-auto">
          <Table>
            <TableHeader className="sticky top-0 z-10 bg-muted/50 backdrop-blur-xs">
              <TableRow className="border-b border-border">
                <TableHead className="pl-5 text-xs font-medium text-muted-foreground">
                  Servidor
                </TableHead>
                <TableHead className="text-xs font-medium text-muted-foreground">
                  Início
                </TableHead>
                <TableHead className="text-xs font-medium text-muted-foreground">
                  Duração
                </TableHead>
                <TableHead className="pr-5 text-right text-xs font-medium text-muted-foreground">
                  Estado
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {!sessions || sessions.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={4}
                    className="px-5 py-8 text-center text-xs text-muted-foreground"
                  >
                    {loading ? "A carregar histórico..." : "Sem sessões registadas ainda."}
                  </TableCell>
                </TableRow>
              ) : (
                sessions.map((s) => (
                  <TableRow key={s.id} className="transition-colors hover:bg-muted/30 border-b border-border/40">
                    <TableCell className="pl-5 font-semibold text-foreground text-xs">
                      {s.servidor || "N/A"}
                    </TableCell>
                    <TableCell className="text-muted-foreground font-mono text-xs">
                      {formatDateTime(s.inicio_em)}
                    </TableCell>
                    <TableCell className="text-foreground font-mono text-xs tabular-nums">
                      {formatDuration(s.duracao_segundos)}
                    </TableCell>
                    <TableCell className="pr-5 text-right">
                      <OutcomeBadge value={s.estado} />
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </CardContent>
      {total > limit && (
        <div className="border-t border-border px-4 py-2.5 flex items-center justify-between bg-muted/20 text-xs">
          <div className="text-[11px] text-muted-foreground font-mono">
            Página {page} de {Math.ceil(total / limit)}
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              className="h-7 px-2.5 text-xs"
              disabled={page === 1 || loading}
              onClick={() => setPage((p) => p - 1)}
            >
              Anterior
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-7 px-2.5 text-xs"
              disabled={page >= Math.ceil(total / limit) || loading}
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
