import {
  Group,
  Paper,
  SimpleGrid,
  Skeleton,
  Text,
  ThemeIcon,
} from "@mantine/core";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import {
  faPlay,
  faKey,
  faBroom,
  faCalendarWeek,
  faGauge,
  faClock,
} from "@fortawesome/free-solid-svg-icons";
import type { DashboardStats } from "../../api";

export function formatDuration(seconds: number | null | undefined): string {
  if (
    seconds === null ||
    seconds === undefined ||
    isNaN(seconds) ||
    seconds < 0
  ) {
    return "—";
  }
  if (seconds === 0) {
    return "0m";
  }
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  return `${minutes}m`;
}

interface StatCardProps {
  title: string;
  value: string | number;
  description: string;
  icon: IconDefinition;
  color: string;
  loading?: boolean;
  testId?: string;
}

function StatCard({
  title,
  value,
  description,
  icon,
  color,
  loading,
  testId,
}: StatCardProps) {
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

export interface StatsCardsProps {
  stats?: Partial<DashboardStats> | null;
  loading?: boolean;
}

export function StatsCards({ stats, loading }: StatsCardsProps) {
  const sessoesAtivasVal =
    stats?.sessoesAtivas !== undefined && stats?.sessoesAtivas !== null
      ? stats.sessoesAtivas
      : "—";

  const licencasVal =
    stats?.licencasAtivas !== undefined &&
    stats?.licencasAtivas !== null &&
    stats?.licencasTotal !== undefined &&
    stats?.licencasTotal !== null
      ? `${stats.licencasAtivas} / ${stats.licencasTotal}`
      : "—";

  const cocosTotaisVal =
    stats?.cocosTotais !== undefined && stats?.cocosTotais !== null
      ? stats.cocosTotais.toLocaleString("pt-PT")
      : "—";

  const cocosSemanaVal =
    stats?.cocosSemana !== undefined && stats?.cocosSemana !== null
      ? stats.cocosSemana.toLocaleString("pt-PT")
      : "—";

  const mediaCocosVal =
    stats?.mediaCocosPerSessao !== undefined &&
    stats?.mediaCocosPerSessao !== null
      ? stats.mediaCocosPerSessao.toLocaleString("pt-PT", {
          maximumFractionDigits: 1,
        })
      : "—";

  const tempoTotalVal = formatDuration(stats?.tempoTotalSegundos);

  return (
    <SimpleGrid
      cols={{ base: 2, sm: 3, xl: 6 }}
      spacing="sm"
      className="vv-stats"
    >
      <StatCard
        title="Sessões Ativas"
        value={
          stats?.unavailable?.includes("sessions") ? "—" : sessoesAtivasVal
        }
        description="Bots em execução agora"
        icon={faPlay}
        color="brand"
        loading={loading}
        testId="stat-sessoes-ativas"
      />
      <StatCard
        title="Licenças Ativas"
        value={stats?.unavailable?.includes("licenses") ? "—" : licencasVal}
        description="Em utilização vs total"
        icon={faKey}
        color="info"
        loading={loading}
        testId="stat-licencas-ativas"
      />
      <StatCard
        title="Total de Cócós Apanhados"
        value={stats?.unavailable?.includes("activity") ? "—" : cocosTotaisVal}
        description="Desde o início"
        icon={faBroom}
        color="success"
        loading={loading}
        testId="stat-cocos-totais"
      />
      <StatCard
        title="Cócós esta Semana"
        value={stats?.unavailable?.includes("activity") ? "—" : cocosSemanaVal}
        description="Últimos 7 dias"
        icon={faCalendarWeek}
        color="warning"
        loading={loading}
        testId="stat-cocos-semana"
      />
      <StatCard
        title="Média por Sessão"
        value={stats?.unavailable?.includes("activity") ? "—" : mediaCocosVal}
        description="Cócós recolhidos por bot"
        icon={faGauge}
        color="brand"
        loading={loading}
        testId="stat-media-cocos"
      />
      <StatCard
        title="Tempo Total de Execução"
        value={stats?.unavailable?.includes("activity") ? "—" : tempoTotalVal}
        description="Execução acumulada"
        icon={faClock}
        color="secondary"
        loading={loading}
        testId="stat-tempo-total"
      />
    </SimpleGrid>
  );
}
