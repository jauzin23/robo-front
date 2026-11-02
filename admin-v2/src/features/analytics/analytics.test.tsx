import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { ThemeProvider } from "../../theme";
import type { DashboardStats, Sessao } from "../../api";
import * as apiModule from "../../api";
import {
  aggregateCocosByDay,
  aggregateHourlyDistribution,
  aggregateSessoesByDay,
  calculateAnalyticsKPIs,
  calculateTopUsers,
  CocosTrendChart,
  filterSessionsByPeriod,
  formatDuration,
  HourlyDistributionChart,
  SessoesByDayChart,
  TopUsersTable,
} from "./index";
import { Analytics } from "../../pages/Analytics";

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

const mockSessions: Sessao[] = [
  {
    id: "sess-1",
    inicio_em: "2026-11-02T10:15:00Z",
    fim_em: "2026-11-02T11:15:00Z",
    nome_utilizador: "PlayerUm",
    utilizador_id: "user-alpha",
    hwid: "hwid-1",
    servidor: "PortugalCity",
    janela_processo: "FiveM",
    duracao_segundos: 3600,
    estado: "concluida",
    tem_erro: false,
    acoes_recolhidas: 120,
  },
  {
    id: "sess-2",
    inicio_em: "2026-11-02T14:30:00Z",
    fim_em: null,
    nome_utilizador: "PlayerDois",
    utilizador_id: "user-beta",
    hwid: "hwid-2",
    servidor: "LisboaRP",
    janela_processo: "FiveM",
    duracao_segundos: 1800,
    estado: "ativa",
    tem_erro: false,
    acoes_recolhidas: 60,
  },
  {
    id: "sess-3",
    inicio_em: "2026-11-01T10:00:00Z",
    fim_em: "2026-11-01T10:20:00Z",
    nome_utilizador: "PlayerUm",
    utilizador_id: "user-alpha",
    hwid: "hwid-1",
    servidor: "PortugalCity",
    janela_processo: "FiveM",
    duracao_segundos: 1200,
    estado: "concluida",
    tem_erro: false,
    acoes_recolhidas: 80,
  },
  {
    id: "sess-4",
    inicio_em: "2026-11-01T14:00:00Z",
    fim_em: "2026-11-01T14:05:00Z",
    nome_utilizador: "PlayerTres",
    utilizador_id: "user-gamma",
    hwid: "hwid-3",
    servidor: "PortoNight",
    janela_processo: "FiveM",
    duracao_segundos: 300,
    estado: "concluida",
    tem_erro: true,
    acoes_recolhidas: 10,
  },
  {
    id: "sess-5",
    inicio_em: "2026-10-15T08:00:00Z",
    fim_em: "2026-10-15T09:00:00Z",
    nome_utilizador: "OldPlayer",
    utilizador_id: "user-old",
    hwid: "hwid-old",
    servidor: "VintageRP",
    janela_processo: "FiveM",
    duracao_segundos: 3600,
    estado: "concluida",
    tem_erro: false,
    acoes_recolhidas: 300,
  },
];

describe("Analytics: Utils & Aggregations", () => {
  it("aggregateCocosByDay groups sessions by date and sums cocos and session count", () => {
    const result = aggregateCocosByDay(mockSessions);
    expect(result).toHaveLength(3);

    // 2026-10-15: sess-5 (300 cocos, 1 sessao)
    expect(result[0]).toEqual({
      date: "2026-10-15",
      cocos: 300,
      sessoes: 1,
    });

    // 2026-11-01: sess-3 (80) + sess-4 (10) = 90 cocos, 2 sessoes
    expect(result[1]).toEqual({
      date: "2026-11-01",
      cocos: 90,
      sessoes: 2,
    });

    // 2026-11-02: sess-1 (120) + sess-2 (60) = 180 cocos, 2 sessoes
    expect(result[2]).toEqual({
      date: "2026-11-02",
      cocos: 180,
      sessoes: 2,
    });
  });

  it("aggregateCocosByDay returns empty array for empty or undefined input", () => {
    expect(aggregateCocosByDay([])).toEqual([]);
    expect(aggregateCocosByDay(undefined as unknown as Sessao[])).toEqual([]);
  });

  it("aggregateHourlyDistribution produces 24 hours (00h-23h) with correct counts", () => {
    const result = aggregateHourlyDistribution(mockSessions);
    expect(result).toHaveLength(24);
    expect(result[0].hour).toBe("00h");
    expect(result[23].hour).toBe("23h");

    // Hour 08h: sess-5 (1 session, 300 cocos)
    expect(result[8]).toEqual({ hour: "08h", count: 1, cocos: 300 });

    // Hour 10h: sess-1 (120) + sess-3 (80) = 2 sessions, 200 cocos
    expect(result[10]).toEqual({ hour: "10h", count: 2, cocos: 200 });

    // Hour 14h: sess-2 (14:30, 60 cocos) + sess-4 (14:00, 10 cocos) = 2 sessions, 70 cocos
    expect(result[14]).toEqual({ hour: "14h", count: 2, cocos: 70 });

    // Hour 16h: 0 sessions
    expect(result[16]).toEqual({ hour: "16h", count: 0, cocos: 0 });

    // Other hour (e.g. 05h)
    expect(result[5]).toEqual({ hour: "05h", count: 0, cocos: 0 });
  });

  it("calculateTopUsers aggregates user stats and sorts by cocos descending", () => {
    const top = calculateTopUsers(mockSessions);
    expect(top).toHaveLength(4);

    // Rank 1: OldPlayer (300 cocos, 1 sessao, avg 300, duration 3600)
    expect(top[0].userId).toBe("user-old");
    expect(top[0].username).toBe("OldPlayer");
    expect(top[0].cocos).toBe(300);
    expect(top[0].sessionCount).toBe(1);
    expect(top[0].avgCocos).toBe(300);
    expect(top[0].totalDuration).toBe(3600);

    // Rank 2: PlayerUm (120 + 80 = 200 cocos, 2 sessoes, avg 100, duration 4800)
    expect(top[1].userId).toBe("user-alpha");
    expect(top[1].username).toBe("PlayerUm");
    expect(top[1].cocos).toBe(200);
    expect(top[1].sessionCount).toBe(2);
    expect(top[1].avgCocos).toBe(100);
    expect(top[1].totalDuration).toBe(4800);

    // Rank 3: PlayerDois (60 cocos)
    expect(top[2].userId).toBe("user-beta");
    expect(top[2].cocos).toBe(60);

    // Rank 4: PlayerTres (10 cocos)
    expect(top[3].userId).toBe("user-gamma");
    expect(top[3].cocos).toBe(10);
  });

  it("aggregateSessoesByDay categorizes status correctly (concluidas, ativas, falhadas)", () => {
    const result = aggregateSessoesByDay(mockSessions);
    expect(result).toHaveLength(3);

    // 2026-11-01: sess-3 (concluida) + sess-4 (falhada com erro)
    const dayNov1 = result.find((r) => r.date === "2026-11-01");
    expect(dayNov1).toBeDefined();
    expect(dayNov1?.concluidas).toBe(1);
    expect(dayNov1?.falhadas).toBe(1);
    expect(dayNov1?.ativas).toBe(0);
    expect(dayNov1?.total).toBe(2);

    // 2026-11-02: sess-1 (concluida) + sess-2 (ativa)
    const dayNov2 = result.find((r) => r.date === "2026-11-02");
    expect(dayNov2).toBeDefined();
    expect(dayNov2?.concluidas).toBe(1);
    expect(dayNov2?.ativas).toBe(1);
    expect(dayNov2?.falhadas).toBe(0);
    expect(dayNov2?.total).toBe(2);
  });

  it("filterSessionsByPeriod filters accurately based on reference time", () => {
    const ref = "2026-11-02T16:00:00Z";

    // 24h filter: should only include sess-1 and sess-2
    const last24h = filterSessionsByPeriod(mockSessions, "24h", ref);
    expect(last24h.map((s) => s.id)).toEqual(["sess-1", "sess-2"]);

    // 7d filter: should include sess-1, sess-2, sess-3, sess-4 (all Nov 1 & 2)
    const last7d = filterSessionsByPeriod(mockSessions, "7d", ref);
    expect(last7d.map((s) => s.id)).toEqual([
      "sess-1",
      "sess-2",
      "sess-3",
      "sess-4",
    ]);

    // 30d filter: includes all 5 sessions
    const last30d = filterSessionsByPeriod(mockSessions, "30d", ref);
    expect(last30d).toHaveLength(5);
  });

  it("calculateAnalyticsKPIs calculates total, period cocos, average and success rate", () => {
    // Considering the 4 recent sessions: sess-1 (120), sess-2 (60), sess-3 (80), sess-4 (10, erro)
    const recent = mockSessions.slice(0, 4);
    const kpis = calculateAnalyticsKPIs(recent, 5000);

    expect(kpis.totalCocos).toBe(5000);
    expect(kpis.cocosNoPeriodo).toBe(270);
    // 270 / 4 = 67.5
    expect(kpis.mediaPorSessao).toBe(67.5);
    // 3 without error out of 4 = 75%
    expect(kpis.taxaSucesso).toBe(75);
  });

  it("formatDuration formats seconds properly", () => {
    expect(formatDuration(null)).toBe("—");
    expect(formatDuration(undefined)).toBe("—");
    expect(formatDuration(-5)).toBe("—");
    expect(formatDuration(0)).toBe("0m");
    expect(formatDuration(1800)).toBe("30m");
    expect(formatDuration(3660)).toBe("1h 1m");
  });
});

describe("Analytics: CocosTrendChart Component", () => {
  it("renders container, title, badge and recharts elements when data is present", () => {
    const data = [
      { date: "2026-11-01", cocos: 90, sessoes: 2 },
      { date: "2026-11-02", cocos: 180, sessoes: 2 },
    ];

    renderWithProviders(<CocosTrendChart data={data} />);

    expect(screen.getByTestId("cocos-trend-chart")).toBeInTheDocument();
    expect(
      screen.getByText("Tendência de Recolha de Cócós"),
    ).toBeInTheDocument();
    expect(screen.getByText("270 cócós no gráfico")).toBeInTheDocument();
  });

  it("renders empty state message when data is empty", () => {
    renderWithProviders(<CocosTrendChart data={[]} />);

    expect(
      screen.getByText("Sem dados de recolha de cócós no período selecionado."),
    ).toBeInTheDocument();
  });

  it("renders loading skeleton when loading is true", () => {
    renderWithProviders(<CocosTrendChart data={[]} loading={true} />);

    expect(screen.getByTestId("cocos-trend-chart-loading")).toBeInTheDocument();
  });
});

describe("Analytics: HourlyDistributionChart Component", () => {
  it("renders chart, title, and highlights peak hour badge", () => {
    const data = [
      { hour: "10h", count: 2, cocos: 200 },
      { hour: "14h", count: 1, cocos: 60 },
      { hour: "16h", count: 4, cocos: 100 }, // Peak hour: 16h with 4 sessions
    ];

    renderWithProviders(<HourlyDistributionChart data={data} />);

    expect(screen.getByTestId("hourly-distribution-chart")).toBeInTheDocument();
    expect(
      screen.getByText("Distribuição Horária de Atividade"),
    ).toBeInTheDocument();
    expect(screen.getByText("Pico: 16h (4 sessões)")).toBeInTheDocument();
  });

  it("renders empty message when no hourly activity exists", () => {
    const emptyData = [
      { hour: "00h", count: 0, cocos: 0 },
      { hour: "01h", count: 0, cocos: 0 },
    ];

    renderWithProviders(<HourlyDistributionChart data={emptyData} />);

    expect(
      screen.getByText(
        "Sem atividade horária registada no período selecionado.",
      ),
    ).toBeInTheDocument();
  });

  it("renders loading skeleton when loading is true", () => {
    renderWithProviders(<HourlyDistributionChart data={[]} loading={true} />);

    expect(
      screen.getByTestId("hourly-distribution-loading"),
    ).toBeInTheDocument();
  });
});

describe("Analytics: SessoesByDayChart Component", () => {
  it("renders chart panel and title with session status data", () => {
    const data = [
      { date: "2026-11-01", concluidas: 5, ativas: 1, falhadas: 0, total: 6 },
      { date: "2026-11-02", concluidas: 8, ativas: 2, falhadas: 1, total: 11 },
    ];

    renderWithProviders(<SessoesByDayChart data={data} />);

    expect(screen.getByTestId("sessoes-by-day-chart")).toBeInTheDocument();
    expect(screen.getByText("Estado das Sessões por Dia")).toBeInTheDocument();
  });

  it("renders empty message when data is empty", () => {
    renderWithProviders(<SessoesByDayChart data={[]} />);

    expect(
      screen.getByText("Sem registo de sessões no período selecionado."),
    ).toBeInTheDocument();
  });

  it("renders loading skeleton when loading is true", () => {
    renderWithProviders(<SessoesByDayChart data={[]} loading={true} />);

    expect(screen.getByTestId("sessoes-by-day-loading")).toBeInTheDocument();
  });
});

describe("Analytics: TopUsersTable Component", () => {
  const sampleTopUsers = [
    {
      userId: "user-1",
      username: "AlphaBot",
      cocos: 1540,
      sessionCount: 12,
      avgCocos: 128.3,
      totalDuration: 14400,
    },
    {
      userId: "user-2",
      username: "BetaGamer",
      cocos: 820,
      sessionCount: 8,
      avgCocos: 102.5,
      totalDuration: 7200,
    },
    {
      userId: "user-3",
      username: "GammaPlayer",
      cocos: 410,
      sessionCount: 4,
      avgCocos: 102.5,
      totalDuration: 3600,
    },
    {
      userId: "user-4",
      username: "DeltaCollector",
      cocos: 150,
      sessionCount: 2,
      avgCocos: 75.0,
      totalDuration: 1800,
    },
  ];

  it("renders ranking badges (#1 gold, #2 silver, #3 bronze, #4 secondary)", () => {
    renderWithProviders(<TopUsersTable users={sampleTopUsers} />);

    expect(screen.getByTestId("top-users-table")).toBeInTheDocument();
    expect(screen.getByTestId("rank-badge-1")).toHaveTextContent("#1");
    expect(screen.getByTestId("rank-badge-2")).toHaveTextContent("#2");
    expect(screen.getByTestId("rank-badge-3")).toHaveTextContent("#3");
    expect(screen.getByTestId("rank-badge-4")).toHaveTextContent("#4");
  });

  it("renders user rows with username, userId, cocos badge, session count, avg and duration", () => {
    renderWithProviders(<TopUsersTable users={sampleTopUsers} />);

    expect(screen.getByText("AlphaBot")).toBeInTheDocument();
    expect(screen.getByText("user-1")).toBeInTheDocument();
    expect(
      screen.getByText(
        (content) => content.replace(/[\s\u00A0.]/g, "") === "1540",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("12")).toBeInTheDocument();
    expect(screen.getByText(/128/)).toBeInTheDocument();
    expect(screen.getByText("4h 0m")).toBeInTheDocument();

    expect(screen.getByText("BetaGamer")).toBeInTheDocument();
    expect(screen.getByText("820")).toBeInTheDocument();
    expect(screen.getByText("2h 0m")).toBeInTheDocument();
  });

  it("renders empty state message when users array is empty", () => {
    renderWithProviders(<TopUsersTable users={[]} />);

    expect(
      screen.getByText("Nenhum utilizador com sessões registadas no período."),
    ).toBeInTheDocument();
  });
});

describe("Analytics Page: Full Integration", () => {
  const sampleStats: DashboardStats = {
    licencasTotal: 15,
    licencasAtivas: 8,
    sessoesAtivas: 2,
    servidoresTotal: 3,
    modelosTotal: 4,
    cocosTotais: 15800,
    cocosSemana: 3200,
    mediaCocosPerSessao: 85.5,
    tempoTotalSegundos: 36000,
  };

  beforeEach(() => {
    vi.spyOn(apiModule, "getDashboardStats").mockResolvedValue(sampleStats);
    vi.spyOn(apiModule, "listSessoes").mockResolvedValue({
      rows: mockSessions,
      total: mockSessions.length,
    });
  });

  it("renders page title 'Analytics e Métricas de Produção', period filter and refresh button", async () => {
    renderWithProviders(
      <Analytics
        initialStats={sampleStats}
        initialSessions={mockSessions}
        referenceDate="2026-11-02T16:00:00Z"
      />,
    );

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Analytics e Métricas de Produção",
      }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("analytics-period-filter")).toBeInTheDocument();
    expect(screen.getByTestId("analytics-btn-refresh")).toBeInTheDocument();
  });

  it("renders all 4 Top KPI Cards with calculated and lifetime metrics", async () => {
    renderWithProviders(
      <Analytics
        initialStats={sampleStats}
        initialSessions={mockSessions}
        referenceDate="2026-11-02T16:00:00Z"
      />,
    );

    // 1. Total de Cócós (lifetime from stats: 15800)
    const cardTotal = screen.getByTestId("stat-kpi-total-cocos");
    expect(within(cardTotal).getByText(/Total de Cócós/i)).toBeInTheDocument();
    expect(
      within(cardTotal).getByText(
        (content) => content.replace(/[\s\u00A0.]/g, "") === "15800",
      ),
    ).toBeInTheDocument();

    // 2. Cócós no Período (7d includes sess 1-4 = 270 cocos)
    const cardPeriodo = screen.getByTestId("stat-kpi-cocos-periodo");
    expect(
      within(cardPeriodo).getByText(/CÓCÓS NO PERÍODO/i),
    ).toBeInTheDocument();
    expect(within(cardPeriodo).getByText("270")).toBeInTheDocument();

    // 3. Média por Sessão (270 / 4 = 67.5)
    const cardMedia = screen.getByTestId("stat-kpi-media-sessao");
    expect(
      within(cardMedia).getByText(/Média por Sessão/i),
    ).toBeInTheDocument();
    expect(within(cardMedia).getByText("67,5")).toBeInTheDocument();

    // 4. Taxa de Sucesso (3 of 4 sessions = 75%)
    const cardSucesso = screen.getByTestId("stat-kpi-taxa-sucesso");
    expect(
      within(cardSucesso).getByText(/Taxa de Sucesso/i),
    ).toBeInTheDocument();
    expect(within(cardSucesso).getByText("75%")).toBeInTheDocument();
  });

  it("updates metrics when switching period filter from 7 Dias to 24 Horas", async () => {
    const user = userEvent.setup();

    renderWithProviders(
      <Analytics
        initialPeriod="7d"
        initialStats={sampleStats}
        initialSessions={mockSessions}
        referenceDate="2026-11-02T16:00:00Z"
      />,
    );

    // Initial 7d period: 270 cocos
    const cardPeriodo = screen.getByTestId("stat-kpi-cocos-periodo");
    expect(within(cardPeriodo).getByText("270")).toBeInTheDocument();

    // Switch to 24 Horas
    const radio24h = screen.getByRole("radio", { name: "24 Horas" });
    await user.click(radio24h);

    // 24h filter includes sess-1 (120) + sess-2 (60) = 180 cocos, 2 sessoes (100% success)
    expect(within(cardPeriodo).getByText("180")).toBeInTheDocument();
    const cardSucesso = screen.getByTestId("stat-kpi-taxa-sucesso");
    expect(within(cardSucesso).getByText("100%")).toBeInTheDocument();
  });

  it("triggers manual data refetch when clicking 'Atualizar'", async () => {
    const user = userEvent.setup();
    const statsSpy = vi
      .spyOn(apiModule, "getDashboardStats")
      .mockResolvedValue(sampleStats);
    const sessoesSpy = vi.spyOn(apiModule, "listSessoes").mockResolvedValue({
      rows: mockSessions,
      total: mockSessions.length,
    });

    renderWithProviders(
      <Analytics
        initialStats={sampleStats}
        initialSessions={mockSessions}
        referenceDate="2026-11-02T16:00:00Z"
      />,
    );

    const refreshBtn = screen.getByTestId("analytics-btn-refresh");
    await user.click(refreshBtn);

    expect(statsSpy).toHaveBeenCalled();
    expect(sessoesSpy).toHaveBeenCalled();
  });
});
