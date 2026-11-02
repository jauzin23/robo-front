import { Badge, Group, Paper, Skeleton, Stack, Text } from "@mantine/core";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { HourlyDistributionPoint } from "./utils";

export interface HourlyDistributionChartProps {
  data?: HourlyDistributionPoint[];
  loading?: boolean;
  title?: string;
  description?: string;
}

export function HourlyDistributionChart({
  data = [],
  loading = false,
  title = "Distribuição Horária de Atividade",
  description = "Horários com maior volume de execuções do bot (24h)",
}: HourlyDistributionChartProps) {
  const chartData = data ?? [];
  const totalSessions = chartData.reduce(
    (acc, cur) => acc + (cur.count || 0),
    0,
  );

  // Determinar a hora de pico
  let peakHour: HourlyDistributionPoint | null = null;
  for (const item of chartData) {
    if (item.count > 0) {
      if (!peakHour || item.count > peakHour.count) {
        peakHour = item;
      }
    }
  }

  return (
    <Paper
      withBorder
      p="md"
      radius="sm"
      data-testid="hourly-distribution-chart"
    >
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
            {peakHour && (
              <Badge color="brand" variant="light" size="sm">
                Pico: {peakHour.hour} ({peakHour.count} sessões)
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
          data-testid="hourly-distribution-loading"
        />
      ) : totalSessions === 0 && chartData.every((d) => d.cocos === 0) ? (
        <Stack align="center" justify="center" h={220} gap="xs">
          <Text size="sm" c="dimmed">
            Sem atividade horária registada no período selecionado.
          </Text>
        </Stack>
      ) : (
        <div style={{ width: "100%", height: 260 }}>
          <ResponsiveContainer width="100%" height={260} minWidth={0}>
            <BarChart
              data={chartData}
              margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
            >
              <CartesianGrid
                stroke="#2c2e33"
                strokeDasharray="3 3"
                vertical={false}
              />
              <XAxis
                dataKey="hour"
                stroke="#909296"
                fontSize={10}
                tickLine={false}
                interval={1}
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
              <Bar
                dataKey="count"
                name="Sessões Iniciadas"
                fill="#22d3ee"
                radius={[4, 4, 0, 0]}
              />
              <Bar
                dataKey="cocos"
                name="Cócós Recolhidos"
                fill="#fab005"
                radius={[4, 4, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Paper>
  );
}
