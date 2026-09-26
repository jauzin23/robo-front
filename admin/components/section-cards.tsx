"use client";

import * as React from "react";
import Link from "next/link";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  CardContent,
} from "@/components/ui/card";
import {
  ActivityIcon,
  KeyRoundIcon,
  ServerIcon,
  ShieldAlertIcon,
} from "lucide-react";

export interface DashboardStats {
  licencasTotal: number;
  licencasAtivas: number;
  sessoesAtivas: number;
  servidoresTotal: number;
  modelosTotal: number;
  incidentesHoje?: number;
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
      {/* Indicador Principal: Frota Ativa (Foco Operacional Primário) */}
      <Card className="border-border bg-card">
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardDescription className="text-xs font-medium text-muted-foreground">
            Sessões em Execução
          </CardDescription>
          <div className="flex size-7 items-center justify-center rounded-md bg-muted text-foreground">
            <ActivityIcon className="size-4" />
          </div>
        </CardHeader>
        <CardContent className="space-y-1 pt-0">
          <CardTitle className="text-3xl font-semibold tracking-tight tabular-nums text-foreground">
            {loading ? "..." : stats.sessoesAtivas}
          </CardTitle>
          <p className="text-xs text-muted-foreground">
            {stats.sessoesAtivas === 0
              ? "Nenhuma instância ativa no momento"
              : `${stats.sessoesAtivas} ${stats.sessoesAtivas === 1 ? "instância conectada" : "instâncias conectadas"}`}
          </p>
        </CardContent>
      </Card>

      {/* Indicador 2: Licenças do Sistema */}
      <Card className="border-border bg-card">
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardDescription className="text-xs font-medium text-muted-foreground">
            Licenças Ativas
          </CardDescription>
          <div className="flex size-7 items-center justify-center rounded-md bg-muted text-foreground">
            <KeyRoundIcon className="size-4" />
          </div>
        </CardHeader>
        <CardContent className="space-y-1 pt-0">
          <CardTitle className="text-3xl font-semibold tracking-tight tabular-nums text-foreground">
            {loading ? "..." : stats.licencasAtivas}
          </CardTitle>
          <p className="text-xs text-muted-foreground">
            Total de {stats.licencasTotal} utilizadores registados
          </p>
        </CardContent>
      </Card>

      {/* Indicador 3: Infraestrutura e Modelos */}
      <Card className="border-border bg-card sm:col-span-2 lg:col-span-1">
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardDescription className="text-xs font-medium text-muted-foreground">
            Servidores e Modelos
          </CardDescription>
          <div className="flex size-7 items-center justify-center rounded-md bg-muted text-foreground">
            <ServerIcon className="size-4" />
          </div>
        </CardHeader>
        <CardContent className="space-y-1 pt-0">
          <CardTitle className="text-3xl font-semibold tracking-tight tabular-nums text-foreground">
            {loading ? "..." : stats.servidoresTotal}
          </CardTitle>
          <p className="text-xs text-muted-foreground">
            {stats.modelosTotal} {stats.modelosTotal === 1 ? "modelo ativo" : "modelos ativos"} em produção
          </p>
        </CardContent>
      </Card>
    </div>
  );
});
