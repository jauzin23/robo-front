import { Badge, Group, Paper, Skeleton, Stack, Text } from "@mantine/core";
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
import type { CocosDayPoint } from "./utils";

export interface CocosTrendChartProps {
  data?: CocosDayPoint[];
  loading?: boolean;
  title?: string;
  description?: string;
}

export function CocosTrendChart({
  data = [],
  loading = false,
  title = "Tendência de Recolha de Cócós",
  description = "Histórico diário de itens recolhidos e volume de sessões",
}: CocosTrendChartProps) {
  const chartData = data ?? [];
  const totalCocos = chartData.reduce((acc, cur) => acc + (cur.cocos || 0), 0);

  return (
    <Paper withBorder p="md" radius="sm" data-testid="cocos-trend-chart">
      <Group
        justify="space-between"
        align="center"
        mb="md"
        wrap="wrap"
        gap="xs"
      >
        <div>
          <Group gap="xs">
            <Text fw={600} size="sm">
              {title}
            </Text>
            {chartData.length > 0 && (
              <Badge color="teal" variant="light" size="sm">
                {totalCocos.toLocaleString("pt-PT")} cócós no gráfico
              </Badge>
            )}
          </Group>
          <Text size="xs" c="dimmed">
            {description}
          </Text>
        </div>
      </Group>

      {loading ? (
        <Skeleton
          height={260}
          radius="sm"
          data-testid="cocos-trend-chart-loading"
        />
      ) : chartData.length === 0 ? (
        <Stack align="center" justify="center" h={220} gap="xs">
          <Text size="sm" c="dimmed">
            Sem dados de recolha de cócós no período selecionado.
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
                <linearGradient id="colorCocos" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#20c997" stopOpacity={0.4} />
                  <stop offset="95%" stopColor="#20c997" stopOpacity={0.0} />
                </linearGradient>
                <linearGradient
                  id="colorSessoesTrend"
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop offset="5%" stopColor="#22d3ee" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#22d3ee" stopOpacity={0.0} />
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
                dataKey="cocos"
                name="Cócós Recolhidos"
                stroke="#20c997"
                fill="url(#colorCocos)"
                strokeWidth={2}
              />
              <Area
                type="monotone"
                dataKey="sessoes"
                name="Sessões"
                stroke="#22d3ee"
                fill="url(#colorSessoesTrend)"
                strokeWidth={2}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </Paper>
  );
}
