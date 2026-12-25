import { Button, Group, Stack } from "@mantine/core";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faPlus, faRotate } from "@fortawesome/free-solid-svg-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import {
  getDashboardStats,
  segurancaKeys,
  servidorKeys,
  sessaoKeys,
  statsKeys,
} from "../api";
import { Page } from "../components/Page";
import {
  ActivityChart,
  RecentSessions,
  SecurityBanner,
  ServersPanel,
  StatsCards,
} from "../features/dashboard";

export function Dashboard() {
  const queryClient = useQueryClient();

  const {
    data: stats,
    isLoading,
    isFetching,
    refetch,
  } = useQuery({
    queryKey: statsKeys.dashboard(),
    queryFn: getDashboardStats,
    refetchInterval: 30000,
  });

  const handleRefresh = async () => {
    await Promise.all([
      refetch(),
      queryClient.invalidateQueries({ queryKey: sessaoKeys.all }),
      queryClient.invalidateQueries({ queryKey: servidorKeys.all }),
      queryClient.invalidateQueries({ queryKey: segurancaKeys.all }),
    ]);
  };

  const headerActions = (
    <Group gap="xs">
      <Button
        variant="default"
        size="xs"
        leftSection={<FontAwesomeIcon icon={faRotate} spin={isFetching} />}
        onClick={handleRefresh}
        disabled={isFetching}
      >
        Atualizar
      </Button>
      <Button
        component={Link}
        to="/licencas"
        state={{ create: true }}
        size="xs"
        variant="filled"
        color="brand"
        leftSection={<FontAwesomeIcon icon={faPlus} />}
      >
        Nova Licença
      </Button>
    </Group>
  );

  return (
    <Page title="Painel de Controlo" actions={headerActions}>
      <Stack gap="md">
        {stats?.unavailable?.length ? (
          <div role="alert">
            Algumas métricas estão indisponíveis. Os valores em falta aparecem
            como —.
          </div>
        ) : null}
        <StatsCards stats={stats} loading={isLoading} />
        <div className="vv-overview">
          <ActivityChart />
          <aside>
            {stats?.licencasExpiram ? (
              <Link className="vv-expiry" to="/licencas">
                {stats.licencasExpiram} licença(s) a expirar nos próximos 7 dias
                →
              </Link>
            ) : null}
            <SecurityBanner />
            <ServersPanel />
          </aside>
        </div>
        <RecentSessions />
      </Stack>
    </Page>
  );
}
