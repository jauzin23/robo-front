import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { notifications } from "@mantine/notifications";
import { ThemeProvider } from "../theme";
import * as auditoriaApi from "../api/auditoria";
import * as clientApi from "../api/client";
import {
  Auditoria,
  formatActionBadge,
  formatAuditDate,
  formatDetailsContent,
  getActionCategory,
} from "./Auditoria";
import { Definicoes } from "./Definicoes";
import type { LogAuditoria } from "../api/auditoria";

const mockAuditLogs: LogAuditoria[] = [
  {
    id: "aud-1",
    acao: "CRIAR_LICENCA",
    criado_em: "2026-11-02T10:00:00Z",
    id_administrador: "adm-1",
    id_utilizador_afetado: "usr-100",
    detalhes: '{"tipo":"vitalicio","preco":0}',
  },
  {
    id: "aud-2",
    acao: "PARAR_SESSAO",
    criado_em: "2026-11-02T10:15:00Z",
    id_administrador: "adm-2",
    id_utilizador_afetado: "usr-200",
    detalhes: "Sessão sess-123 terminada forçadamente.",
  },
  {
    id: "aud-3",
    acao: "RESET_HWID",
    criado_em: "2026-11-02T10:30:00Z",
    id_administrador: "adm-1",
    id_utilizador_afetado: "usr-300",
    detalhes: "Identificador de hardware redefinido para utilizador 300.",
  },
  {
    id: "aud-4",
    acao: "ELIMINAR_LICENCA",
    criado_em: "2026-11-02T10:45:00Z",
    id_administrador: "adm-3",
    id_utilizador_afetado: "usr-400",
    detalhes: "Licença revogada e eliminada da base de dados.",
  },
  {
    id: "aud-5",
    acao: "LOGIN",
    criado_em: "2026-11-02T11:00:00Z",
    id_administrador: "adm-super",
    id_utilizador_afetado: null,
    detalhes: "Autenticação via chave de admin.",
  },
];

function renderWithProviders(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });

  return {
    queryClient,
    ...render(
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <MemoryRouter>{ui}</MemoryRouter>
        </ThemeProvider>
      </QueryClientProvider>,
    ),
  };
}

describe("Auditoria Page & Helpers", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(auditoriaApi, "listAuditoriaLogs").mockResolvedValue({
      rows: mockAuditLogs,
      total: mockAuditLogs.length,
    });
    vi.spyOn(notifications, "show");
  });

  describe("Helper Functions", () => {
    it("getActionCategory categorizes actions with correct semantic color tokens", () => {
      expect(getActionCategory("CRIAR_LICENCA").color).toBe("success");
      expect(getActionCategory("RENOVAR_LICENCA").color).toBe("success");
      expect(getActionCategory("PARAR_SESSAO").color).toBe("warning");
      expect(getActionCategory("PAUSAR_SESSAO").color).toBe("warning");
      expect(getActionCategory("RESET_HWID").color).toBe("yellow");
      expect(getActionCategory("ALTERAR_PARAMETROS").color).toBe("yellow");
      expect(getActionCategory("ELIMINAR_LICENCA").color).toBe("danger");
      expect(getActionCategory("REVOGAR_LICENCA").color).toBe("danger");
      expect(getActionCategory("LOGIN").color).toBe("info");
      expect(getActionCategory("ACESSO_SISTEMA").color).toBe("info");
      expect(getActionCategory("OUTRA_ACAO").color).toBe("secondary");
    });

    it("formatActionBadge renders Mantine Badge with action name", () => {
      render(
        <ThemeProvider>{formatActionBadge("CRIAR_LICENCA")}</ThemeProvider>,
      );
      expect(screen.getByText("CRIAR_LICENCA")).toBeInTheDocument();
    });

    it("formatAuditDate formats valid date in pt-PT and handles null/empty gracefully", () => {
      expect(formatAuditDate(null)).toBe("—");
      expect(formatAuditDate("")).toBe("—");
      const formatted = formatAuditDate("2026-11-02T10:00:00Z");
      expect(formatted).toContain("2026");
      expect(formatted).toContain("às");
    });

    it("formatDetailsContent parses JSON strings and formats unparsed strings", () => {
      const jsonRes = formatDetailsContent('{"key":"value"}');
      expect(jsonRes.isJson).toBe(true);
      expect(jsonRes.content).toContain('"key": "value"');

      const plainRes = formatDetailsContent("Texto normal");
      expect(plainRes.isJson).toBe(false);
      expect(plainRes.content).toBe("Texto normal");

      const emptyRes = formatDetailsContent(null);
      expect(emptyRes.isJson).toBe(false);
      expect(emptyRes.content).toBe("—");
    });
  });

  describe("Auditoria Component Integration", () => {
    it("renders page header, metric cards, and table with audit logs", async () => {
      renderWithProviders(<Auditoria />);

      expect(
        screen.getByRole("heading", {
          level: 1,
          name: "Auditoria do Sistema",
        }),
      ).toBeInTheDocument();

      // Wait for query to resolve and rows to render
      expect(await screen.findByText("CRIAR_LICENCA")).toBeInTheDocument();

      // Metric cards
      expect(screen.getByText("Total de Registos")).toBeInTheDocument();
      expect(screen.getByText("Registos Filtrados")).toBeInTheDocument();
      expect(screen.getAllByText("5")).toHaveLength(2);

      // Table columns
      expect(
        screen.getByRole("columnheader", { name: "Ação" }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("columnheader", { name: "Data" }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("columnheader", { name: "Administrador" }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("columnheader", { name: "Utilizador Afetado" }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("columnheader", { name: "Detalhes" }),
      ).toBeInTheDocument();

      // Action badges present
      expect(screen.getByText("CRIAR_LICENCA")).toBeInTheDocument();
      expect(screen.getByText("PARAR_SESSAO")).toBeInTheDocument();
      expect(screen.getByText("RESET_HWID")).toBeInTheDocument();
      expect(screen.getByText("ELIMINAR_LICENCA")).toBeInTheDocument();
      expect(screen.getByText("LOGIN")).toBeInTheDocument();
    });

    it("filters logs by typing in the search bar", async () => {
      const user = userEvent.setup();
      renderWithProviders(<Auditoria />);

      await screen.findByText("CRIAR_LICENCA");

      const searchInput = screen.getByPlaceholderText(
        /Pesquisar por ação, administrador, utilizador ou detalhes/i,
      );

      // Search for RESET
      await user.type(searchInput, "RESET");

      await waitFor(() => {
        expect(screen.getByText("RESET_HWID")).toBeInTheDocument();
        expect(screen.queryByText("CRIAR_LICENCA")).not.toBeInTheDocument();
        expect(screen.queryByText("PARAR_SESSAO")).not.toBeInTheDocument();
      });

      // Clear search with clear button
      const clearBtn = screen.getByLabelText("Limpar pesquisa");
      await user.click(clearBtn);

      await waitFor(() => {
        expect(screen.getByText("CRIAR_LICENCA")).toBeInTheDocument();
        expect(screen.getByText("PARAR_SESSAO")).toBeInTheDocument();
      });
    });

    it("filters logs by search matching administrator and affected user", async () => {
      const user = userEvent.setup();
      renderWithProviders(<Auditoria />);

      await screen.findByText("CRIAR_LICENCA");

      const searchInput = screen.getByPlaceholderText(
        /Pesquisar por ação, administrador, utilizador ou detalhes/i,
      );

      // Filter by affected user usr-400
      await user.type(searchInput, "usr-400");

      await waitFor(() => {
        expect(screen.getByText("ELIMINAR_LICENCA")).toBeInTheDocument();
        expect(screen.queryByText("CRIAR_LICENCA")).not.toBeInTheDocument();
      });
    });

    it("expands details row when clicking expand icon and allows copying details", async () => {
      const user = userEvent.setup();
      renderWithProviders(<Auditoria />);

      await screen.findByText("CRIAR_LICENCA");

      // Expand first row details
      const expandBtns = screen.getAllByLabelText("Expandir detalhes");
      await user.click(expandBtns[0]);

      // JSON formatted details container
      expect(
        await screen.findByTestId("audit-details-code-aud-1"),
      ).toBeInTheDocument();
      expect(screen.getByText(/"tipo": "vitalicio"/)).toBeInTheDocument();

      // Click copy
      const copyBtn = screen.getByRole("button", { name: /Copiar/i });
      await user.click(copyBtn);

      expect(notifications.show).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Copiado",
          color: "success",
        }),
      );
    });

    it("triggers refetch when clicking 'Atualizar'", async () => {
      const user = userEvent.setup();
      renderWithProviders(<Auditoria />);

      await screen.findByText("CRIAR_LICENCA");

      const refreshBtn = screen.getByRole("button", { name: /Atualizar/i });
      await user.click(refreshBtn);

      expect(auditoriaApi.listAuditoriaLogs).toHaveBeenCalledTimes(2);
    });

    it("triggers CSV export when clicking 'Exportar CSV'", async () => {
      const user = userEvent.setup();
      renderWithProviders(<Auditoria />);

      await screen.findByText("CRIAR_LICENCA");

      const exportBtn = screen.getByRole("button", { name: /Exportar CSV/i });
      await user.click(exportBtn);

      expect(notifications.show).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Exportação Concluída",
          color: "success",
        }),
      );
    });
  });
});

describe("Definicoes Page", () => {
  let originalFetch: typeof globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    originalFetch = globalThis.fetch;
    vi.spyOn(notifications, "show");
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    localStorage.clear();
  });

  it("renders page header, Connection Settings card, and System Diagnostics card", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    } as Response);

    renderWithProviders(<Definicoes />);

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Definições do Sistema e Conexão",
      }),
    ).toBeInTheDocument();

    expect(screen.getByText("Conexão com a API VaiVarrer")).toBeInTheDocument();
    expect(
      screen.getByText("Diagnóstico do Sistema & Cache"),
    ).toBeInTheDocument();
    expect(screen.getByText("Versão da Aplicação")).toBeInTheDocument();
    expect(screen.getByText("v2.0.0")).toBeInTheDocument();
  });

  it("tests connection automatically on mount and displays Online badge with latency", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    } as Response);

    renderWithProviders(<Definicoes />);

    expect(await screen.findByText(/Online/i)).toBeInTheDocument();
    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.stringMatching(/\/health$/),
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("displays Error badge and error alert when ping fails", async () => {
    globalThis.fetch = vi
      .fn()
      .mockRejectedValue(new Error("Falha ao ligar à rede"));

    renderWithProviders(<Definicoes />);

    expect(await screen.findByText(/Inacessível \/ Erro/i)).toBeInTheDocument();
    expect(screen.getByText("Erro de Conectividade")).toBeInTheDocument();
    expect(screen.getByText("Falha ao ligar à rede")).toBeInTheDocument();
  });

  it("saves custom API URL to localStorage, updates display and triggers feedback toast", async () => {
    const user = userEvent.setup();
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    } as Response);

    renderWithProviders(<Definicoes />);

    const input = screen.getByLabelText(/Endereço Personalizado da API/i);
    await user.clear(input);
    await user.type(input, "https://api-custom.teste.com");

    const saveBtn = screen.getByRole("button", { name: "Guardar" });
    await user.click(saveBtn);

    expect(localStorage.getItem("admin_api_url")).toBe(
      "https://api-custom.teste.com",
    );
    expect(clientApi.getApiUrl()).toBe("https://api-custom.teste.com");

    expect(notifications.show).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Definições Guardadas",
        color: "success",
      }),
    );

    expect(
      screen.getByText("Personalizada (localStorage)"),
    ).toBeInTheDocument();
  });

  it("restores default API URL, clears localStorage and shows feedback toast", async () => {
    const user = userEvent.setup();
    localStorage.setItem("admin_api_url", "https://custom.site.com");

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    } as Response);

    renderWithProviders(<Definicoes />);

    expect(
      screen.getByText("Personalizada (localStorage)"),
    ).toBeInTheDocument();

    const restoreBtn = screen.getByRole("button", {
      name: "Restaurar Padrão",
    });
    await user.click(restoreBtn);

    expect(localStorage.getItem("admin_api_url")).toBeNull();
    expect(notifications.show).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Restaurado Padrão",
        color: "info",
      }),
    );

    expect(screen.getByText("Padrão do Sistema")).toBeInTheDocument();
  });

  it("clears queryClient cache when clicking 'Limpar Cache' and triggers feedback toast", async () => {
    const user = userEvent.setup();
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    } as Response);

    const { queryClient } = renderWithProviders(<Definicoes />);
    const clearSpy = vi.spyOn(queryClient, "clear");

    const clearCacheBtn = screen.getByRole("button", {
      name: "Limpar Cache",
    });
    await user.click(clearCacheBtn);

    expect(clearSpy).toHaveBeenCalled();
    expect(notifications.show).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Cache Limpa",
        color: "success",
      }),
    );
  });
});
