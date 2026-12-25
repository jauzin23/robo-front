import { useState } from "react";
import {
  Group,
  Paper,
  SegmentedControl,
  Skeleton,
  Stack,
  Text,
} from "@mantine/core";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useQuery } from "@tanstack/react-query";
import {
  getSessaoAtividade,
  sessaoKeys,
  type SessaoAtividadePoint,
} from "../../api";

export interface ActivityChartProps {
  initialRange?: "24h" | "7d" | "30d";
  initialData?: SessaoAtividadePoint[];
}

export function ActivityChart({
  initialRange = "24h",
  initialData,
}: ActivityChartProps) {
  const [range, setRange] = useState<"24h" | "7d" | "30d">(initialRange);

  const {
    data: apiData,
    isLoading,
    isError,
  } = useQuery({
    queryKey: sessaoKeys.activity(range),
    queryFn: () => getSessaoAtividade(range),
    refetchInterval:60000,
    initialData: range === initialRange ? initialData : undefined,
  });

  const chartData = apiData ?? [];

  return (
    <Paper withBorder p="md" radius="sm" data-testid="activity-chart-panel">
      <Group
        justify="space-between"
        align="center"
        mb="md"
        wrap="wrap"
        gap="xs"
      >
        <div>
          <Text fw={600} size="sm">
            Atividade de Sessões
          </Text>
          <Text size="xs" c="dimmed">
            Execuções totais e sessões ativas ao longo do tempo
          </Text>
        </div>

        <SegmentedControl
          size="xs"
          value={range}
          onChange={(val) => setRange(val as "24h" | "7d" | "30d")}
          data={[
            { label: "24h", value: "24h" },
            { label: "7d", value: "7d" },
            { label: "30d", value: "30d" },
          ]}
          aria-label="Intervalo de atividade"
        />
      </Group>

      {isLoading ? (
        <Skeleton
          height={260}
          radius="sm"
          data-testid="activity-chart-loading"
        />
      ) : isError || chartData.length === 0 ? (
        <Stack align="center" justify="center" h={220} gap="xs">
          <Text size="sm" c="dimmed">
            {isError
              ? "Não foi possível carregar os dados de atividade."
              : "Sem registo de atividade no intervalo selecionado."}
          </Text>
        </Stack>
      ) : (
        <div
          style={{ width: "100%", height: 260 }}
          data-testid="activity-chart-area"
        >
          <ResponsiveContainer width="100%" height={260} minWidth={0}>
            <AreaChart
              data={chartData}
              margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
            >
              <defs>
                <linearGradient id="colorSessoes" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#635bff" stopOpacity={0.4} />
                  <stop offset="95%" stopColor="#635bff" stopOpacity={0.0} />
                </linearGradient>
                <linearGradient
                  id="colorConcluidas"
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop offset="5%" stopColor="#40c057" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#40c057" stopOpacity={0.0} />
                </linearGradient>
                <linearGradient id="colorAtivas" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#f59f00" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#f59f00" stopOpacity={0.0} />
                </linearGradient>
              </defs>

              <CartesianGrid
                stroke="#e4e9f2"
                strokeDasharray="3 3"
                vertical={false}
              />
              <XAxis
                dataKey="date"
                stroke="#60738c"
                fontSize={11}
                tickLine={false}
              />
              <YAxis
                stroke="#60738c"
                fontSize={11}
                tickLine={false}
                allowDecimals={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#fff",
                  borderColor: "#e1e6f0",
                  borderRadius: 4,
                  color: "#182b49",
                  fontSize: 12,
                }}
              />
              <Legend
                wrapperStyle={{
                  fontSize: 12,
                  paddingTop: 8,
                }}
              />
              <Area
                type="monotone"
                dataKey="sessoes"
                name="Total Execuções"
                stroke="#635bff"
                fill="url(#colorSessoes)"
                strokeWidth={2}
              />
              <Area
                type="monotone"
                dataKey="concluidas"
                name="Concluídas"
                stroke="#40c057"
                fill="url(#colorConcluidas)"
                strokeWidth={2}
              />
              <Area
                type="monotone"
                dataKey="ativas"
                name="Ativas"
                stroke="#f59f00"
                fill="url(#colorAtivas)"
                strokeWidth={2}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </Paper>
  );
}
