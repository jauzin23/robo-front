"use client";

import { useEffect, useState } from "react";
import { getModels, resolveImageUrl, type ServerInfo } from "@/lib/api";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { AlertCircle, Loader2 } from "lucide-react";
import { RefreshCwIcon, ServerIcon } from "@/components/ui/icons";
import { NumberTicker } from "@/components/ui/number-ticker";
import { cn } from "@/lib/utils";

export default function ServersPage() {
  const [servers, setServers] = useState<ServerInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const fetchData = async (force = false) => {
    try {
      setLoading(true);
      setError(false);
      const data = await getModels(force);
      setServers(Array.isArray(data) ? data : []);
    } catch {
      setError(true);
      setServers([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const safeServers = Array.isArray(servers) ? servers : [];

  return (
    <div className="mx-auto flex w-full max-w-6xl xl:max-w-7xl flex-1 flex-col gap-6 px-6 sm:px-8 py-6">
      {/* Page header */}
      <div className="flex items-center justify-between">
        <div className="flex flex-col gap-1.5 pt-1">
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            Servidores
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground flex items-center gap-1">
            {!loading && safeServers.length > 0 && (
              <>
                <span className="font-semibold text-foreground">
                  <NumberTicker
                    value={safeServers.length}
                    className="text-foreground font-semibold inline-block"
                  />{" "}
                  disponíveis
                </span>
              </>
            )}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => fetchData(true)}
          disabled={loading}
          className="gap-1.5 text-xs h-8"
        >
          <RefreshCwIcon size={14} loading={loading} />
          Atualizar
        </Button>
      </div>

      {/* Table */}
      <Card className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
        <Table>
          <TableHeader className="bg-muted/40">
            <TableRow className="border-b border-border hover:bg-transparent">
              <TableHead className="pl-5 text-xs font-medium text-muted-foreground h-10">
                Servidor
              </TableHead>
              <TableHead className="pr-5 text-right text-xs font-medium text-muted-foreground h-10">
                Versão do Modelo
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={2} className="h-32 text-center">
                  <div className="flex items-center justify-center gap-2 text-muted-foreground text-xs">
                    <Loader2 className="size-4 animate-spin text-primary" />A
                    carregar servidores...
                  </div>
                </TableCell>
              </TableRow>
            ) : error ? (
              <TableRow>
                <TableCell colSpan={2} className="h-36 text-center">
                  <div className="flex flex-col items-center justify-center gap-2 text-muted-foreground">
                    <AlertCircle className="size-6 text-destructive/80" />
                    <span className="text-xs font-medium text-foreground">
                      Não foi possível carregar os servidores.
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => fetchData(true)}
                      className="mt-1 h-7 text-xs gap-1.5"
                    >
                      <RefreshCwIcon size={12} />
                      Tentar novamente
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ) : safeServers.length === 0 ? (
              <TableRow>
                <TableCell colSpan={2} className="h-32 text-center">
                  <div className="flex flex-col items-center gap-2 text-muted-foreground">
                    <ServerIcon size={32} className="opacity-30" />
                    <span className="text-xs">Nenhum servidor disponível.</span>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              safeServers.map((server) => {
                if (!server || !server.id) return null;
                const serverName = server.name || "Servidor";
                const initials = serverName.substring(0, 2).toUpperCase();
                const resolvedLogo = resolveImageUrl(server.logo_url);
                return (
                  <TableRow
                    key={server.id}
                    className="border-b border-border/40 hover:bg-muted/20 transition-colors"
                  >
                    {/* Servidor */}
                    <TableCell className="pl-5 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar className="size-9 border border-border ring-1 ring-border/50 shrink-0">
                          <AvatarImage
                            src={resolvedLogo}
                            alt={serverName}
                            className="object-cover"
                          />
                          <AvatarFallback className="bg-secondary text-[10px] font-bold text-foreground">
                            {initials}
                          </AvatarFallback>
                        </Avatar>
                        <span className="font-medium text-xs text-foreground">
                          {serverName}
                        </span>
                      </div>
                    </TableCell>

                    {/* Versão */}
                    <TableCell className="pr-5 py-3 text-right">
                      {server.latest_bot?.version ? (
                        <Badge
                          variant="outline"
                          className="font-mono text-[10px] gap-1 border-primary/20 text-primary bg-primary/5 font-medium"
                        >
                          {server.latest_bot.version}
                        </Badge>
                      ) : (
                        <span className="text-xs text-muted-foreground italic">
                          Indisponível
                        </span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
