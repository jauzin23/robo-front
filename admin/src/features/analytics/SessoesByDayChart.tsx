import { Group, Paper, Skeleton, Stack, Text } from "@mantine/core";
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
import type { SessaoStatusPoint } from "./utils";

export interface SessoesByDayChartProps {
  data?: SessaoStatusPoint[];
  loading?: boolean;
  title?: string;
  description?: string;
}

export function SessoesByDayChart({
  data = [],
  loading = false,
  title = "Estado das Sessões por Dia",
  description = "Evolução temporal entre sessões concluídas, ativas e falhadas",
}: SessoesByDayChartProps) {
  const chartData = data ?? [];

  return (
    <Paper withBorder p="md" radius="sm" data-testid="sessoes-by-day-chart">
      <Group
        justify="space-between"
        align="center"
        mb="md"
        wrap="wrap"
        gap="xs"
      >
        <div>
          <Text fw={600} size="sm">
            {title}
          </Text>
          <Text size="xs" c="dimmed">
            {description}
          </Text>
        </div>
      </Group>

      {loading ? (
        <Skeleton
          height={260}
          radius="sm"
          data-testid="sessoes-by-day-loading"
        />
      ) : chartData.length === 0 ? (
        <Stack align="center" justify="center" h={220} gap="xs">
          <Text size="sm" c="dimmed">
            Sem registo de sessões no período selecionado.
          </Text>
        </Stack>
      ) : (
        <div style={{ width: "100%", height: 260 }}>
          <ResponsiveContainer width="100%" height={260} minWidth={0}>
            <AreaChart
              data={chartData}
              margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
            >
              <defs>
                <linearGradient
                  id="colorConcluidas"
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop offset="5%" stopColor="#40c057" stopOpacity={0.4} />
                  <stop offset="95%" stopColor="#40c057" stopOpacity={0.0} />
                </linearGradient>
                <linearGradient id="colorAtivas" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#f59f00" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#f59f00" stopOpacity={0.0} />
                </linearGradient>
                <linearGradient id="colorFalhadas" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#fa5252" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#fa5252" stopOpacity={0.0} />
                </linearGradient>
              </defs>

              <CartesianGrid
                stroke="#2c2e33"
                strokeDasharray="3 3"
                vertical={false}
              />
              <XAxis
                dataKey="date"
                stroke="#909296"
                fontSize={11}
                tickLine={false}
              />
              <YAxis
                stroke="#909296"
                fontSize={11}
                tickLine={false}
                allowDecimals={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#1a1b1e",
                  borderColor: "#373a40",
                  borderRadius: 4,
                  color: "#c1c2c5",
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
              <Area
                type="monotone"
                dataKey="falhadas"
                name="Falhadas / Erro"
                stroke="#fa5252"
                fill="url(#colorFalhadas)"
                strokeWidth={2}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </Paper>
  );
}
