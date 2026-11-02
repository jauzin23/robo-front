import { type ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { MemoryRouter, createMemoryRouter, RouterProvider } from "react-router";
import { Button } from "@mantine/core";
import { ModalsProvider } from "@mantine/modals";
import { faBoxOpen } from "@fortawesome/free-solid-svg-icons";
import { ThemeProvider } from "../theme";
import {
  DataTable,
  type Column,
  Page,
  PageHeader,
  EmptyState,
  Section,
  PageControl,
  ApiUrlBanner,
  ResourceCard,
  FormModal,
  ConfirmModal,
} from "./index";

function TestWrapper({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider>
      <ModalsProvider>
        <MemoryRouter>{children}</MemoryRouter>
      </ModalsProvider>
    </ThemeProvider>
  );
}

describe("Shared UI Components", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  describe("DataTable", () => {
    interface TestItem {
      id: string;
      name: string;
      status: string;
    }

    const columns: Column<TestItem>[] = [
      { key: "name", header: "Nome" },
      { key: "status", header: "Estado" },
      {
        id: "custom",
        header: "Ação",
        render: (item) => <button>Editar {item.name}</button>,
      },
    ];

    const sampleData: TestItem[] = [
      { id: "1", name: "Sessão 1", status: "Ativa" },
      { id: "2", name: "Sessão 2", status: "Parada" },
    ];

    it("renders table headers and rows with custom cell renderer", () => {
      render(
        <TestWrapper>
          <DataTable
            data={sampleData}
            columns={columns}
            loading={false}
            ariaLabel="Tabela de Teste"
            emptyMessage="Sem dados"
          />
        </TestWrapper>,
      );

      expect(
        screen.getByRole("region", { name: "Tabela de Teste" }),
      ).toBeInTheDocument();
      expect(screen.getByText("Nome")).toBeInTheDocument();
      expect(screen.getByText("Estado")).toBeInTheDocument();
      expect(screen.getByText("Sessão 1")).toBeInTheDocument();
      expect(screen.getByText("Ativa")).toBeInTheDocument();
      expect(screen.getByText("Sessão 2")).toBeInTheDocument();
      expect(screen.getByText("Editar Sessão 1")).toBeInTheDocument();
    });

    it("displays loading indicator when loading=true and disables busy state when false", () => {
      const { rerender } = render(
        <TestWrapper>
          <DataTable
            data={[]}
            columns={columns}
            loading={true}
            ariaLabel="Tabela Loading"
            emptyMessage="Sem dados"
          />
        </TestWrapper>,
      );

      const tableRegion = screen.getByRole("region", {
        name: "Tabela Loading",
      });
      expect(tableRegion).toHaveAttribute("aria-busy", "true");
      expect(screen.getByText("A carregar…")).toBeInTheDocument();
      expect(screen.queryByText("Sem dados")).not.toBeInTheDocument();

      rerender(
        <TestWrapper>
          <DataTable
            data={[]}
            columns={columns}
            loading={false}
            ariaLabel="Tabela Loading"
            emptyMessage="Sem dados"
          />
        </TestWrapper>,
      );

      expect(tableRegion).toHaveAttribute("aria-busy", "false");
      expect(screen.getByText("Sem dados")).toBeInTheDocument();
    });

    it("triggers onRowClick when row is clicked", async () => {
      const onRowClick = vi.fn();
      const user = userEvent.setup();

      render(
        <TestWrapper>
          <DataTable
            data={sampleData}
            columns={columns}
            loading={false}
            ariaLabel="Tabela Clicavel"
            emptyMessage="Sem dados"
            onRowClick={onRowClick}
          />
        </TestWrapper>,
      );

      await user.click(screen.getByText("Sessão 1"));
      expect(onRowClick).toHaveBeenCalledTimes(1);
      expect(onRowClick).toHaveBeenCalledWith(sampleData[0]);
    });

    it("renders expandable details row when details prop is provided", () => {
      render(
        <TestWrapper>
          <DataTable
            data={sampleData}
            columns={columns}
            loading={false}
            ariaLabel="Tabela com Detalhes"
            emptyMessage="Sem dados"
            details={(item) => (
              <div data-testid={`details-${item.id}`}>
                Detalhes da {item.name}
              </div>
            )}
          />
        </TestWrapper>,
      );

      expect(screen.getByTestId("details-1")).toHaveTextContent(
        "Detalhes da Sessão 1",
      );
      expect(screen.getByTestId("details-2")).toHaveTextContent(
        "Detalhes da Sessão 2",
      );
    });
  });

  describe("Page", () => {
    it("renders title and children", () => {
      render(
        <TestWrapper>
          <Page title="Título da Página">
            <p>Conteúdo da página</p>
          </Page>
        </TestWrapper>,
      );

      expect(
        screen.getByRole("heading", { level: 1, name: "Título da Página" }),
      ).toBeInTheDocument();
      expect(screen.getByText("Conteúdo da página")).toBeInTheDocument();
    });

    it("renders action buttons when provided", () => {
      render(
        <TestWrapper>
          <Page title="Página com Ações" actions={<Button>Nova Ação</Button>}>
            <div>Conteúdo</div>
          </Page>
        </TestWrapper>,
      );

      expect(
        screen.getByRole("heading", { level: 1, name: "Página com Ações" }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Nova Ação" }),
      ).toBeInTheDocument();
    });

    it("renders Page with subtitle and breadcrumbs via PageHeader", () => {
      render(
        <TestWrapper>
          <Page
            title="Página Avançada"
            subtitle="Subtítulo da página avançada"
            breadcrumb="Breadcrumb da página"
            actions={<Button>Ação</Button>}
          >
            <div>Conteúdo Avançado</div>
          </Page>
        </TestWrapper>,
      );

      expect(
        screen.getByRole("heading", { level: 1, name: "Página Avançada" }),
      ).toBeInTheDocument();
      expect(
        screen.getByText("Subtítulo da página avançada"),
      ).toBeInTheDocument();
      expect(screen.getByText("Breadcrumb da página")).toBeInTheDocument();
      expect(screen.getByText("Conteúdo Avançado")).toBeInTheDocument();
    });
  });

  describe("PageHeader", () => {
    it("renders title as string and default data-testid", () => {
      render(
        <TestWrapper>
          <PageHeader title="Título do Cabeçalho" />
        </TestWrapper>,
      );

      const header = screen.getByTestId("page-header");
      expect(header).toBeInTheDocument();
      expect(
        screen.getByRole("heading", { level: 1, name: "Título do Cabeçalho" }),
      ).toBeInTheDocument();
    });

    it("renders custom ReactNode title, subtitle and breadcrumb", () => {
      render(
        <TestWrapper>
          <PageHeader
            title={<span data-testid="custom-title">Custom Header</span>}
            subtitle="Subtítulo descritivo da secção"
            breadcrumb={<span>Início / Detalhe</span>}
          />
        </TestWrapper>,
      );

      expect(screen.getByTestId("custom-title")).toHaveTextContent(
        "Custom Header",
      );
      expect(
        screen.getByText("Subtítulo descritivo da secção"),
      ).toBeInTheDocument();
      expect(screen.getByText("Início / Detalhe")).toBeInTheDocument();
    });

    it("renders actions slot with responsive wrapping and custom class", () => {
      render(
        <TestWrapper>
          <PageHeader
            title="Cabeçalho com Ações"
            actions={<Button>Botão de Ação</Button>}
            className="custom-header-class"
            data-testid="custom-header-id"
          />
        </TestWrapper>,
      );

      const header = screen.getByTestId("custom-header-id");
      expect(header).toHaveClass("custom-header-class");
      expect(
        screen.getByRole("button", { name: "Botão de Ação" }),
      ).toBeInTheDocument();
    });
  });

  describe("EmptyState", () => {
    it("renders icon, title, description, and action", async () => {
      const handleAction = vi.fn();
      const user = userEvent.setup();

      render(
        <TestWrapper>
          <EmptyState
            icon={faBoxOpen}
            title="Nenhum registo encontrado"
            description="Não existem elementos disponíveis no momento."
            action={<button onClick={handleAction}>Criar Novo</button>}
          />
        </TestWrapper>,
      );

      expect(
        screen.getByRole("heading", {
          level: 3,
          name: "Nenhum registo encontrado",
        }),
      ).toBeInTheDocument();
      expect(
        screen.getByText("Não existem elementos disponíveis no momento."),
      ).toBeInTheDocument();

      const btn = screen.getByRole("button", { name: "Criar Novo" });
      await user.click(btn);
      expect(handleAction).toHaveBeenCalledTimes(1);
    });
  });

  describe("Section", () => {
    it("renders standard section with header and summary", () => {
      render(
        <TestWrapper>
          <Section
            header="Parâmetros Gerais"
            summary="Configuração da base de dados"
          >
            <p>Campos do formulário</p>
          </Section>
        </TestWrapper>,
      );

      expect(
        screen.getByRole("heading", { level: 2, name: "Parâmetros Gerais" }),
      ).toBeInTheDocument();
      expect(
        screen.getByText("Configuração da base de dados"),
      ).toBeInTheDocument();
      expect(screen.getByText("Campos do formulário")).toBeInTheDocument();
    });

    it("renders collapsible details section when collapsible=true", () => {
      render(
        <TestWrapper>
          <Section header="Opções Avançadas" collapsible defaultCollapsed>
            <p>Opções secretas</p>
          </Section>
        </TestWrapper>,
      );

      expect(screen.getByText("Opções Avançadas")).toBeInTheDocument();
      expect(screen.getByText("Opções secretas")).toBeInTheDocument();
    });
  });

  describe("PageControl", () => {
    it("renders pagination range info and navigation buttons", () => {
      const goto = vi.fn();
      render(
        <TestWrapper>
          <PageControl
            count={5}
            index={1}
            size={10}
            total={48}
            goto={goto}
            loading={false}
          />
        </TestWrapper>,
      );

      expect(screen.getByText("11–20 de 48")).toBeInTheDocument();
    });

    it("displays 0 resultados when total is 0", () => {
      render(
        <TestWrapper>
          <PageControl
            count={0}
            index={0}
            size={10}
            total={0}
            goto={() => {}}
          />
        </TestWrapper>,
      );

      expect(screen.getByText("0 resultados")).toBeInTheDocument();
    });
  });

  describe("FormModal", () => {
    it("renders modal dialog and children when opened inside a data router", () => {
      const router = createMemoryRouter(
        [
          {
            path: "/",
            element: (
              <FormModal
                dirty={false}
                title="Editar Registo"
                onClose={() => {}}
              >
                <p>Conteúdo do formulário</p>
              </FormModal>
            ),
          },
        ],
        { initialEntries: ["/"] },
      );

      render(
        <ThemeProvider>
          <ModalsProvider>
            <RouterProvider router={router} />
          </ModalsProvider>
        </ThemeProvider>,
      );

      expect(screen.getByRole("dialog")).toBeInTheDocument();
      expect(screen.getByText("Editar Registo")).toBeInTheDocument();
      expect(screen.getByText("Conteúdo do formulário")).toBeInTheDocument();
    });
  });

  describe("ApiUrlBanner", () => {
    it("shows danger alert in dev mode when using fallback production URL", () => {
      render(
        <TestWrapper>
          <ApiUrlBanner
            apiUrl="https://vaivarrer.jauzin23.com"
            isDev={true}
            customUrl={null}
          />
        </TestWrapper>,
      );

      expect(screen.getByRole("alert")).toBeInTheDocument();
      expect(
        screen.getByText("Aviso: API de Produção em Desenvolvimento"),
      ).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Definições" })).toHaveAttribute(
        "href",
        "/definicoes",
      );
    });

    it("shows warning alert when custom URL is configured", () => {
      render(
        <TestWrapper>
          <ApiUrlBanner
            apiUrl="http://127.0.0.1:3001"
            isDev={true}
            customUrl="http://127.0.0.1:3001"
          />
        </TestWrapper>,
      );

      expect(screen.getByRole("status")).toBeInTheDocument();
      expect(
        screen.getByText("URL de API Personalizada Ativa"),
      ).toBeInTheDocument();
      expect(screen.getByText("http://127.0.0.1:3001")).toBeInTheDocument();
    });

    it("returns null when not in dev and no custom URL is configured", () => {
      render(
        <TestWrapper>
          <ApiUrlBanner
            apiUrl="https://vaivarrer.jauzin23.com"
            isDev={false}
            customUrl={null}
          />
        </TestWrapper>,
      );

      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });

    it("allows dismissing the banner", async () => {
      const user = userEvent.setup();
      render(
        <TestWrapper>
          <ApiUrlBanner
            apiUrl="https://vaivarrer.jauzin23.com"
            isDev={true}
            customUrl={null}
          />
        </TestWrapper>,
      );

      expect(screen.getByRole("alert")).toBeInTheDocument();
      const closeBtn = screen.getByRole("button");
      await user.click(closeBtn);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
  });

  describe("ResourceCard", () => {
    it("renders resource card with header, description and handles click", async () => {
      const onClick = vi.fn();
      const user = userEvent.setup();

      render(
        <TestWrapper>
          <ResourceCard
            header="Servidor 1"
            description="PT - Lisboa"
            onClick={onClick}
          />
        </TestWrapper>,
      );

      const card = screen.getByRole("button", { name: "Servidor 1" });
      expect(card).toBeInTheDocument();
      expect(screen.getByText("PT - Lisboa")).toBeInTheDocument();

      await user.click(card);
      expect(onClick).toHaveBeenCalledTimes(1);
    });

    it("renders plus add button when plus=true", () => {
      render(
        <TestWrapper>
          <ResourceCard
            plus
            addLabel="Criar novo servidor"
            onClick={() => {}}
          />
        </TestWrapper>,
      );

      expect(
        screen.getByRole("button", { name: "Criar novo servidor" }),
      ).toBeInTheDocument();
      expect(screen.getByText("+")).toBeInTheDocument();
    });
  });

  describe("ConfirmModal", () => {
    it("renders confirm modal with title, description and triggers onConfirm", async () => {
      const onConfirm = vi.fn();
      const onClose = vi.fn();
      const user = userEvent.setup();

      render(
        <TestWrapper>
          <ConfirmModal
            opened
            title="Tens a certeza?"
            description="Esta operação não pode ser revertida."
            confirmLabel="Sim, eliminar"
            cancelLabel="Não, voltar"
            onConfirm={onConfirm}
            onClose={onClose}
          />
        </TestWrapper>,
      );

      expect(screen.getByText("Tens a certeza?")).toBeInTheDocument();
      expect(
        screen.getByText("Esta operação não pode ser revertida."),
      ).toBeInTheDocument();

      const cancelBtn = screen.getByRole("button", { name: "Não, voltar" });
      await user.click(cancelBtn);
      expect(onClose).toHaveBeenCalledTimes(1);

      const confirmBtn = screen.getByRole("button", { name: "Sim, eliminar" });
      await user.click(confirmBtn);
      expect(onConfirm).toHaveBeenCalledTimes(1);
    });

    it("disables buttons when loading", () => {
      render(
        <TestWrapper>
          <ConfirmModal
            opened
            title="A carregar"
            description="Processando..."
            loading
            onConfirm={() => {}}
            onClose={() => {}}
          />
        </TestWrapper>,
      );

      expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled();
      // Confirm button is in loading state
      const confirmBtn = screen.getByRole("button", { name: "Confirmar" });
      expect(confirmBtn).toHaveAttribute("data-loading", "true");
    });
  });
});
