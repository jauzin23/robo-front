import {
  Avatar,
  Badge,
  Button,
  Group,
  Paper,
  Skeleton,
  Stack,
  Text,
} from "@mantine/core";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowRight, faServer } from "@fortawesome/free-solid-svg-icons";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { listServidores, servidorKeys, type Servidor } from "../../api";

export interface ServersPanelProps {
  initialData?: Servidor[];
}

export function ServersPanel({ initialData }: ServersPanelProps) {
  const { data: servidores, isLoading } = useQuery({
    queryKey: servidorKeys.list(),
    queryFn: listServidores,
    initialData,
  });

  const list = servidores ?? [];

  return (
    <Paper withBorder p="md" radius="sm" data-testid="servers-panel">
      <Group
        justify="space-between"
        align="center"
        mb="sm"
        wrap="wrap"
        gap="xs"
      >
        <div>
          <Text fw={600} size="sm">
            Servidores GTA
          </Text>
          <Text size="xs" c="dimmed">
            Ambientes e modelos YOLO ativos
          </Text>
        </div>

        <Button
          component={Link}
          to="/servidores"
          variant="subtle"
          size="xs"
          rightSection={<FontAwesomeIcon icon={faArrowRight} />}
        >
          Gerir
        </Button>
      </Group>

      {isLoading ? (
        <Stack gap="xs" data-testid="servers-loading">
          <Skeleton height={48} radius="sm" />
          <Skeleton height={48} radius="sm" />
          <Skeleton height={48} radius="sm" />
        </Stack>
      ) : list.length === 0 ? (
        <Stack align="center" justify="center" py="xl" gap="xs">
          <Text size="sm" c="dimmed">
            Nenhum servidor configurado.
          </Text>
        </Stack>
      ) : (
        <Stack gap="xs">
          {list.map((srv) => {
            const latestModel =
              srv.modelos?.find((m) => m.is_latest) ||
              (srv.modelos && srv.modelos.length > 0
                ? srv.modelos[srv.modelos.length - 1]
                : null);

            return (
              <Paper
                key={srv.id}
                p="xs"
                withBorder
                radius="sm"
                data-testid={`server-item-${srv.id}`}
              >
                <Group justify="space-between" align="center" wrap="nowrap">
                  <Group gap="sm" wrap="nowrap">
                    <Avatar
                      src={srv.logo_url}
                      alt={srv.name}
                      radius="sm"
                      size="md"
                      color="brand"
                    >
                      <FontAwesomeIcon icon={faServer} />
                    </Avatar>

                    <div>
                      <Group gap="xs" align="center">
                        <Text fw={600} size="sm">
                          {srv.name}
                        </Text>
                        <Badge
                          size="xs"
                          variant="dot"
                          color={srv.ativo ? "success" : "secondary"}
                        >
                          {srv.ativo ? "Ativo" : "Inativo"}
                        </Badge>
                      </Group>
                      <Text size="xs" c="dimmed">
                        ID: {srv.id}
                      </Text>
                    </div>
                  </Group>

                  <div>
                    {latestModel ? (
                      <Badge size="xs" variant="outline" color="brand">
                        v{latestModel.version.replace(/^v/, "")}
                      </Badge>
                    ) : (
                      <Badge size="xs" variant="outline" color="secondary">
                        Sem modelo
                      </Badge>
                    )}
                  </div>
                </Group>
              </Paper>
            );
          })}
        </Stack>
      )}
    </Paper>
  );
}
