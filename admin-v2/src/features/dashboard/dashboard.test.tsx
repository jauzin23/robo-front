import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { ThemeProvider } from "../../theme";
import {
  StatsCards,
  formatDuration,
  ActivityChart,
  RecentSessions,
  formatSessionDuration,
  ServersPanel,
  SecurityBanner,
} from "./index";
import { Dashboard } from "../../pages/Dashboard";
import type { DashboardStats, Sessao, Servidor } from "../../api";
import * as apiModule from "../../api";

function renderWithProviders(ui: React.ReactElement) {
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
        <MemoryRouter>{ui}</MemoryRouter>
      </ThemeProvider>
    </QueryClientProvider>,
  );
}

describe("Dashboard: formatDuration helper", () => {
  it("formats null, undefined, negative and NaN as '—'", () => {
    expect(formatDuration(null)).toBe("—");
    expect(formatDuration(undefined)).toBe("—");
    expect(formatDuration(NaN)).toBe("—");
    expect(formatDuration(-10)).toBe("—");
  });

  it("formats 0 as '0m'", () => {
    expect(formatDuration(0)).toBe("0m");
  });

  it("formats minutes only if under 1 hour", () => {
    expect(formatDuration(1800)).toBe("30m");
  });

  it("formats hours and minutes", () => {
    // 14h 32m = 14 * 3600 + 32 * 60 = 50400 + 1920 = 52320
    expect(formatDuration(52320)).toBe("14h 32m");
  });
});

describe("Dashboard: formatSessionDuration helper", () => {
  it("formats null, undefined, negative as '—'", () => {
    expect(formatSessionDuration(null)).toBe("—");
    expect(formatSessionDuration(undefined)).toBe("—");
    expect(formatSessionDuration(-5)).toBe("—");
  });

  it("formats seconds, minutes, and hours", () => {
    expect(formatSessionDuration(45)).toBe("45s");
    expect(formatSessionDuration(125)).toBe("2m 05s");
    expect(formatSessionDuration(3665)).toBe("1h 01m");
  });
});

describe("Dashboard: StatsCards Component", () => {
  const sampleStats: DashboardStats = {
    licencasTotal: 20,
    licencasAtivas: 12,
    sessoesAtivas: 5,
    servidoresTotal: 3,
    modelosTotal: 4,
    cocosTotais: 15420,
    cocosSemana: 3840,
    mediaCocosPerSessao: 77.5,
    tempoTotalSegundos: 52320, // 14h 32m
  };

  it("renders all 6 metric cards with formatted data", () => {
    renderWithProviders(<StatsCards stats={sampleStats} />);

    // 1. Sessões Ativas
    const sessoesCard = screen.getByTestId("stat-sessoes-ativas");
    expect(within(sessoesCard).getByText("Sessões Ativas")).toBeInTheDocument();
    expect(within(sessoesCard).getByText("5")).toBeInTheDocument();

    // 2. Licenças Ativas
    const licencasCard = screen.getByTestId("stat-licencas-ativas");
    expect(
      within(licencasCard).getByText("Licenças Ativas"),
    ).toBeInTheDocument();
    expect(within(licencasCard).getByText("12 / 20")).toBeInTheDocument();

    // 3. Total de Cócós Apanhados
    const cocosTotaisCard = screen.getByTestId("stat-cocos-totais");
    expect(
      within(cocosTotaisCard).getByText("Total de Cócós Apanhados"),
    ).toBeInTheDocument();
    expect(
      within(cocosTotaisCard).getByText(
        (content) => content.replace(/[\s\u00A0]/g, "") === "15420",
      ),
    ).toBeInTheDocument();

    // 4. Cócós esta Semana
    const cocosSemanaCard = screen.getByTestId("stat-cocos-semana");
    expect(
      within(cocosSemanaCard).getByText("Cócós esta Semana"),
    ).toBeInTheDocument();
    expect(
      within(cocosSemanaCard).getByText(
        (content) => content.replace(/[\s\u00A0]/g, "") === "3840",
      ),
    ).toBeInTheDocument();

    // 5. Média por Sessão
    const mediaCard = screen.getByTestId("stat-media-cocos");
    expect(within(mediaCard).getByText("Média por Sessão")).toBeInTheDocument();
    expect(
      within(mediaCard).getByText(
        (content) =>
          content.replace(/[\s\u00A0]/g, "") === "77,5" ||
          content.replace(/[\s\u00A0]/g, "") === "77.5",
      ),
    ).toBeInTheDocument();

    // 6. Tempo Total de Execução
    const tempoCard = screen.getByTestId("stat-tempo-total");
    expect(
      within(tempoCard).getByText("Tempo Total de Execução"),
    ).toBeInTheDocument();
    expect(within(tempoCard).getByText("14h 32m")).toBeInTheDocument();
  });

  it("shows '—' for all 6 cards when stats is null without crashing", () => {
    renderWithProviders(<StatsCards stats={null} />);

    const sessoesCard = screen.getByTestId("stat-sessoes-ativas");
    const licencasCard = screen.getByTestId("stat-licencas-ativas");
    const cocosTotaisCard = screen.getByTestId("stat-cocos-totais");
    const cocosSemanaCard = screen.getByTestId("stat-cocos-semana");
    const mediaCard = screen.getByTestId("stat-media-cocos");
    const tempoCard = screen.getByTestId("stat-tempo-total");

    expect(within(sessoesCard).getByText("—")).toBeInTheDocument();
    expect(within(licencasCard).getByText("—")).toBeInTheDocument();
    expect(within(cocosTotaisCard).getByText("—")).toBeInTheDocument();
    expect(within(cocosSemanaCard).getByText("—")).toBeInTheDocument();
    expect(within(mediaCard).getByText("—")).toBeInTheDocument();
    expect(within(tempoCard).getByText("—")).toBeInTheDocument();
  });

  it("shows '—' for all 6 cards when stats is empty object without crashing", () => {
    renderWithProviders(<StatsCards stats={{}} />);

    const cards = [
      screen.getByTestId("stat-sessoes-ativas"),
      screen.getByTestId("stat-licencas-ativas"),
      screen.getByTestId("stat-cocos-totais"),
      screen.getByTestId("stat-cocos-semana"),
      screen.getByTestId("stat-media-cocos"),
      screen.getByTestId("stat-tempo-total"),
    ];

    for (const card of cards) {
      expect(within(card).getByText("—")).toBeInTheDocument();
    }
  });

  it("renders skeletons when loading is true", () => {
    renderWithProviders(<StatsCards stats={null} loading={true} />);

    const sessoesCard = screen.getByTestId("stat-sessoes-ativas");
    expect(
      sessoesCard.querySelectorAll(".mantine-Skeleton-root").length,
    ).toBeGreaterThan(0);
  });
});

describe("Dashboard: RecentSessions Component", () => {
  beforeEach(() => {
    vi.spyOn(apiModule, "listSessoes").mockResolvedValue({
      rows: sampleSessions,
      total: sampleSessions.length,
    });
  });

  const sampleSessions: Sessao[] = [
    {
      id: "sess-1",
      inicio_em: "2026-11-02T00:00:00Z",
      nome_utilizador: "GamerPT",
      servidor: "PortugalCity",
      duracao_segundos: 125,
      estado: "ativa",
      acoes_recolhidas: 35,
      hwid: "hwid-1",
      janela_processo: "FiveM",
      utilizador_id: "u-1",
    },
    {
      id: "sess-2",
      inicio_em: "2026-11-01T22:00:00Z",
      nome_utilizador: "RoboUser",
      servidor: "LisboaRP",
      duracao_segundos: 3660,
      estado: "concluida",
      acoes_recolhidas: 120,
      hwid: "hwid-2",
      janela_processo: "FiveM",
      utilizador_id: "u-2",
    },
    {
      id: "sess-3",
      inicio_em: "2026-11-01T21:00:00Z",
      nome_utilizador: "ErrorBot",
      servidor: "PortoNight",
      duracao_segundos: 60,
      estado: "concluida",
      tem_erro: true,
      acoes_recolhidas: 0,
      hwid: "hwid-3",
      janela_processo: "FiveM",
      utilizador_id: "u-3",
    },
  ];

  it("renders session rows with users, servers, duration, cocos and badges", () => {
    renderWithProviders(<RecentSessions initialData={sampleSessions} />);

    expect(screen.getByText("Últimas Sessões")).toBeInTheDocument();
    expect(screen.getByText("GamerPT")).toBeInTheDocument();
    expect(screen.getByText("PortugalCity")).toBeInTheDocument();
    expect(screen.getByText("2m 05s")).toBeInTheDocument();
    expect(screen.getByText("35")).toBeInTheDocument();
    expect(screen.getByText("Ativa")).toBeInTheDocument();

    expect(screen.getByText("RoboUser")).toBeInTheDocument();
    expect(screen.getByText("LisboaRP")).toBeInTheDocument();
    expect(screen.getByText("1h 01m")).toBeInTheDocument();
    expect(screen.getByText("120")).toBeInTheDocument();
    expect(screen.getByText("Concluída")).toBeInTheDocument();

    expect(screen.getByText("ErrorBot")).toBeInTheDocument();
    expect(screen.getByText("Erro")).toBeInTheDocument();
  });

  it("renders Parar button only for active sessions and invokes pararSessao", async () => {
    const user = userEvent.setup();
    const pararSpy = vi
      .spyOn(apiModule, "pararSessao")
      .mockResolvedValue({ ok: true });

    renderWithProviders(<RecentSessions initialData={sampleSessions} />);

    const stopBtn = screen.getByTestId("btn-parar-sess-1");
    expect(stopBtn).toBeInTheDocument();

    // sess-2 and sess-3 are not active, so they don't have a stop button
    expect(screen.queryByTestId("btn-parar-sess-2")).not.toBeInTheDocument();
    expect(screen.queryByTestId("btn-parar-sess-3")).not.toBeInTheDocument();

    await user.click(stopBtn);
    await waitFor(() => {
      expect(pararSpy).toHaveBeenCalledWith("sess-1", true);
    });

    pararSpy.mockRestore();
  });

  it("displays empty message when no sessions are returned", () => {
    renderWithProviders(<RecentSessions initialData={[]} />);
    expect(
      screen.getByText("Sem sessões registadas recentemente."),
    ).toBeInTheDocument();
  });
});

describe("Dashboard: ServersPanel Component", () => {
  const sampleServers: Servidor[] = [
    {
      id: "srv-pt-1",
      name: "Portugal RP",
      ativo: true,
      modelos: [
        {
          id: "mod-1",
          version: "v1.2.0",
          filename: "yolo_pt.pt",
          size_bytes: 25000000,
          is_latest: true,
          criado_em: "2026-11-01T00:00:00Z",
        },
      ],
    },
    {
      id: "srv-pt-2",
      name: "Lisboa City",
      ativo: false,
      modelos: [],
    },
  ];

  it("renders servers with name, id, latest model version and active/inactive status", () => {
    renderWithProviders(<ServersPanel initialData={sampleServers} />);

    expect(screen.getByText("Servidores GTA")).toBeInTheDocument();
    expect(screen.getByText("Portugal RP")).toBeInTheDocument();
    expect(screen.getByText("ID: srv-pt-1")).toBeInTheDocument();
    expect(screen.getByText("v1.2.0")).toBeInTheDocument();
    expect(screen.getByText("Ativo")).toBeInTheDocument();

    expect(screen.getByText("Lisboa City")).toBeInTheDocument();
    expect(screen.getByText("ID: srv-pt-2")).toBeInTheDocument();
    expect(screen.getByText("Sem modelo")).toBeInTheDocument();
    expect(screen.getByText("Inativo")).toBeInTheDocument();
  });

  it("renders empty state when no servers configured", () => {
    renderWithProviders(<ServersPanel initialData={[]} />);
    expect(
      screen.getByText("Nenhum servidor configurado."),
    ).toBeInTheDocument();
  });
});

describe("Dashboard: SecurityBanner Component", () => {
  it("renders success green banner when total incidents is 0", () => {
    renderWithProviders(<SecurityBanner initialTotal={0} />);

    expect(screen.getByTestId("security-banner-clean")).toBeInTheDocument();
    expect(screen.getByText("Integridade do Sistema")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Integridade nominal. Zero tentativas de violação de HWID detetadas.",
      ),
    ).toBeInTheDocument();
  });

  it("renders warning amber/red banner when incidents exist", () => {
    renderWithProviders(<SecurityBanner initialTotal={3} />);

    expect(screen.getByTestId("security-banner-warning")).toBeInTheDocument();
    expect(screen.getByText("Alerta de Segurança")).toBeInTheDocument();
    expect(
      screen.getByText(
        "3 alerta(s) de segurança detetados nas tentativas de conexão.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/Ver registos de auditoria/)).toBeInTheDocument();
  });
});

describe("Dashboard: ActivityChart Component", () => {
  it("renders range selector and chart container", () => {
    const points = [
      { date: "10:00", sessoes: 4, concluidas: 3, conexoes: 3, ativas: 1 },
      { date: "11:00", sessoes: 6, concluidas: 4, conexoes: 4, ativas: 2 },
    ];
    renderWithProviders(<ActivityChart initialData={points} />);

    expect(screen.getByText("Atividade de Sessões")).toBeInTheDocument();
    expect(screen.getByTestId("activity-chart-panel")).toBeInTheDocument();
    expect(
      screen.getByRole("radiogroup", { name: "Intervalo de atividade" }),
    ).toBeInTheDocument();
  });

  it("renders empty message when data is empty", () => {
    renderWithProviders(<ActivityChart initialData={[]} />);

    expect(
      screen.getByText("Sem registo de atividade no intervalo selecionado."),
    ).toBeInTheDocument();
  });
});

describe("Dashboard Page: Full Layout", () => {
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
    vi.spyOn(apiModule, "listIncidentes").mockResolvedValue({
      rows: [],
      total: 0,
    });
    vi.spyOn(apiModule, "getSessaoAtividade").mockResolvedValue([]);
  });

  it("renders Page title 'Painel de Controlo', header actions, and sections", async () => {
    renderWithProviders(<Dashboard />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Painel de Controlo" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Atualizar/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Nova Licença/i }),
    ).toBeInTheDocument();

    // Metric cards appear
    expect(screen.getByText("Sessões Ativas")).toBeInTheDocument();
    expect(screen.getByText("Total de Cócós Apanhados")).toBeInTheDocument();

    // Activity chart panel appears
    expect(screen.getByText("Atividade de Sessões")).toBeInTheDocument();

    // Recent sessions and servers appear
    expect(screen.getByText("Últimas Sessões")).toBeInTheDocument();
    expect(screen.getByText("Servidores GTA")).toBeInTheDocument();
  });
});
