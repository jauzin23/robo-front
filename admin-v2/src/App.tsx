import {
  AppShell,
  Badge,
  Card,
  Container,
  Group,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faCheckCircle,
  faServer,
  faChartLine,
} from "@fortawesome/free-solid-svg-icons";
import "./styles.css";

export default function App() {
  return (
    <AppShell header={{ height: 64 }} padding="md">
      <AppShell.Header className="gateway-header">
        <Group h="100%" justify="space-between" wrap="nowrap">
          <Group gap="xs">
            <FontAwesomeIcon icon={faServer} color="#22d3ee" size="lg" />
            <Text fw={700} size="lg" c="white">
              VaiVarrer
            </Text>
            <Badge color="brand" variant="filled" size="sm">
              Admin v2
            </Badge>
          </Group>
          <Badge color="brand" variant="outline">
            Scaffold OK
          </Badge>
        </Group>
      </AppShell.Header>

      <AppShell.Main>
        <Container size="md" py="xl">
          <Card withBorder padding="xl" radius="md">
            <Stack gap="md">
              <Group gap="sm">
                <FontAwesomeIcon icon={faCheckCircle} color="#22d3ee" size="lg" />
                <Title order={2}>VaiVarrer Admin v2 — Pronto</Title>
              </Group>

              <Text c="dimmed">
                Scaffold inicial criado com sucesso seguindo a arquitetura do OSG frontend.
              </Text>

              <Group gap="xs" mt="xs">
                <Badge color="brand" leftSection={<FontAwesomeIcon icon={faChartLine} />}>
                  Mantine v9 (Dark Mode)
                </Badge>
                <Badge color="cyan">TanStack Query v5</Badge>
                <Badge color="teal">React Router v8</Badge>
                <Badge color="blue">Vite 8 + React 19</Badge>
                <Badge color="gray">FontAwesome</Badge>
              </Group>
            </Stack>
          </Card>
        </Container>
      </AppShell.Main>
    </AppShell>
  );
}
