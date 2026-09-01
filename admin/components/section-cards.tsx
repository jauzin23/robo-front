"use client";

import * as React from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardAction,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  KeyRoundIcon,
  ActivityIcon,
  ServerIcon,
  ShieldCheckIcon,
  CpuIcon,
  ArrowUpRightIcon,
  CheckCircle2Icon,
  RadioIcon,
  SparklesIcon,
} from "lucide-react";

export interface DashboardStats {
  licencasTotal: number;
  licencasAtivas: number;
  sessoesAtivas: number;
  servidoresTotal: number;
  modelosTotal: number;
}

interface SectionCardsProps {
  stats: DashboardStats;
  loading?: boolean;
}

export const SectionCards = React.memo(function SectionCards({
  stats,
  loading = false,
}: SectionCardsProps) {
  return (
    <div className="grid grid-cols-1 gap-4 *:data-[slot=card]:bg-linear-to-t *:data-[slot=card]:from-primary/5 *:data-[slot=card]:to-card *:data-[slot=card]:shadow-xs sm:grid-cols-2 lg:grid-cols-4 dark:*:data-[slot=card]:bg-card">
      {/* Card 1: Licenças */}
      <Card className="@container/card group hover:border-primary/40 transition-colors">
        <CardHeader>
          <CardDescription className="flex items-center justify-between">
            <span>Licenças</span>
            <Link
              href="/licencas"
              className="text-muted-foreground group-hover:text-primary transition-colors flex items-center gap-0.5 text-xs"
            >
              Ver <ArrowUpRightIcon className="size-3" />
            </Link>
          </CardDescription>
          <CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">
            {loading ? "..." : stats.licencasTotal}
          </CardTitle>
          <CardAction>
            <Badge
              variant="outline"
              className="gap-1 text-xs border-emerald-500/30 text-emerald-600 bg-emerald-500/10 dark:text-emerald-400 font-medium"
            >
              <KeyRoundIcon className="size-3" />
              {stats.licencasAtivas > 0
                ? `${stats.licencasAtivas} Ativas`
                : "Gerir"}
            </Badge>
          </CardAction>
        </CardHeader>
        <CardFooter className="flex-col items-start gap-1 text-xs text-muted-foreground">
          <div className="line-clamp-1 font-medium text-foreground">
            Chaves com HWID Lock associado
          </div>
          <div>Controlo total de acessos e validades</div>
        </CardFooter>
      </Card>

      {/* Card 2: Sessões Ativas */}
      <Card className="@container/card group hover:border-primary/40 transition-colors">
        <CardHeader>
          <CardDescription className="flex items-center justify-between">
            <span>Sessões Ativas</span>
            <Link
              href="/sessoes"
              className="text-muted-foreground group-hover:text-primary transition-colors flex items-center gap-0.5 text-xs"
            >
              Ver <ArrowUpRightIcon className="size-3" />
            </Link>
          </CardDescription>
          <CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">
            {loading ? "..." : stats.sessoesAtivas}
          </CardTitle>
          <CardAction>
            <Badge
              variant="outline"
              className={
                stats.sessoesAtivas > 0
                  ? "gap-1.5 text-xs border-emerald-500/40 text-emerald-600 bg-emerald-500/10 dark:text-emerald-400 font-medium"
                  : "gap-1.5 text-xs text-muted-foreground border-border/80"
              }
            >
              {stats.sessoesAtivas > 0 ? (
                <span className="relative flex size-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex size-2 rounded-full bg-emerald-500"></span>
                </span>
              ) : (
                <RadioIcon className="size-3" />
              )}
              {stats.sessoesAtivas > 0 ? "Em Execução" : "Sem Execuções"}
            </Badge>
          </CardAction>
        </CardHeader>
        <CardFooter className="flex-col items-start gap-1 text-xs text-muted-foreground">
          <div className="line-clamp-1 font-medium text-foreground">
            {stats.sessoesAtivas > 0
              ? `${stats.sessoesAtivas} bot(s) conectados aos servidores`
              : "Nenhum cliente ativo no momento"}
          </div>
          <div>Injeção de modelo via memória RAM</div>
        </CardFooter>
      </Card>

      {/* Card 3: Servidores GTA */}
      <Card className="@container/card group hover:border-primary/40 transition-colors">
        <CardHeader>
          <CardDescription className="flex items-center justify-between">
            <span>Servidores Suportados</span>
            <Link
              href="/servidores"
              className="text-muted-foreground group-hover:text-primary transition-colors flex items-center gap-0.5 text-xs"
            >
              Ver <ArrowUpRightIcon className="size-3" />
            </Link>
          </CardDescription>
          <CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">
            {loading ? "..." : stats.servidoresTotal}
          </CardTitle>
          <CardAction>
            <Badge
              variant="outline"
              className="gap-1 text-xs border-primary/30 text-primary bg-primary/5 font-medium"
            >
              <CpuIcon className="size-3" />
              {stats.modelosTotal} Modelos .pt
            </Badge>
          </CardAction>
        </CardHeader>
        <CardFooter className="flex-col items-start gap-1 text-xs text-muted-foreground">
          <div className="line-clamp-1 font-medium text-foreground">
            {stats.servidoresTotal} perfis de jogo configurados
          </div>
          <div>Pesos PyTorch encriptados por servidor</div>
        </CardFooter>
      </Card>

      {/* Card 4: Segurança & Engine */}
      <Card className="@container/card group hover:border-primary/40 transition-colors">
        <CardHeader>
          <CardDescription className="flex items-center justify-between">
            <span>Arquitetura de Segurança</span>
            <Link
              href="/configuracoes"
              className="text-muted-foreground group-hover:text-primary transition-colors flex items-center gap-0.5 text-xs"
            >
              Info <ArrowUpRightIcon className="size-3" />
            </Link>
          </CardDescription>
          <CardTitle className="text-2xl font-semibold tracking-tight text-foreground @[250px]/card:text-2xl">
            AES-256-GCM
          </CardTitle>
          <CardAction>
            <Badge
              variant="outline"
              className="gap-1 text-xs border-emerald-500/30 text-emerald-600 bg-emerald-500/10 dark:text-emerald-400 font-medium"
            >
              <ShieldCheckIcon className="size-3" />
              Protegido
            </Badge>
          </CardAction>
        </CardHeader>
        <CardFooter className="flex-col items-start gap-1 text-xs text-muted-foreground">
          <div className="line-clamp-1 font-medium text-foreground">
            Zero-Disk Footprint
          </div>
          <div>Chave única gerada por execução</div>
        </CardFooter>
      </Card>
    </div>
  );
});
