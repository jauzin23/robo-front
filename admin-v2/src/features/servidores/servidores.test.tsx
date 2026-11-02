import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { ThemeProvider } from "../../theme";
import * as apiModule from "../../api";
import type { Modelo, Servidor } from "../../api";
import { bumpSemver, formatBytes, isValidSemver, slugify } from "./utils";
import { CreateServidorModal } from "./CreateServidorModal";
import { EditServidorModal } from "./EditServidorModal";
import { ModeloUploadModal } from "./ModeloUploadModal";
import { ServidorCard } from "./ServidorCard";
import { Servidores } from "../../pages/Servidores";
import * as clipboardModule from "../../utils/clipboard";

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

const mockModelos: Modelo[] = [
  {
    id: "mod-1",
    version: "1.0.0",
    filename: "fearless-v1.0.0.onnx",
    size_bytes: 25 * 1024 * 1024, // 25 MB
    is_latest: false,
    criado_em: "2026-02-01T12:00:00Z",
  },
  {
    id: "mod-2",
    version: "1.1.0",
    filename: "fearless-v1.1.0.pt",
    size_bytes: 52 * 1024 * 1024, // 52 MB
    is_latest: true,
    criado_em: "2026-02-15T16:30:00Z",
  },
];

const mockServidores: Servidor[] = [
  {
    id: "fearless-rp",
    name: "Fearless Roleplay",
    logo_url: "https://vaivarrer.com/logos/fearless.png",
    ativo: true,
    criado_em: "2026-01-10T10:00:00Z",
    modelos: mockModelos,
  },
  {
    id: "atlantic-rp",
    name: "Atlantic City RP",
    logo_url: null,
    ativo: false,
    criado_em: "2026-01-20T11:00:00Z",
    modelos: [],
  },
  {
    id: "lisboa-nights",
    name: "Lisboa Nights",
    logo_url: "/uploads/logos/lisboa.png",
    ativo: true,
    criado_em: "2026-02-01T08:00:00Z",
    modelos: [
      {
        id: "mod-3",
        version: "2.0.0",
        filename: "lisboa-v2.pt",
        size_bytes: 1200 * 1024 * 1024, // 1.2 GB
        is_latest: true,
        criado_em: "2026-02-20T10:00:00Z",
      },
    ],
  },
];

describe("Servidores Feature & Components", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe("Servidores Utils", () => {
    it("slugify handles accents, special chars, uppercase and spaces", () => {
      expect(slugify("Fearless Roleplay 2.0")).toBe("fearless-roleplay-20");
      expect(slugify("São Paulo RP & Amigos!")).toBe("sao-paulo-rp-amigos");
      expect(slugify("---Atlantic---City---")).toBe("atlantic-city");
      expect(slugify("UPPERCASE_NAME")).toBe("uppercase-name");
    });

    it("bumpSemver correctly increments semver versions", () => {
      expect(bumpSemver("1.0.0", "patch")).toBe("1.0.1");
      expect(bumpSemver("1.0.0", "minor")).toBe("1.1.0");
      expect(bumpSemver("1.0.0", "major")).toBe("2.0.0");
      expect(bumpSemver("v2.4.9", "patch")).toBe("2.4.10");
      expect(bumpSemver("invalid", "patch")).toBe("1.0.0");
    });

    it("isValidSemver validates semantic version patterns", () => {
      expect(isValidSemver("1.0.0")).toBe(true);
      expect(isValidSemver("v1.2.3")).toBe(true);
      expect(isValidSemver("0.0.1")).toBe(true);
      expect(isValidSemver("1.0")).toBe(false);
      expect(isValidSemver("abc")).toBe(false);
      expect(isValidSemver("")).toBe(false);
    });

    it("formatBytes formats bytes to MB and GB accurately", () => {
      expect(formatBytes(0)).toBe("0 MB");
      expect(formatBytes(10 * 1024 * 1024)).toBe("10.0 MB");
      expect(formatBytes(1500 * 1024 * 1024)).toBe("1.5 GB");
    });
  });

  describe("CreateServidorModal Component", () => {
    it("renders form fields and auto-derives slug from name", async () => {
      const user = userEvent.setup();
      renderWithProviders(
        <CreateServidorModal opened={true} onClose={vi.fn()} />,
      );

      expect(
        screen.getByRole("heading", { name: /adicionar novo servidor/i }),
      ).toBeInTheDocument();

      const nameInput = screen.getByTestId("input-servidor-name");
      const slugInput = screen.getByTestId("input-servidor-slug");

      expect(nameInput).toBeInTheDocument();
      expect(slugInput).toHaveValue("");

      await user.type(nameInput, "Porto Roleplay");
      expect(slugInput).toHaveValue("porto-roleplay");
    });

    it("preserves custom slug when slug input is manually edited", async () => {
      const user = userEvent.setup();
      renderWithProviders(
        <CreateServidorModal opened={true} onClose={vi.fn()} />,
      );

      const nameInput = screen.getByTestId("input-servidor-name");
      const slugInput = screen.getByTestId("input-servidor-slug");

      await user.type(nameInput, "Coimbra");
      expect(slugInput).toHaveValue("coimbra");

      await user.clear(slugInput);
      await user.type(slugInput, "coimbra-custom");

      // Modifying name should no longer overwrite custom slug
      await user.type(nameInput, " City");
      expect(slugInput).toHaveValue("coimbra-custom");
    });

    it("validates required name and calls createServidor on valid submit", async () => {
      const user = userEvent.setup();
      const onClose = vi.fn();
      const onCreated = vi.fn();

      const createSpy = vi
        .spyOn(apiModule, "createServidor")
        .mockResolvedValueOnce({
          id: "porto-rp",
          name: "Porto Roleplay",
          logo_url: null,
          ativo: true,
          modelos: [],
        });

      renderWithProviders(
        <CreateServidorModal
          opened={true}
          onClose={onClose}
          onCreated={onCreated}
        />,
      );

      const submitBtn = screen.getByTestId("btn-submit-create-servidor");
      await user.click(submitBtn);

      expect(
        screen.getByTestId("alert-create-servidor-error"),
      ).toHaveTextContent(/o nome do servidor é obrigatório/i);
      expect(createSpy).not.toHaveBeenCalled();

      // Fill in valid details
      await user.type(
        screen.getByTestId("input-servidor-name"),
        "Porto Roleplay",
      );
      await user.click(submitBtn);

      await waitFor(() => {
        expect(createSpy).toHaveBeenCalledWith({
          id: "porto-roleplay",
          name: "Porto Roleplay",
          logo_url: null,
          ativo: true,
        });
      });

      expect(onCreated).toHaveBeenCalled();
      expect(onClose).toHaveBeenCalled();
    });
  });

  describe("EditServidorModal Component", () => {
    it("renders prefilled details and calls updateServidor on submit", async () => {
      const user = userEvent.setup();
      const onClose = vi.fn();
      const onUpdated = vi.fn();

      const updateSpy = vi
        .spyOn(apiModule, "updateServidor")
        .mockResolvedValueOnce({
          ...mockServidores[0],
          name: "Fearless 2.0 Updated",
          ativo: false,
        });

      renderWithProviders(
        <EditServidorModal
          opened={true}
          onClose={onClose}
          servidor={mockServidores[0]}
          onUpdated={onUpdated}
        />,
      );

      const nameInput = screen.getByTestId("input-edit-servidor-name");
      expect(nameInput).toHaveValue("Fearless Roleplay");

      await user.clear(nameInput);
      await user.type(nameInput, "Fearless 2.0 Updated");

      const switchAtivo = screen.getByTestId("switch-edit-servidor-ativo");
      await user.click(switchAtivo);

      const submitBtn = screen.getByTestId("btn-submit-edit-servidor");
      await user.click(submitBtn);

      await waitFor(() => {
        expect(updateSpy).toHaveBeenCalledWith("fearless-rp", {
          name: "Fearless 2.0 Updated",
          logo_url: "https://vaivarrer.com/logos/fearless.png",
          ativo: false,
        });
      });

      expect(onUpdated).toHaveBeenCalled();
      expect(onClose).toHaveBeenCalled();
    });
  });

  describe("ServidorCard Component", () => {
    it("renders server name, id badge, status and model versions list", () => {
      renderWithProviders(
        <ServidorCard
          servidor={mockServidores[0]}
          onUploadModel={vi.fn()}
          onEditServidor={vi.fn()}
          onDeleteServidor={vi.fn()}
          onDeleteModel={vi.fn()}
        />,
      );

      expect(screen.getByTestId("servidor-name")).toHaveTextContent(
        "Fearless Roleplay",
      );
      expect(screen.getByTestId("servidor-slug-badge")).toHaveTextContent(
        "fearless-rp",
      );
      expect(screen.getByTestId("servidor-status-badge")).toHaveTextContent(
        "Ativo",
      );

      // Model items rendered
      expect(screen.getByTestId("modelo-item-mod-1")).toBeInTheDocument();
      expect(screen.getByTestId("modelo-item-mod-2")).toBeInTheDocument();

      // Check version badges
      expect(
        screen.getByTestId("modelo-version-badge-mod-1"),
      ).toHaveTextContent("v1.0.0");
      expect(
        screen.getByTestId("modelo-version-badge-mod-2"),
      ).toHaveTextContent("v1.1.0 (Atual)");

      expect(screen.getByText("fearless-v1.0.0.onnx")).toBeInTheDocument();
      expect(screen.getByText("25.0 MB")).toBeInTheDocument();
      expect(screen.getByText("52.0 MB")).toBeInTheDocument();
    });

    it("renders empty model message when server has no models", () => {
      renderWithProviders(
        <ServidorCard
          servidor={mockServidores[1]}
          onUploadModel={vi.fn()}
          onEditServidor={vi.fn()}
          onDeleteServidor={vi.fn()}
          onDeleteModel={vi.fn()}
        />,
      );

      expect(screen.getByTestId("empty-modelos-msg")).toHaveTextContent(
        /nenhum modelo associado/i,
      );
      expect(screen.getByTestId("servidor-status-badge")).toHaveTextContent(
        "Inativo",
      );
    });

    it("copies server ID to clipboard when copy button is clicked", async () => {
      const user = userEvent.setup();
      const copySpy = vi
        .spyOn(clipboardModule, "copyToClipboard")
        .mockResolvedValueOnce(true);

      renderWithProviders(
        <ServidorCard
          servidor={mockServidores[0]}
          onUploadModel={vi.fn()}
          onEditServidor={vi.fn()}
          onDeleteServidor={vi.fn()}
          onDeleteModel={vi.fn()}
        />,
      );

      const copyBtn = screen.getByTestId("btn-copy-servidor-id");
      await user.click(copyBtn);

      expect(copySpy).toHaveBeenCalledWith("fearless-rp");
    });

    it("toggles active switch and calls updateServidor", async () => {
      const user = userEvent.setup();
      const onToggleAtivo = vi.fn();

      renderWithProviders(
        <ServidorCard
          servidor={mockServidores[0]}
          onUploadModel={vi.fn()}
          onEditServidor={vi.fn()}
          onDeleteServidor={vi.fn()}
          onDeleteModel={vi.fn()}
          onToggleAtivo={onToggleAtivo}
        />,
      );

      const switchEl = screen.getByTestId("switch-toggle-ativo");
      expect(switchEl).toBeChecked();

      await user.click(switchEl);
      expect(onToggleAtivo).toHaveBeenCalledWith(mockServidores[0], false);
    });

    it("triggers callbacks for upload model, edit, delete server and delete model", async () => {
      const user = userEvent.setup();
      const onUploadModel = vi.fn();
      const onEditServidor = vi.fn();
      const onDeleteServidor = vi.fn();
      const onDeleteModel = vi.fn();

      renderWithProviders(
        <ServidorCard
          servidor={mockServidores[0]}
          onUploadModel={onUploadModel}
          onEditServidor={onEditServidor}
          onDeleteServidor={onDeleteServidor}
          onDeleteModel={onDeleteModel}
        />,
      );

      await user.click(screen.getByTestId("btn-card-upload-model"));
      expect(onUploadModel).toHaveBeenCalledWith(mockServidores[0]);

      await user.click(screen.getByTestId("btn-card-edit-servidor"));
      expect(onEditServidor).toHaveBeenCalledWith(mockServidores[0]);

      await user.click(screen.getByTestId("btn-card-delete-servidor"));
      expect(onDeleteServidor).toHaveBeenCalledWith(mockServidores[0]);

      await user.click(screen.getByTestId("btn-delete-model-mod-1"));
      expect(onDeleteModel).toHaveBeenCalledWith(
        mockServidores[0],
        mockModelos[0],
      );
    });

    it("triggers downloadModel when clicking model download button", async () => {
      const user = userEvent.setup();
      const downloadSpy = vi
        .spyOn(apiModule, "downloadModel")
        .mockResolvedValueOnce();

      renderWithProviders(
        <ServidorCard
          servidor={mockServidores[0]}
          onUploadModel={vi.fn()}
          onEditServidor={vi.fn()}
          onDeleteServidor={vi.fn()}
          onDeleteModel={vi.fn()}
        />,
      );

      const downloadBtn = screen.getByTestId("btn-download-model-mod-2");
      await user.click(downloadBtn);

      await waitFor(() => {
        expect(downloadSpy).toHaveBeenCalledWith(
          "fearless-rp",
          "mod-2",
          "fearless-v1.1.0.pt",
        );
      });
    });
  });

  describe("ModeloUploadModal Component", () => {
    it("suggests next patch semver based on existing models and supports bumping buttons", async () => {
      const user = userEvent.setup();
      renderWithProviders(
        <ModeloUploadModal
          opened={true}
          onClose={vi.fn()}
          servidor={mockServidores[0]}
        />,
      );

      // Latest model was 1.1.0, so next patch is 1.1.1
      const versionInput = screen.getByTestId("input-modelo-version");
      expect(versionInput).toHaveValue("1.1.1");

      // Test bump buttons
      await user.click(screen.getByTestId("btn-bump-patch"));
      expect(versionInput).toHaveValue("1.1.2");

      await user.click(screen.getByTestId("btn-bump-minor"));
      expect(versionInput).toHaveValue("1.2.0");

      await user.click(screen.getByTestId("btn-bump-major"));
      expect(versionInput).toHaveValue("2.0.0");
    });

    it("validates semantic version and duplicate version prevention", async () => {
      const user = userEvent.setup();
      renderWithProviders(
        <ModeloUploadModal
          opened={true}
          onClose={vi.fn()}
          servidor={mockServidores[0]}
        />,
      );

      const versionInput = screen.getByTestId("input-modelo-version");
      const submitBtn = screen.getByTestId("btn-submit-upload-modelo");

      // Incomplete version
      await user.clear(versionInput);
      await user.type(versionInput, "1.0");

      // Attach file
      const file = new File(["fake binary data"], "model.onnx", {
        type: "application/octet-stream",
      });
      const fileInput = document.getElementById(
        "input-modelo-file-hidden",
      ) as HTMLInputElement;
      await user.upload(fileInput, file);

      await user.click(submitBtn);
      expect(screen.getByTestId("alert-upload-error")).toHaveTextContent(
        /formato semântico/i,
      );

      // Duplicate version (1.0.0 already exists on mockServidores[0])
      await user.clear(versionInput);
      await user.type(versionInput, "1.0.0");
      await user.click(submitBtn);

      expect(screen.getByTestId("alert-upload-error")).toHaveTextContent(
        /já existe um modelo com a versão v1.0.0/i,
      );
    });

    it("rejects non-.pt / non-.onnx file extensions", async () => {
      renderWithProviders(
        <ModeloUploadModal
          opened={true}
          onClose={vi.fn()}
          servidor={mockServidores[0]}
        />,
      );

      const invalidFile = new File(["dummy text"], "image.png", {
        type: "image/png",
      });
      const fileInput = document.getElementById(
        "input-modelo-file-hidden",
      ) as HTMLInputElement;
      fireEvent.change(fileInput, { target: { files: [invalidFile] } });

      expect(screen.getByTestId("alert-upload-error")).toHaveTextContent(
        /deve ter a extensão \.pt ou \.onnx/i,
      );
    });

    it("uploads file with progress and displays progress bar during transfer", async () => {
      const user = userEvent.setup();
      const onClose = vi.fn();
      const onUploaded = vi.fn();

      let resolveUpload!: (value: {
        ok: boolean;
        id?: string;
        version?: string;
      }) => void;
      const uploadPromise = new Promise<{
        ok: boolean;
        id?: string;
        version?: string;
      }>((resolve) => {
        resolveUpload = resolve;
      });

      const uploadSpy = vi
        .spyOn(apiModule, "uploadModelWithProgress")
        .mockImplementation((_sid, _ver, _file, onProgress) => {
          // Trigger 50% progress
          if (onProgress) {
            onProgress(50, 5 * 1024 * 1024, 10 * 1024 * 1024);
          }
          return uploadPromise.then((res) => {
            if (onProgress) {
              onProgress(100, 10 * 1024 * 1024, 10 * 1024 * 1024);
            }
            return res;
          });
        });

      renderWithProviders(
        <ModeloUploadModal
          opened={true}
          onClose={onClose}
          servidor={mockServidores[0]}
          onUploaded={onUploaded}
        />,
      );

      const file = new File(["dummy weights"], "weights.pt", {
        type: "application/octet-stream",
      });
      const fileInput = document.getElementById(
        "input-modelo-file-hidden",
      ) as HTMLInputElement;
      await user.upload(fileInput, file);

      const submitBtn = screen.getByTestId("btn-submit-upload-modelo");
      await user.click(submitBtn);

      expect(uploadSpy).toHaveBeenCalledWith(
        "fearless-rp",
        "1.1.1",
        file,
        expect.any(Function),
      );

      // Verify progress bar container appears
      expect(
        screen.getByTestId("upload-progress-container"),
      ).toBeInTheDocument();

      resolveUpload({ ok: true, version: "1.1.1" });

      await waitFor(() => {
        expect(onUploaded).toHaveBeenCalled();
        expect(onClose).toHaveBeenCalled();
      });
    });
  });

  describe("Servidores Page Integration", () => {
    beforeEach(() => {
      vi.spyOn(apiModule, "listServidores").mockResolvedValue(mockServidores);
    });

    it("renders page header, metric cards, and server cards grid", async () => {
      renderWithProviders(<Servidores />);

      expect(
        screen.getByRole("heading", { name: "Gestão de Servidores e Modelos" }),
      ).toBeInTheDocument();

      await waitFor(() => {
        expect(screen.getByTestId("stat-total-servidores")).toHaveTextContent(
          "3",
        );
        expect(screen.getByTestId("stat-servidores-ativos")).toHaveTextContent(
          "2",
        );
        expect(
          screen.getByTestId("stat-servidores-inativos"),
        ).toHaveTextContent("1");
        expect(screen.getByTestId("stat-total-modelos")).toHaveTextContent("3");
      });

      expect(
        screen.getByTestId("servidor-card-fearless-rp"),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId("servidor-card-atlantic-rp"),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId("servidor-card-lisboa-nights"),
      ).toBeInTheDocument();
    });

    it("filters server cards when typing in the search bar", async () => {
      const user = userEvent.setup();
      renderWithProviders(<Servidores />);

      await waitFor(() => {
        expect(
          screen.getByTestId("servidor-card-fearless-rp"),
        ).toBeInTheDocument();
      });

      const searchInput = screen.getByTestId("input-search-servidores");
      await user.type(searchInput, "atlantic");

      expect(
        screen.queryByTestId("servidor-card-fearless-rp"),
      ).not.toBeInTheDocument();
      expect(
        screen.getByTestId("servidor-card-atlantic-rp"),
      ).toBeInTheDocument();
      expect(
        screen.queryByTestId("servidor-card-lisboa-nights"),
      ).not.toBeInTheDocument();
    });

    it("filters server cards by status (ativos, inativos, sem_modelos)", async () => {
      const user = userEvent.setup();
      renderWithProviders(<Servidores />);

      await waitFor(() => {
        expect(
          screen.getByTestId("servidor-card-fearless-rp"),
        ).toBeInTheDocument();
      });

      // Filter: Inativos
      const inativosRadio = screen.getByRole("radio", { name: /inativos/i });
      await user.click(inativosRadio);

      expect(
        screen.queryByTestId("servidor-card-fearless-rp"),
      ).not.toBeInTheDocument();
      expect(
        screen.getByTestId("servidor-card-atlantic-rp"),
      ).toBeInTheDocument();

      // Filter: Sem Modelos
      const semModelosRadio = screen.getByRole("radio", {
        name: /sem modelos/i,
      });
      await user.click(semModelosRadio);

      expect(
        screen.getByTestId("servidor-card-atlantic-rp"),
      ).toBeInTheDocument();
      expect(
        screen.queryByTestId("servidor-card-lisboa-nights"),
      ).not.toBeInTheDocument();
    });

    it("opens delete server confirm modal and calls deleteServidor", async () => {
      const user = userEvent.setup();
      const deleteSpy = vi
        .spyOn(apiModule, "deleteServidor")
        .mockResolvedValueOnce({ ok: true });

      renderWithProviders(<Servidores />);

      await waitFor(() => {
        expect(
          screen.getByTestId("servidor-card-atlantic-rp"),
        ).toBeInTheDocument();
      });

      const card = screen.getByTestId("servidor-card-atlantic-rp");
      const deleteBtn = card.querySelector(
        '[data-testid="btn-card-delete-servidor"]',
      );
      expect(deleteBtn).toBeInTheDocument();
      await user.click(deleteBtn!);

      // Confirm modal should open
      const confirmModal = screen.getByTestId("modal-confirm");
      expect(confirmModal).toBeInTheDocument();
      expect(confirmModal).toHaveTextContent("Atlantic City RP");

      const confirmBtn = screen.getByTestId("btn-confirm");
      await user.click(confirmBtn);

      await waitFor(() => {
        expect(deleteSpy).toHaveBeenCalledWith("atlantic-rp");
      });
    });

    it("opens delete model confirm modal and calls deleteModel", async () => {
      const user = userEvent.setup();
      const deleteModelSpy = vi
        .spyOn(apiModule, "deleteModel")
        .mockResolvedValueOnce({ ok: true, id: "mod-1" });

      renderWithProviders(<Servidores />);

      await waitFor(() => {
        expect(
          screen.getByTestId("servidor-card-fearless-rp"),
        ).toBeInTheDocument();
      });

      const deleteModelBtn = screen.getByTestId("btn-delete-model-mod-1");
      await user.click(deleteModelBtn);

      // Confirm modal should open
      const confirmModal = screen.getByTestId("modal-confirm");
      expect(confirmModal).toBeInTheDocument();
      expect(confirmModal).toHaveTextContent("v1.0.0");

      const confirmBtn = screen.getByTestId("btn-confirm");
      await user.click(confirmBtn);

      await waitFor(() => {
        expect(deleteModelSpy).toHaveBeenCalledWith("fearless-rp", "mod-1");
      });
    });
  });
});
