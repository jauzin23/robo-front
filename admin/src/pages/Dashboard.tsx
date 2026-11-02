import { Button, Grid, Group, Stack } from "@mantine/core";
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
        <SecurityBanner />
        <StatsCards stats={stats} loading={isLoading} />
        <ActivityChart />
        <Grid gap="md">
          <Grid.Col span={{ base: 12, lg: 8 }}>
            <RecentSessions />
          </Grid.Col>
          <Grid.Col span={{ base: 12, lg: 4 }}>
            <ServersPanel />
          </Grid.Col>
        </Grid>
      </Stack>
    </Page>
  );
}
