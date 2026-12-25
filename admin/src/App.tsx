import { AdminSearch } from "./components/AdminSearch";
import { lazy, Suspense, useState } from "react";
import { AppShell, Burger, Divider, Group, Stack, Text } from "@mantine/core";
import { Notifications } from "@mantine/notifications";
import { Toaster } from "sonner";
import { useMediaQuery } from "@mantine/hooks";
import { Button } from "./components/ui/button";
import {
  LayoutDashboard,
  Radio,
  KeyRound,
  Server,
  ChartSpline,
  ScrollText,
  Settings,
  LogOut,
} from "lucide-react";

import { Navigate, NavLink, Route, Routes } from "react-router";
import { ApiUrlBanner } from "./components/ApiUrlBanner";
import { logout } from "./api/panelSession";
const Dashboard = lazy(() =>
  import("./pages/Dashboard").then((m) => ({ default: m.Dashboard })),
);
const Sessoes = lazy(() =>
  import("./pages/Sessoes").then((m) => ({ default: m.Sessoes })),
);
const SessaoDetail = lazy(() =>
  import("./pages/SessaoDetail").then((m) => ({ default: m.SessaoDetail })),
);
const Licencas = lazy(() =>
  import("./pages/Licencas").then((m) => ({ default: m.Licencas })),
);
const Servidores = lazy(() =>
  import("./pages/Servidores").then((m) => ({ default: m.Servidores })),
);
const Analytics = lazy(() =>
  import("./pages/Analytics").then((m) => ({ default: m.Analytics })),
);
const Auditoria = lazy(() =>
  import("./pages/Auditoria").then((m) => ({ default: m.Auditoria })),
);
const Definicoes = lazy(() =>
  import("./pages/Definicoes").then((m) => ({ default: m.Definicoes })),
);
import logo from "./assets/logo.png";
import "./styles.css";

export const navLinks = [
  ["/", "Dashboard", LayoutDashboard],
  ["/sessoes", "Sessões", Radio],
  ["/licencas", "Licenças", KeyRound],
  ["/servidores", "Servidores", Server],
  ["/analytics", "Analytics", ChartSpline],
  ["/auditoria", "Auditoria", ScrollText],
  ["/definicoes", "Definições", Settings],
] as const;

export default function App() {
  const [navigationOpen, setNavigationOpen] = useState(false);
  const mobile = useMediaQuery("(max-width: 47.99em)");

  return (
    <>
      <Notifications position="top-right" />
      <Toaster richColors position="top-right" theme="light" closeButton />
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
                <img
                  src={logo}
                  alt="VaiVarrer Logo"
                  width={28}
                  height={28}
                  style={{ objectFit: "contain" }}
                />
                <Text fw={700}>VaiVarrer Admin</Text>
              </Group>
            </Group>
            <AdminSearch />
            <Button variant="outline" size="sm" onClick={logout}>
              <LogOut />
              Sair
            </Button>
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
              {navLinks.map(([path, label, NavIcon]) => (
                <NavLink
                  key={path}
                  to={path}
                  end={path === "/"}
                  className="gateway-nav-link"
                  onClick={() => setNavigationOpen(false)}
                >
                  <NavIcon size={17} strokeWidth={1.7} />
                  <span>{label}</span>
                </NavLink>
              ))}
            </Stack>
          </AppShell.Section>
          <Divider />
          <Group mt="xs" px="xs" justify="space-between">
            <Text size="xs" c="dimmed">
              VaiVarrer
            </Text>
            <Text size="xs" c="dimmed">
              Admin
            </Text>
          </Group>
        </AppShell.Navbar>

        <AppShell.Main>
          <ApiUrlBanner />
          <Suspense
            fallback={
              <div className="page-heading" role="status">
                A abrir página…
              </div>
            }
          >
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
          </Suspense>
        </AppShell.Main>
      </AppShell>
    </>
  );
}
