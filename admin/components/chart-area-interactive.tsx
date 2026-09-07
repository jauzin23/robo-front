"use client";

import * as React from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  XAxis,
  ResponsiveContainer,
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
    color: "var(--primary)",
  },
  concluidas: {
    label: "Sessões Concluídas",
    color: "var(--chart-2)",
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

  // Fetch real historical activity from the API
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

  // Real chart data with clean zero-baseline when no activity exists yet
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

  return (
    <Card className="@container/card">
      <CardHeader>
        <div>
          <CardTitle className="flex items-center gap-2 text-lg sm:text-xl font-semibold">
            <ActivityIcon className="size-5 text-primary" />
            Atividade de Sessões e Execuções
            {loading && (
              <Loader2Icon className="size-4 animate-spin text-muted-foreground ml-1" />
            )}
          </CardTitle>
          <CardDescription>
            {totalPeriodExecucoes === 0
              ? "Sem execuções registadas no período"
              : `${totalPeriodExecucoes} ${totalPeriodExecucoes === 1 ? "execução" : "execuções"} (${totalPeriodConcluidas} ${totalPeriodConcluidas === 1 ? "concluída" : "concluídas"})`}
          </CardDescription>
        </div>
        <CardAction>
          <ToggleGroup
            selectionMode="single"
            selectedKeys={timeRange ? [timeRange] : []}
            onSelectionChange={(value) => {
              setTimeRange((Array.from(value)[0] as string) ?? "24h");
            }}
            variant="outline"
            className="hidden *:data-[slot=toggle-group-item]:px-4! @[767px]/card:flex"
          >
            <ToggleGroupItem id="24h">24 Horas</ToggleGroupItem>
            <ToggleGroupItem id="7d">7 Dias</ToggleGroupItem>
            <ToggleGroupItem id="30d">30 Dias</ToggleGroupItem>
          </ToggleGroup>
          <Select
            aria-label="Selecionar período"
            value={timeRange}
            onChange={(value) => {
              if (value !== null) {
                setTimeRange(String(value));
              }
            }}
          >
            <SelectTrigger
              className="flex w-36 **:data-[slot=select-value]:block **:data-[slot=select-value]:truncate @[767px]/card:hidden"
              size="sm"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="rounded-xl">
              <SelectItem id="24h" className="rounded-lg">
                24 Horas
              </SelectItem>
              <SelectItem id="7d" className="rounded-lg">
                7 Dias
              </SelectItem>
              <SelectItem id="30d" className="rounded-lg">
                30 Dias
              </SelectItem>
            </SelectContent>
          </Select>
        </CardAction>
      </CardHeader>
      <CardContent className="px-2 pt-4 sm:px-6 sm:pt-6">
        <ChartContainer
          config={chartConfig}
          className="aspect-auto h-[260px] w-full transition-opacity duration-200"
          style={{ opacity: loading ? 0.6 : 1 }}
        >
          <AreaChart data={chartData}>
            <defs>
              <linearGradient id="fillSessoes" x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="5%"
                  stopColor="var(--primary)"
                  stopOpacity={0.7}
                />
                <stop
                  offset="95%"
                  stopColor="var(--primary)"
                  stopOpacity={0.05}
                />
              </linearGradient>
              <linearGradient id="fillConcluidas" x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="5%"
                  stopColor="var(--chart-2)"
                  stopOpacity={0.7}
                />
                <stop
                  offset="95%"
                  stopColor="var(--chart-2)"
                  stopOpacity={0.05}
                />
              </linearGradient>
            </defs>
            <CartesianGrid
              vertical={false}
              strokeDasharray="3 3"
              opacity={0.25}
            />
            <XAxis
              dataKey="date"
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              minTickGap={28}
            />
            <ChartTooltip
              cursor={{ strokeDasharray: "3 3", stroke: "var(--border)" }}
              content={
                <ChartTooltipContent
                  className="p-3.5 gap-2.5 rounded-xl shadow-xl border bg-popover/95 backdrop-blur-md min-w-[180px]"
                  indicator="dot"
                />
              }
            />
            <Area
              dataKey="sessoes"
              type="monotone"
              fill="url(#fillSessoes)"
              stroke="var(--primary)"
              strokeWidth={2}
            />
            <Area
              dataKey="concluidas"
              type="monotone"
              fill="url(#fillConcluidas)"
              stroke="var(--chart-2)"
              strokeWidth={2}
            />
          </AreaChart>
        </ChartContainer>
      </CardContent>
    </Card>
  );
});
