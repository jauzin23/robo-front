"use client";

import * as React from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  XAxis,
  YAxis,
} from "recharts";
import { useIsMobile } from "@/hooks/use-mobile";
import { apiGet } from "@/lib/api";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ActivityIcon, Loader2Icon } from "lucide-react";

export interface ActivityDataPoint {
  date: string;
  sessoes: number;
  concluidas?: number;
  conexoes?: number;
  ativas?: number;
}

const chartConfig = {
  sessoes: {
    label: "Total de Execuções",
    color: "var(--foreground)",
  },
  concluidas: {
    label: "Sessões Concluídas",
    color: "var(--muted-foreground)",
  },
} satisfies ChartConfig;

interface ChartAreaInteractiveProps {
  data?: ActivityDataPoint[];
  refreshKey?: number;
}

export const ChartAreaInteractive = React.memo(function ChartAreaInteractive({
  data,
  refreshKey,
}: ChartAreaInteractiveProps) {
  const isMobile = useIsMobile();
  const [timeRange, setTimeRange] = React.useState("24h");
  const [apiData, setApiData] = React.useState<ActivityDataPoint[] | null>(null);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    if (isMobile) {
      setTimeRange("24h");
    }
  }, [isMobile]);

  React.useEffect(() => {
    if (data && data.length > 0) return;

    let isMounted = true;
    setLoading(true);
    apiGet(`/admin/sessoes/atividade?range=${timeRange}`)
      .then((res) => {
        if (isMounted && Array.isArray(res)) {
          setApiData(res);
        }
      })
      .catch((err) => {
        console.error("Falha ao carregar atividade de sessões:", err);
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [timeRange, data, refreshKey]);

  const chartData = React.useMemo(() => {
    const sourceData = data && data.length > 0 ? data : apiData;

    if (sourceData && sourceData.length > 0) {
      return sourceData.map((d) => ({
        date: d.date,
        sessoes: Number(d.sessoes) || 0,
        concluidas: Number(d.concluidas ?? d.conexoes) || 0,
        ativas: Number(d.ativas) || 0,
      }));
    }

    const baseline: ActivityDataPoint[] = [];
    const count = timeRange === "30d" ? 30 : timeRange === "7d" ? 7 : 24;
    const now = new Date();

    for (let i = count - 1; i >= 0; i--) {
      if (timeRange === "24h") {
        const d = new Date(now.getTime() - i * 3600 * 1000);
        const hourStr = `${d.getHours().toString().padStart(2, "0")}:00`;
        baseline.push({
          date: hourStr,
          sessoes: 0,
          concluidas: 0,
          conexoes: 0,
          ativas: 0,
        });
      } else {
        const d = new Date(now.getTime() - i * 86400 * 1000);
        const dayStr = `${d.getDate().toString().padStart(2, "0")}/${(d.getMonth() + 1).toString().padStart(2, "0")}`;
        baseline.push({
          date: dayStr,
          sessoes: 0,
          concluidas: 0,
          conexoes: 0,
          ativas: 0,
        });
      }
    }
    return baseline;
  }, [data, apiData, timeRange]);

  const totalPeriodExecucoes = React.useMemo(() => {
    return chartData.reduce((acc, curr) => acc + (curr.sessoes || 0), 0);
  }, [chartData]);

  const totalPeriodConcluidas = React.useMemo(() => {
    return chartData.reduce((acc, curr) => acc + (Number(curr.concluidas) || 0), 0);
  }, [chartData]);

  const questionTitle =
    timeRange === "24h"
      ? "Volume de execuções nas últimas 24 horas"
      : timeRange === "7d"
      ? "Volume de execuções nos últimos 7 dias"
      : "Volume de execuções nos últimos 30 dias";

  return (
    <Card className="border-border bg-card">
      <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between pb-4">
        <div>
          <CardTitle className="text-base font-semibold tracking-tight text-foreground flex items-center gap-2">
            {questionTitle}
            {loading && (
              <Loader2Icon className="size-3.5 animate-spin text-muted-foreground" />
            )}
          </CardTitle>
          <CardDescription className="text-xs text-muted-foreground mt-0.5">
            {totalPeriodExecucoes === 0
              ? "Sem execuções no período selecionado."
              : `${totalPeriodExecucoes} ${totalPeriodExecucoes === 1 ? "execução registada" : "execuções registadas"} (${totalPeriodConcluidas} concluídas)`}
          </CardDescription>
        </div>
        <CardAction>
          <ToggleGroup
            selectionMode="single"
            selectedKeys={timeRange ? [timeRange] : ["24h"]}
            onSelectionChange={(value) => {
              const selected = Array.from(value)[0] as string;
              if (selected) setTimeRange(selected);
            }}
            variant="outline"
            className="flex gap-1"
          >
            <ToggleGroupItem id="24h" className="text-xs px-2.5 py-1 h-8">
              24h
            </ToggleGroupItem>
            <ToggleGroupItem id="7d" className="text-xs px-2.5 py-1 h-8">
              7 dias
            </ToggleGroupItem>
            <ToggleGroupItem id="30d" className="text-xs px-2.5 py-1 h-8">
              30 dias
            </ToggleGroupItem>
          </ToggleGroup>
        </CardAction>
      </CardHeader>
      <CardContent className="px-2 pt-2 sm:px-6">
        <ChartContainer
          config={chartConfig}
          className="aspect-auto h-[220px] w-full transition-opacity duration-150"
          style={{ opacity: loading ? 0.6 : 1 }}
        >
          <AreaChart data={chartData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
            <defs>
              <linearGradient id="fillSessoesNeutral" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="var(--foreground)" stopOpacity={0.15} />
                <stop offset="95%" stopColor="var(--foreground)" stopOpacity={0.0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} strokeDasharray="2 4" stroke="var(--border)" opacity={0.6} />
            <XAxis
              dataKey="date"
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              minTickGap={32}
              tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
            />
            <YAxis
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
              allowDecimals={false}
            />
            <ChartTooltip
              cursor={{ strokeDasharray: "2 2", stroke: "var(--border)" }}
              content={
                <ChartTooltipContent
                  className="rounded-md border border-border bg-popover p-2.5 shadow-sm text-xs"
                  indicator="line"
                />
              }
            />
            <Area
              dataKey="sessoes"
              type="monotone"
              fill="url(#fillSessoesNeutral)"
              stroke="var(--foreground)"
              strokeWidth={1.5}
            />
          </AreaChart>
        </ChartContainer>
      </CardContent>
    </Card>
  );
});
