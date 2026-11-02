import {
  Avatar,
  Badge,
  Group,
  Paper,
  Skeleton,
  Stack,
  Table,
  Text,
} from "@mantine/core";
import { formatDuration, type TopUser } from "./utils";

export interface TopUsersTableProps {
  users?: TopUser[];
  loading?: boolean;
  title?: string;
  limit?: number;
}

export function getRankBadge(index: number) {
  const rank = index + 1;
  if (rank === 1) {
    return (
      <Badge
        color="yellow"
        variant="filled"
        size="sm"
        radius="xl"
        data-testid="rank-badge-1"
        style={{ color: "#1a1b1e", fontWeight: 700 }}
      >
        #1
      </Badge>
    );
  }
  if (rank === 2) {
    return (
      <Badge
        color="gray"
        variant="filled"
        size="sm"
        radius="xl"
        data-testid="rank-badge-2"
        style={{ color: "#1a1b1e", fontWeight: 700 }}
      >
        #2
      </Badge>
    );
  }
  if (rank === 3) {
    return (
      <Badge
        color="orange"
        variant="filled"
        size="sm"
        radius="xl"
        data-testid="rank-badge-3"
        style={{ color: "#ffffff", fontWeight: 700 }}
      >
        #3
      </Badge>
    );
  }
  return (
    <Badge
      color="secondary"
      variant="light"
      size="sm"
      radius="xl"
      data-testid={`rank-badge-${rank}`}
    >
      #{rank}
    </Badge>
  );
}

export function TopUsersTable({
  users = [],
  loading = false,
  title = "Ranking de Utilizadores (Top Collectors)",
  limit = 10,
}: TopUsersTableProps) {
  const displayUsers = (users ?? []).slice(0, limit);

  return (
    <Paper withBorder p="md" radius="sm" data-testid="top-users-table">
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
            {displayUsers.length > 0 && (
              <Badge color="brand" variant="light" size="sm">
                Top {displayUsers.length}
              </Badge>
            )}
          </Group>
          <Text size="xs" c="dimmed">
            Utilizadores com maior volume de cócós apanhados e sessões
            executadas
          </Text>
        </div>
      </Group>

      {loading ? (
        <Stack gap="xs">
          <Skeleton height={36} radius="sm" />
          <Skeleton height={36} radius="sm" />
          <Skeleton height={36} radius="sm" />
          <Skeleton height={36} radius="sm" />
        </Stack>
      ) : displayUsers.length === 0 ? (
        <Stack align="center" justify="center" h={180} gap="xs">
          <Text size="sm" c="dimmed">
            Nenhum utilizador com sessões registadas no período.
          </Text>
        </Stack>
      ) : (
        <div
          className="table-scroll"
          role="region"
          aria-label="Ranking de Utilizadores"
          tabIndex={0}
        >
          <Table striped highlightOnHover withRowBorders verticalSpacing="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th style={{ width: 64 }}>Rank</Table.Th>
                <Table.Th>Utilizador</Table.Th>
                <Table.Th style={{ textAlign: "right" }}>
                  Cócós Recolhidos
                </Table.Th>
                <Table.Th style={{ textAlign: "right" }}>Sessões</Table.Th>
                <Table.Th style={{ textAlign: "right" }}>Média/Sessão</Table.Th>
                <Table.Th style={{ textAlign: "right" }}>Tempo Total</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {displayUsers.map((user, index) => {
                const initials = (user.username || "U")
                  .trim()
                  .slice(0, 2)
                  .toUpperCase();

                return (
                  <Table.Tr
                    key={user.userId}
                    data-testid={`top-user-row-${user.userId}`}
                  >
                    <Table.Td>{getRankBadge(index)}</Table.Td>
                    <Table.Td>
                      <Group gap="xs" wrap="nowrap">
                        <Avatar radius="xl" size="sm" color="brand">
                          {initials}
                        </Avatar>
                        <Stack gap={0} style={{ overflow: "hidden" }}>
                          <Text size="sm" fw={600} truncate>
                            {user.username}
                          </Text>
                          <Text
                            size="xs"
                            c="dimmed"
                            truncate
                            style={{ maxWidth: 160 }}
                          >
                            {user.userId}
                          </Text>
                        </Stack>
                      </Group>
                    </Table.Td>
                    <Table.Td style={{ textAlign: "right" }}>
                      <Badge color="teal" variant="light" size="md" fw={700}>
                        {user.cocos.toLocaleString("pt-PT")}
                      </Badge>
                    </Table.Td>
                    <Table.Td style={{ textAlign: "right" }}>
                      <Text size="sm">{user.sessionCount}</Text>
                    </Table.Td>
                    <Table.Td style={{ textAlign: "right" }}>
                      <Text size="sm">
                        {user.avgCocos.toLocaleString("pt-PT")}
                      </Text>
                    </Table.Td>
                    <Table.Td style={{ textAlign: "right" }}>
                      <Text size="sm" c="dimmed">
                        {formatDuration(user.totalDuration)}
                      </Text>
                    </Table.Td>
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        </div>
      )}
    </Paper>
  );
}
