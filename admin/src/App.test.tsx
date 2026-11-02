import { act } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "sonner";
import { ThemeProvider } from "./theme";
import App from "./App";
import * as apiModule from "./api";

function renderApp(initialPath = "/") {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <MemoryRouter initialEntries={[initialPath]}>
          <App />
        </MemoryRouter>
      </ThemeProvider>
    </QueryClientProvider>,
  );
}

describe("App Layout & Navigation", () => {
  beforeEach(() => {
    vi.spyOn(apiModule, "getDashboardStats").mockResolvedValue({
      licencasTotal: 10,
      licencasAtivas: 4,
      sessoesAtivas: 2,
      servidoresTotal: 2,
      modelosTotal: 2,
      cocosTotais: 5000,
      cocosSemana: 1200,
      mediaCocosPerSessao: 50,
      tempoTotalSegundos: 7200,
    });
    vi.spyOn(apiModule, "listSessoes").mockResolvedValue({
      rows: [],
      total: 0,
    });
    vi.spyOn(apiModule, "listServidores").mockResolvedValue([]);
    vi.spyOn(apiModule, "listLicencas").mockResolvedValue({
      rows: [],
      total: 0,
    });
    vi.spyOn(apiModule, "listIncidentes").mockResolvedValue({
      rows: [],
      total: 0,
    });
    vi.spyOn(apiModule, "getSessaoAtividade").mockResolvedValue([]);
    vi.spyOn(apiModule, "listAuditoriaLogs").mockResolvedValue({
      rows: [],
      total: 0,
    });
    vi.spyOn(apiModule, "getSessaoEvents").mockResolvedValue({
      sessao: {
        id: "sess-123",
        inicio_em: new Date().toISOString(),
        fim_em: null,
        hwid: "HWID-123",
        servidor: "Cidade Alta",
        janela_processo: "FiveM",
        nome_utilizador: "joao",
        utilizador_id: "u-1",
        duracao_segundos: 60,
        estado: "ativa",
        tem_erro: false,
        acoes_recolhidas: 10,
        acoes_restantes: 5,
      },
      events: [],
      total: 0,
      has_more: false,
    });
    vi.spyOn(apiModule, "api").mockImplementation(async (path: string) => {
      if (path.includes("/health")) {
        return { ok: true, ts: new Date().toISOString() } as any;
      }
      return { ok: true } as any;
    });
  });
  it("renders VaiVarrer Admin header and brand", () => {
    renderApp();

    expect(screen.getByText("VaiVarrer Admin")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /toggle navigation/i }),
    ).toBeInTheDocument();
  });

  it("renders all 7 navigation links in the sidebar", () => {
    renderApp();

    const nav = screen.getByRole("navigation", { name: "Navegação principal" });
    const expectedLinks = [
      "Dashboard",
      "Sessões",
      "Licenças",
      "Servidores",
      "Analytics",
      "Auditoria",
      "Definições",
    ];

    for (const linkText of expectedLinks) {
      expect(
        within(nav).getByRole("link", { name: linkText }),
      ).toBeInTheDocument();
    }
  });

  it("renders the initial Dashboard route", () => {
    renderApp("/");

    expect(
      screen.getByRole("heading", { level: 1, name: "Painel de Controlo" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Sessões Ativas")).toBeInTheDocument();
  });

  it("navigates to different pages when clicking sidebar links", async () => {
    const user = userEvent.setup();
    renderApp("/");
    const nav = screen.getByRole("navigation", { name: "Navegação principal" });

    // Navegar para Sessões
    await user.click(within(nav).getByRole("link", { name: "Sessões" }));
    expect(
      screen.getByRole("heading", { level: 1, name: /Sessões/i }),
    ).toBeInTheDocument();

    // Navegar para Licenças
    await user.click(within(nav).getByRole("link", { name: "Licenças" }));
    expect(
      screen.getByRole("heading", { level: 1, name: /Licenças/i }),
    ).toBeInTheDocument();

    // Navegar para Servidores
    await user.click(within(nav).getByRole("link", { name: "Servidores" }));
    expect(
      screen.getByRole("heading", { level: 1, name: /Servidores/i }),
    ).toBeInTheDocument();

    // Navegar para Analytics
    await user.click(within(nav).getByRole("link", { name: "Analytics" }));
    expect(
      screen.getByRole("heading", { level: 1, name: /Analytics/i }),
    ).toBeInTheDocument();

    // Navegar para Auditoria
    await user.click(within(nav).getByRole("link", { name: "Auditoria" }));
    expect(
      screen.getByRole("heading", { level: 1, name: /Auditoria/i }),
    ).toBeInTheDocument();

    // Navegar para Definições
    await user.click(within(nav).getByRole("link", { name: "Definições" }));
    expect(
      screen.getByRole("heading", { level: 1, name: /Definições/i }),
    ).toBeInTheDocument();

    // Voltar ao Dashboard
    await user.click(within(nav).getByRole("link", { name: "Dashboard" }));
    expect(
      screen.getByRole("heading", { level: 1, name: "Painel de Controlo" }),
    ).toBeInTheDocument();
  }, 15000);

  it("toggles the navigation burger state on click", async () => {
    const user = userEvent.setup();
    renderApp();

    const burger = screen.getByRole("button", { name: /toggle navigation/i });
    expect(burger).toHaveAttribute("aria-expanded", "false");

    await user.click(burger);
    expect(burger).toHaveAttribute("aria-expanded", "true");

    await user.click(burger);
    expect(burger).toHaveAttribute("aria-expanded", "false");
  });

  describe("Direct Route Rendering (all 8 routes & fallback)", () => {
    it("renders route / (Dashboard)", () => {
      renderApp("/");
      expect(
        screen.getByRole("heading", { level: 1, name: "Painel de Controlo" }),
      ).toBeInTheDocument();
    });

    it("renders route /sessoes", () => {
      renderApp("/sessoes");
      expect(
        screen.getByRole("heading", { level: 1, name: /Sessões/i }),
      ).toBeInTheDocument();
    });

    it("renders route /sessoes/:id", async () => {
      renderApp("/sessoes/sess-123");
      expect(
        await screen.findByRole("heading", { level: 1, name: /Sessão/i }),
      ).toBeInTheDocument();
    });

    it("renders route /licencas", () => {
      renderApp("/licencas");
      expect(
        screen.getByRole("heading", { level: 1, name: /Licenças/i }),
      ).toBeInTheDocument();
    });

    it("renders route /servidores", () => {
      renderApp("/servidores");
      expect(
        screen.getByRole("heading", { level: 1, name: /Servidores/i }),
      ).toBeInTheDocument();
    });

    it("renders route /analytics", () => {
      renderApp("/analytics");
      expect(
        screen.getByRole("heading", { level: 1, name: /Analytics/i }),
      ).toBeInTheDocument();
    });

    it("renders route /auditoria", () => {
      renderApp("/auditoria");
      expect(
        screen.getByRole("heading", { level: 1, name: /Auditoria/i }),
      ).toBeInTheDocument();
    });

    it("renders route /definicoes", () => {
      renderApp("/definicoes");
      expect(
        screen.getByRole("heading", { level: 1, name: /Definições/i }),
      ).toBeInTheDocument();
    });

    it("redirects unknown routes (*) to / (Dashboard)", () => {
      renderApp("/rota-que-nao-existe-404");
      expect(
        screen.getByRole("heading", { level: 1, name: "Painel de Controlo" }),
      ).toBeInTheDocument();
    });
  });

  describe("Toaster and Notifications Integration", () => {
    it("mounts Mantine Notifications container", () => {
      renderApp("/");
      expect(
        document.querySelector(".mantine-Notifications-root"),
      ).toBeInTheDocument();
    });

    it("triggers and displays a Sonner toast notification with dark theme support", async () => {
      renderApp("/");

      act(() => {
        toast.success("Ação executada com sucesso!", {
          description: "Notificação sonner richColors em modo dark",
        });
      });

      expect(
        await screen.findByText("Ação executada com sucesso!"),
      ).toBeInTheDocument();
      expect(
        screen.getByText("Notificação sonner richColors em modo dark"),
      ).toBeInTheDocument();
      expect(
        document.querySelector("[data-sonner-toaster]"),
      ).toBeInTheDocument();
    });
  });

  describe("PageHeader Component Rendering", () => {
    it("renders PageHeader in pages with standardized heading classes", () => {
      renderApp("/");

      const pageHeader = screen.getByTestId("page-header");
      expect(pageHeader).toBeInTheDocument();
      expect(pageHeader).toHaveClass("page-heading");
      expect(
        within(pageHeader).getByText("Painel de Controlo"),
      ).toBeInTheDocument();
    });
  });
});
