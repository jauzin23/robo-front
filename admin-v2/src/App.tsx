import { useState } from "react";
import {
  AppShell,
  Badge,
  Burger,
  Divider,
  Group,
  Stack,
  Text,
} from "@mantine/core";
import { Notifications } from "@mantine/notifications";
import { Toaster } from "sonner";
import { useMediaQuery } from "@mantine/hooks";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faChartBar,
  faGear,
  faKey,
  faPlayCircle,
  faServer,
  faShieldHalved,
  faTachometerAlt,
} from "@fortawesome/free-solid-svg-icons";
import { useQuery } from "@tanstack/react-query";
import { Navigate, NavLink, Route, Routes } from "react-router";
import { api, getApiUrl } from "./api";
import { ApiUrlBanner } from "./components/ApiUrlBanner";
import {
  Analytics,
  Auditoria,
  Dashboard,
  Definicoes,
  Licencas,
  Servidores,
  SessaoDetail,
  Sessoes,
} from "./pages";
import icon from "./assets/icon.svg";
import "./styles.css";

export const navLinks = [
  ["/", "Dashboard", faTachometerAlt],
  ["/sessoes", "Sessões", faPlayCircle],
  ["/licencas", "Licenças", faKey],
  ["/servidores", "Servidores", faServer],
  ["/analytics", "Analytics", faChartBar],
  ["/auditoria", "Auditoria", faShieldHalved],
  ["/definicoes", "Definições", faGear],
] as const;

export function ApiStatusIndicator() {
  const health = useQuery({
    queryKey: ["api-health"],
    queryFn: async () => {
      try {
        const res = await api<{ ok: boolean }>("/health");
        return Boolean(res?.ok);
      } catch {
        return false;
      }
    },
    refetchInterval: 30000,
    retry: false,
  });

  if (health.isPending) {
    return (
      <Badge color="secondary" size="sm" variant="dot">
        API: A verificar…
      </Badge>
    );
  }

  if (health.data) {
    return (
      <Badge color="success" size="sm" variant="dot" title={getApiUrl()}>
        API Online
      </Badge>
    );
  }

  return (
    <Badge color="danger" size="sm" variant="dot" title={getApiUrl()}>
      API Offline
    </Badge>
  );
}

export default function App() {
  const [navigationOpen, setNavigationOpen] = useState(false);
  const mobile = useMediaQuery("(max-width: 47.99em)");

  return (
    <>
      <Notifications position="top-right" />
      <Toaster richColors position="top-right" theme="dark" closeButton />
      <AppShell
        navbar={{
          width: 232,
          breakpoint: "sm",
          collapsed: { mobile: !navigationOpen },
        }}
        header={{ height: 64 }}
        padding={0}
      >
        <AppShell.Header className="gateway-header">
          <Group h="100%" justify="space-between" wrap="nowrap">
            <Group gap="xs" wrap="nowrap">
              <Burger
                opened={navigationOpen}
                onClick={() => setNavigationOpen(!navigationOpen)}
                hiddenFrom="sm"
                size="sm"
                aria-label="Toggle navigation"
                aria-expanded={navigationOpen}
                aria-controls="main-navigation"
              />
              <Group className="gateway-brand" gap="xs">
                <img src={icon} alt="" width={28} height={28} />
                <Text fw={700}>VaiVarrer Admin</Text>
              </Group>
            </Group>

            <ApiStatusIndicator />
          </Group>
        </AppShell.Header>

        <AppShell.Navbar
          id="main-navigation"
          aria-label="Navegação principal"
          p="xs"
          className="gateway-sidebar"
          inert={mobile && !navigationOpen ? true : undefined}
        >
          <AppShell.Section grow>
            <Stack gap={0}>
              {navLinks.map(([path, label, navIcon]) => (
                <NavLink
                  key={path}
                  to={path}
                  end={path === "/"}
                  className="gateway-nav-link"
                  onClick={() => setNavigationOpen(false)}
                >
                  <FontAwesomeIcon icon={navIcon} />
                  <span>{label}</span>
                </NavLink>
              ))}
            </Stack>
          </AppShell.Section>
          <Divider />
          <Group mt="xs" px="xs" justify="space-between">
            <Text size="xs" c="dimmed">
              VaiVarrer Admin v2
            </Text>
          </Group>
        </AppShell.Navbar>

        <AppShell.Main>
          <ApiUrlBanner />
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/sessoes" element={<Sessoes />} />
            <Route path="/sessoes/:id" element={<SessaoDetail />} />
            <Route path="/licencas" element={<Licencas />} />
            <Route path="/servidores" element={<Servidores />} />
            <Route path="/analytics" element={<Analytics />} />
            <Route path="/auditoria" element={<Auditoria />} />
            <Route path="/definicoes" element={<Definicoes />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AppShell.Main>
      </AppShell>
    </>
  );
}
