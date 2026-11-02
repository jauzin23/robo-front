import { Button, Group } from "@mantine/core";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faRotate } from "@fortawesome/free-solid-svg-icons";
import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import { sessaoKeys } from "../api";
import { Page } from "../components/Page";
import { SessoesTable } from "../features/sessoes";

export function Sessoes() {
  const queryClient = useQueryClient();
  const isFetching = useIsFetching({ queryKey: sessaoKeys.all }) > 0;

  const handleRefresh = async () => {
    await queryClient.invalidateQueries({ queryKey: sessaoKeys.all });
  };

  const headerActions = (
    <Group gap="xs">
      <Button
        variant="default"
        size="xs"
        leftSection={<FontAwesomeIcon icon={faRotate} spin={isFetching} />}
        onClick={handleRefresh}
        disabled={isFetching}
        data-testid="btn-refresh-sessoes"
      >
        {isFetching ? "A atualizar…" : "Atualizar"}
      </Button>
    </Group>
  );

  return (
    <Page title="Sessões e Execuções" actions={headerActions}>
      <SessoesTable />
    </Page>
  );
}
