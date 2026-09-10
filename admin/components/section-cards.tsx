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
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {/* Card 1: Licenças */}
      <Card className="hover:border-primary/40 transition-colors">
        <CardHeader className="pb-2">
          <CardDescription className="flex items-center justify-between text-xs font-medium">
            <span>Total de Licenças</span>
            <Link
              href="/licencas"
              className="text-muted-foreground hover:text-primary transition-colors flex items-center gap-0.5 text-xs"
            >
              Ver <ArrowUpRightIcon className="size-3" />
            </Link>
          </CardDescription>
          <CardTitle className="text-3xl font-bold tabular-nums">
            {loading ? "..." : stats.licencasTotal}
          </CardTitle>
        </CardHeader>
        <CardFooter className="pt-0 text-[11px] text-muted-foreground font-mono">
          {stats.licencasAtivas} ativas no sistema
        </CardFooter>
      </Card>

      {/* Card 2: Sessões Ativas */}
      <Card className="hover:border-primary/40 transition-colors">
        <CardHeader className="pb-2">
          <CardDescription className="flex items-center justify-between text-xs font-medium">
            <span>Sessões em Execução</span>
            <Link
              href="/sessoes"
              className="text-muted-foreground hover:text-primary transition-colors flex items-center gap-0.5 text-xs"
            >
              Ver <ArrowUpRightIcon className="size-3" />
            </Link>
          </CardDescription>
          <CardTitle className="text-3xl font-bold tabular-nums">
            {loading ? "..." : stats.sessoesAtivas}
          </CardTitle>
        </CardHeader>
        <CardFooter className="pt-0 text-[11px] text-muted-foreground font-mono">
          Instâncias ativas em tempo real
        </CardFooter>
      </Card>

      {/* Card 3: Servidores */}
      <Card className="hover:border-primary/40 transition-colors">
        <CardHeader className="pb-2">
          <CardDescription className="flex items-center justify-between text-xs font-medium">
            <span>Servidores Configurados</span>
            <Link
              href="/servidores"
              className="text-muted-foreground hover:text-primary transition-colors flex items-center gap-0.5 text-xs"
            >
              Ver <ArrowUpRightIcon className="size-3" />
            </Link>
          </CardDescription>
          <CardTitle className="text-3xl font-bold tabular-nums">
            {loading ? "..." : stats.servidoresTotal}
          </CardTitle>
        </CardHeader>
        <CardFooter className="pt-0 text-[11px] text-muted-foreground font-mono">
          {stats.modelosTotal} modelos neurais associados
        </CardFooter>
      </Card>
    </div>
  );
});
