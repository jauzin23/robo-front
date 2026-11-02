import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { ThemeProvider } from "../../theme";
import {
  CreateLicencaModal,
  LicencaDrawer,
  LicencasTable,
  RenewLicencaModal,
  SecurityIncidentsModal,
} from "./index";
import { Licencas } from "../../pages/Licencas";
import * as apiModule from "../../api";
import type {
  IncidenteSeguranca,
  Licenca,
  LicencaDetail,
  LicencaStats,
  UserSessao,
} from "../../api";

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

const mockLicencas: Licenca[] = [
  {
    id: "lic-001",
    nome_utilizador: "Carlos Silva",
    discord_id: "1122334455",
    hwid: "HWID-WIN-AAA",
    chave: "VV-KEY-CARLOS-001",
    chave_tipo: "vitalicio",
    expira_em: null,
    bloqueado: false,
    role: "cliente",
    criado_em: "2026-01-01T10:00:00Z",
    status: "vitalicio",
  },
  {
    id: "lic-002",
    nome_utilizador: "Ana Santos",
    discord_id: null,
    hwid: null,
    chave: "VV-KEY-ANA-002",
    chave_tipo: "um_mes",
    expira_em: "2026-12-01T10:00:00Z",
    bloqueado: false,
    role: "cliente",
    criado_em: "2026-02-01T10:00:00Z",
    status: "ativa",
  },
  {
    id: "lic-003",
    nome_utilizador: "Pedro Costa",
    discord_id: "9988776655",
    hwid: "HWID-WIN-CCC",
    chave: "VV-KEY-PEDRO-003",
    chave_tipo: "uma_semana",
    expira_em: "2026-01-10T10:00:00Z",
    bloqueado: false,
    role: "cliente",
    criado_em: "2026-01-01T10:00:00Z",
    status: "expirada",
  },
  {
    id: "lic-004",
    nome_utilizador: "Rui Bloqueado",
    discord_id: null,
    hwid: "HWID-WIN-DDD",
    chave: "VV-KEY-RUI-004",
    chave_tipo: "um_mes",
    expira_em: "2026-11-20T10:00:00Z",
    bloqueado: true,
    role: "cliente",
    criado_em: "2026-02-01T10:00:00Z",
    status: "ativa",
  },
];

const mockStats: LicencaStats = {
  total: 4,
  ativas: 2,
  expiradas: 1,
  vitalicias: 1,
  com_hwid: 3,
};

const mockDetail: LicencaDetail = {
  id: "lic-001",
  nome_utilizador: "Carlos Silva",
  discord_id: "1122334455",
  hwid: "HWID-WIN-AAA",
  chave: "VV-KEY-CARLOS-001",
  chave_tipo: "vitalicio",
  expira_em: null,
  bloqueado: false,
  role: "cliente",
  criado_em: "2026-01-01T10:00:00Z",
  status: "vitalicio",
  stats: {
    total_sessoes: 12,
    sessoes_ativas: 1,
    ultima_sessao_em: "2026-11-01T20:00:00Z",
    tempo_total_segundos: 7320,
  },
};

const mockSessoes: UserSessao[] = [
  {
    id: "sess-101",
    inicio_em: "2026-11-01T18:00:00Z",
    fim_em: "2026-11-01T20:02:00Z",
    hwid: "HWID-WIN-AAA",
    servidor: "PortugalCity",
    janela_processo: "FiveM",
    duracao_segundos: 7320,
    estado: "concluida",
    acoes_recolhidas: 42,
  },
];

const mockIncidentes: IncidenteSeguranca[] = [
  {
    id: "inc-1",
    tipo: "hwid_mismatch",
    id_utilizador: "lic-001",
    nome_utilizador: "Carlos Silva",
    discord_id: "1122334455",
    chave: "VV-KEY-CARLOS-001",
    hwid_registado: "HWID-WIN-AAA",
    hwid_tentativa: "HWID-WIN-ROGUE-999",
    detalhes: { ip: "192.168.1.50" },
    ts: "2026-11-01T21:00:00Z",
  },
];

describe("Licencas Feature & Components", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(apiModule, "listLicencas").mockResolvedValue({
      rows: mockLicencas,
      total: mockLicencas.length,
    });
    vi.spyOn(apiModule, "getLicencaStats").mockResolvedValue(mockStats);
    vi.spyOn(apiModule, "getLicenca").mockResolvedValue(mockDetail);
    vi.spyOn(apiModule, "getLicencaSessoes").mockResolvedValue(mockSessoes);
    vi.spyOn(apiModule, "listIncidentes").mockResolvedValue({
      rows: mockIncidentes,
      total: 1,
    });
  });

  describe("CreateLicencaModal Component", () => {
    it("renders form fields and cancels cleanly", async () => {
      const onClose = vi.fn();
      const user = userEvent.setup();

      renderWithProviders(
        <CreateLicencaModal opened={true} onClose={onClose} />,
      );

      expect(
        screen.getByRole("heading", { name: "Nova Licença" }),
      ).toBeInTheDocument();
      expect(screen.getByTestId("input-nome-utilizador")).toBeInTheDocument();
      expect(screen.getByTestId("input-discord-id")).toBeInTheDocument();

      await user.click(screen.getByTestId("btn-cancel-create"));
      expect(onClose).toHaveBeenCalled();
    });

    it("requires username and shows error message when submitted empty", async () => {
      const user = userEvent.setup();
      renderWithProviders(
        <CreateLicencaModal opened={true} onClose={() => {}} />,
      );

      const submitBtn = screen.getByTestId("btn-submit-create-licenca");
      await user.click(submitBtn);

      expect(
        await screen.findByText("O nome de utilizador é obrigatório"),
      ).toBeInTheDocument();
    });

    it("submits valid form data calling createLicenca and triggers onCreated", async () => {
      const onCreated = vi.fn();
      const onClose = vi.fn();
      const user = userEvent.setup();

      const createSpy = vi.spyOn(apiModule, "createLicenca").mockResolvedValue({
        id: "lic-999",
        chave: "VV-NEW-KEY-999",
        tipo: "vitalicio",
        dm_enviada: true,
      });

      renderWithProviders(
        <CreateLicencaModal
          opened={true}
          onClose={onClose}
          onCreated={onCreated}
        />,
      );

      await user.type(screen.getByTestId("input-nome-utilizador"), "NovoUser");
      await user.type(screen.getByTestId("input-discord-id"), "5544332211");

      await user.click(screen.getByTestId("btn-submit-create-licenca"));

      expect(createSpy).toHaveBeenCalledWith({
        nome_utilizador: "NovoUser",
        discord_id: "5544332211",
        tipo: "vitalicio",
      });

      await waitFor(() => {
        expect(onCreated).toHaveBeenCalled();
        expect(onClose).toHaveBeenCalled();
      });
    });
  });

  describe("RenewLicencaModal Component", () => {
    it("renders with license details and submits renewal via renewLicenca", async () => {
      const onRenewed = vi.fn();
      const onClose = vi.fn();
      const user = userEvent.setup();

      const renewSpy = vi.spyOn(apiModule, "renewLicenca").mockResolvedValue({
        ok: true,
        tipo: "um_mes",
        expira_em: "2026-12-15T00:00:00Z",
      });

      renderWithProviders(
        <RenewLicencaModal
          licenca={mockLicencas[1]}
          opened={true}
          onClose={onClose}
          onRenewed={onRenewed}
        />,
      );

      expect(
        screen.getByText(/Renovar Licença — Ana Santos/i),
      ).toBeInTheDocument();
      expect(screen.getByTestId("checkbox-extender")).toBeChecked();

      await user.click(screen.getByTestId("btn-submit-renew-licenca"));

      expect(renewSpy).toHaveBeenCalledWith("lic-002", {
        tipo: "um_mes",
        extender: true,
      });

      await waitFor(() => {
        expect(onRenewed).toHaveBeenCalled();
        expect(onClose).toHaveBeenCalled();
      });
    });
  });

  describe("SecurityIncidentsModal Component", () => {
    it("fetches and displays security incidents list with badges and details", async () => {
      renderWithProviders(
        <SecurityIncidentsModal opened={true} onClose={() => {}} />,
      );

      expect(
        await screen.findByText("Incidentes de Segurança & Violações"),
      ).toBeInTheDocument();
      expect(await screen.findByText("HWID Incompatível")).toBeInTheDocument();
      expect(screen.getByText("HWID-WIN-AAA")).toBeInTheDocument();
      expect(screen.getByText("HWID-WIN-ROGUE-999")).toBeInTheDocument();
      expect(screen.getByText("Carlos Silva")).toBeInTheDocument();
    });

    it("triggers refetch when clicking the refresh button", async () => {
      const user = userEvent.setup();
      const listSpy = vi.spyOn(apiModule, "listIncidentes");

      renderWithProviders(
        <SecurityIncidentsModal opened={true} onClose={() => {}} />,
      );

      await screen.findByText("Incidentes de Segurança & Violações");
      const refreshBtn = screen.getByTestId("btn-refresh-incidents");
      await user.click(refreshBtn);

      expect(listSpy).toHaveBeenCalled();
    });
  });

  describe("LicencaDrawer Component", () => {
    it("renders drawer header, status, stats cards, and masked key", async () => {
      renderWithProviders(
        <LicencaDrawer licencaId="lic-001" opened={true} onClose={() => {}} />,
      );

      expect(await screen.findByText("Carlos Silva")).toBeInTheDocument();
      expect(screen.getByText("Total Sessões")).toBeInTheDocument();
      expect(screen.getByText("12")).toBeInTheDocument();
      expect(screen.getByText("Chave Criptográfica")).toBeInTheDocument();
      // Masked key displayed initially
      expect(screen.getByText(/••••/)).toBeInTheDocument();
    });

    it("toggles key masking visibility when clicking eye button", async () => {
      const user = userEvent.setup();
      renderWithProviders(
        <LicencaDrawer licencaId="lic-001" opened={true} onClose={() => {}} />,
      );

      await screen.findByText("Carlos Silva");
      const toggleBtn = screen.getByTestId("btn-toggle-key");

      await user.click(toggleBtn);
      // Key should now be unmasked
      expect(screen.getByText("VV-KEY-CARLOS-001")).toBeInTheDocument();

      await user.click(toggleBtn);
      // Key should be masked again
      expect(screen.queryByText("VV-KEY-CARLOS-001")).not.toBeInTheDocument();
    });

    it("resets HWID when Reset HWID button is clicked", async () => {
      const user = userEvent.setup();
      const resetSpy = vi.spyOn(apiModule, "resetHwid").mockResolvedValue({
        ok: true,
        id: "lic-001",
        nome_utilizador: "Carlos Silva",
      });

      renderWithProviders(
        <LicencaDrawer licencaId="lic-001" opened={true} onClose={() => {}} />,
      );

      await screen.findByText("Carlos Silva");
      const resetBtn = screen.getByTestId("btn-reset-hwid");
      await user.click(resetBtn);

      expect(resetSpy).toHaveBeenCalledWith("lic-001");
    });

    it("switches to Sessões tab and renders user session history", async () => {
      const user = userEvent.setup();
      renderWithProviders(
        <LicencaDrawer licencaId="lic-001" opened={true} onClose={() => {}} />,
      );

      await screen.findByText("Carlos Silva");
      const sessoesTab = screen.getByRole("tab", { name: /Sessões/i });
      await user.click(sessoesTab);

      expect(await screen.findByText("PortugalCity")).toBeInTheDocument();
      expect(screen.getByText("FiveM")).toBeInTheDocument();
      expect(screen.getByText("42")).toBeInTheDocument();
    });

    it("switches to Parâmetros tab, edits parameters and submits updateLicenca", async () => {
      const user = userEvent.setup();
      const updateSpy = vi.spyOn(apiModule, "updateLicenca").mockResolvedValue({
        ...mockDetail,
        nome_utilizador: "Carlos Editado",
        discord_id: "9999999999",
      });

      renderWithProviders(
        <LicencaDrawer licencaId="lic-001" opened={true} onClose={() => {}} />,
      );

      await screen.findByText("Carlos Silva");
      const parametrosTab = screen.getByRole("tab", { name: /Parâmetros/i });
      await user.click(parametrosTab);

      const nomeInput = screen.getByTestId("input-edit-nome");
      await user.clear(nomeInput);
      await user.type(nomeInput, "Carlos Editado");

      const discordInput = screen.getByTestId("input-edit-discord");
      await user.clear(discordInput);
      await user.type(discordInput, "9999999999");

      const saveBtn = screen.getByTestId("btn-save-parametros");
      await user.click(saveBtn);

      expect(updateSpy).toHaveBeenCalledWith("lic-001", {
        nome_utilizador: "Carlos Editado",
        discord_id: "9999999999",
        hwid: "HWID-WIN-AAA",
        bloqueado: false,
        role: "cliente",
      });
    }, 15000);
  });

  describe("LicencasTable Component", () => {
    it("renders stats summary pills and license rows with badges", async () => {
      renderWithProviders(
        <LicencasTable
          onViewDetails={() => {}}
          onRenew={() => {}}
          onRevoke={() => {}}
          onDelete={() => {}}
        />,
      );

      expect(await screen.findByText("Carlos Silva")).toBeInTheDocument();
      expect(screen.getByText("Ana Santos")).toBeInTheDocument();
      expect(screen.getByText("Pedro Costa")).toBeInTheDocument();
      expect(screen.getByText("Rui Bloqueado")).toBeInTheDocument();

      // Stats pills
      expect(screen.getByTestId("stat-total")).toHaveTextContent("4");
      expect(screen.getByTestId("stat-ativas")).toHaveTextContent("2");
      expect(screen.getByTestId("stat-expiradas")).toHaveTextContent("1");
      expect(screen.getByTestId("stat-vitalicias")).toHaveTextContent("1");
      expect(screen.getByTestId("stat-hwid")).toHaveTextContent("3");
    });

    it("filters rows when searching by text", async () => {
      const user = userEvent.setup();
      renderWithProviders(
        <LicencasTable
          onViewDetails={() => {}}
          onRenew={() => {}}
          onRevoke={() => {}}
          onDelete={() => {}}
        />,
      );

      await screen.findByText("Carlos Silva");
      const searchInput = screen.getByTestId("input-search-licencas");

      await user.type(searchInput, "Ana");

      await waitFor(() => {
        expect(screen.getByText("Ana Santos")).toBeInTheDocument();
        expect(screen.queryByText("Carlos Silva")).not.toBeInTheDocument();
        expect(screen.queryByText("Pedro Costa")).not.toBeInTheDocument();
      });
    });

    it("triggers callbacks when action buttons are clicked", async () => {
      const onViewDetails = vi.fn();
      const onRenew = vi.fn();
      const user = userEvent.setup();

      renderWithProviders(
        <LicencasTable
          onViewDetails={onViewDetails}
          onRenew={onRenew}
          onRevoke={() => {}}
          onDelete={() => {}}
        />,
      );

      await screen.findByText("Carlos Silva");

      const detalhesBtn = screen.getByTestId("btn-detalhes-lic-001");
      await user.click(detalhesBtn);
      expect(onViewDetails).toHaveBeenCalledWith(
        expect.objectContaining({ id: "lic-001" }),
      );

      const renovarBtn = screen.getByTestId("btn-renovar-lic-001");
      await user.click(renovarBtn);
      expect(onRenew).toHaveBeenCalledWith(
        expect.objectContaining({ id: "lic-001" }),
      );
    });
  });

  describe("Licencas Page Integration", () => {
    it("renders page header and action buttons", async () => {
      renderWithProviders(<Licencas />);

      expect(
        screen.getByRole("heading", { level: 1, name: "Gestão de Licenças" }),
      ).toBeInTheDocument();
      expect(screen.getByTestId("btn-new-licenca")).toBeInTheDocument();
      expect(screen.getByTestId("btn-security-incidents")).toBeInTheDocument();
    });

    it("opens CreateLicencaModal when clicking Nova Licença button", async () => {
      const user = userEvent.setup();
      renderWithProviders(<Licencas />);

      const newBtn = screen.getByTestId("btn-new-licenca");
      await user.click(newBtn);

      expect(
        await screen.findByTestId("modal-create-licenca"),
      ).toBeInTheDocument();
    });

    it("opens SecurityIncidentsModal when clicking Incidentes de Segurança button", async () => {
      const user = userEvent.setup();
      renderWithProviders(<Licencas />);

      const incidentsBtn = screen.getByTestId("btn-security-incidents");
      await user.click(incidentsBtn);

      expect(
        await screen.findByTestId("modal-security-incidents"),
      ).toBeInTheDocument();
    });

    it("opens confirm modal and executes revokeLicenca when revoking a license", async () => {
      const user = userEvent.setup();
      const revokeSpy = vi.spyOn(apiModule, "revokeLicenca").mockResolvedValue({
        ok: true,
        id: "lic-001",
        expira_em: "2026-11-02T00:00:00Z",
      });

      renderWithProviders(<Licencas />);

      await screen.findByText("Carlos Silva");
      const moreBtn = screen.getByTestId("btn-more-lic-001");
      await user.click(moreBtn);

      const revokeItem = await screen.findByTestId("item-revogar-lic-001");
      await user.click(revokeItem);

      expect(
        await screen.findByText(/Revogar Licença — Carlos Silva/i),
      ).toBeInTheDocument();

      const confirmBtn = screen.getByTestId("btn-confirm");
      await user.click(confirmBtn);

      expect(revokeSpy).toHaveBeenCalledWith("lic-001");
    });

    it("opens confirm modal and executes deleteLicenca when deleting a license", async () => {
      const user = userEvent.setup();
      const deleteSpy = vi.spyOn(apiModule, "deleteLicenca").mockResolvedValue({
        ok: true,
        id: "lic-001",
      });

      renderWithProviders(<Licencas />);

      await screen.findByText("Carlos Silva");
      const moreBtn = screen.getByTestId("btn-more-lic-001");
      await user.click(moreBtn);

      const deleteItem = await screen.findByTestId("item-apagar-lic-001");
      await user.click(deleteItem);

      expect(
        await screen.findByText(/Apagar Licença — Carlos Silva/i),
      ).toBeInTheDocument();

      const confirmBtn = screen.getByTestId("btn-confirm");
      await user.click(confirmBtn);

      expect(deleteSpy).toHaveBeenCalledWith("lic-001");
    });
  });
});
