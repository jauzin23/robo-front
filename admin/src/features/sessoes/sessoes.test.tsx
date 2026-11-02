import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { ThemeProvider } from "../../theme";
import {
  exportTableToCSV,
  generateCsvContent,
  escapeCsvValue,
} from "../../utils/exportCsv";
import { ScreenshotModal, type ScreenshotData } from "./ScreenshotModal";
import { SessaoActions } from "./SessaoActions";
import {
  SessoesTable,
  formatGoalText,
  formatActionText,
  formatSessionDuration,
  getSessionStatusBadge,
} from "./SessoesTable";
import { Sessoes } from "../../pages/Sessoes";
import type { Sessao } from "../../api";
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

const mockSessions: Sessao[] = [
  {
    id: "sess-1",
    inicio_em: "2026-11-01T20:00:00Z",
    fim_em: null,
    hwid: "HWID-ABC-12345",
    servidor: "PortugalCity",
    janela_processo: "FiveM",
    nome_utilizador: "GamerPT",
    utilizador_id: "user-001",
    duracao_segundos: 125,
    estado: "ativa",
    tem_erro: false,
    acoes_recolhidas: 35,
    acoes_restantes: 15,
    configuracao: {
      goalType: "count",
      goalValue: 50,
      goalAction: "f8_quit",
      emergencyKey: "F12",
    },
  },
  {
    id: "sess-2",
    inicio_em: "2026-11-01T18:30:00Z",
    fim_em: "2026-11-01T19:31:00Z",
    hwid: "HWID-XYZ-67890",
    servidor: "LisboaRP",
    janela_processo: "FiveM",
    nome_utilizador: "RoboMaster",
    utilizador_id: "user-002",
    duracao_segundos: 3660,
    estado: "concluida",
    tem_erro: false,
    acoes_recolhidas: 100,
    acoes_restantes: 0,
    configuracao: {
      goalType: "complete",
      goalAction: "shutdown_pc",
    },
  },
  {
    id: "sess-3",
    inicio_em: "2026-11-01T17:00:00Z",
    fim_em: "2026-11-01T17:05:00Z",
    hwid: "HWID-ERR-11111",
    servidor: "PortoNight",
    janela_processo: "FiveM",
    nome_utilizador: "CrashUser",
    utilizador_id: "user-003",
    duracao_segundos: 300,
    estado: "concluida",
    tem_erro: true,
    acoes_recolhidas: 5,
    acoes_restantes: 45,
    configuracao: {
      goalType: "stop_at_one",
      goalAction: "lock_windows",
    },
  },
];

describe("exportCsv Utility", () => {
  it("escapes values with quotes, commas, and newlines properly", () => {
    expect(escapeCsvValue("Normal text")).toBe("Normal text");
    expect(escapeCsvValue('Text with "quotes"')).toBe('"Text with ""quotes"""');
    expect(escapeCsvValue("Text, with comma")).toBe('"Text, with comma"');
    expect(escapeCsvValue("Text\nwith newline")).toBe('"Text\nwith newline"');
    expect(escapeCsvValue(null)).toBe("");
    expect(escapeCsvValue(undefined)).toBe("");
    expect(escapeCsvValue(42)).toBe("42");
  });

  it("sanitizes CSV formula injection by prepending a single quote", () => {
    expect(escapeCsvValue("=SUM(A1:B1)")).toBe("'=SUM(A1:B1)");
    expect(escapeCsvValue("+cmd|' /C calc'!A0")).toBe("'+cmd|' /C calc'!A0");
    expect(escapeCsvValue("-cmd|' /C calc'!A0")).toBe("'-cmd|' /C calc'!A0");
    expect(escapeCsvValue("@danger")).toBe("'@danger");
  });

  it("generates CSV content with BOM and correct headers and rows", () => {
    const data = [
      { name: "Carlos", age: 30, city: "Lisboa, PT" },
      { name: 'Ana "Boss"', age: 25, city: "Porto" },
    ];
    const columns = [
      { id: "name", header: "Nome" },
      { id: "age", header: "Idade" },
      { id: "city", header: "Cidade" },
    ];

    const csv = generateCsvContent(data, columns);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("Nome,Idade,Cidade");
    expect(csv).toContain('Carlos,30,"Lisboa, PT"');
    expect(csv).toContain('"Ana ""Boss""",25,Porto');
  });

  it("triggers browser download link click", () => {
    const createObjectURLMock = vi.fn().mockReturnValue("blob:mock-url");
    const revokeObjectURLMock = vi.fn();
    window.URL.createObjectURL = createObjectURLMock;
    window.URL.revokeObjectURL = revokeObjectURLMock;

    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    const data = [{ id: "1", val: "teste" }];
    const columns = [{ id: "val", header: "Valor" }];

    const result = exportTableToCSV(data, columns, "test_export.csv");
    expect(result).toContain("Valor");
    expect(createObjectURLMock).toHaveBeenCalled();
    expect(clickSpy).toHaveBeenCalled();
    expect(revokeObjectURLMock).toHaveBeenCalled();

    clickSpy.mockRestore();
  });
});

describe("Sessoes Helpers", () => {
  it("formats session durations accurately", () => {
    expect(formatSessionDuration(null)).toBe("—");
    expect(formatSessionDuration(undefined)).toBe("—");
    expect(formatSessionDuration(-1)).toBe("—");
    expect(formatSessionDuration(45)).toBe("45s");
    expect(formatSessionDuration(125)).toBe("2m 05s");
    expect(formatSessionDuration(3660)).toBe("1h 01m");
  });

  it("formats goal and action descriptions", () => {
    expect(formatGoalText(null)).toBe("Padrão");
    expect(formatGoalText({ goalType: "complete" })).toBe("Concluir tudo");
    expect(formatGoalText({ goalType: "stop_at_one" })).toBe("Parar no 1");
    expect(formatGoalText({ goalType: "count", goalValue: 25 })).toBe(
      "Meta: 25",
    );
    expect(formatGoalText({ goalType: "remaining", goalValue: 10 })).toBe(
      "Restar: 10",
    );
    expect(formatGoalText({ goalType: "time", goalTime: "12:00" })).toBe(
      "Hora: 12:00",
    );
    expect(formatGoalText({ goalType: "none" })).toBe("Sem meta");

    expect(formatActionText("f8_quit")).toBe("F8 Quit");
    expect(formatActionText("shutdown_pc")).toBe("Desligar PC");
    expect(formatActionText("lock_windows")).toBe("Bloquear Windows");
    expect(formatActionText("stop_agent")).toBe("Parar Agente");
    expect(formatActionText(undefined)).toBe("F8 Quit");
  });

  it("returns correct status badges", () => {
    renderWithProviders(
      <div>
        {getSessionStatusBadge(mockSessions[0])}
        {getSessionStatusBadge(mockSessions[1])}
        {getSessionStatusBadge(mockSessions[2])}
      </div>,
    );

    expect(screen.getByText("Em Execução")).toBeInTheDocument();
    expect(screen.getByText("Concluída")).toBeInTheDocument();
    expect(screen.getByText("Falhada")).toBeInTheDocument();
  });
});

describe("ScreenshotModal Component", () => {
  const sampleData: ScreenshotData = {
    screenshot_b64:
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    width: 1920,
    height: 1080,
    duration_ms: 142,
    timestamp: "2026-11-01T20:01:00Z",
    windowTitle: "FiveM by Cfx.re",
  };

  it("renders screenshot modal with resolution, duration, windowTitle and image", () => {
    renderWithProviders(
      <ScreenshotModal
        opened={true}
        onClose={vi.fn()}
        screenshotData={sampleData}
        sessionId="sess-1"
      />,
    );

    expect(screen.getByTestId("screenshot-modal")).toBeInTheDocument();
    expect(screen.getByText("1920x1080")).toBeInTheDocument();
    expect(screen.getByText("142ms")).toBeInTheDocument();
    expect(screen.getByText("FiveM by Cfx.re")).toBeInTheDocument();

    const img = screen.getByAltText("Captura de ecrã da sessão");
    expect(img).toBeInTheDocument();
    expect(img.getAttribute("src")).toContain("data:image/jpeg;base64,");
  });

  it("triggers image download on button click", async () => {
    const user = userEvent.setup();
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    renderWithProviders(
      <ScreenshotModal
        opened={true}
        onClose={vi.fn()}
        screenshotData={sampleData}
        sessionId="sess-1"
      />,
    );

    const downloadBtn = screen.getByTestId("btn-download-screenshot");
    expect(downloadBtn).toBeInTheDocument();
    await user.click(downloadBtn);

    expect(clickSpy).toHaveBeenCalled();
    expect(screen.getByText("Descarregado")).toBeInTheDocument();

    clickSpy.mockRestore();
  });

  it("calls onClose when closing modal", async () => {
    const user = userEvent.setup();
    const onCloseSpy = vi.fn();

    renderWithProviders(
      <ScreenshotModal
        opened={true}
        onClose={onCloseSpy}
        screenshotData={sampleData}
        sessionId="sess-1"
      />,
    );

    const closeBtn = screen.getByTestId("btn-close-screenshot");
    await user.click(closeBtn);
    expect(onCloseSpy).toHaveBeenCalledTimes(1);
  });
});

describe("SessaoActions Component", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders Print and Parar buttons for active session", () => {
    renderWithProviders(<SessaoActions sessao={mockSessions[0]} />);

    expect(screen.getByTestId("btn-print-sess-1")).toBeInTheDocument();
    expect(screen.getByTestId("btn-stop-sess-1")).toBeInTheDocument();
    expect(screen.getByTestId("btn-timeline-sess-1")).toBeInTheDocument();
    expect(screen.getByTestId("btn-delete-sess-1")).toBeInTheDocument();
  });

  it("does not render Print or Parar buttons for completed session", () => {
    renderWithProviders(<SessaoActions sessao={mockSessions[1]} />);

    expect(screen.queryByTestId("btn-print-sess-2")).not.toBeInTheDocument();
    expect(screen.queryByTestId("btn-stop-sess-2")).not.toBeInTheDocument();
    expect(screen.getByTestId("btn-timeline-sess-2")).toBeInTheDocument();
    expect(screen.getByTestId("btn-delete-sess-2")).toBeInTheDocument();
  });

  it("triggers screenshot API and opens modal on success", async () => {
    const user = userEvent.setup();
    const screenshotSpy = vi
      .spyOn(apiModule, "screenshotSessao")
      .mockResolvedValue({
        ok: true,
        screenshot_b64: "base64-fake-data",
        width: 1920,
        height: 1080,
        duration_ms: 120,
      });

    renderWithProviders(<SessaoActions sessao={mockSessions[0]} />);

    const printBtn = screen.getByTestId("btn-print-sess-1");
    await user.click(printBtn);

    expect(screenshotSpy).toHaveBeenCalledWith("sess-1");
    expect(await screen.findByTestId("screenshot-modal")).toBeInTheDocument();
  });

  it("opens stop menu and triggers pararSessao with execute_action false and true", async () => {
    const user = userEvent.setup();
    const stopSpy = vi.spyOn(apiModule, "pararSessao").mockResolvedValue({
      ok: true,
      dispatched_realtime: true,
    });

    renderWithProviders(<SessaoActions sessao={mockSessions[0]} />);

    const stopBtn = screen.getByTestId("btn-stop-sess-1");
    await user.click(stopBtn);

    // Option 1: Parar Apenas Agente (execute_action: false)
    const stopAgentOption = await screen.findByTestId(
      "menu-item-stop-agent-sess-1",
    );
    expect(stopAgentOption).toBeInTheDocument();
    await user.click(stopAgentOption);
    expect(stopSpy).toHaveBeenCalledWith("sess-1", false);

    // Reopen menu for Option 2: Parar e Executar Ação Final (execute_action: true)
    await user.click(stopBtn);
    const stopActionOption = await screen.findByTestId(
      "menu-item-stop-action-sess-1",
    );
    expect(stopActionOption).toBeInTheDocument();
    await user.click(stopActionOption);
    expect(stopSpy).toHaveBeenCalledWith("sess-1", true);
  });

  it("opens delete confirmation modal and invokes deleteSessao upon confirmation", async () => {
    const user = userEvent.setup();
    const deleteSpy = vi.spyOn(apiModule, "deleteSessao").mockResolvedValue({
      ok: true,
      id: "sess-1",
    });

    renderWithProviders(<SessaoActions sessao={mockSessions[0]} />);

    const deleteBtn = screen.getByTestId("btn-delete-sess-1");
    await user.click(deleteBtn);

    expect(
      await screen.findByTestId("modal-delete-sess-1"),
    ).toBeInTheDocument();

    const confirmBtn = await screen.findByTestId("btn-confirm-delete-sess-1");
    await user.click(confirmBtn);

    expect(deleteSpy).toHaveBeenCalledWith("sess-1");
  });
});

describe("SessoesTable Component", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(apiModule, "listSessoes").mockResolvedValue({
      rows: mockSessions,
      total: mockSessions.length,
    });
  });

  it("renders table with session rows, badges, cocos prominently, and user details", async () => {
    renderWithProviders(<SessoesTable />);

    expect(await screen.findByText("GamerPT")).toBeInTheDocument();
    expect(screen.getByText("user-001")).toBeInTheDocument();
    expect(screen.getByText("PortugalCity")).toBeInTheDocument();
    expect(screen.getByText("2m 05s")).toBeInTheDocument();
    expect(screen.getByTestId("badge-status-sess-1")).toHaveTextContent(
      "Em Execução",
    );

    // Check prominent cocos badge
    const cocosBadge1 = screen.getByTestId("badge-cocos-sess-1");
    expect(cocosBadge1).toHaveTextContent("35 recolhido(s)");
    expect(screen.getByText("15 restante(s)")).toBeInTheDocument();

    expect(screen.getByText("RoboMaster")).toBeInTheDocument();
    expect(screen.getByTestId("badge-status-sess-2")).toHaveTextContent(
      "Concluída",
    );

    expect(screen.getByText("CrashUser")).toBeInTheDocument();
    expect(screen.getByTestId("badge-status-sess-3")).toHaveTextContent(
      "Falhada",
    );
  });

  it("allows toggling column visibility via Menu", async () => {
    const user = userEvent.setup();
    renderWithProviders(<SessoesTable />);

    expect(await screen.findByText("GamerPT")).toBeInTheDocument();
    // Initially "Servidor" header is visible
    expect(
      screen.getByRole("columnheader", { name: "Servidor" }),
    ).toBeInTheDocument();

    // Open Columns menu
    const toggleColsBtn = screen.getByTestId("btn-toggle-columns");
    await user.click(toggleColsBtn);

    // Click checkbox to hide "Servidor"
    const servidorItem = await screen.findByTestId("menu-item-col-servidor");
    await user.click(servidorItem);

    // "Servidor" column header should now be removed from active columns
    expect(
      screen.queryByRole("columnheader", { name: "Servidor" }),
    ).not.toBeInTheDocument();

    // Click again to restore
    await user.click(servidorItem);
    expect(
      screen.getByRole("columnheader", { name: "Servidor" }),
    ).toBeInTheDocument();
  });

  it("filters sessions when switching between 'Todas as Sessões' and 'Apenas Ativas'", async () => {
    const user = userEvent.setup();
    const listSpy = vi.spyOn(apiModule, "listSessoes").mockResolvedValue({
      rows: [mockSessions[0]],
      total: 1,
    });

    renderWithProviders(<SessoesTable />);
    expect(await screen.findByText("GamerPT")).toBeInTheDocument();

    // Toggle filter to 'Apenas Ativas'
    const ativasToggle = screen.getByText("Apenas Ativas");
    await user.click(ativasToggle);

    expect(listSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        ativas_only: true,
      }),
    );
  });

  it("opens modal and triggers clearSessoesConcluidas on confirmation", async () => {
    const user = userEvent.setup();
    const clearSpy = vi
      .spyOn(apiModule, "clearSessoesConcluidas")
      .mockResolvedValue({
        ok: true,
        deleted: 2,
      });

    renderWithProviders(<SessoesTable />);
    expect(await screen.findByText("GamerPT")).toBeInTheDocument();

    const clearBtn = screen.getByTestId("btn-limpar-concluidas");
    await user.click(clearBtn);

    expect(
      await screen.findByTestId("modal-clear-concluidas"),
    ).toBeInTheDocument();

    const confirmBtn = await screen.findByTestId("btn-confirm-clear");
    await user.click(confirmBtn);

    expect(clearSpy).toHaveBeenCalled();
  });

  it("triggers CSV export when clicking 'Exportar CSV'", async () => {
    const user = userEvent.setup();
    const createObjectURLMock = vi.fn().mockReturnValue("blob:fake");
    window.URL.createObjectURL = createObjectURLMock;
    window.URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    renderWithProviders(<SessoesTable />);
    expect(await screen.findByText("GamerPT")).toBeInTheDocument();

    const exportBtn = screen.getByTestId("btn-export-csv");
    await user.click(exportBtn);

    expect(createObjectURLMock).toHaveBeenCalled();
  });
});

describe("Sessoes Page", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(apiModule, "listSessoes").mockResolvedValue({
      rows: mockSessions,
      total: mockSessions.length,
    });
  });

  it("renders page heading and refresh button", async () => {
    renderWithProviders(<Sessoes />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Sessões e Execuções" }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("btn-refresh-sessoes")).toBeInTheDocument();

    expect(await screen.findByText("GamerPT")).toBeInTheDocument();
  });
});
