import { act, fireEvent, render, screen } from "@testing-library/react";
import { notifications } from "@mantine/notifications";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router";
import { ThemeProvider } from "../../theme";
import type { Sessao, SessionEvent } from "../../api";
import * as apiModule from "../../api";
import {
  SessionEventsTimeline,
  getEventCategory,
  getEventConfig,
  formatRelativeTimestamp,
  parseEventMeta,
} from "./SessionEventsTimeline";
import {
  SessaoDetail,
  getSessionRefetchInterval,
} from "../../pages/SessaoDetail";

function renderWithProviders(
  ui: React.ReactElement,
  { initialEntries = ["/"] } = {},
) {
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
        <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
      </ThemeProvider>
    </QueryClientProvider>,
  );
}

const mockActiveSessao: Sessao = {
  id: "sess-active-1",
  inicio_em: "2026-11-01T20:00:00Z",
  fim_em: null,
  hwid: "HWID-TEST-12345",
  servidor: "PT-Lisboa-1",
  janela_processo: "FiveM",
  nome_utilizador: "GamerHero",
  utilizador_id: "user-hero",
  duracao_segundos: 180,
  estado: "ativa",
  tem_erro: false,
  acoes_recolhidas: 42,
  acoes_restantes: 8,
  configuracao: {
    goalType: "count",
    goalValue: 50,
    goalAction: "f8_quit",
    emergencyKey: "F12",
  },
};

const mockCompletedSessao: Sessao = {
  id: "sess-done-2",
  inicio_em: "2026-11-01T18:00:00Z",
  fim_em: "2026-11-01T19:00:00Z",
  hwid: "HWID-DONE-67890",
  servidor: "PT-Porto-2",
  janela_processo: "FiveM",
  nome_utilizador: "MasterBot",
  utilizador_id: "user-done",
  duracao_segundos: 3600,
  estado: "concluida",
  tem_erro: false,
  acoes_recolhidas: 100,
  acoes_restantes: 0,
  configuracao: {
    goalType: "complete",
    goalAction: "shutdown_pc",
  },
};

const mockEvents: SessionEvent[] = [
  {
    id: "ev-1",
    session_id: "sess-active-1",
    tipo: "BOT_START",
    ts: "2026-11-01T20:00:00Z",
    meta: { version: "2.0.0", window: "FiveM" },
  },
  {
    id: "ev-2",
    session_id: "sess-active-1",
    tipo: "SWEEP_START",
    ts: "2026-11-01T20:00:15Z",
    meta: { total_steps: 8 },
  },
  {
    id: "ev-3",
    session_id: "sess-active-1",
    tipo: "TARGET_LOCKED",
    ts: "2026-11-01T20:00:30Z",
    meta: { confidence: 0.96, target_hwnd: 123456 },
  },
  {
    id: "ev-4",
    session_id: "sess-active-1",
    tipo: "ACTIONS_UPDATE",
    ts: "2026-11-01T20:01:00Z",
    meta: { recolhidas: 42, restantes: 8, delta: 1 },
  },
  {
    id: "ev-5",
    session_id: "sess-active-1",
    tipo: "GOAL_REACHED",
    ts: "2026-11-01T20:02:00Z",
    meta: { goal: 50 },
  },
  {
    id: "ev-6",
    session_id: "sess-active-1",
    tipo: "CRASH",
    ts: "2026-11-01T20:02:30Z",
    meta: { error: "FiveM process crashed unexpectedly", exit_code: 10 },
  },
  {
    id: "ev-7",
    session_id: "sess-active-1",
    tipo: "BOT_STOP",
    ts: "2026-11-01T20:03:00Z",
    meta: { reason: "User pressed emergency key" },
  },
];

describe("Session Timeline Helpers", () => {
  it("categorizes event types correctly", () => {
    expect(getEventCategory("BOT_START")).toBe("init");
    expect(getEventCategory("INIT")).toBe("init");
    expect(getEventCategory("TARGET_LOCKED")).toBe("target");
    expect(getEventCategory("TARGET_LOST")).toBe("target");
    expect(getEventCategory("ACTIONS_UPDATE")).toBe("actions");
    expect(getEventCategory("COCO_COLLECTED")).toBe("actions");
    expect(getEventCategory("SWEEP_START")).toBe("sweep");
    expect(getEventCategory("SWEEP_STEP")).toBe("sweep");
    expect(getEventCategory("GOAL_REACHED")).toBe("goal");
    expect(getEventCategory("CRASH")).toBe("error");
    expect(getEventCategory("FATAL_ERROR")).toBe("error");
    expect(getEventCategory("ERROR")).toBe("error");
    expect(getEventCategory("BOT_STOP")).toBe("stop");
    expect(getEventCategory("ADMIN_STOP")).toBe("stop");
    expect(getEventCategory("UNKNOWN_OP")).toBe("other");
  });

  it("returns appropriate badge color and labels for event categories", () => {
    expect(getEventConfig("BOT_START").color).toBe("green");
    expect(getEventConfig("TARGET_LOCKED").color).toBe("cyan");
    expect(getEventConfig("ACTIONS_UPDATE").color).toBe("teal");
    expect(getEventConfig("SWEEP_START").color).toBe("blue");
    expect(getEventConfig("GOAL_REACHED").color).toBe("yellow");
    expect(getEventConfig("CRASH").color).toBe("red");
    expect(getEventConfig("BOT_STOP").color).toBe("orange");
  });

  it("computes relative timestamp offsets from session start", () => {
    const start = "2026-11-01T20:00:00Z";
    const ev1 = "2026-11-01T20:00:00Z";
    const ev2 = "2026-11-01T20:01:25Z";

    expect(formatRelativeTimestamp(ev1, start).relative).toBe("+0m 00s");
    expect(formatRelativeTimestamp(ev2, start).relative).toBe("+1m 25s");
    expect(formatRelativeTimestamp(ev2, null).relative).toBe("+00:00");
  });

  it("parses string and object metadata properly", () => {
    expect(parseEventMeta(null)).toBeNull();
    expect(parseEventMeta({ key: "val" })).toEqual({ key: "val" });
    expect(parseEventMeta('{"count": 5}')).toEqual({ count: 5 });
    expect(parseEventMeta("invalid-json")).toEqual({ raw: "invalid-json" });
  });

  it("evaluates auto-refresh interval based on session status", () => {
    expect(getSessionRefetchInterval(mockActiveSessao)).toBe(5000);
    expect(getSessionRefetchInterval(mockCompletedSessao)).toBe(false);
    expect(getSessionRefetchInterval(null)).toBe(false);
    expect(getSessionRefetchInterval(undefined)).toBe(false);
  });
});

describe("SessionEventsTimeline Component", () => {
  it("renders all events on timeline by default", () => {
    renderWithProviders(
      <SessionEventsTimeline
        events={mockEvents}
        sessionStartTime={mockActiveSessao.inicio_em}
      />,
    );

    expect(
      screen.getByTestId("session-events-timeline-card"),
    ).toBeInTheDocument();
    expect(screen.getByTestId("mantine-timeline")).toBeInTheDocument();

    // Check all events are present
    expect(screen.getByTestId("timeline-item-ev-1")).toBeInTheDocument();
    expect(screen.getByTestId("timeline-item-ev-2")).toBeInTheDocument();
    expect(screen.getByTestId("timeline-item-ev-3")).toBeInTheDocument();
    expect(screen.getByTestId("timeline-item-ev-4")).toBeInTheDocument();
    expect(screen.getByTestId("timeline-item-ev-5")).toBeInTheDocument();
    expect(screen.getByTestId("timeline-item-ev-6")).toBeInTheDocument();
    expect(screen.getByTestId("timeline-item-ev-7")).toBeInTheDocument();
  });

  it("displays event category specific details prominently", () => {
    renderWithProviders(
      <SessionEventsTimeline
        events={mockEvents}
        sessionStartTime={mockActiveSessao.inicio_em}
      />,
    );

    // ACTIONS_UPDATE: recolhidas and restantes
    expect(screen.getByTestId("badge-recolhidas-ev-4")).toHaveTextContent(
      "42 recolhida(s)",
    );
    expect(screen.getByTestId("badge-restantes-ev-4")).toHaveTextContent(
      "8 restante(s)",
    );

    // TARGET_LOCKED: confidence
    expect(screen.getByTestId("badge-confidence-ev-3")).toHaveTextContent(
      "Confiança: 96%",
    );

    // CRASH: error message and exit code
    expect(screen.getByTestId("badge-error-msg-ev-6")).toHaveTextContent(
      "FiveM process crashed unexpectedly",
    );
    expect(screen.getByTestId("badge-exit-code-ev-6")).toHaveTextContent(
      "Exit Code: 10",
    );
  });

  it("filters events when clicking filter pills (Todos, Ações & Cócós, Alvos, Erros)", async () => {
    const user = userEvent.setup();

    renderWithProviders(
      <SessionEventsTimeline
        events={mockEvents}
        sessionStartTime={mockActiveSessao.inicio_em}
      />,
    );

    // Initial state: all 7 events
    expect(screen.getAllByTestId(/^timeline-item-/)).toHaveLength(7);

    // Filter: Ações & Cócós (should keep ev-4 ACTIONS_UPDATE and ev-5 GOAL_REACHED)
    const btnActions = screen.getByTestId("filter-pill-actions");
    await user.click(btnActions);

    expect(screen.queryByTestId("timeline-item-ev-1")).not.toBeInTheDocument();
    expect(screen.getByTestId("timeline-item-ev-4")).toBeInTheDocument();
    expect(screen.getByTestId("timeline-item-ev-5")).toBeInTheDocument();
    expect(screen.queryByTestId("timeline-item-ev-6")).not.toBeInTheDocument();

    // Filter: Alvos (should keep ev-2 SWEEP_START and ev-3 TARGET_LOCKED)
    const btnTargets = screen.getByTestId("filter-pill-targets");
    await user.click(btnTargets);

    expect(screen.getByTestId("timeline-item-ev-2")).toBeInTheDocument();
    expect(screen.getByTestId("timeline-item-ev-3")).toBeInTheDocument();
    expect(screen.queryByTestId("timeline-item-ev-4")).not.toBeInTheDocument();
    expect(screen.queryByTestId("timeline-item-ev-6")).not.toBeInTheDocument();

    // Filter: Erros (should keep ev-6 CRASH)
    const btnErrors = screen.getByTestId("filter-pill-errors");
    await user.click(btnErrors);

    expect(screen.getByTestId("timeline-item-ev-6")).toBeInTheDocument();
    expect(screen.queryByTestId("timeline-item-ev-1")).not.toBeInTheDocument();
    expect(screen.queryByTestId("timeline-item-ev-3")).not.toBeInTheDocument();

    // Back to Todos
    const btnAll = screen.getByTestId("filter-pill-all");
    await user.click(btnAll);

    expect(screen.getAllByTestId(/^timeline-item-/)).toHaveLength(7);
  });

  it("allows searching events via text input", async () => {
    const user = userEvent.setup();

    renderWithProviders(
      <SessionEventsTimeline
        events={mockEvents}
        sessionStartTime={mockActiveSessao.inicio_em}
      />,
    );

    const searchInput = screen.getByTestId("input-search-events");
    await user.type(searchInput, "TARGET");

    expect(screen.getByTestId("timeline-item-ev-3")).toBeInTheDocument();
    expect(screen.queryByTestId("timeline-item-ev-1")).not.toBeInTheDocument();
    expect(screen.queryByTestId("timeline-item-ev-4")).not.toBeInTheDocument();
  });

  it("expands raw JSON metadata when clicking 'Ver Metadados'", async () => {
    const user = userEvent.setup();

    renderWithProviders(
      <SessionEventsTimeline
        events={[mockEvents[0]]}
        sessionStartTime={mockActiveSessao.inicio_em}
      />,
    );

    const toggleBtn = screen.getByTestId("btn-toggle-meta-ev-1");
    expect(toggleBtn).toBeInTheDocument();
    expect(toggleBtn).toHaveTextContent("Ver Metadados");

    await user.click(toggleBtn);

    expect(toggleBtn).toHaveTextContent("Ocultar JSON");
    const codeBlock = screen.getByTestId("code-meta-ev-1");
    expect(codeBlock).toBeInTheDocument();
    expect(codeBlock).toHaveTextContent('"version": "2.0.0"');
  });
});

describe("SessaoDetail Page Component", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders page header, session summary, metrics card, and timeline", async () => {
    vi.spyOn(apiModule, "getSessao").mockResolvedValue({
      ...mockActiveSessao,
      total_eventos: mockEvents.length,
    });
    vi.spyOn(apiModule, "getTimeline").mockResolvedValue({
      events: mockEvents,
      has_more: false,
    });

    renderWithProviders(
      <Routes>
        <Route path="/sessoes/:id" element={<SessaoDetail />} />
      </Routes>,
      { initialEntries: ["/sessoes/sess-active-1"] },
    );

    // Verify Title & Header
    expect(await screen.findByText("Sessão: GamerHero")).toBeInTheDocument();
    expect(screen.getByTestId("btn-back-sessoes")).toBeInTheDocument();
    expect(
      screen.getByTestId("sessao-detail-status-badge"),
    ).toBeInTheDocument();
    expect(screen.getByText("Em Execução")).toBeInTheDocument();
    expect(screen.getByTestId("btn-refresh-sessao")).toBeInTheDocument();

    // Verify Summary Card
    expect(screen.getByTestId("session-summary-card")).toBeInTheDocument();
    expect(screen.getByText("PT-Lisboa-1")).toBeInTheDocument();
    expect(screen.getByText("HWID-TEST-12345")).toBeInTheDocument();

    // Verify Metrics Card
    expect(screen.getByTestId("session-metrics-card")).toBeInTheDocument();
    expect(screen.getByTestId("stat-cocos-recolhidos")).toHaveTextContent("42");
    expect(screen.getByTestId("stat-cocos-restantes")).toHaveTextContent("8");
    expect(screen.getByTestId("badge-configured-goal")).toHaveTextContent(
      "Meta: 50",
    );
    expect(screen.getByTestId("badge-final-action")).toHaveTextContent(
      "F8 Quit",
    );

    // Verify Timeline section
    expect(screen.getByText("Linha Temporal de Eventos")).toBeInTheDocument();
    expect(screen.getByText("Total de eventos: 7")).toBeInTheDocument();
  });

  it("renders operational controls for active sessions and handles print and stop actions", async () => {
    const user = userEvent.setup();

    vi.spyOn(apiModule, "getSessao").mockResolvedValue({
      ...mockActiveSessao,
      total_eventos: mockEvents.length,
    });
    vi.spyOn(apiModule, "getTimeline").mockResolvedValue({
      events: mockEvents,
      has_more: false,
    });

    window.URL.createObjectURL = vi.fn().mockReturnValue("blob:test-shot");
    window.URL.revokeObjectURL = vi.fn();
    const screenshotSpy = vi
      .spyOn(apiModule, "screenshotSessao")
      .mockResolvedValue({
        ok: true,
        id: "sess-active-1",
        screenshot_b64: "/9j/AAAA",
        width: 1920,
        height: 1080,
        duration_ms: 85,
      });

    const stopSpy = vi.spyOn(apiModule, "pararSessao").mockResolvedValue({
      ok: true,
      dispatched_realtime: true,
    });

    renderWithProviders(
      <Routes>
        <Route path="/sessoes/:id" element={<SessaoDetail />} />
      </Routes>,
      { initialEntries: ["/sessoes/sess-active-1"] },
    );

    expect(await screen.findByText("Sessão: GamerHero")).toBeInTheDocument();

    // Operational Controls exist
    expect(screen.getByTestId("operational-controls-box")).toBeInTheDocument();
    const printBtn = screen.getByTestId("btn-print-realtime");
    expect(printBtn).toBeInTheDocument();

    // Click Print
    await user.click(printBtn);
    expect(screenshotSpy).toHaveBeenCalledWith(
      "sess-active-1",
      expect.any(AbortSignal),
    );
    expect(await screen.findByTestId("screenshot-modal")).toBeInTheDocument();
    expect(screen.getByAltText("Captura de ecrã da sessão")).toHaveAttribute(
      "src",
      "blob:test-shot",
    );

    // Close screenshot modal
    const closeBtn = screen.getByTestId("btn-close-screenshot");
    await user.click(closeBtn);

    // Stop session menu
    const stopBtn = screen.getByTestId("btn-parar-sessao");
    await user.click(stopBtn);

    const stopAgentItem = await screen.findByTestId("menu-item-parar-agente");
    await user.click(stopAgentItem);

    expect(stopSpy).toHaveBeenCalledWith("sess-active-1", false);
  });

  it("displays the API timeout once and immediately releases the detail button", async () => {
    vi.spyOn(apiModule, "getSessao").mockResolvedValue({
      ...mockActiveSessao,
      total_eventos: 0,
    });
    vi.spyOn(apiModule, "getTimeline").mockResolvedValue({
      events: [],
      has_more: false,
    });
    const request = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        Response.json({ error: "Tempo limite excedido." }, { status: 504 }),
      );
    const notice = vi.spyOn(notifications, "show");
    renderWithProviders(
      <Routes>
        <Route path="/sessoes/:id" element={<SessaoDetail />} />
      </Routes>,
      { initialEntries: ["/sessoes/sess-active-1"] },
    );
    const button = await screen.findByTestId("btn-print-realtime");
    await userEvent.setup().click(button);
    expect(button).toBeEnabled();
    expect(request).toHaveBeenCalledOnce();
    expect(notice).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ message: "Tempo limite excedido." }),
    );
  });

  it("aborts a pending request on leaving the detail without showing late errors", async () => {
    vi.spyOn(apiModule, "getSessao").mockResolvedValue({
      ...mockActiveSessao,
      total_eventos: 0,
    });
    vi.spyOn(apiModule, "getTimeline").mockResolvedValue({
      events: [],
      has_more: false,
    });
    let fail!: (error: Error) => void;
    const request = vi.spyOn(globalThis, "fetch").mockImplementation(
      () =>
        new Promise((_, reject) => {
          fail = reject;
        }),
    );
    const notice = vi.spyOn(notifications, "show");
    const view = renderWithProviders(
      <Routes>
        <Route path="/sessoes/:id" element={<SessaoDetail />} />
      </Routes>,
      { initialEntries: ["/sessoes/sess-active-1"] },
    );
    const button = await screen.findByTestId("btn-print-realtime");
    fireEvent.click(button);
    expect(button).toBeDisabled();
    view.unmount();
    expect(request.mock.calls[0][1]?.signal?.aborted).toBe(true);
    await act(async () => fail(new Error("Late error")));
    expect(notice).not.toHaveBeenCalled();
  });

  it("does not render operational controls box when session is completed", async () => {
    vi.spyOn(apiModule, "getSessao").mockResolvedValue({
      ...mockCompletedSessao,
      total_eventos: 0,
    });
    vi.spyOn(apiModule, "getTimeline").mockResolvedValue({
      events: [],
      has_more: false,
    });

    renderWithProviders(
      <Routes>
        <Route path="/sessoes/:id" element={<SessaoDetail />} />
      </Routes>,
      { initialEntries: ["/sessoes/sess-done-2"] },
    );

    expect(await screen.findByText("Sessão: MasterBot")).toBeInTheDocument();
    expect(screen.getByText("Concluída")).toBeInTheDocument();
    expect(
      screen.queryByTestId("operational-controls-box"),
    ).not.toBeInTheDocument();
  });

  it("keeps the summary visible when the timeline fails and retries it separately", async () => {
    const summary = vi
      .spyOn(apiModule, "getSessao")
      .mockResolvedValue(mockActiveSessao);
    const timeline = vi
      .spyOn(apiModule, "getTimeline")
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue({ events: mockEvents, has_more: false });
    renderWithProviders(
      <Routes>
        <Route path="/sessoes/:id" element={<SessaoDetail />} />
      </Routes>,
      { initialEntries: ["/sessoes/sess-active-1"] },
    );
    expect(await screen.findByText("Sessão: GamerHero")).toBeInTheDocument();
    await userEvent.setup().click(await screen.findByText("Tentar novamente"));
    expect(await screen.findByTestId("mantine-timeline")).toBeInTheDocument();
    expect(timeline).toHaveBeenCalledTimes(2);
    expect(summary).toHaveBeenCalledTimes(1);
  });
  it("accepts nullable server and device fields in a PostgreSQL session", () => {
    expect(
      apiModule.SessaoSchema.parse({
        ...mockActiveSessao,
        hwid: null,
        servidor: null,
      }),
    ).toMatchObject({ hwid: "", servidor: "" });
  });
  it("renders error alert when session fetch fails", async () => {
    vi.spyOn(apiModule, "getTimeline").mockResolvedValue({
      events: [],
      has_more: false,
    });
    vi.spyOn(apiModule, "getSessao").mockRejectedValue(
      new apiModule.ApiError(404, "Session not found"),
    );

    renderWithProviders(
      <Routes>
        <Route path="/sessoes/:id" element={<SessaoDetail />} />
      </Routes>,
      { initialEntries: ["/sessoes/non-existent-id"] },
    );

    expect(
      await screen.findByText("Sessão não encontrada"),
    ).toBeInTheDocument();
  });

  it("triggers manual refetch when clicking 'Atualizar'", async () => {
    const user = userEvent.setup();
    vi.spyOn(apiModule, "getSessao").mockResolvedValue(mockActiveSessao);
    const getEventsSpy = vi.spyOn(apiModule, "getTimeline").mockResolvedValue({
      events: mockEvents,
      has_more: false,
    });

    renderWithProviders(
      <Routes>
        <Route path="/sessoes/:id" element={<SessaoDetail />} />
      </Routes>,
      { initialEntries: ["/sessoes/sess-active-1"] },
    );

    expect(await screen.findByText("Sessão: GamerHero")).toBeInTheDocument();
    const refreshBtn = screen.getByTestId("btn-refresh-sessao");

    await user.click(refreshBtn);
    expect(getEventsSpy).toHaveBeenCalledTimes(2);
  });
});
