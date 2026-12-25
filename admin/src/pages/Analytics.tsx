import { useMemo, useState } from "react";
import {
  Button,
  Grid,
  Group,
  Paper,
  SegmentedControl,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
  ThemeIcon,
} from "@mantine/core";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import {
  faBroom,
  faCalendarWeek,
  faCircleCheck,
  faGauge,
  faRotate,
} from "@fortawesome/free-solid-svg-icons";
import { useQuery } from "@tanstack/react-query";
import {
  getDashboardStats,
  getAnalytics,
  statsKeys,
  type DashboardStats,
  type Sessao,
} from "../api";
import { Page } from "../components/Page";
import {
  aggregateCocosByDay,
  aggregateHourlyDistribution,
  aggregateSessoesByDay,
  calculateAnalyticsKPIs,
  calculateTopUsers,
  CocosTrendChart,
  filterSessionsByPeriod,
  HourlyDistributionChart,
  SessoesByDayChart,
  TopUsersTable,
} from "../features/analytics";

interface KpiCardProps {
  title: string;
  value: string | number;
  description: string;
  icon: IconDefinition;
  color: string;
  loading?: boolean;
  testId?: string;
}

function KpiCard({
  title,
  value,
  description,
  icon,
  color,
  loading,
  testId,
}: KpiCardProps) {
  return (
    <Paper
      withBorder
      p="md"
      radius="sm"
      data-testid={testId}
      style={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        minHeight: 120,
      }}
    >
      <Group justify="space-between" align="flex-start" wrap="nowrap" mb="xs">
        <div>
          <Text size="xs" c="dimmed" tt="uppercase" fw={700}>
            {title}
          </Text>
        </div>
        <ThemeIcon variant="light" color={color} size="lg" radius="md">
          <FontAwesomeIcon icon={icon} />
        </ThemeIcon>
      </Group>

      {loading ? (
        <div>
          <Skeleton height={28} width="50%" mb={6} />
          <Skeleton height={12} width="70%" />
        </div>
      ) : (
        <div>
          <Text
            fw={700}
            c="var(--mantine-color-text)"
            style={{ fontSize: "1.75rem", lineHeight: 1.15 }}
          >
            {value}
          </Text>
          <Text size="xs" c="dimmed" mt={4}>
            {description}
          </Text>
        </div>
      )}
    </Paper>
  );
}

export interface AnalyticsProps {
  initialPeriod?: "24h" | "7d" | "30d";
  initialStats?: DashboardStats;
  initialSessions?: Sessao[];
  referenceDate?: Date | string;
}

export function Analytics({
  initialPeriod = "7d",
  initialStats,
  initialSessions,
  referenceDate,
}: AnalyticsProps) {
  const [period, setPeriod] = useState<"24h" | "7d" | "30d">(initialPeriod);

  const {
    data: stats,
    isLoading: isStatsLoading,
    isFetching: isStatsFetching,
    refetch: refetchStats,
  } = useQuery({
    queryKey: statsKeys.dashboard(),
    queryFn: getDashboardStats,
    initialData: initialStats,
    refetchInterval: 30000,
  });

  const {
    data: report,
    isError: reportError,
    isLoading: isSessoesLoading,
    isFetching: isSessoesFetching,
    refetch: refetchSessoes,
  } = useQuery({
    queryKey: ["analytics", period],
    queryFn: () => getAnalytics(period),
    enabled: !initialSessions,
    refetchInterval: 30000,
  });

  const isFetching = isStatsFetching || isSessoesFetching;
  const isLoading = isStatsLoading || isSessoesLoading;

  const handleRefresh = async () => {
    await Promise.all([refetchStats(), refetchSessoes()]);
  };

  const allSessions = initialSessions ?? [];

  const filteredSessions = useMemo(() => {
    return filterSessionsByPeriod(allSessions, period, referenceDate);
  }, [allSessions, period, referenceDate]);

  const kpis = useMemo(() => {
    if (report) {
      const total = report.days.reduce((n, d) => n + d.total, 0);
      const failures = report.days.reduce((n, d) => n + d.falhadas, 0);
      const cocos = report.days.reduce((n, d) => n + d.cocos, 0);
      return {
        totalCocos: stats?.cocosTotais ?? 0,
        cocosNoPeriodo: cocos,
        mediaPorSessao: total ? Math.round((cocos / total) * 10) / 10 : 0,
        taxaSucesso: total
          ? Math.round(((total - failures) / total) * 1000) / 10
          : 100,
      };
    }
    return calculateAnalyticsKPIs(filteredSessions, stats?.cocosTotais);
  }, [report, filteredSessions, stats?.cocosTotais]);

  const cocosTrendData = useMemo(() => {
    return aggregateCocosByDay(filteredSessions);
  }, [filteredSessions]);

  const hourlyData = useMemo(() => {
    return aggregateHourlyDistribution(filteredSessions);
  }, [filteredSessions]);

  const sessoesStatusData = useMemo(() => {
    return aggregateSessoesByDay(filteredSessions);
  }, [filteredSessions]);

  const topUsers = useMemo(() => {
    return calculateTopUsers(filteredSessions);
  }, [filteredSessions]);

  const periodLabel =
    period === "24h" ? "24 Horas" : period === "7d" ? "7 Dias" : "30 Dias";

  const headerActions = (
    <Group gap="xs" wrap="wrap">
      <SegmentedControl
        size="xs"
        value={period}
        onChange={(val) => setPeriod(val as "24h" | "7d" | "30d")}
        data={[
          { label: "24 Horas", value: "24h" },
          { label: "7 Dias", value: "7d" },
          { label: "30 Dias", value: "30d" },
        ]}
        aria-label="Filtro de período"
        data-testid="analytics-period-filter"
      />
      <Button
        variant="default"
        size="xs"
        leftSection={<FontAwesomeIcon icon={faRotate} spin={isFetching} />}
        onClick={handleRefresh}
        disabled={isFetching}
        data-testid="analytics-btn-refresh"
      >
        Atualizar
      </Button>
    </Group>
  );

  return (
    <Page title="Analytics e Métricas de Produção" actions={headerActions}>
      <Stack gap="md">
        {reportError && (
          <div role="alert">
            Não foi possível atualizar as métricas deste período.
          </div>
        )}
        {(!reportError || report || initialSessions) && (
          <>
            <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }} spacing="md">
              <KpiCard
                title="Total de Cócós"
                value={
                  !stats || stats.unavailable?.includes("activity")
                    ? "—"
                    : kpis.totalCocos.toLocaleString("pt-PT")
                }
                description="Recolhidos historicamente no sistema"
                icon={faBroom}
                color="teal"
                loading={isLoading}
                testId="stat-kpi-total-cocos"
              />
              <KpiCard
                title={`Cócós no Período (${periodLabel})`}
                value={kpis.cocosNoPeriodo.toLocaleString("pt-PT")}
                description="Recolha acumulada no intervalo selecionado"
                icon={faCalendarWeek}
                color="brand"
                loading={isLoading}
                testId="stat-kpi-cocos-periodo"
              />
              <KpiCard
                title="Média por Sessão"
                value={kpis.mediaPorSessao.toLocaleString("pt-PT")}
                description="Cócós médios recolhidos por execução"
                icon={faGauge}
                color="grape"
                loading={isLoading}
                testId="stat-kpi-media-sessao"
              />
              <KpiCard
                title="Taxa de Sucesso"
                value={`${kpis.taxaSucesso}%`}
                description="Sessões concluídas sem registo de erro"
                icon={faCircleCheck}
                color="green"
                loading={isLoading}
                testId="stat-kpi-taxa-sucesso"
              />
            </SimpleGrid>

            {/* Charts Row 1: Tendência e Distribuição Horária */}
            <Grid gap="md">
              <Grid.Col span={{ base: 12, lg: 8 }}>
                <CocosTrendChart
                  data={report?.days ?? cocosTrendData}
                  loading={isLoading}
                  title={`Tendência de Recolha (${periodLabel})`}
                />
              </Grid.Col>
              <Grid.Col span={{ base: 12, lg: 4 }}>
                <HourlyDistributionChart
                  data={report?.hourly ?? hourlyData}
                  loading={isLoading}
                  title="Distribuição Horária (24h)"
                />
              </Grid.Col>
            </Grid>

            {/* Charts Row 2: Evolução de Sessões e Leaderboard Top Users */}
            <Grid gap="md">
              <Grid.Col span={{ base: 12, lg: 5 }}>
                <SessoesByDayChart
                  data={report?.days ?? sessoesStatusData}
                  loading={isLoading}
                  title={`Estado das Sessões (${periodLabel})`}
                />
              </Grid.Col>
              <Grid.Col span={{ base: 12, lg: 7 }}>
                <TopUsersTable
                  users={report?.users ?? topUsers}
                  loading={isLoading}
                  title={`Top Utilizadores (${periodLabel})`}
                />
              </Grid.Col>
            </Grid>
          </>
        )}
      </Stack>
    </Page>
  );
}
