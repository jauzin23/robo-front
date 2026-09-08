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
    <div className="grid grid-cols-1 gap-4 *:data-[slot=card]:bg-linear-to-t *:data-[slot=card]:from-primary/5 *:data-[slot=card]:to-card *:data-[slot=card]:shadow-xs sm:grid-cols-2 lg:grid-cols-3 dark:*:data-[slot=card]:bg-card">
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
        </CardHeader>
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
        </CardHeader>
      </Card>

      {/* Card 3: Servidores */}
      <Card className="@container/card group hover:border-primary/40 transition-colors">
        <CardHeader>
          <CardDescription className="flex items-center justify-between">
            <span>Servidores</span>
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
        </CardHeader>
      </Card>
    </div>
  );
});
